// Everywhere a gradebook is kept, and everything a teacher is told about it.
//
// One table for the file on this computer, the copy in Google Drive, the dated copies in
// a folder, and signing in, because a teacher reads these as one story: where their work
// is and whether it is safe. Split by layer they would drift, and the layers that produce
// them are three.
//
// Almost every sentence here ends by saying the gradebook is still on this computer. That
// is not padding. Each of these is read at a moment when a teacher has reason to think
// they have lost their marking, and the first thing to say is that they have not.

// The two sign-in sentences that two entries each say. Hoisted so that signIn's four
// keys, which call sites choose between, cannot drift into different words.
const signInToKeepACopy = 'Sign in to Google to keep a copy in your Google Drive.'
const signInAgainToKeepACopy = 'Sign in to Google again to keep a copy in your Google Drive.'

export const storage = {
  // What a gradebook file is called when nobody has named it. A teacher sees these in
  // their own folder, so they carry the school year and can be told apart a year later.
  fileName: {
    suggested: (schoolYear: string, extension: string) => `Gradebook ${schoolYear}${extension}`,
    // A copy taken by hand: dated and timed, because there will be many.
    backup: (year: string, day: string, time: string, extension: string) =>
      `greatbook-${year}-${day}-${time}${extension}`,
    // The single file automatic backups are written over. No date, because a date would
    // be a lie about a file last written this morning.
    autoBackup: (year: string, extension: string) => `greatbook${year}-backup${extension}`,
    // Where the year goes in a copy's name, for a saved gradebook that would not open.
    unreadable: 'unreadable',
    // What an untitled document is called in a file dialog. The gradebook, not the app:
    // a teacher naming a file is naming their year's marking.
    untitled: 'Gradebook',
    // What the kind of file is called in the dialog's own list of types, which is the one
    // place in a file dialog that names the program rather than the document.
    kind: 'Greatbook',
  },

  // The gradebook's own file.
  file: {
    unreadable: 'Could not read your gradebook file',
    notABackup: 'This file is not a gradebook backup',
    backupUnreadable: 'This backup has problems and cannot be opened',
    changedDuringReplacement:
      'Your gradebook changed while its recovery copy was being saved. Nothing was replaced. Try again.',
    replacementInProgress: 'A restore or reset is in progress. Wait for it to finish.',
    lastChangedHere: (when: string) => `The copy on this computer was last changed ${when}.`,
    // The teacher's own file, named, so the two sentences below each other say which is
    // which rather than both saying "the copy".
    yourFileLastChanged: (name: string, when: string) =>
      `Your file, ${name}, was last changed ${when}.`,

    // The ways a write to the teacher's own file can fail, told apart by the name the
    // platform gives them. Each says which of the two copies is affected, because the one
    // on this computer is fine in every one of these cases.
    // A name the teacher typed that something else in the folder already has. Never
    // written over: two gradebooks with one name is what naming is meant to prevent.
    nameTaken: (name: string) => `A file named ${name} is already in that folder.`,
    // A name the folder will not take: the characters in it, or something in the way.
    nameNotAllowed: 'That name cannot be used for a file in that folder.',
    // Anything else a rename can fail for. Said in the app's own words, because what the
    // platform says here is a developer's sentence: Chrome's is "Failed to execute 'move'
    // on 'FileSystemFileHandle'", which tells a teacher nothing and alarms them.
    renameFailed: 'Your gradebook file could not be renamed.',

    notWhereItWas: 'Your gradebook file is not where it was.',
    notAllowed: 'The app does not have permission to write to your gradebook file.',
    heldOpen: 'Another program has your gradebook file open.',
    writeFailed: 'Your gradebook could not be written to your file.',

    // Two files that are not two copies of one gradebook. There is nothing to combine and
    // nothing to choose, and neither is changed. The second line follows the first.
    differentGradebook: (name: string) =>
      `${name} is a different gradebook, not another copy of this one.`,
    differentGradebookFix: 'Nothing was changed. Open the other one separately.',

    // Both copies changed since they last agreed, which the app will not settle by itself.
    bothChanged:
      'Your gradebook file and the copy on this computer have both changed since they last matched.',
    // Said where a write was refused because the file had changed since the app last
    // read it. Nothing is lost and nothing has to be decided: the app reads the file next.
    movedOn: 'Your gradebook file was changed outside this app.',
    movedOnFix: 'Your work is safe on this computer. The app will read the file and combine them.',
  },

  // The copy kept on the device itself.
  device: {
    unreadable: 'Could not read the saved gradebook',
    unusable: 'The saved gradebook has problems and cannot be opened',
    unwritable: 'Could not save the gradebook',
    stillSaving: 'Changes are still being saved. Try again.',
    changedElsewhere: 'This gradebook changed in another window. Reopen it before editing.',
    unclearable: 'Could not clear the saved gradebook',
    noRoom: 'No room left to save your gradebook.',
  },

  // Which file was open last time.
  remembered: {
    unreadable: 'Could not tell which gradebook file was last open',
    unwritable: 'Could not remember which gradebook file is open',
    unclearable: 'Could not forget which gradebook file was open',
  },

  // What the two copies last agreed on, which is how a disagreement is noticed at all.
  base: {
    unreadable: 'Could not read what the two copies last agreed on',
    unwritable: 'Could not record what the two copies now agree on',
    unclearable: 'Could not forget what the two copies last agreed on',
  },

  // A gradebook written by another version of the app.
  version: {
    notAGradebook: 'This file does not contain a gradebook',
    noVersion: 'This file does not say which gradebook version it is',
    tooNew: 'This gradebook was saved by a newer version of the app. Update the app to open it.',
    tooOld: 'This gradebook was saved by an older version of the app and cannot be opened.',
    tooOldFix: 'Start a new gradebook, or restore one from a backup.',
  },

  // A class saved on its own, to carry one class into another gradebook.
  template: {
    notATemplate: 'That file is not a class template.',
    notATemplateFix: 'That file is not a class template. A whole gradebook restores under Back up.',
    tooNew: 'That template was saved by a newer version of the app.',
    fileName: (name: string, today: string) => `${name}-${today}.greatbook-template.json`,
    untitled: 'class',
    missingClass: 'That template is missing the class itself.',
  },

  // Google Drive.
  drive: {
    historyUnverified:
      'Google Drive could not confirm that an upload overwrote no other work. Sync is paused to protect it.',
    recordUnreadable: 'Could not read the Drive sync recovery record on this computer.',
    recordUnwritable: 'Could not save the Drive sync recovery record on this computer.',
    notAvailable: 'Google Drive is not available in this app.',
    unreachable: 'Google Drive cannot be reached from this computer.',
    // Said under the two above: a possible cause, and that the gradebook on this computer
    // is unaffected.
    schoolMayBlock:
      'A school can block apps like this one. Your gradebook is safe on this computer.',
    notAllowed: 'This app is not allowed to reach your Google Drive.',
    // The token service would not renew Drive access because the shop did not accept this
    // computer's key.
    keyNotAccepted: 'Your key was not accepted, so Google Drive is paused. Check it in Settings.',
    missing: 'Your gradebook is not in your Google Drive.',
    noRoom: 'No room left in your Google Drive.',
    busy: 'Google Drive is busy. Your gradebook will catch up.',
    notAnswering: 'Google Drive is not answering. Your gradebook will catch up.',
    writeFailed: 'Your gradebook could not be put in Google Drive.',
    offline: 'This computer is offline. The copy in your Google Drive is behind.',
    notAGradebook: 'Google Drive did not answer with a gradebook.',
    // A captive portal or a school proxy answering instead of Google.
    somethingElseAnswered: 'Something other than Google replied. A school network can do this.',
    noFileId: 'Google Drive did not say which file that was.',
    inBin: 'Your gradebook in Google Drive is in the trash.',
    inBinFix: 'Restore it from the trash, or choose where to keep your gradebook again.',
    notOurs: 'Your gradebook in Google Drive was not put there by this computer.',
    changedElsewhere:
      'Your gradebook in Google Drive has changed on another computer since this one opened it.',
    lastChangedThere: (when: string) => `In Google Drive it was last changed ${when}.`,
    lastPutThere: (when: string) => `This computer last put a copy there ${when}.`,
    // Never on screen in the ordinary case: the read that follows brings the two together.
    sentOverAnother:
      'Another computer saved to Google Drive at the same time. Its work is being brought in.',
  },

  // Signing in to Google. Each of these says what to do next, because a teacher who
  // cannot sign in can still keep marking and needs to know that.
  signIn: {
    toKeepACopy: signInToKeepACopy,
    againToKeepACopy: signInAgainToKeepACopy,
    // The same words as againToKeepACopy, for a Drive request refused because the sign-in
    // has lapsed.
    againToKeepGoing: signInAgainToKeepACopy,
    // The same words as toKeepACopy.
    soItCanBeKept: signInToKeepACopy,
    didNotSignIn: 'Google did not sign you in. Try again.',
    unreachable: 'Google could not be reached to sign you in.',
    unreachableToFinish: 'Google could not be reached to finish signing you in.',
    didNotFinish: 'That sign-in did not finish.',
    unconfirmed: 'That sign-in could not be confirmed. Try again.',
    declined: 'Sign-in was declined. Google Drive was not turned on.',
    nothingHappened: 'Your gradebook is unchanged on this computer.',
  },

  // Setting Drive up, from the store's side.
  destination: {
    offline: 'This computer is offline. Google Drive cannot be set up yet.',
    signInUnfinished: 'Sign-in did not finish. Google Drive was not turned on.',
    unreachable: 'Google Drive could not be reached. No copy was set up there.',
    asItWas: 'Your gradebook is unchanged on this computer.',
    // Opening the app, when looking at where copies are kept stopped on an error.
    couldNotLookForCopies: 'The other copies of your gradebook could not be checked.',
    writeFailed: 'The copy could not be written.',
    fileEmpty: 'That file is empty.',
    fileUnreadable: 'That file could not be read.',
    // Said where the two copies hold rows that do not add up to a gradebook that would
    // open. Nothing is changed and the teacher is left with the choice they had before.
    cannotBeCombined:
      'That copy and this one could not be combined. Your gradebook is unchanged on this computer.',
  },

  // The dated copies kept in a folder of the teacher's choosing.
  copies: {
    writeFailed: 'That copy could not be written.',
    nothingYet: 'There is no gradebook to copy yet.',
    needsAsking: 'This browser needs permission again to write a copy.',
    keepFailed: 'Could not keep an earlier copy:',
    // The place is a folder the teacher chose, so it is a name rather than a phrase, and
    // it is theirs. Only the fallback below is the app's own word.
    thisBrowser: 'this browser',
    notWhereItWas: (where: string) => `${where} is not where it was.`,
    needsAskingFor: (where: string) => `This browser needs permission again to write to ${where}.`,
    noRoomIn: (where: string) => `No room left in ${where}.`,
    couldNotWriteTo: (where: string) => `A copy could not be written to ${where}.`,
    couldNotVerify: (where: string) =>
      `The copy in ${where} could not be verified. Earlier copies have been kept.`,
  },

  // How much room a gradebook is taking. The unit names, and the fact that an unknown
  // size is said in a word rather than left blank.
  size: {
    unknown: 'unknown',
    bytes: (n: string) => `${n} bytes`,
    kb: (n: string) => `${n} KB`,
    mb: (n: string) => `${n} MB`,
    gb: (n: string) => `${n} GB`,
  },

  // The few things left over when two copies were brought together.
  //
  // Everything a teacher reads here is about one difference rather than about two copies,
  // which is the whole change: the old notice offered a choice between two years of work,
  // and these offer the three or four things that actually differ.
  //
  // Every sentence names the thing before it says what happened to it, because a teacher
  // scanning a list of four of these is looking for which of their own work is involved,
  // not for the shape of the problem. The names themselves are assembled from the
  // gradebook, never written here: see whatDiffers in the interface.
  //
  // None of them says "conflict", "merge" or "version". What happened is that a teacher
  // worked in two places, which is an ordinary thing to have done and not a fault.
  broughtTogether: {
    // The panel, opened from the notice under the top bar.
    title: 'Differences to settle',
    // Said once at the top, because it is the thing that makes the list safe to work
    // through slowly: nothing is applied until the last of them is answered.
    nothingYet: 'Nothing changes until all of them are answered.',
    // How many are left, which is also what the notice says before the panel is opened.
    howMany: (n: number) =>
      n === 1 ? '1 difference to settle.' : `${String(n)} differences to settle.`,
    // What the app combined without asking, in the notice beside the count.
    mostOfIt: 'The rest was combined automatically.',
    // The button in the notice that opens the panel.
    open: 'Review differences',
    close: 'Close',
    // The one press that applies the set.
    //
    // The plainest word for it. "Combine the rest" said what the app does and asked a
    // teacher to hold two ideas -- the part combined for them and the part they just
    // answered -- at the moment they only want to be finished.
    combine: 'Finish',
    // Why that button is not pressable yet, beside it. The count rather than "answer them
    // all first", because how many are left is the thing a teacher wants and the only part
    // they cannot see without scrolling.
    stillToAnswer: (n: number) => (n === 1 ? '1 still to answer' : `${String(n)} still to answer`),

    // The two sides, as the buttons on one row. Short, because the row above them has
    // already said what the difference is, and because the place is named once at the top
    // of the panel rather than on every row.
    keepHere: 'Keep this one',
    useThere: 'Use the other',
    // What each side holds, shown under the difference so the choice can be made on what
    // is actually there rather than on which computer it came from.
    onThisComputer: 'On this computer',
    onTheOther: 'On the other computer',
    // A row one side does not have at all, which is what a removal looks like from here.
    notThere: 'Not there',

    // The name of one row inside a sentence, assembled from the gradebook's own names
    // rather than written here. Each of these is the subject of a sentence below, so it
    // is a phrase that can take a verb: "Score for Ada Lin on Quiz 3 was changed on both
    // computers."
    markOn: (who: string, work: string) => `Score for ${who} on ${work}`,
    childInClass: (who: string, klass: string) => `${who} in ${klass}`,
    benchmarkFor: (who: string, when: string) => `Result for ${who} in ${when}`,
    behaviorOn: (who: string, day: string) => `Behavior record for ${who} on ${day}`,
    contactOn: (who: string, day: string) => `Contact with ${who} on ${day}`,
    reportCardFor: (who: string, report: string) => `${report} for ${who}`,
    // A block has no name of its own, so it is named by what it is and when it starts.
    // The weekday is left out on purpose: a block on a rotating schedule sits on a cycle
    // day rather than a weekday, and the time is enough to tell two blocks apart.
    blockAt: (what: string, time: string) => `${what} at ${time}`,
    // The minutes one student is required to get of one service, named by both: the row
    // is a number, and a number on its own is not something a sentence can be about.
    minutesFor: (who: string, service: string) => `${service} requirement for ${who}`,
    dayOn: (day: string) => `Schedule for ${day}`,
    // A plan names the block it is for and the day it is on, because neither alone tells
    // two of them apart: a teacher has one Math a day and Math on forty days.
    lessonOn: (what: string, day: string) => `Plan for ${what} on ${day}`,
    // One student's answer to one of a class's own columns, named by both: the answer on its
    // own is a word like "Yes" and not something a sentence can be about. Shaped like
    // reportCardFor rather than markOn, because the column's name already reads as a thing
    // ("Table group for Ada Lin") where a score needs its preposition.
    listAnswerFor: (who: string, list: string) => `${list} for ${who}`,
    listInClass: (list: string, klass: string) => `${list} in ${klass}`,

    // What a teacher calls each kind of row, for the ones that cannot be named because
    // neither copy still holds them: one computer removed it and the other changed it, so
    // there is no name left to read off either.
    //
    // Written to open a sentence -- "A class was changed on both computers" -- which is why
    // each carries its own article and is singular.
    //
    // The words the rest of the app uses for each kind of row, not the schema's names.
    thing: {
      sections: 'A class',
      terms: 'A grading period',
      students: 'A student',
      enrollments: 'A student in a class',
      subjects: 'A subject',
      standards: 'A standard',
      frameworks: 'A set of standards',
      categories: 'A category',
      scales: 'A scale',
      assignments: 'An assignment',
      scores: 'A score',
      benchmarks: 'A benchmark',
      benchmarkWindows: 'A benchmark session',
      benchmarkResults: 'A benchmark result',
      behaviors: 'A behavior',
      antecedents: 'An antecedent',
      consequences: 'A consequence',
      behaviorRecords: 'A behavior record',
      contactMethods: 'A contact method',
      contactRecords: 'A contact',
      rotations: 'A rotation',
      timeBlocks: 'A block',
      pullouts: 'An activity',
      adults: 'An adult',
      serviceMinutes: 'A minutes requirement',
      dayPlans: 'A day',
      lessons: 'A lesson plan',
      listCategories: 'A list category',
      lists: 'A list',
      listOptions: 'A list choice',
      listEntries: 'A list answer',
      reports: 'A report',
      reportCards: 'A report card',
      commentTemplates: 'A saved comment',
    },

    // The same rows as a list, for the one sentence that is about the order of several of
    // them rather than about one: "The order of the standards in Room 12 is different on
    // each computer." Lower case and plural, because the sentence puts them in the middle.
    //
    // Every map, not only the fourteen that carry an order today, so that a list which
    // gains one is not a sentence with a hole in it.
    list: {
      sections: 'the classes',
      terms: 'the grading periods',
      students: 'the students',
      enrollments: 'the roster',
      subjects: 'the subjects',
      standards: 'the standards',
      frameworks: 'the sets of standards',
      categories: 'the categories',
      scales: 'the scales',
      assignments: 'the assignments',
      scores: 'the scores',
      benchmarks: 'the benchmarks',
      benchmarkWindows: 'the benchmark sessions',
      benchmarkResults: 'the benchmark results',
      behaviors: 'the behaviors',
      antecedents: 'the antecedents',
      consequences: 'the consequences',
      behaviorRecords: 'the behavior records',
      contactMethods: 'the contact methods',
      contactRecords: 'the contacts',
      rotations: 'the rotations',
      timeBlocks: 'the blocks',
      pullouts: 'the activities',
      adults: 'the adults',
      serviceMinutes: 'the required minutes',
      dayPlans: 'the days',
      lessons: 'the lesson plans',
      listCategories: 'the list categories',
      lists: 'the lists',
      listOptions: 'the list choices',
      listEntries: 'the list answers',
      reports: 'the reports',
      reportCards: 'the report cards',
      commentTemplates: 'the saved comments',
    },

    // One sentence per reason a difference could not be settled.
    //
    // A reason has to be given words here before it can be raised at all -- the interface
    // asks for the sentence by kind and the compiler refuses an unhandled one -- which is
    // the same discipline unavailableSaid follows, and for the same reason: three panels
    // must not come to explain one absence three ways.
    changedOnBoth: (what: string) => `${what} was changed on both computers.`,
    changedHereRemovedThere: (what: string) =>
      `${what} was changed here and removed on the other computer.`,
    removedHereChangedThere: (what: string) =>
      `${what} was removed here and changed on the other computer.`,
    theOrderOf: (what: string) => `The order of ${what} is different on each computer.`,
    // A row removed on one computer that rows on this one still refer to. The count is
    // how many rows here refer to it.
    removedButLeanedOn: (what: string, howMany: number) =>
      howMany === 1
        ? `${what} was removed on one computer. 1 thing here would also be removed.`
        : `${what} was removed on one computer. ${String(howMany)} things here would also be removed.`,
    madeOnBothComputers: (what: string) => `${what} was made separately on both computers.`,
    // The three values a gradebook keeps about itself, named as a teacher would.
    aThingAboutTheGradebook: (what: string) => `${what} was set differently on each computer.`,
    theName: 'The name of this gradebook',
    theSchoolYear: 'The school year',
    theWayOfTeaching: 'The way this gradebook is set up',
    // Two rows that are each fine on their own and cannot both stand. The other one is
    // named where the merge could say which it was, and "something" is the honest word for
    // the rest: a pair whose other half is a rule rather than a row.
    doNotAgreeWithEachOther: (what: string, other: string | undefined) =>
      other === undefined
        ? `${what} no longer agrees with something that came from the other computer.`
        : `${what} no longer agrees with ${other}, which came from the other computer.`,
  },

  // A change the gradebook would not survive. Reached only by a bug, but a teacher is
  // the one who sees it.
  wouldBeInvalid: (problems: string) =>
    `This change would leave the gradebook invalid: ${problems}`,

  // A table taken out of the app.
  //
  // The class, then what was being read, then the date -- so two downloads from one class
  // on one day do not overwrite each other, and a folder of these sorts into something a
  // teacher can still make sense of next term. The extension is the caller's, because the
  // same table goes out as a spreadsheet or as plain text.
  table: {
    fileName: (name: string, what: string, today: string, extension: string) =>
      `${name}-${what}-${today}.${extension}`,
  },
}
