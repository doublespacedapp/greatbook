# Greatbook

A gradebook for K–12 teachers that keeps every score on the teacher's own computer.
It runs as a desktop app on Windows and macOS and as an installable web app on Chromebooks, and it works offline.

[Install it](https://doublespaced.app/greatbook/install.html) · [Open the web app](https://doublespaced.app/greatbook/app/) · [Read the guide](https://doublespaced.app/greatbook/guide.html)

![The Greatbook grade grid](https://doublespaced.app/greatbook/shots/grid.png)

## What it does

- A spreadsheet-fast grade grid with keyboard entry, drag selection, copy and paste, and undo.
- Standards-based grading alongside points and percentages, with standards imported from a CASE package, a CSV, or a built-in set.
- Benchmarks, behavior notes, and family contacts kept with each class.
- Trends charts for a student, a standard, or a whole class over any date range.
- Printable report cards built from the same data, and spreadsheet downloads for Excel or Google Sheets.
- A lesson-planning calendar tied to the assignments it produces.
- Optional Google Drive backup that keeps two computers in step and stops to ask, rather than guessing, when the same gradebook was changed in both places.

## How it is built

One React and TypeScript application ships in two shells: a [Tauri](https://tauri.app) app with a real installer and signed auto-updates, and a progressive web app for Chromebooks.

- Local-first storage.
  The gradebook is written to a file the teacher owns, through the File System Access API in the browser and the file system in the desktop app.
  There is no server and no account for the free app.
- A versioned, validated data model.
  Every gradebook is checked with zod on load, and older files are carried forward through numbered migrations.
- Errors as values.
  Anything that can fail returns a `Result` from neverthrow, so failures are handled where they happen rather than thrown.
- Sync without a server.
  Google Drive sync uses the OAuth code flow with PKCE, and two copies are reconciled against their common ancestor.
  A stateless Cloudflare Worker in `token-service/` holds Google's client secrets and checks premium licenses; no gradebook data passes through it.
- Tests.
  About 240 test files under Vitest and Testing Library, run in CI on pull requests, and every release is built by GitHub Actions from this repository, with updates signed.

Stack: React 19, TypeScript, Vite, zustand, Radix UI, Tailwind CSS, Tauri 2 (Rust), Cloudflare Workers.

More detail is in [docs/architecture.md](docs/architecture.md), [docs/data-model.md](docs/data-model.md), and [docs/development.md](docs/development.md).

## Privacy

Student information stays on the teacher's computer and, if they turn it on, in their own Google Drive.
The only other network requests are to check a premium license key and to look for updates.
The source is public so that anyone can confirm this: the storage code is in `src/persistence/` and the license check is in `src/premium/`.

## Downloads and support

Installers are published on the [releases page](https://github.com/doublespacedapp/greatbook/releases), built from this source by the [release workflow](.github/workflows/release.yml).
Report a problem in [issues](https://github.com/doublespacedapp/greatbook/issues), but please keep real student names and scores out of them, since issues are public; write to <support@doublespaced.app> instead.

## License

Copyright Justin Delano. All rights reserved.
The source is published to be read; see [LICENSE](LICENSE) for the terms.
