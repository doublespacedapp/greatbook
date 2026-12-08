---
title: Text pass sheet 1, shared words, Settings and the frame
---

Proposed wording for `src/copy/common.ts`, `src/copy/settings.ts` and the parts of `src/copy/shell.ts` that are not about something going wrong.
Strings not listed stay as they are.
Applied on 2026-11-30.

The shell's messages about saving, windows, gates and copies are on sheet 8 with the other failures.

## One word that changes everywhere

Sentences that send a teacher to another screen say "under Setup" today.
Sheet 2 was approved with "in Setup" and "in the Benchmarks tab", so every sheet uses "in" for a tab or screen.

## Shared words

| Key                           | Before                                                          | After              | Note                                |
| ----------------------------- | --------------------------------------------------------------- | ------------------ | ----------------------------------- |
| `common.contactMethod`        | Contact Method                                                  | Contact method     | Sentence case, as every other label |
| `common.whatThisTabIsFor`     | What this tab is for                                            | About this tab     | The help button on each tab         |
| `common.pickAnyColor`         | Pick any color                                                  | Custom color       |                                     |
| `common.pick`                 | Pick                                                            | Choose             | Becomes `common.choose`             |
| `common.nothingMatches`       | Nothing matches.                                                | No matches.        |                                     |
| `common.picker.typeToAdd`     | Type to add a new one.                                          | Type to add.       |                                     |
| `common.picker.addIt`         | Add it                                                          | Add                | Becomes `common.add`                |
| `common.empty.noStudents`     | No students in this class yet                                   | No students yet    |                                     |
| `common.empty.noStudentsBody` | Add students under Setup. You can paste a whole roster at once. | Add them in Setup. |                                     |

## Settings

| Key                               | Before                                                                                                                                                       | After                                                                                              | Note |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- | ---- |
| `description`                     | Applies to all classes in this gradebook.                                                                                                                    | Applies to all classes.                                                                            |      |
| `copies.description`              | Any copy below syncs automatically.                                                                                                                          | Copies sync automatically.                                                                         |      |
| `copies.broughtTogether`          | Your work from both computers is now in this gradebook.                                                                                                      | Combined work from both computers.                                                                 |      |
| `copies.puttingItSomewhereElse`   | Putting today’s work with your other copies…                                                                                                                 | Syncing your copies…                                                                               |      |
| `copies.nameHint`                 | Your files are named after this.                                                                                                                             | Files are named after this.                                                                        |      |
| `copies.movingItYourself` (Drive) | You can move or rename this in Google Drive. Greatbook will still find it.                                                                                   | Safe to move or rename in Google Drive.                                                            |      |
| `copies.movingItYourself` (file)  | Move this file from here, not in your file browser, or Greatbook will lose track of it.                                                                      | Move this file from here, not in your file browser.                                                |      |
| `copies.cannotBeRenamed`          | This browser will not rename a file you chose.                                                                                                               | This browser cannot rename the file.                                                               |      |
| `copies.signedOut`                | Signed out. Signing in again will ask which Google account to use.                                                                                           | Signed out.                                                                                        |      |
| `copies.nowInNewFile`             | Now saved as Room 14. Your old file is untouched.                                                                                                            | Saved as Room 14. The old file is unchanged.                                                       |      |
| `copies.holding.desktopApp`       | This app keeps your file open. It is never asked for again.                                                                                                  | The app keeps access to your file.                                                                 |      |
| `copies.holding.installed`        | Greatbook is installed, so it keeps permission to your file.                                                                                                 | The installed app keeps permission to your file.                                                   |      |
| `copies.holding.browserTab`       | Greatbook is running in a browser tab, so this browser asks for permission to your file each time you open it. Installing Greatbook keeps it.                | In a browser tab, permission is asked each time. Install Greatbook to keep it.                     |      |
| `copies.status.offline`           | Waiting for the network                                                                                                                                      | Offline                                                                                            |      |
| `backups.location`                | Saved Backup Location                                                                                                                                        | Backup folder                                                                                      |      |
| `backups.thisBrowser`             | This Browser                                                                                                                                                 | This browser                                                                                       |      |
| `backups.noFolder`                | This browser has no folder to offer.                                                                                                                         | This browser cannot use a folder.                                                                  |      |
| `backups.notPromised`             | This browser has not promised to keep them.                                                                                                                  | This browser may delete them.                                                                      |      |
| `backups.refused`                 | The browser did not agree. Installing the app often helps.                                                                                                   | The browser refused. Installing the app can help.                                                  |      |
| `restore.description`             | Replaces everything here with a gradebook file you choose.                                                                                                   | Replaces this gradebook with a file you choose.                                                    |      |
| `restore.confirmBody`             | Everything here is replaced by the backup, so back this one up first if you want it.                                                                         | Replaces everything here. Back up first to keep it.                                                |      |
| `about.whatItDoes`                | Looks for a new version now and then. It asks the download page for the latest version number and nothing else: no account, no gradebook, nothing about you. | Checks the download page for the latest version number. Sends nothing about you or your gradebook. |      |
| `about.offline`                   | No connection, so there was nothing to ask.                                                                                                                  | No connection.                                                                                     |      |
| `about.blocked`                   | Could not reach the download page. This is usually a school network.                                                                                         | Could not reach the download page. School networks often block it.                                 |      |
| `about.failed`                    | Could not check just now.                                                                                                                                    | Could not check.                                                                                   |      |
| `startOver.confirmBody`           | All classes, students, assignments, and scores on this device will be removed. This cannot be undone.                                                        | Removes all classes, students, assignments, and scores on this device. This cannot be undone.      |      |

## The frame

| Key                         | Before                                                                                                                 | After                                                             | Note |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ---- |
| `install.heading`           | Keep this open like an app                                                                                             | Install Greatbook                                                 |      |
| `install.what`              | It gets its own window and icon, and stops asking for permission to your file.                                         | Its own window and icon, and no more permission prompts.          |      |
| `install.showMeHow`         | Show me how                                                                                                            | Show steps                                                        |      |
| `update.why`                | Keep Greatbook up to date so it can read and sync changes from your other devices. Your work is saved before updating. | Needed to sync with your other devices. Your work is saved first. |      |
| `update.install`            | Get it                                                                                                                 | Download                                                          |      |
| `update.downloading`        | Getting the new version                                                                                                | Downloading                                                       |      |
| `update.downloadingPercent` | Getting the new version, 40%                                                                                           | Downloading, 40%                                                  |      |

## Left alone on purpose

The buttons and nouns in `common` (Add, Edit, Save, Cancel, Delete, Remove, Clear, Erase, Undo, Redo, Search, Sort by, All dates, Custom range and the rest), the tab names, "Save and back up", "Up to date", "Saving shortly", "Sign in", "Sign out", "Allow again", "Choose a folder", "Back up now", "Restore", "Replace everything", "Erase everything", "Take a tour", "Show every step again", "Not now", "Later", "A new version is ready", "Reload to use it" and "Restart to use it" already follow the rules.
