// What the app needs to know to talk to Google, and nothing secret.
//
// The client id names the app, not a teacher: every teacher who turns on Google Drive
// backup uses this same string, and a browser app has no client secret at all, which is
// why shipping it in the source is the intended arrangement rather than a shortcut. One
// OAuth client can list several authorized origins, so one id covers the dev address and
// the published one together and there is nothing to configure per build.
//
// Empty would mean Google Drive is not offered at all: no place to keep a gradebook in,
// no settings for it, and no code path that could reach the network. That is what makes
// Drive an addition to this app rather than something it depends on, and it stays
// checked rather than assumed.
// Read through a function rather than exported as a constant, so that emptying it stays
// a one-word edit here. A constant would be narrowed to the exact string it holds, and
// then every check for whether one is configured would be a comparison the compiler
// already knows the answer to.
export function googleClientId(): string {
  return '396124150628-b69gu0donpjmbrakvcq7cdcj5r17nr2b.apps.googleusercontent.com'
}

// The only scope asked for, and the reason the sign-in stays ordinary. drive.file is
// non-sensitive: it reaches only files this app created or the teacher picked, so Google
// asks for no security assessment and applies no cap on how many teachers may use it.
// Any broader Drive scope changes both of those, so this list stays at one.
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file'

// What the app asks Google for: Drive, and which account it is, in one sign-in.
//
// One grant rather than two, so a teacher signs in once. And the account is what makes the
// license check in token-service/ hold: Google's answer to this grant names the account in
// an id_token that reaches the worker straight from Google, so a key activated for one
// account cannot be used to reach Drive for another. openid and email are non-sensitive,
// like drive.file, so the sign-in stays an ordinary one.
//
// Installs from before this held a grant for drive.file alone, in the same place. Those
// keep refreshing: see token-service/license.js.
export const GOOGLE_SCOPE = `openid email ${DRIVE_SCOPE}`

// Marks the files this app made, so the same gradebook can be found again on another
// computer. Set when the file is created and kept in Drive's own metadata rather than in
// the name, because a teacher may rename their gradebook and should not lose it by doing
// so. Under drive.file nothing else is visible to look through anyway.
export const DRIVE_MARKER = { key: 'greatbook', value: 'true' } as const

// Which gradebook a file in Drive holds, kept beside the marker above.
//
// The marker says a file is one of ours; this says which one, and that distinction is
// what stops a second file being made for a gradebook that already has one. Drive is
// perfectly willing to hold any number of files with the same name, and the app's own
// names are built from the school year, so without this every gradebook a teacher keeps
// in one year is called the same thing and nothing tells them apart.
//
// In Drive's metadata rather than in the name for the same reason as the marker: a
// teacher may rename their gradebook to whatever they like, and none of this may depend
// on what they chose.
export const DRIVE_GRADEBOOK_ID_KEY = 'greatbookId'

export function driveConfigured(): boolean {
  return googleClientId() !== ''
}

// Where the app trades a sign-in code for tokens and refreshes them: the worker in
// token-service/, which holds the client secrets Google asks for on every exchange.
//
// Public, like the client ids. It names a server, not a teacher, and the worker answers
// only the two origins it is configured with and only for the two clients it knows.
// Without a trailing slash: the path is added where it is called.
//
// Empty until the worker has been deployed, which is a step only the owner can take: see
// token-service/readme.md. Empty means Google Drive is not offered in a browser, because
// a browser cannot hold a refresh token without it. Filled in by hand after deploying.
export function tokenServiceUrl(): string {
  return 'https://greatbook-token-service.playniteachievements-workshop-worker.workers.dev'
}

// Whether a browser can be offered Drive at all, which needs both the client id and
// somewhere to exchange the code it comes back with.
export function browserDriveConfigured(): boolean {
  return driveConfigured() && tokenServiceUrl() !== ''
}

// The client id for the Windows and macOS app, which has to be a different one.
//
// Google issues OAuth clients by type, and the type decides which redirect addresses are
// allowed. The web client above may only send a teacher back to a web address. An
// installed application is sent back to a port on its own machine -- http://127.0.0.1 --
// and only a client of type "Desktop app" is permitted to name one. So this is a second
// client in the same Google Cloud project rather than the same string twice.
//
// Public for the same reason the other one is, and more definitely: Google says outright
// that an installed application cannot keep a secret, which is why the desktop flow is
// protected by PKCE instead. The secret Google issues alongside it lives in the token
// service, with the web client's, rather than in this source: see token-service/.
//
// Empty means Google Drive is not offered in the desktop app, exactly as an empty web
// client id means it is not offered in a browser. That is what lets this ship before the
// client exists.
export function desktopGoogleClientId(): string {
  return '396124150628-q4mb1or0s73p5511nhktdhrm0tlt1mjn.apps.googleusercontent.com'
}

export function desktopDriveConfigured(): boolean {
  return desktopGoogleClientId() !== ''
}

// The shop that sells the premium version and answers for the keys it sold.
//
// It names the shop, not a buyer, so it is public for the same reason both client ids
// above are. The shop requires it on every question precisely so that a key from
// somebody else's shop cannot be redeemed here.
//
// Read from the build so that a build can be pointed at the shop's sandbox without a
// second code path: that is how a key is walked end to end, with a test card and no
// money, before any teacher is asked for one.
//
// Empty is the shipped default and means there is nothing to buy: no offer in Settings,
// no field to paste a key into, and no code path that could reach the shop. That is what
// lets all of this ship before the shop exists, exactly as an empty Google client id
// lets Drive ship unoffered.
export function licenseShopId(): string {
  return import.meta.env.VITE_LICENSE_SHOP_ID ?? ''
}

export function licenseShopConfigured(): boolean {
  return licenseShopId() !== ''
}

// Where the shop's questions are asked. The live shop unless a build says otherwise,
// which is what makes the sandbox reachable without shipping a switch a teacher could
// find.
//
// Only the two customer-portal endpoints are used, and neither takes any credential:
// they are documented as safe to call from a public client, which is the whole reason
// this app can sell anything without a server of its own.
export function licenseApiBase(): string {
  return import.meta.env.VITE_LICENSE_API_BASE ?? 'https://api.polar.sh'
}

// Where "Get the premium version" goes: the shop's own hosted checkout, which is not code
// of ours and never sees this app.
//
// Empty means the offer is not drawn, the same as an empty shop id. A teacher is never
// shown a button that goes nowhere.
export function licenseBuyUrl(): string {
  return import.meta.env.VITE_LICENSE_BUY_URL ?? ''
}
