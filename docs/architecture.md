---
title: Architecture
---

# Architecture

This document records the stack, the layering rules, and the performance budget for the gradebook.
It is written for a developer joining the project, not for teachers.

## Who this is for

The audience is non-technical teachers on school-managed Mac, Windows, and Chromebook devices.
Chromebook runs no desktop binaries, so one web application is built for two shells: a Tauri app that installs from a real installer on Windows and macOS, and an installable offline web app everywhere.
The web shell is the primary one, and it requires Chrome or Edge.
Only those browsers will hand a web page a file to write to, and a gradebook that is only in browser storage is not being kept: it is one cleared cache from gone, while the top bar goes on saying "Saved" about it.
So a browser without that dialog is turned away on the way in rather than being allowed to run with a warning, which is what `fileStorageAvailable` decides in `Root` before anything is drawn.
The cost of that is named plainly: a teacher whose default browser is Safari or Firefox has to open the same link in Chrome or Edge, and nothing about the app works for them until they do.
There is no server of ours, and no account is needed to use the free app.
The gradebook is held on the device, and copies of it are kept in the places the teacher asked for: a file they own, and their own Google Drive, which is the one premium part of the app and the only thing that uploads anything anywhere.

Two things reach somebody else's server, and only for a teacher who has bought the premium version.
The shop is asked whether a key is genuine when it is redeemed, and once two weeks afterwards; Google is asked which account is signed in, once, so the key can be tied to it.
Neither carries any part of a gradebook, and neither is a server of ours: the shop is the merchant of record, the endpoints used are the ones it documents as safe to call from a public client with no credential, and the app has nothing of its own to run or keep alive.
What a key buys is checked there and then remembered on the device, which is why a lost connection costs a teacher nothing for two weeks and why a refund takes effect the next time they are online.
See `src/premium/reconfirm.ts` for the argument about which answers may take a license away and which may not.
Copies are the same gradebook rather than alternatives to it, so the app levels them with each other and asks nothing; the single exception is the same gradebook having been changed in two places at once, which stops and asks because choosing by timestamp would silently discard work.

## Where anything durable goes

One rule, and it governs the gradebook and its earlier copies alike. They are different things kept for different reasons, and the reason to write it down once is that they drifted apart before: the gradebook ended up with a sensible order of preference while its history ended up in the least durable place available.

1. **A folder or file on disk**, always. The Windows and macOS app can answer for itself and does, with nothing asked and no setting up — the gradebook and its earlier copies both go to the app's own folder, and Settings shows the whole path and offers to move either. A browser will not write to disk until a person has clicked through a picker, so there it is asked for once, before any marking, on the one screen in the app that stops a teacher.

2. **Google Drive as well**, never instead, and on its own path. It is the premium part of the app, it is a copy beside the others rather than one of them, and it is the only thing that uploads anything anywhere.

There used to be a tier between those two: this browser's own storage, when disk could not be had, with the app saying so plainly rather than implying a safety it did not have.
It is gone, and its removal is the point rather than a simplification. Saying so plainly was still a gradebook with one copy, in the one part of the app where being wrong costs a teacher their year rather than an afternoon, and the teachers it applied to were exactly the ones least likely to act on a warning.
Browser storage is still always the working copy, because autosave needs somewhere that cannot be offline and cannot fail — what changed is that it is no longer anywhere a gradebook durably lives.

Two ways a teacher can end up there anyway, both of which the app now says out loud rather than passing over.
A browser can withdraw permission to a file between one opening and the next, which `destinations.start` used to skip in silence; it is recorded as `needsPermission` and offered back with one click.
And a teacher can turn every place off in Settings.
`safetyOf` in `store/safety.ts` is the single answer to which of those is true, assembled from the three parts of the app that each hold a piece of it, and `Banners` shows at most one line about it.

The app's own folder rather than Documents, which was the first answer and the wrong one.
macOS protects Documents, Desktop and Downloads: the first write there makes the system ask the person whether to allow it, and an application signed with no certificate Apple issued has no durable identity for that answer to be remembered against.
The copy on this computer is written on every change, so a default inside Documents meant a teacher being asked for permission again and again while they typed.
Choosing Documents from Settings is unaffected, because a file picked in the system's own dialog carries its own consent; `src-tauri/Info.plist` supplies the wording in case macOS ever does ask.

Two clarifications that keep the rule honest rather than tidy.

Browser storage is _always_ the working copy, even where disk is available, because autosave needs somewhere that cannot be offline and cannot fail, and a copy in Drive cannot be read at all without a local one. What the order above decides is where the _durable_ copy lives, not where the app works from.

