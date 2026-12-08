// The Settings screen: where copies of the gradebook are kept, the backups behind them,
// restoring from a file, and starting over.
//
// The sentences about what can go wrong with a copy are not here. They are in ./storage
// with the rest of the story about where a gradebook lives, and this screen renders them
// as they arrive. What is here is only what this screen says on its own: the names of the
// sections, the switches, and the buttons.

// The places a copy can be kept, written out rather than imported: copy depends on
// nothing, and this union is small enough that repeating it is cheaper than an edge from
// the catalog to the store.
type PlaceKind = 'deviceFile' | 'drive'

export const settings = {
  title: 'Settings',
  // The line under the title of the Settings screen. Every other screen shows one class
  // at a time.
  description: 'Applies to all classes.',

  // Changing where the backups go, which really is a move: the folder is a setting, and
  // pointing it somewhere else changes where the next one lands.
  //
  // The gradebook's own copies have their own word for it, in copies.move, because what
  // happens there is not the same: a browser cannot relocate a file it was handed, so
  // moving the gradebook means writing it to a file the teacher names.
  move: 'Move',

  // Where copies of the gradebook are kept.
  //
  // There is one gradebook, and it is in this browser's own storage. This is not a choice
  // between places: it is a list of the other places a copy of it is kept, each on or off.
  // Nothing here asks a teacher which copy to use, because copies are the same gradebook.
  copies: {
    title: 'Sync',
    // The line under the Sync heading, over the list of places.
    description: 'Copies sync automatically.',

    // Said once, after newer work from another computer has been taken up.
    //
    // Nothing is said when a name changes, because a name is cosmetic. Marks are not: a
    // teacher who looks up and finds different numbers on the screen deserves the one
    // sentence that explains why, even though nothing was lost and there was never a
    // choice to make. Deliberately about their other computer rather than about copies or
    // syncing, because that is the thing that actually happened.
    broughtUpToDate: 'Updated with newer work from your other computer.',
    // The toast after work from this computer and another has been merged, where
    // broughtUpToDate is the toast after newer work replaced what was here. The gradebook
    // on screen then holds what both computers had.
    broughtTogether: 'Combined work from both computers.',
    // The toast shown while a closing desktop window is held open until today's work has
    // reached the copies kept elsewhere.
    puttingItSomewhereElse: 'Syncing your copies…',

    // Each place as it names itself, so a teacher reads the words the place uses.
    placeName: (where: PlaceKind) => (where === 'drive' ? 'Google Drive' : 'Saved File'),

    // One name for every copy rather than one per place: they are copies of one gradebook,
    // so calling it Room 14 means Room 14 wherever it is kept.
    rename: 'Rename',
    // Over the box. The gradebook's name, not the file's: the files are named after it.
    nameLabel: 'Gradebook name',
    // The hint under the gradebook name box.
    nameHint: 'Files are named after this.',

    // The line on each place's row saying what may be done to its file outside the app.
    //
    // Google Drive follows a file by the id it gave it, so moving it between folders or
    // renaming it in Drive changes nothing this app reads. A file on this computer is
    // followed by where it is, so it has to be moved from this screen.
    movingItYourself: (where: PlaceKind) =>
      where === 'drive'
        ? 'Safe to move or rename in Google Drive.'
        : 'Move this file from here, not in your file browser.',

    // Shown on a copy's own row when that copy could not take a new name.
    //
    // Reached only where the app cannot offer a new file instead -- see nowInNewFile.
    cannotBeRenamed: 'This browser cannot rename the file.',

    // A place with no copy in it. Said in a word, under the place's own name.
    off: 'Off',

    // A file this app was given and is no longer allowed to write to, which a browser can
    // decide between one opening and the next.
    //
    // Said here rather than only in the banner over the app. This row used to say "Off",
    // which is false -- the file is chosen and the gradebook is in it -- and the only
    // thing it offered was the switch, which opens a dialog and makes a second file. That
    // is why a teacher ends up with a folder of gradebooks they only meant to have one of.
    needsPermission: 'Waiting for permission',
    allowAgain: 'Allow again',
    // For a copy that has stopped because a sign-in ran out, which is Google Drive: its
    // token dies with the browser session. The row said so and offered nothing to press.
    signIn: 'Sign in',

    // Leaving the Google account, which until now could not be done at all: a teacher
    // signed in to the wrong account, or wanting to move a gradebook to another one, had
    // no way past it short of clearing the browser.
    //
    // "Sign out", not "Disconnect" or "Revoke". Those are Google's words for taking an
    // app's access away for good, which this does not do -- it lets go of the token on
    // this computer and nothing else.
    signOut: 'Sign out',
    // Said beside the button, because "sign out" beside a list of copies reads as though
    // the copy is what goes. The teacher's gradebook is the thing they are worried about,
    // so it is the thing the sentence is about.
    signOutKeepsTheFile: 'Your gradebook stays in Google Drive. This computer stops using it.',
    // Shown on the Google Drive row after signing out, in place of the row's "Off".
    signedOut: 'Signed out.',

    // One button beside the name, which says what pressing it will do.
    //
    // Typing in the box means renaming; leaving it alone means the teacher wants the same
    // gradebook kept somewhere else. They were two controls, and both opened the same
    // dialog, which is one button too many for one box.
    //
    // Move is only offered where there is somewhere to move to. Google Drive has no dialog
    // at all -- it finds the gradebook it made or makes one -- so offering it there signed
    // the teacher in again to arrive back at the same file.
    move: 'Move',
    // Said after a rename that could only be done by writing a new file, which is the only
    // way a browser offers. The gradebook is in the new file, and the old file is left
    // where it was.
    nowInNewFile: (name: string) => `Saved as ${name}. The old file is unchanged.`,

    // The line on the saved file's row saying how the app holds onto the file, one for
    // each of the three ways it runs.
    //
    // Chrome hands a page a file and takes the permission back when the page is closed,
    // so in a browser tab every reopening needs a click.
    holding: {
      desktopApp: 'The app keeps access to your file.',
      installed: 'The installed app keeps permission to your file.',
      browserTab: 'In a browser tab, permission is asked each time. Install Greatbook to keep it.',
    },

    // The state of one copy, on its row: current, unreachable because this computer is
    // offline, or waiting to be written.
    status: {
      upToDate: 'Up to date',
      offline: 'Offline',
      behind: 'Saving shortly',
    },

    // Not offered as a place, because it is not one: it is where the gradebook always is.
    // Worth saying only when nothing else is keeping a copy, and then as a warning rather
    // than as a setting.
    onlyCopy: 'This is the only copy. Turn one on above.',
  },

  // The gradebook as it was earlier today, and on the days before. One history, said in
  // one section, because backups and earlier copies were the same idea named twice.
  backups: {
    title: 'Backups',
    description: 'Dated backups are created periodically.',

    // The label over the place backups are written to, first in the section.
    location: 'Backup folder',
    // The folder has not been worked out yet. A word rather than a spinner, because it is
    // over in a moment and a spinner would be the loudest thing on the screen.
    looking: 'Looking',
    // The browser's own storage, named as a place. Shown where a folder path would be.
    thisBrowser: 'This browser',
    allowAgain: 'Allow again',
    chooseFolder: 'Choose a folder',
    // Shown in place of the folder button where the browser has no folder dialog.
    noFolder: 'This browser cannot use a folder.',

    // Pointed at rather than reproduced. Google keeps its own versions of any file this
    // app created, so a second history beside it would be work for nothing.
    driveVersions: 'Google Drive: File - Version History.',

    // Backups in browser storage that has not been made persistent, the button that asks
    // the browser to make it so, and what is said when the browser declines.
    notPromised: 'This browser may delete them.',
    askAgain: 'Ask again',
    refused: 'The browser refused. Installing the app can help.',

    none: 'No backups yet',
    // How many there are, how much room they take, and when the newest was taken. Always
    // plural, which is what it says today.
    summary: (n: number, size: string, newest: string) =>
      `${String(n)} backups, ${size}, newest ${newest}`,
    // A backup names the day it was taken and the time within it.
    takenAt: (day: string, time: string) => `${day}, ${time}`,

    backUpNow: 'Back up now',

    // The nudge for a teacher who has turned automatic backups off. A number of days
    // sits between the two halves, so they are two entries rather than one sentence.
    remindAfter: 'Remind me after',
    days: 'days',

    // Restoring one. The confirm says what happens rather than repeating the verb,
    // because what happens is that everything now here goes.
    restore: 'Restore',
    replaceEverything: 'Replace everything',
    restored: 'Restored a backup.',
    couldNotOpen: 'That backup could not be opened.',

    // Saving one out, which is the answer to the question the list could not answer
    // before: what is actually in it. Restoring replaces the whole gradebook, so a
    // teacher who only wanted to look had to destroy today's work to find out -- or
    // guess from a date and a size.
    //
    // "Export", the word the class template already uses for writing something out to a
    // file the teacher keeps. Not "Download", which is only true in a browser; in the
    // desktop app the copies are already files and this one is a second file put where
    // the teacher asks.
    exportOne: 'Export',
    // Under the name the backup already has, which is dated to the minute and carries the
    // gradebook extension. So a copy exported out of a browser is the same file, with the
    // same name, as the one the desktop app would have put in the teacher's folder.
    exported: (fileName: string) => `Saved ${fileName}.`,
    couldNotExport: 'That backup could not be read, so nothing was saved.',
  },

  // Restoring from a file the teacher chooses, rather than from the list above.
  restore: {
    title: 'Restore from a file',
    // The line under the section heading.
    description: 'Replaces this gradebook with a file you choose.',
    choose: 'Choose a file',
    confirmTitle: (fileName: string) => `Restore from ${fileName}?`,
    // The body of the dialog that confirms the restore, after a file is chosen.
    confirmBody: 'Replaces everything here. Back up first to keep it.',
    confirm: 'Replace and restore',
    done: (fileName: string) => `Restored from ${fileName}`,
  },

  // Which version this is, and whether the app looks for newer ones.
  //
  // The version is here because it is the first thing worth knowing when something has
  // gone wrong and a teacher is describing it in an email. The rest is a disclosure: this
  // is the only thing in the app that reaches the network without being asked to, so what
  // it contacts and what it does not send are stated rather than left to be discovered.
  about: {
    title: 'About',
    version: (version: string) => `Version ${version}`,
    // Who publishes it. The studio's name follows this line as its own mark rather than
    // as words, which is why the sentence stops where it does.
    madeBy: 'Made by',
    // The line beside the switch that turns checking on and off. States what the check
    // contacts and what it does not send.
    whatItDoes:
      'Checks the download page for the latest version number. Sends nothing about you or your gradebook.',
    checkForUpdates: 'Check for new versions',
    // The button for anyone who has turned the checking off, or who would rather ask than
    // wait for the next look.
    checkNow: 'Check now',
    checking: 'Checking',
    upToDate: 'This is the latest version.',
    // The three results of a check that got no answer, shown in the About section under
    // its heading: this computer is offline, the download page could not be reached, and
    // anything else.
    offline: 'No connection.',
    blocked: 'Could not reach the download page. School networks often block it.',
    failed: 'Could not check.',
  },
  // Emptying the gradebook and beginning again. The section is worded as starting over
  // and the dialog as erasing, because the section is an offer and the dialog is the
  // last chance to read what actually happens.
  startOver: {
    title: 'Start over',
    description: 'Erases this gradebook. Keep a copy first.',
    confirmTitle: 'Erase this gradebook?',
    // The body of the dialog that confirms erasing.
    confirmBody:
      'Removes all classes, students, assignments, and scores on this device. This cannot be undone.',
    confirm: 'Erase everything',
  },

  // Where the tour lives once the offer under the top bar has been answered. Two
  // controls, because they are two different things: taking it runs it from the beginning
  // whatever has been seen before, and forgetting empties both lists so every stop counts
  // as new again.
  tour: {
    take: 'Take a tour',
    showEveryStepAgain: 'Show every step again',
  },
}
