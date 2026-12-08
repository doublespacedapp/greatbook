// Signing in to Google from the desktop app.
//
// Google will not let anyone sign in inside an application's own window. It detects the
// embedded browser -- WKWebView on macOS, WebView2 on Windows -- and refuses, which is
// why the flow the browser build uses cannot simply be reused here. What Google does
// support for an installed application is the one described by RFC 8252: the app listens
// on a port on this machine, hands the teacher to their real browser to sign in, and
// Google sends the answer back to that port.
//
// So there are two commands rather than one. The port has to be known before the address
// can be built, because the address contains it, and the address has to be built by the
// side that knows what Google wants. Nothing here knows that Google is involved at all:
// it opens an address it was given and reports back the query it was called with.

use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::TcpListener;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::State;

// How long to wait for the teacher to finish in their browser before giving up. Long
// enough to find a password, short enough that a listener is not left open all day on a
// machine whose owner closed the tab and walked off.
const GIVE_UP_AFTER: Duration = Duration::from_secs(5 * 60);

// How often to look, while waiting. The listener is not blocking, so this is what keeps
// the loop from spinning a core for five minutes.
const LOOK_EVERY: Duration = Duration::from_millis(100);

// What the teacher sees in their browser once Google has answered. Deliberately plain:
// they are finished here and the app is where the rest happens.
const DONE_PAGE: &str = "<!doctype html><meta charset=utf-8><title>Signed in</title>\
<body style=\"font:16px system-ui;padding:3rem;color:#111\">\
<p>You are signed in. You can close this tab and go back to Greatbook.</p>";

// The listener, kept between the two commands.
//
// It is bound by the first and consumed by the second, because a port that has been
// promised in an address must be the same port that is listening when Google calls it.
// Binding twice would hand out a number and then listen on a different one.
#[derive(Default)]
pub struct Loopback(Mutex<Option<TcpListener>>);

fn as_message(error: impl std::fmt::Display) -> String {
    error.to_string()
}

// Takes a port from the operating system and holds it. Answering with the number is what
// lets the caller put it in the address it is about to ask us to open.
#[tauri::command]
pub fn oauth_listen(state: State<'_, Loopback>) -> Result<u16, String> {
    // Port zero asks for any free one, which is what RFC 8252 calls for: a fixed port
    // could already be taken by something else on a teacher's machine.
    let listener = TcpListener::bind("127.0.0.1:0").map_err(as_message)?;
    let port = listener.local_addr().map_err(as_message)?.port();
    listener.set_nonblocking(true).map_err(as_message)?;
    let mut held = state.0.lock().map_err(as_message)?;
    // Anything already there was a sign-in that was started and never finished. Dropping
    // it closes that port, which is the right end for it.
    *held = Some(listener);
    Ok(port)
}

