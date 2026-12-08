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

Before handing back access to Google Drive, the worker asks the shop whether the license the app sent is still good (`license.js`).
What it checks depends on what Google granted, read from Google's own answer rather than from anything the app sent:

| Google granted                                       | Sign-in (code exchange)                                                                                | Refresh                                          |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------ |
| `openid email drive.file`, the app's one sign-in     | Handed back; the access token only with a license the shop grants for the account in Google's id_token | Needs a license the shop grants for that account |
| `drive.file` alone, from installs before this change | Refused, so no new grant of this kind is handed out                                                    | Allowed with no license; checked if one is sent  |
| Anything else, such as `openid email` alone          | Untouched                                                                                              | Untouched                                        |

The account is sent to the shop as the activation's condition, and the shop refuses an activation made for a different account.
Activations made before keys were tied to accounts have no condition, and the shop does not compare them.
A shop that cannot be reached or answers unfamiliarly lets the request through; only a key the shop withdrew, never sold, or activated for another account is refused.

`ENFORCE_LICENSE` in `wrangler.toml` starts at `"false"`, which refuses nothing and logs what it would have done (`npx wrangler tail --config token-service/wrangler.toml`).
Switching it to `"true"` does not cut off installs from before the one sign-in, which keep refreshing what they hold; it only stops them signing in to Drive from scratch, which they can do again once they update.

## Its address

The worker answers at `https://tokens.doublespaced.app` (a Workers custom domain, set in `wrangler.toml`) and still at its `workers.dev` address, which installs from before the move call.
Keep `workers_dev = true` while any of those are in use.