Google Drive is reached through one sign-in flow on both platforms, the authorization code flow with PKCE, in `persistence/google-auth.ts`.
The teacher is taken to Google's own sign-in page, Google sends a code back, and the code is traded for an access token and a refresh token; the refresh token is what makes every launch after the first silent, from a timer as well as at startup.
Google asks a client for its secret on every exchange and every refresh, and neither a page nor an installer can keep one, so the exchange goes through a stateless Cloudflare Worker in `token-service/` that holds the two secrets and forwards to Google; the app sends only its client id, and its address is `tokenServiceUrl()` in `premium/config.ts`.
What differs by platform is handed in.
A browser leaves the page for Google's and comes back to it with the code in the address, so the sign-in finishes on the next load in `finishBrowserSignIn`, which `ui/app.tsx` runs before the destinations start; the refresh token lives in `localStorage`.
The desktop app cannot sign in inside its own window — Google detects WKWebView on macOS and WebView2 on Windows and refuses — so in `persistence/desktop-google-auth.ts` it takes a port on the machine over the loopback listener in `src-tauri/src/oauth.rs`, hands the teacher to their real browser, and reads the code off that port; the refresh token lives in the app's own folder, and requests go through Rust rather than the webview.
That needs a second OAuth client of type Desktop app, because only that type may name an `http://127.0.0.1` redirect; both client ids are in `premium/config.ts` and both are public by design.
Above the `FileSupport` seam none of this is visible; keeping a copy in Drive is the same code on both platforms.

Google Drive keeps its own revisions of any file this app created. So the copy there already has a history that Google makes and stores, and the app does not keep a second one beside it: earlier copies are a local idea, and Drive's own history is pointed at rather than reproduced.

Earlier copies are one mechanism, not two. Backups and snapshots grew separately and ended up arranged the wrong way round, with an hourly history in the browser's own storage and a single overwritten file on real disk — the detailed history in the fragile place and one lonely copy in the durable one. They are now one idea with one naming scheme, one writer and one retention rule, asked for by four things: opening, the hour going by, closing, and the teacher clicking. Every copy is a dated file, which is what lets a second one the same afternoon stand beside the first rather than replace it.
The interface calls them backups, which is the word teachers already have for it; the code calls them earlier copies, because a backup was one of the two things this replaced and reusing that name for the merged idea would read as the older one.

The time a copy was taken is read back out of its file name, so it is local and carries no offset. Anything comparing a moment against one of those has to hold the same kind of thing: comparing a naive local string against an instant in UTC is wrong by whatever the offset happens to be, which is nothing on a machine set to UTC and an hour or more on a teacher's. `localMinuteOf` in `persistence/file.ts` is the one conversion.

Several product requirements follow from the audience and are treated as architectural constraints rather than polish.
Installation is opening a link in Chrome or Edge and choosing Install, which needs no download and no administrator.
The installer for Windows and macOS is kept for anyone who wants it but is not the way in: unsigned, it presents a teacher with a warning that the app may be malware, and many school-managed machines will not run it at all.
Installing is never required — the app works in a tab — so the offer waits until there is marking in the gradebook, by which time the browser is likelier to open its own install dialog and the whole thing is one click.
Where it will not, `ui/install` shows the teacher where to click instead, because one sentence naming a menu path is the thing a teacher reads twice and still cannot find.
There is no save button; every edit autosaves.
Every destructive action is undoable, and confirmation dialogs are replaced by an undo toast.
The user interface uses teacher vocabulary only: class, quarter, missing, excused, late, standard, subject, category.
Words such as section, entity, schema, and sync never appear in the interface.

## Stack

TypeScript in strict mode with Vite and React.
Tailwind CSS with shadcn/ui components for accessible primitives that we own and can theme.
Zod schemas are the single source of truth for domain types; every boundary (file import, browser storage read) validates through them.
Sum types are discriminated unions and every `switch` over one is exhaustive, which lint enforces.
Fallible operations return `Result` values from neverthrow rather than throwing, so failure is visible in the type signature.
Zustand with Immer holds one normalized gradebook document in memory; every mutation is a named action so undo, redo, and autosave attach uniformly.
Whole documents are written at once and queried in memory: to the teacher's own file through the desktop shell or the browser's file access, and to IndexedDB through idb-keyval for the copy on the device.
TanStack Virtual virtualizes the grid rows; the grid itself is a small hand-written component rather than a table library, because a spreadsheet with one editable cell and sticky header and name columns needs less than a table library offers.
The trends charts are hand-drawn SVG (a line chart with a snapping crosshair and a histogram) following the data visualization guidance: hairline gridlines, two pixel lines, direct labels, a table view of the same numbers.
vite-plugin-pwa produces the installable offline shell for the browser; Tauri 2 produces the Windows and macOS installers from the same build, with the service worker left out because its files are already local.
Vitest and Testing Library cover the domain layer, the store, and components.

