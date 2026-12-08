use tauri::{Runtime, Webview};

// The two things the window can ask the desktop shell to do that a browser does for
// itself, and which this webview does not.
//
// Both are here rather than in lib.rs because they are the same kind of thing -- a
// browser's own behaviour, missing from the window the app runs in -- and neither has
// anything to do with signing in to Google, which is what the other module is about.

// Hands an address to the teacher's own browser.
//
// A browser opens target="_blank" itself; this window has no handler for a new one, so a
// link in the app simply did nothing -- which is what "Get the premium version" did for
// the whole of 0.9.0. The `open` crate is the same one oauth.rs hands Google's sign-in
// address to, for the same reason: the browser is where a checkout belongs, with the
// teacher's password manager and their card details, and not in here.
//
// The scheme is checked because this is reachable from the window, which is the thing
// that changed when this command was added: `open` on a path or a document would ask the
// operating system to launch whatever is registered for it. Only the two schemes a link
// in this app can be are allowed through, and everything else is refused unopened.
#[tauri::command]
pub fn open_in_browser(url: String) -> Result<(), String> {
    let scheme = url
        .split(':')
        .next()
        .unwrap_or_default()
        .to_ascii_lowercase();
    if scheme != "http" && scheme != "https" {
        return Err("only a web address can be opened".to_string());
    }
    open::that_detached(&url).map_err(|error| error.to_string())
}

// Prints what is on screen, where the window cannot do it itself.
//
// WebKit does not implement window.print() in a WKWebView, so the print button on a
// report card did nothing at all on a Mac. Tauri's own print runs the platform's print
// panel against the webview, which prints the live document -- so the @media print block
// in index.css is what comes out, exactly as in a browser.
//
// Answers with whether it printed rather than doing nothing quietly. Tauri documents this
// as macOS-only and says window.print() works elsewhere, and it does: on Windows the
// window's own printing is not broken and must not be swapped for an API Tauri does not
// claim for it. False is the shell saying so, and the caller falls back.
//
// Two whole definitions rather than one with the platform branch inside it, because the
// two really are different functions -- one prints and one declines to -- and because a
// cfg block in the middle of a body has to be read twice to see what the function returns
// on each platform. Written this way it can be read once.
#[cfg(target_os = "macos")]
#[tauri::command]
pub fn print_document<R: Runtime>(webview: Webview<R>) -> Result<bool, String> {
    webview.print().map_err(|error| error.to_string())?;
    Ok(true)
}

#[cfg(not(target_os = "macos"))]
#[tauri::command]
pub fn print_document<R: Runtime>(_webview: Webview<R>) -> Result<bool, String> {
    Ok(false)
}
