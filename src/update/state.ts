// What the app knows about a newer version of itself, and the one thing it can do about
// it. Types only: everything that touches a network or a service worker lives in the two
// implementations beside this file.
//
// The browser and the desktop app find out about a new version in completely different
// ways -- a service worker fetches one in the background, a signed manifest on a release
// page describes one -- but a teacher is being told the same thing either way, so both
// arrive here as one union and are shown by one banner.

export type UpdateFailure =
  // No network, which is the ordinary case for a gradebook and not worth a word on
  // screen. A teacher on a school wifi that drops is not being told anything useful by
  // "could not check for updates".
  | 'offline'
  // Something answered, and it was not what was expected: a school proxy returning a
  // login page, a manifest that will not parse, a signature that does not verify.
  | 'blocked'
  | 'unknown'

export type UpdateState =
  // Nothing has been asked yet.
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'upToDate'; checkedAt: number }
  // A newer version exists and has not been fetched. Only the desktop app reaches this:
  // by the time a service worker says anything, it has already downloaded everything.
  | { kind: 'available'; version: string }
  | { kind: 'downloading'; version: string; percent: number }
  // Waiting to be taken. In the browser that means a worker is parked ready and the page
  // needs reloading; on the desktop it means the installer has run and the app needs
  // restarting. Both are one click, which is why they are one state.
  | { kind: 'ready'; version: string | undefined }
  | { kind: 'failed'; reason: UpdateFailure }

// The two states a teacher is shown a banner for. Narrowed here rather than carried as
// the whole union, so the banner cannot be handed a state it has no wording for -- the
// same reason use-install-offer.ts narrows InstallState.
export type UpdateOffer = Extract<
  UpdateState,
  { kind: 'available' } | { kind: 'downloading' } | { kind: 'ready' }
>

// How the two shells differ, reduced to the two things the application asks of them.
//
// `check` asks whether there is something newer, and reports what it found by moving the
// state along rather than by returning it, because on the desktop the answer arrives in
// stages and a promise can only carry the last one.
//
// `proceed` means "take it", and it is one method rather than several because it is one
// button. What it costs depends on where the state has got to: in the browser the new
// build is already on the machine by the time anything is said, so proceeding reloads the
// page and is over. On the desktop it downloads and installs, and then, asked a second
// time, restarts into what it installed. Neither resolves in the ordinary case, because
// the last thing it does is end the process it was called from.
//
// `beforeLeaving` is whatever has to be written before the screen goes, and the updater
// is what calls it, because only the updater knows which of its steps is the one that
// ends the process. On Windows that is the install -- the installer closes the app
// itself -- so a caller deciding by which button was pressed got it wrong once: it saved
// before the restart that Windows never reaches, and nothing before the install that it
// does.
export type Updater = {
  readonly check: () => Promise<void>
  readonly proceed: (beforeLeaving: () => Promise<void>) => Promise<void>
}
