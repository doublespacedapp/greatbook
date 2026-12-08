# Token service

A Cloudflare Worker that exchanges and refreshes Google OAuth tokens for the app, because Google asks a web client for its secret on every exchange and a secret cannot live in a page.
The worker holds the two client secrets, forwards each request to Google with the right one added, and returns Google's answer unchanged.
It keeps nothing: no storage, no sessions, no accounts, and it runs on the free tier.

## Deploying

Sign in once with `npx wrangler login`.
Put the two secrets in with `npx wrangler secret put GOOGLE_WEB_CLIENT_SECRET --config token-service/wrangler.toml` and `npx wrangler secret put GOOGLE_DESKTOP_CLIENT_SECRET --config token-service/wrangler.toml`.
Deploy with `npx wrangler deploy --config token-service/wrangler.toml`, which prints the worker's URL.
Put that URL, with no trailing slash, into `tokenServiceUrl()` in `src/premium/config.ts`, and into the `http:default` scope in `src-tauri/capabilities/default.json` in place of the placeholder there.

## Google Cloud console

On the web OAuth client, add `https://doublespaced.app/greatbook/app/` and `http://127.0.0.1:5173/` as authorized redirect URIs, and copy its client secret for the step above.
The desktop client's secret is the one the desktop app used to ship in its source.
Confirm the OAuth consent screen is in production rather than testing, because in testing Google expires refresh tokens after seven days and both builds would ask for a sign-in every week.

## Changing the allowed origins

`ALLOWED_ORIGINS` in `wrangler.toml` lists the page origins the worker answers with CORS headers.
The desktop app's requests go through Rust, but the Tauri http plugin still adds the webview's origin, so `http://tauri.localhost` (Windows) and `tauri://localhost` (macOS) must stay in the list.
A request with no `Origin` header, such as one from curl, is answered without CORS headers.

## The license check

Before handing back a refreshed token that reaches Google Drive, the worker asks the shop whether the license the app sent is still good (`license.js`).
It reads Drive from the scope Google granted, not from anything the app sent, so the account-only sign-in used to activate a key is never checked.
A first sign-in is never checked either, because a teacher signs in before they can activate a key.
A shop that cannot be reached or answers unfamiliarly lets the token through; only a key the shop withdrew or never sold is refused.

`ENFORCE_LICENSE` in `wrangler.toml` starts at `"false"`, which refuses nothing and logs what it would have refused (`npx wrangler tail --config token-service/wrangler.toml`).
Switch it to `"true"` and redeploy once the app version that sends its license has reached teachers, because older installs send none and would lose Drive.