// Opens the address in the teacher's own browser and waits for Google to call back.
//
// Answers with the query string Google was called with, unparsed. What is in it -- a
// code, an error, a state to check -- is the caller's business, because the caller is the
// one that built the request and knows what it asked for.
#[tauri::command]
pub async fn oauth_await(state: State<'_, Loopback>, address: String) -> Result<String, String> {
    let listener = {
        let mut held = state.0.lock().map_err(as_message)?;
        held.take().ok_or("no sign-in was started")?
    };

    // The teacher's real browser, not this window. This is the whole point of the flow.
    open::that_detached(&address).map_err(as_message)?;

    let deadline = Instant::now() + GIVE_UP_AFTER;
    loop {
        match listener.accept() {
            Ok((mut stream, _)) => {
                // Only the first line matters, and it is short: the method, the path with
                // Google's answer in its query, and the version. Read a bounded amount so
                // a connection that sends nothing useful cannot hold this open.
                let mut buffer = [0u8; 4096];
                // A read that fails is this one connection failing, not the sign-in. Go
                // back and wait for the next.
                let read = match stream.read(&mut buffer) {
                    Ok(read) => read,
                    Err(_) => continue,
                };
                let request = String::from_utf8_lossy(&buffer[..read]).to_string();

                // Answered before anything is returned, so the tab says something useful
                // rather than failing to load while the app carries on without it.
                let response = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    DONE_PAGE.len(),
                    DONE_PAGE
                );
                let _ = stream.write_all(response.as_bytes());
                let _ = stream.flush();

                // Only the one carrying Google's answer ends this, and every other
                // connection is ignored rather than treated as the answer.
                //
                // A browser does not open exactly one connection and ask exactly one
                // thing. It opens speculative ones it never sends anything down, and
                // having loaded the page it asks for /favicon.ico. Taking the first
                // connection as the answer meant that whichever of those arrived first
                // decided the sign-in, so a flow the teacher completed perfectly well
                // reported that the browser had come back with nothing in it.
                if let Some(query) = query_of(&request) {
                    return Ok(query);
                }
                if Instant::now() >= deadline {
                    return Err("signing in took too long".to_string());
                }
            }
            Err(ref error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                if Instant::now() >= deadline {
                    return Err("signing in took too long".to_string());
                }
                std::thread::sleep(LOOK_EVERY);
            }
            Err(error) => return Err(as_message(error)),
        }
    }
}

// Google's answer out of a request line, or nothing when this request is not it.
//
// Only a query carrying a code or an error counts, because those are the two things
// Google sends and neither the browser's speculative connections nor its request for a
// favicon has either. Anything else is a request that happened to arrive at this port
// while it was open, and treating one as the answer is what made a completed sign-in
// report that nothing came back.
//
// A separate function so the parsing is testable without a socket, which is the only part
// of this file that can be tested at all.
fn query_of(request: &str) -> Option<String> {
    let line = request.lines().next()?;
    let target = line.split_whitespace().nth(1)?;
    let (_, query) = target.split_once('?')?;
    let pairs = pairs_of(query);
    if !pairs.contains_key("code") && !pairs.contains_key("error") {
        return None;
    }
    Some(query.to_string())
}

// Percent decoding is left to the caller, which in this app is JavaScript, where
// decodeURIComponent already exists and is correct.
fn pairs_of(query: &str) -> HashMap<String, String> {
    query
        .split('&')
        .filter_map(|pair| pair.split_once('='))
        .map(|(key, value)| (key.to_string(), value.to_string()))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_query_google_called_back_with() {
        let request = "GET /?code=4/abc&state=xyz HTTP/1.1\r\nHost: 127.0.0.1:1234\r\n\r\n";
        assert_eq!(query_of(request).as_deref(), Some("code=4/abc&state=xyz"));
    }

    #[test]
    fn answers_with_nothing_when_there_is_no_query() {
        let request = "GET / HTTP/1.1\r\nHost: 127.0.0.1:1234\r\n\r\n";
        assert_eq!(query_of(request), None);
    }

    #[test]
    fn reads_an_error_google_sent_back() {
        let request = "GET /?error=access_denied&state=xyz HTTP/1.1\r\n\r\n";
        assert_eq!(
            query_of(request).as_deref(),
            Some("error=access_denied&state=xyz")
        );
    }

    #[test]
    fn ignores_the_browser_asking_for_a_favicon() {
        // A browser does not open one connection and ask one thing. Taking whatever
        // arrived first as Google's answer is what made a completed sign-in report that
        // the browser had come back with nothing in it.
        let request = "GET /favicon.ico HTTP/1.1\r\nHost: 127.0.0.1:1234\r\n\r\n";
        assert_eq!(query_of(request), None);
    }

    #[test]
    fn ignores_a_connection_that_sent_nothing() {
        assert_eq!(query_of(""), None);
    }

    #[test]
    fn separates_the_pairs() {
        let found = pairs_of("code=4/abc&state=xyz");
        assert_eq!(found.get("code").map(String::as_str), Some("4/abc"));
        assert_eq!(found.get("state").map(String::as_str), Some("xyz"));
    }
}
