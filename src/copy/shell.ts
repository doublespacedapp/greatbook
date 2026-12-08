import { common } from './common'
import { firstRun } from './first-run'
import { grid } from './grid'

// The frame around every screen: the bar across the top, the one line under it, and the
// two screens that stand in for the app when there is no gradebook to show.
//
// Most of what the shell says is about where the gradebook is kept and whether a copy of
// it is safe, and the sentences naming a place, a file or Google Drive are storage's.
// What is here is the part the shell owns: the button a banner offers, and what a teacher
// is told at the moment the app is stuck without an answer from them.

// Where the other copy is. An enum rather than the phrase itself, because the phrase sits
// in three different sentences below and a language may need a different case or
// preposition in each. See docs/copy.md: parameters are data, never pre-formatted English.
type Place = 'drive' | 'file'

const otherCopy = (place: Place) =>
  place === 'drive' ? 'in your Google Drive' : 'in the file you keep a copy in'

export const shell = {
  replacement: {
    title: 'Saving your replacement gradebook',
    // The description in the dialog shown while a replacement gradebook is being saved.
    body: 'Your current gradebook stays open if saving fails.',
  },
  writer: {
    waiting: 'Waiting to open this gradebook',
    // Under the heading above, while this window waits to open the gradebook.
    explanation: 'Greatbook is open in another window. Work there, or close it to continue here.',
    unavailable: 'This window could not safely open the gradebook.',
    unavailableHelp:
      'Close other Greatbook windows and reopen the app in a supported browser or desktop version.',
  },
  // The moment a view is being fetched. The same word the grades tab says while its own
  // list arrives, taken from there rather than written a second time.
  opening: grid.opening,

  // A tab the teacher left with something open on it: a panel half filled in, a name half
  // typed. The tab is kept as it was, so these are about work that is waiting rather than
  // work that was lost. `tab` is the tab's own word from the bar.
  keptTab: {
    // On the mark beside the tab's name in the bar.
    unfinished: (tab: string) => `Something on ${tab} is still open and not saved.`,
    // The one time a kept tab is not as it was left: something it may have been using was
    // removed while the teacher was elsewhere, here or on another computer.
    reopened: (tab: string) =>
      `${tab} was closed and opened again, because something in the gradebook was removed. What was still open there was not saved.`,
    // Asked before something that would throw the tab away with the work on it.
    leaving: {
      title: (tab: string) => `Something on ${tab} is still open`,
      changingClass: 'Changing class closes it without saving.',
      switchingOff: 'Switching this tab off closes it without saving.',
      goBack: (tab: string) => `Go to ${tab}`,
      changeClass: 'Change class',
      switchOff: 'Switch off',
    },
  },

  // Waving the one line under the top bar away. Not "Dismiss": what a teacher means by it
  // is that they will deal with it later. Said by every banner that can be waved away.
  later: 'Later',

  topBar: {
    // The app naming itself, the same name the wizard puts over its first step.
    appName: firstRun.appName,

    // The tabs, in the order a year runs in: what goes in, then what it adds up to.
    // Benchmarks, Behaviors and Contacts are the words the rest of the app uses for
    // those things.
    tabs: {
      grades: 'Grades',
      benchmarks: common.benchmarks,
      behaviors: common.behaviors,
      contacts: common.contacts,
      calendar: common.calendar,
      lists: common.lists,
      // Named for what it holds rather than for one of the questions it answers.
      //
      // It was Trends, which fitted while every card was a line over time. It stopped
      // fitting: a timetable is not a trend, and neither is what came before a behavior or
      // which hour of the day it happened in. The tab is now every figure the gradebook
      // holds, charted where a chart helps and tabulated where it does not.
      //
      // "Data" rather than a softer word because it is what teachers already call this --
      // a data day, a data meeting -- so it costs nothing in plainness. The view is still
      // called trends everywhere inside the app, which is deliberate: that name is written
      // into each teacher's remembered place, and renaming it would move everyone's last
      // open tab to buy nothing they can see.
      trends: 'Data',
      reports: 'Reports',
      setup: 'Setup',
    },

    // The four tool buttons at the end of the bar are symbols rather than words, so each
    // of these is the button's name for a screen reader and the word on its hover rather
    // than a label on its face.
    undo: common.undo,
    redo: common.redo,
    // Both halves, because it does both: every copy is written now rather than when it
    // was next due, and a dated backup is taken beside them.
    saveAndBackUp: 'Save and back up',
    settings: 'Settings',

    // Ctrl+S, which saves and does not take a backup.
    //
    // A teacher presses this out of habit, and in a browser it used to open the browser's
    // own "save this page" dialog, which has nothing to do with their gradebook. What it
    // does now is what they meant: everything that was waiting to be written goes now.
    //
    // Worth doing even though the app already saves by itself. The habit is decades old
    // and pressing it is how a teacher checks that their afternoon is safe, so answering
    // is worth more than being right that it was unnecessary.
    savedNow: 'Saved',
    // The toast after Ctrl+S when the working copy is saved and a copy kept elsewhere is
    // not. Settings lists each copy with its status.
    savedHereOnly: 'Saved on this computer. Another copy needs attention in Settings.',
    // The toast when the working copy did not reach storage: after Ctrl+S, and where a
    // banner's button saves before it acts. The work is still on screen.
    couldNotSaveHere: 'Could not save on this computer. Your work is still on screen. Try again.',
    // The toast that replaces "Saved" once the copies kept elsewhere have caught up.
    // "Saved" itself is shown as soon as the working copy is written.
    savedEverywhere: 'Saved. Other copies are up to date.',

    // Whether what is on screen has reached the file yet. Read at a glance rather than
    // as a sentence, which is why none of them is longer than two words.
    saveStatus: (status: 'saved' | 'dirty' | 'saving' | 'failed') =>
      ({
        saved: 'Saved',
        dirty: 'Unsaved changes',
        saving: 'Saving',
        failed: 'Could not save',
      })[status],

    // In the top bar, for a copy that has stopped and will not start again without the
    // teacher. The place is the name of that copy. A copy that is only behind is not
    // shown here; Settings lists every copy with its status.
    copyNeedsYou: (place: string) => `${place}: needs attention`,
  },

  // Before there is anything to show, and when there is nothing that can be shown.
  loading: {
    opening: 'Opening your gradebook',
    // The saved gradebook could not be read. Nothing is deleted until the teacher
    // chooses, so both ways out are offered plainly and neither is pressed for them.
    failed: 'The saved gradebook could not be opened',
    restore: 'Restore from a backup',
    startOver: 'Start a new gradebook',
  },

  // The offer to put the app in its own window: once as a line under the top bar, and
  // permanently as a small button on it.
  install: {
    // The heading of the offer in the line under the top bar.
    heading: 'Install Greatbook',
    // Beside the heading: what installing changes.
    what: 'Its own window and icon, and no more permission prompts.',
    // Where the browser will open its own install dialog, so one button does the whole
    // thing. Also the small button in the top bar, which is the same offer.
    install: 'Install',
    // The button shown where the browser will not open its install dialog. It shows where
    // to click in the browser's own menu.
    showMeHow: 'Show steps',
    // Saying no once is an answer, so the word is softer than a refusal.
    notNow: 'Not now',
  },

  update: {
    // The description in the new-version dialog, under its heading.
    why: 'Needed to sync with your other devices. Your work is saved first.',
    later: 'Later',
    heading: 'A new version is ready',
    // Named where it can be named. On the desktop the release says which version it is;
    // in a browser the worker fetched a set of files and has no version to report.
    headingFor: (version: string) => `Version ${version} is ready`,
    // What taking it costs, which is the only thing a teacher needs in order to decide
    // whether now is the moment.
    reload: 'Reload to use it',
    restart: 'Restart to use it',
    // The button in the new-version dialog while the version is available and not yet
    // downloaded, and the heading of the offer while it downloads.
    install: 'Download',
    downloading: 'Downloading',
    // A percentage only once there is one to give: a server that sends no length leaves
    // nothing to divide by, and 0% that never moves reads as broken.
    downloadingPercent: (percent: number) => `Downloading, ${String(percent)}%`,
    // The button, once it is downloaded and only the restart is left.
    reloadNow: 'Reload',
    restartNow: 'Restart',
  },
  // A copy kept somewhere else that is not current and is not catching up by itself.
  //
  // Led by where the work is, because what a teacher fears on reading this is that it is
  // gone, and it is not: it is on this computer. Then what is missing from the other copy,
  // as a time, and then what puts it right.
  notCurrent: {
    since: (place: string, when: string) =>
      `Changes since ${when} are only on this computer, not in ${place}.`,
    // No time to give, which is a copy that has not taken anything this session.
    latest: (place: string) => `Your latest changes are only on this computer, not in ${place}.`,
    // The line under the top bar when the copy in that place waits on a Google sign-in.
    signIn: (place: string) =>
      `Your gradebook is on this computer. Sign in to Google again to keep it in ${place}.`,
    // The line under the top bar when the copy is up to date as far as this computer
    // knows, and it cannot find out whether another computer has written since.
    cannotCheck: (place: string) =>
      `${place} is not answering. Work from your other computers may be missing here.`,
    offline: (place: string, when: string) =>
      `This computer is offline. Changes since ${when} are saved here and will go to ${place} when it is back online.`,
    newerVersion: (place: string) =>
      `Your copy in ${place} was saved by a newer version of Greatbook. Update this one to keep going.`,
    signInButton: 'Sign in to Google',
    tryAgain: 'Try again',
    update: 'Update',
  },

  // The screen before editing, when a copy in Google Drive has not been brought in.
  //
  // A screen rather than a line, because the line was not read: teachers opened the app,
  // found their other computer's work missing, and carried on marking into the older copy.
  // The way past it lasts only until the app is next opened.
  // A copy of the gradebook could not be kept before it was replaced by a restore, or by
  // work from another computer. Leads with where the work is, because the fear is that it
  // is gone: it is still on this computer, and nothing has replaced it yet.
  noCopyGate: {
    heading: 'Your gradebook has not been replaced yet',
    // The dialog's description. The reason the copy could not be written follows it.
    body: (why: string) =>
      `A copy is kept before it is replaced, and that copy could not be written. ${why}`,
    // Under the description: what the second button below gives up.
    ifYouGoOn: 'Without a copy, what is on this computer now cannot be restored.',
    tryAgain: 'Try again',
    // The button that lets the replacement happen with no copy kept.
    goAhead: 'Continue without a copy',
  },

  driveGate: {
    heading: 'Your Google Drive copy has not been brought in yet',
    // Under the heading: when this computer's copy was last changed, and where any later
    // work is.
    body: (when: string) =>
      `The gradebook on this computer was last changed ${when}. Work from another computer since then is in Google Drive, not here.`,
    bringIn: 'Bring in my Google Drive copy',
    workHere: "Use this computer's copy for now",
    didNotSignIn: 'Google did not sign you in. Try again, or use this computer’s copy for now.',
    // On the same screen, when the sign-in worked and the copy still could not be brought
    // in. A separate line from the one above, which is for a sign-in that failed.
    notBroughtIn:
      'You are signed in, but your Google Drive copy could not be brought in. Try again, or use this computer’s copy for now.',
  },

  // The gradebook is not being kept anywhere except this browser.
  //
  // Plain words, and never a word that suggests a copy exists somewhere it does not. Each
  // names what would be lost and what puts it right, because a line that only says
  // something is wrong leaves a teacher nowhere to go.
  keptOnlyHere: {
    needsPermission:
      'Your gradebook has stopped being saved to your file: this browser needs permission again.',
    // The line under the top bar when backups leave this browser and the gradebook itself
    // does not.
    onlyBackups: 'Only backups are outside this browser, and they are periodic.',
    // The fix is the button beside this one.
    onlyThisBrowser: 'This gradebook is only in this browser.',
    // The same line where the browser has not agreed to keep its storage. No fix is
    // offered beside it.
    onlyThisBrowserUnpromised:
      'This gradebook is only in this browser, and this browser may delete it.',
    // Asking for the permission back, and choosing a file for the first time.
    //
    // The second used to be taken from the wizard's button, on the grounds that they were
    // the same words. They are not the same moment: the wizard makes a gradebook and
    // names it, so it says "Save gradebook", while a teacher meeting this banner already
    // has one and is only being asked where it should go. Its own words, so that renaming
    // one cannot reword the other.
    allowAgain: 'Allow again',
    chooseAFile: 'Choose a file',
  },

  // The dated copies kept for a teacher, and whether there is anything they have to do
  // about them. Plain words, and never a word that would suggest a copy exists somewhere
  // it does not.
  backups: {
    neverBackedUp: 'This gradebook has never been backed up.',
    // Always more than one day, because a backup taken today is not old.
    lastBackupDaysAgo: (days: number) => `The last backup was ${String(days)} days ago.`,
    // The copies would not survive this computer. Each of these needs a click only a
    // teacher can give, which is why it is said at all rather than handled quietly.
    onlyInThisBrowser: 'Backups are only in this browser.',
    // Where there is no folder dialog to offer, so the fix is the gradebook's own file
    // and there is no button here that gives it.
    browserCannotLeaveItself:
      'This browser keeps backups only inside itself. Keep a copy in a file as well.',
    needsPermission:
      'Backups have stopped: this browser needs permission again to write to that folder.',
    lastOneFailed: 'The last backup failed.',

    // The buttons under the line: one takes a copy now, the other settles where they go.
    backUpNow: 'Back up now',
    chooseFolder: firstRun.backups.choose,

    // What came of pressing them. The file is named because a teacher who has just been
    // told a backup exists will want to find it.
    saved: (fileName: string) => `Backup saved as ${fileName}`,
    failed: (problem: string) => `That backup could not be saved. ${problem}`,
    willGoTo: (where: string) => `Backups will go to ${where}`,
  },

  // Both copies have changed since they last agreed.
  //
  // Everything else the app settles: a copy that is behind is brought up, and a copy that
  // is ahead becomes the gradebook, both without a word, because copies are the same
  // gradebook and which one had the newer bytes was never a question worth asking a
  // teacher. This is the case where there is no honest way to choose. Picking the later
  // one by its timestamp would look like an answer and would silently throw away an
  // afternoon; the stamps in a gradebook do not order it anyway. That is why these
  // sentences hand the choice back rather than announcing one.
  twoCopies: {
    // Two unrelated gradebooks. There is nothing to combine and nothing to choose, and
    // neither was changed. The heading of the notice, then the sentence under it.
    differentGradebook: 'That is a different gradebook',
    differentGradebookBody: (place: Place) =>
      `What is ${otherCopy(place)} is a different gradebook, not a copy of this one. Nothing was changed.`,
    useThatPlace: 'Keep this gradebook and use that place for it',

    // The real disagreement, and the notice is now the last resort rather than the ordinary
    // answer. The app brings two copies together by itself wherever it can, so reaching
    // this means it tried and could not.
    //
    // "The app will not choose between them for you" was true when the app could not tell
    // one from the other. It is not true now, and leaving it there would have told a
    // teacher the app had declined to help while it was in fact throwing away everything it
    // had worked out -- which is also what pressing either button does, so the sentence has
    // to say that part plainly.
    title: 'This gradebook was changed in two places',
    // Under the title, above the two buttons: what they do. Neither button removes rows.
    // Anything only one copy has is kept, and what the two disagree about goes the way
    // that was pressed.
    body: (place: Place) =>
      `The copy ${otherCopy(place)} and the one on this computer were both changed and could not be combined automatically. Nothing is discarded: what only one has is kept, and your choice wins where they disagree.`,
    keepThisOne: 'Keep what is on this computer',
    useTheOtherOne: (place: Place) => `Use what is ${otherCopy(place)}`,
    // Said before the buttons rather than after, for the reason two-copies.tsx gives.
    aCopyIsKeptFirst:
      'A copy of what is on this computer is kept first, under Setup, then Back up and restore.',
  },

  // The one screen that stops a teacher on the way in.
  //
  // Only Chrome and Edge will hand a web page a file to write to, and a gradebook kept in
  // browser storage alone is one cleared cache from gone. So it says so before there is a
  // year of marking to lose, and it says what to do instead rather than only what is
  // wrong. Nothing is lost by turning someone away: they have no gradebook in this
  // browser yet, because they never got the chance to make one.
  unsupportedBrowser: {
    title: 'Open this in Chrome or Edge',
    // Under the title: why this browser is turned away.
    why: 'This browser cannot save a gradebook to a file.',
    // So the address can be carried to the other browser without retyping it.
    copyTheLink: 'Copy the link',
    copied: 'Copied.',
  },
}
