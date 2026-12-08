# Developing Greatbook

A gradebook for teachers of any grade, from kindergarten through twelfth.
It runs as a desktop app on Windows and macOS and as an installable web app on a Chromebook, works offline, and keeps every score in a file you own.

What it does: a spreadsheet-like grid of students by assignments with keyboard entry; standards and subjects as filters and colors; a report card for each student and grading period with a course grade, standard levels, a grade you assign, and comments; trends charts for one student or the whole class; backups to a file you can keep anywhere, taken by the app itself once you say where.

## Installing it

One application, built two ways.
Windows and macOS get a real installer you double-click.
A Chromebook cannot run a desktop program at all, so there it stays an installable web app: open the address, choose Install, and it gets its own window and an icon in the launcher.

| System     | How to install                                                                                                                                                      |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows    | Run the `.exe` from the [releases page](https://www.github.com/doublespacedapp/greatbook/releases/latest). It installs for you alone, so it needs no administrator. |
| macOS      | Open the `.dmg` and drag Greatbook to Applications.                                                                                                                 |
| Chromebook | Open the address in Chrome and click Install in the app's top bar.                                                                                                  |

Neither installer is signed yet, so both systems will warn you the first time.

On Windows, SmartScreen shows "Windows protected your PC". Choose More info, then Run anyway.
On macOS the first launch is blocked because the developer cannot be verified.
Open System Settings, then Privacy and Security, scroll to the message about Greatbook, and choose Open Anyway; then launch it again.
The right-click-then-Open trick that used to work was removed in recent macOS versions.

### Where the installers come from

They are built by the `Release` workflow here, on a Windows runner and a macOS runner, because a `.dmg` cannot be built on Windows.
The macOS installer is universal and runs on Intel Macs as well as Apple Silicon.

Pushing a `v*` tag builds both installers along with `greatbook-web.zip`, the browser build, and publishes all three as a release in this repository.

Two repositories, and the split is worth knowing.
This one, [doublespacedapp/greatbook](https://www.github.com/doublespacedapp/greatbook), holds the source, the releases teachers download, and the issue tracker, and is what the updater endpoint in `tauri.conf.json` names.
[doublespacedapp/website](https://www.github.com/doublespacedapp/website) holds the documentation teachers read and publishes the site at https://doublespaced.app, with Greatbook's pages under `/greatbook/` and that same web build served at `/greatbook/app/`.

So the end of a release does two different things to two different places: it creates the release here, then asks the site to rebuild, which is what makes the download page name the version that was just built.
Sending either to the other fails quietly rather than loudly, which is why the workflow says at each step which one it means.

Running the workflow by hand builds everything and publishes nothing, which is how to find out whether a build still works without cutting a tag.

If you are running from this source instead, `pnpm app` builds the web app and opens it at the address it installs from, and `scripts\build-desktop.cmd build` builds the Windows app locally.
The local desktop build needs "Desktop development with C++" from the Visual Studio Installer, which is what brings the linker and the Windows SDK.

### Keeping it up to date

The app looks for a new version now and then and offers it in one line under the top bar.
On a Chromebook, taking it reloads the page into the build the service worker already fetched.
On Windows and macOS it downloads the new version, installs it, and offers a restart.
Nothing happens without the teacher pressing the button, and Settings has a switch to stop the app looking at all, next to the version it is running.

Being unsigned does not prevent this, which is the part that surprises people.
Every updater artifact is signed with the project's own minisign key, and the matching public key is compiled into every copy of the app, so an installed copy will only run an update this project signed.
That is a different question from whether SmartScreen or Gatekeeper warns a human who double-clicks a downloaded file, and it has a different answer.
On Windows the update is in fact quieter than the first install: the app installs per user, so nothing asks for an administrator, and the file is fetched by the app rather than by a browser, so it carries no mark of the web for SmartScreen to react to.

The private key is the one thing in this project that cannot be replaced.
There is no key rotation: if it is lost, every installed copy rejects every future update silently and for good, and the only way back is hand-installing a new build on every machine.
It lives in a password manager and in neither repository, and CI reads it from the `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` secrets.
A local `pnpm desktop:build` needs both exported, because a build configured to produce updater artifacts fails rather than quietly producing unsigned ones.

A release candidate is a tag with a hyphen in it, such as `v0.1.1-rc.1`.
GitHub leaves prereleases out of `/releases/latest`, which is the URL both the updater and the download page read, so an rc can be published and taken by a test build without any installed copy or any teacher on the site seeing it.

## Where your work is kept

Your gradebook is on this computer, and it stays there.
On Windows and Mac it also goes into a file of your own from the moment you first open the app, with nothing for you to set up.
Settings shows you where that file is and will move it wherever you like, your Documents folder included.

You can keep a copy in your own Google Drive as well, which is the premium part of the app.
Nothing is uploaded unless you turn that on, and when it is on the copy goes to your Google Drive and nowhere else: we never receive it.
Buying the premium version gives you a key, which the app checks with the shop when you paste it in and once two weeks after that, and ties to your Google account so it stays yours.
Neither of those carries any part of your gradebook.
Renewing access to your Google Drive goes through a small service of ours (`token-service/`) that holds the Google sign-in secret and asks the shop whether your key is still good; it sees your key and, if the key is tied to an account, Google's id for that account, and it keeps nothing.
If you are offline the premium version keeps working for two weeks and then tells you it needs to check: connecting puts it back, and you never buy anything twice.
Turn it on and you can pick your gradebook up on another computer; turn it off and nothing leaves this one.

There is one gradebook, not several.
The copies are the same gradebook, so the app keeps them level with each other and never asks you which one to use.
The only time it asks anything is when the same gradebook was changed in two places at once, because choosing for you there would mean quietly throwing away an afternoon.

Setup, then Where your gradebook is kept, lists the places a copy is kept, says exactly where each one is, and lets you move them.

There is no save button.
Every edit is recorded on this computer as you type, and written into your file a moment later.
That order is deliberate: if the file is open in another program, on a drive that is unplugged, or on a disk that is full, your work is already safe here and the file catches up when it can.
The app tells you when that happens rather than failing quietly.

On a Chromebook the file is kept the same way, though Chrome may ask once, when you come back, whether the app may still write to it.
If you keep the file in Google Drive, turn on Available offline so you can mark work without Wi-Fi.
Firefox and Safari in a browser cannot keep a gradebook in a file at all, so there it stays in the browser on that computer, and backing up matters more.

The app also keeps copies of itself as you work: one when you open it, one an hour while it stays open, and one as you leave.
Those live on the computer rather than beside your file, so they are a genuinely separate place to fall back to.
Restore one from Setup, then Where it is kept, under Earlier copies.

A backup file is still worth having, because it is the only copy that survives losing the device.
So the app keeps one for you: say once where it should go and it is written there by itself, the first time you open the app each day and again as you leave, and never more than once an hour.
Say where in Setup, then Where it is kept, under Back up by itself, or during first run.
Keep it in your school drive or wherever you keep documents, and restore it on any computer from Setup.

The Back up button is still there, and writes to the same file. Where nothing has been settled it asks for a name instead, like `greatbook-2026-27-2026-10-16.greatbook.json`.
Firefox and Safari in a browser cannot write to a file you choose, so there a backup has to be saved by hand, and the app says so rather than pretending.

A class on its own can also be saved as a template and opened somewhere else, from Setup, then Class.
That is how you carry a course into next year or hand it to a colleague.

To try the app before entering real students, choose Try a sample class on the first screen.

## Bringing a class in from Google Classroom

If you grade in Google Classroom, you do not have to type any of it in again.

This is free, and it used to be one of the two premium parts of the app.
Getting a class in is how a teacher starts, and charging for the way most of them already hold their class made the free app worse at the one thing it has to be good at.
What is paid for is what the app does with a class afterwards, not getting it in.

In Google Classroom, open Classwork, open any assignment, then the gear on the student work page: Download all grades as CSV.
Any assignment will do; the file it gives holds the whole class.
In the gradebook, go to Setup, then Class, and choose Import from Google Classroom.
It is under Class rather than Students because the file brings the assignments and the grades with it, not just the class list.

When you are setting up a brand new gradebook you can start from the download instead of typing your class list: on the class step, choose Start from a Google Classroom download.
The names fill in, and one checkbox brings the assignments and grades along too.

You then tick which assignments you want, one or all of them, and correct what any of them is out of if the file did not say.
Before anything happens you are shown exactly what will change: which students are new, which were matched to students you already have, how many marks will be filled in, and how many marks already in the gradebook the file disagrees with, which you can keep or replace.
Nothing changes until you press Import, nothing is ever deleted, and a blank cell in the file changes nothing.

You can do this as often as you like.
The gradebook remembers which download a student and an assignment came from, so importing the same class again fills in the new marks and leaves everything else alone, even if you have renamed a student since.

Two things are not in the file Google gives you: whether a paper was late, and whether it was handed in at all.
Late and Missing stay however you set them.

## For developers

Requirements: Node.js 24 or newer and pnpm 12.
If you have neither, install pnpm from https://pnpm.io/installation and then run `pnpm env use --global lts`.

```sh
pnpm install
pnpm dev             # start the development server
pnpm test            # run unit tests once
pnpm test:watch      # run unit tests in watch mode
pnpm lint            # eslint, including layering rules
pnpm typecheck       # strict TypeScript
pnpm check           # typecheck, lint, format check, and tests
pnpm build           # production build with the PWA service worker
pnpm build:desktop   # production build without it, for the desktop shell
pnpm preview         # serve the production build locally
pnpm app             # build it and open the installable web app
pnpm desktop         # run the desktop app against the dev server
pnpm desktop:build   # build the desktop installer
```

The desktop commands need the Rust toolchain and, on Windows, the MSVC linker and the Windows SDK.
`scripts\build-desktop.cmd` loads Visual Studio's environment first, because the linker is not on the PATH until it has run.
Continuous integration builds both installers instead, on runners that already carry all of it.

Deploying the Chromebook build is copying the `dist/` directory to any static host that serves it over HTTPS; the service worker and the install prompt need HTTPS, or localhost while developing.
The build uses relative paths, so it runs from a subfolder as happily as from the root of a domain.
No student data is ever sent anywhere, so a static host only ever serves the application itself.

Where a gradebook is kept sits behind one port with three adapters: a path on disk in the desktop app, a file the teacher picked in a browser, and browser storage as the copy behind both and the fallback where files are unavailable.
Browser storage belongs to an exact address, so the copy saved at `127.0.0.1` is not the one at `localhost`.
The dev and preview servers are pinned to `127.0.0.1:5173` for that reason.

Read `docs/architecture.md` before adding code.
It describes the layering rules that lint enforces and the reasons behind the stack.
Read `docs/data-model.md` before touching anything under `src/domain`.
The screen mockups the interface follows are under `docs/ux/`; open `docs/ux/canvas/index.html` in a browser.
