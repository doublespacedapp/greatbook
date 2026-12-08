mod oauth;
mod shell;

// The desktop shell. It holds no gradebook logic of its own: the whole application is
// the same web build the browser runs, and the only reason this exists is to give it
// a real window, an ordinary file on disk to write to, a way to sign in to Google that
// Google will accept -- see oauth.rs for why that last one cannot be done in the window
// itself -- and the two things a browser does that this window does not, which are
// opening a link and printing a page. See shell.rs.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        // Requests made from Rust rather than from the window. A page served from the
        // app's own protocol is a foreign origin to Google, so a request for a token
        // made in the window is subject to whatever Google's servers say about sharing
        // across origins. Going through here is not.
        .plugin(tauri_plugin_http::init())
        // Updating the app in place. The public half of the signing key is compiled in
        // from tauri.conf.json, so a copy of the app will only install something this
        // project signed, whatever it managed to download.
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(oauth::Loopback::default())
        .invoke_handler(tauri::generate_handler![
            oauth::oauth_listen,
            oauth::oauth_await,
            shell::open_in_browser,
            shell::print_document
        ])
        .run(tauri::generate_context!())
        .expect("the gradebook window could not be opened");
}
