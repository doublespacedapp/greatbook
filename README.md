# Greatbook

A gradebook for teachers of any grade, from kindergarten through twelfth.
It runs as a desktop app on Windows and macOS and as an installable web app on a Chromebook, works offline, and keeps every score in a file you own.

**[Install it](https://doublespaced.app/greatbook/install.html)** or **[open the web app](https://doublespaced.app/greatbook/app/)**.

## This repository

This is Greatbook's source, its downloads, and the place to report a problem.
The documentation and the site are in [doublespacedapp/website](https://github.com/doublespacedapp/website).

If you are checking that a download is genuine, this is the right place.
Every installer teachers are meant to run is built from this source by this repository's own [Release workflow](.github/workflows/release.yml) and published on the [releases page](https://github.com/doublespacedapp/greatbook/releases) here, and nowhere else.

| Where                                                             | What                                                                    |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------- |
| [Releases](https://github.com/doublespacedapp/greatbook/releases) | The Windows and macOS installers, and the browser build the site serves |
| [Issues](https://github.com/doublespacedapp/greatbook/issues)     | Problems, questions, and requests                                       |
| [The site](https://doublespaced.app/greatbook/)                   | Downloads, documentation, and the web app                               |

Please do not put real student names or scores in an issue.
Issues are public.
Anything that involves them belongs in email instead: <support@doublespaced.app>.

## Source-available, not open source

The source is published so that anyone can check what Greatbook does with the information teachers put into it.
You are welcome to read it, review it, and publish what you find.
It is not open source: the [license](LICENSE) does not permit using, building, modifying, or redistributing it.

The parts most worth reading if you are checking on privacy:

- Your gradebook stays on your computer, and in a file you choose: `src/persistence/`.
- The only network requests the app makes are to Google, to sign in and reach your Google Drive if you turn that on (`src/persistence/`) or to say which account a premium key is tied to (`src/premium/identity.ts`); to the shop that checks a premium key (`src/premium/authority.ts`); and to look for updates (`src/update/`).
- Renewing access to Google Drive goes through a small service in `token-service/`, which holds Google's sign-in secret, checks a premium key with the shop, and keeps nothing.
  No part of a gradebook passes through it.

To report a security or privacy problem, write to <support@doublespaced.app>.

## A note on the installers

Neither installer is signed, so Windows and macOS both warn you the first time.
[Installing Greatbook](https://doublespaced.app/greatbook/install.html) explains how to get past that, on both systems.

Updating is a separate matter with a separate answer: every update is signed with this project's own key, and an installed copy will only run an update signed by it.

## Documentation

Everything a teacher needs is on the site rather than here.

- [Installing Greatbook](https://doublespaced.app/greatbook/install.html)
- [Using Greatbook](https://doublespaced.app/greatbook/guide.html)
- [Where your work is kept](https://doublespaced.app/greatbook/data.html)
- [Google Drive backup](https://doublespaced.app/greatbook/drive.html)
- [When something goes wrong](https://doublespaced.app/greatbook/help.html)

How the code is organized is in [docs/architecture.md](docs/architecture.md), and how it is built and released is in [docs/development.md](docs/development.md).

Greatbook is made by [Doublespaced](https://doublespaced.app).