Effect-ts was considered for effect tracking and rejected as too abstract for this stage.
neverthrow gives visible effects without a runtime.

## Layers

Source is divided into four layers under `src/`, and ESLint fails the build when a layer imports something it must not.

The domain layer (`src/domain`) holds schemas, derived computations, defaults, and fixtures.
It imports nothing from the other layers and nothing from React or Zustand.
Every function takes plain data and returns plain data, so it is tested exhaustively without a browser.

The store layer (`src/store`) holds the Zustand store, the undo history, and memoized selectors.
It imports the domain layer and the persistence layer.
It never imports the user interface.

The persistence layer (`src/persistence`) holds the repository port and its adapters: a file on disk in the desktop app, a file the teacher picked in a browser, IndexedDB for the copy on the device, and file export and import.
It imports the domain layer for schemas and migrations.
It never imports the store or the user interface, and only the store calls it.

The user interface layer (`src/ui`) holds views and components.
It imports store selectors and actions and domain types.
It never imports persistence directly.

UI preferences such as grid color mode, the last open class, and filter state are persisted separately from the domain document so interface changes never bump the domain schema version.

## Performance budget

The working set is small: six classes of thirty students with two hundred assignments each is about thirty six thousand score cells.
Everything lives in memory.
A keystroke in the grid must reflect within one frame.
Opening a report card or the trends view must take under one hundred milliseconds.
Filter changes must take under fifty milliseconds.
The grid renders only visible cells through virtualization, and derived values are memoized selectors recomputed only for what changed.
Autosave is debounced and runs off the interaction path.
It writes the copy on the device first and the teacher's file second, so a file that is locked, unplugged, or full leaves the gradebook a moment behind rather than lost.

## Where things are

`src/domain` holds the Zod schemas (`schema/`), pure computations (`compute/`), standards import (`frameworks/`), defaults, fixtures, and read-only lookups (`query.ts`).
`src/persistence` holds the repository port, the file, IndexedDB and in-memory adapters, backup file serialization, Google Drive (`google-auth.ts`, `drive-api.ts`, `drive-file.ts`, `drive-mark.ts`), the folder earlier copies go into (`backup-folder.ts`, `earlier-copies.ts`), what a place and this computer last agreed on (`base-document.ts`), and migrations.
`src/store` holds the gradebook store (`gradebook-store.ts`), every mutation (`actions.ts`), undo history, autosave, memoized selectors, preferences, which places a copy is kept in (`destinations.ts`) and what writes them (`copies.ts`), Google Drive as one of those places (`drive-support.ts`, sealed behind `places.ts`), and the gradebook as it was earlier (`earlier-copies.ts`); `create-stores.ts` is the one place the interface obtains stores.
`src/premium` holds what a teacher has bought: the public Google and shop configuration (`config.ts`), what a license is and every way one can fail (`license.ts`), the only file that talks to the shop (`authority.ts`), which Google account a key is tied to (`identity.ts`), how tightly it is tied (`binding.ts`), the store that remembers it (`mode.ts`), and when to ask the shop again (`reconfirm.ts`).
`src/ui` holds the app root, the shell and top bar, first run, the grid, report cards, trends, setup panels, vendored shadcn components under `components/ui`, and small helpers under `lib`.
`docs/ux/canvas` holds the generated screen mockups the interface follows.

## Extension points

Persistence sits behind a port interface, which is what the Tauri shell is: an adapter over a path on disk.
A gradebook kept somewhere else again would be another adapter, and the store is handed a repository whose backing can be swapped while it runs.
Standards import goes through a neutral intermediate type with parsers for CASE JSON and CSV, and standards record their source so re-import is idempotent.
Score values are stored per assignment score type so per-standard sub-scores can be added later without changing the score status union.
Attendance and behavior logs, if added, become new top-level arrays on the gradebook document with their own migrations.
A new kind of teacher-defined column is a case added to the two unions in `src/domain/schema/lists.ts` — what a list takes and what an answer holds — after which the exhaustive switches name every site that has to answer for it: the cell, the editor, the summary text, and the rule pairing an answer with its column.
Nothing is stored per kind beyond that, so a kind costs two cases and a word, with one exception: a kind that points at another row, as naming a student does, is a reference edge in `references.ts` rather than a case, and so is the one shape of addition that cannot be bolted on without a migration.
