import { common } from './common'
import { bullets, commaList, count } from './format'

// The spreadsheet: the toolbar above it, the headers around it, the cell menu, and the
// side panel an assignment is set up in.
//
// The words a score is entered in and shown in are not here. They live in ./scores,
// beside the parser that reads them, because what a cell shows and what a cell accepts
// have to agree.
export const grid = {
  // The two shapes of the grades tab, and the switch between them. The label names what
  // the switch chooses rather than what it does, because it is a pair of shapes and not
  // a button.
  layoutSwitch: 'Show grades as',
  // The list arrives lazily; this stands in for the moment it takes to fetch.
  opening: 'Opening',

  toolbar: {
    // What the tour points at when a teacher asks what this screen is for.
    help: common.whatThisTabIsFor,
  },

  // The name and grade columns, the assignment headers, and the class average.
  header: {
    // The grade column's heading. It is a level rather than a grade when the filters
    // are narrowed to a single standard, because a standard has no percent of its own.
    grade: 'Grade',
    level: 'Level',
    // What the grade column covers when the grading period filter is not set. No
    // component reads this entry at present.
    everyGradingPeriod: 'All grading periods',
    // How many rows the grid has, under the Student heading. Also under the Student
    // heading of the printed grid, on the report card tab, and on the first-run roster
    // step through firstRun.roster.studentCount.
    studentCount: (n: number) => count(n, { one: 'student', other: 'students' }),
    // The foot of the grid.
    classAverage: 'Class average',

    // The assignment header's hover. The first line is the title, then this, then the
    // subject, category and standards, one per line.
    due: (date: string, outOf: string) => bullets([`Due ${date}`, outOf]),
    // An assignment worth more than it costs to miss, capitalised for the hover where it
    // is a line of its own. The lower-case form under the header is assignments.extraCredit.
    extraCredit: 'Extra credit',
  },

  // What the grid says about a whole column or a whole row, rather than one score.
  summary: {
    // Nothing to show: no score has been entered that this number could be worked out
    // from. An en dash rather than a zero, which would be a grade.
    none: '–',
    // The class average column's hover, splitting the column three ways.
    counts: (scored: number, missing: number, notGraded: number) =>
      `${String(scored)} scored, ${String(missing)} missing, ${String(notGraded)} not graded`,
    // The level column's hover when the filters are narrowed to one standard: the level
    // reached, the percent behind it, and how much work that rests on.
    rollup: (level: string, percent: string, n: number) =>
      `${level} · ${percent} from ${count(n, { one: 'score', other: 'scores' })}`,
    // Why the grade column is empty while the filters hold several subjects. A course grade
    // is worked out under one subject's categories and their weights, so there is no one
    // number covering two of them -- and a number covering every subject would not be the
    // work on screen. The column stays where it is, saying nothing, rather than coming and
    // going as a filter changes.
    oneSubject: 'A grade covers one subject at a time.',
  },

  // The scores themselves: what a cell announces, and the menu on a right-click.
  cell: {
    // The whole grid, named for a screen reader.
    ariaLabel: (className: string) => `Scores for ${className}`,
    // The corner triangle and the dot, which are marks rather than text, so they are
    // named for anyone who cannot see them. "late" is scores.hover.late.
    hasComment: 'has comment',
    // The input that opens over a cell, which has to say whose score and which
    // assignment because nothing beside it does.
    editing: (student: string, assignment: string) => `Score for ${student} on ${assignment}`,
  },

  // Copying scores out of the grid and pasting them in. Said after the fact rather than
  // asked first, like every other change here: the paste has happened and Ctrl+Z or the
  // arrow in the top bar takes the whole of it back in one step.
  clipboard: {
    // How much arrived. Counted because a paste covers cells a teacher is not looking at,
    // so the number is the only way to see it landed where it was meant to.
    pasted: (n: number) => `Pasted ${count(n, { one: 'score', other: 'scores' })}.`,
    // What did not, and why, in the parser's own words so a pasted "n/a" is refused with
    // the same sentence typing it into a cell would give. One reason rather than all of
    // them: a column pasted into the wrong place fails the same way in every row, and
    // thirty copies of one sentence says no more than one.
    skipped: (n: number, reason: string) =>
      `${count(n, { one: 'cell', other: 'cells' })} skipped: ${reason}`,
    // The error toast after a paste into the grid when no pasted cell parsed as a score,
    // so nothing was written.
    nothingToPaste: 'No scores on the clipboard.',
  },

  // The panel under the cell a teacher is sitting on, saying what that cell will take.
  //
  // Two lists, because the grid has two states and they do not accept the same things. A
  // cell with the ring on it answers to single keys and to the clipboard; a cell with the
  // box open answers to what is typed into it, which is a wider language and depends on
  // how the assignment is scored. Offering either list in the other state would name
  // controls that do nothing there.
  cellHints: {
    // The panel's accessible name while it lists keys or typed forms. Read by a screen
    // reader only.
    ariaLabel: 'Accepted entries',
    // The panel's accessible name when the keys are switched off and it shows only what a
    // docked score earned. Read by a screen reader only.
    scoreAriaLabel: 'Score details',
    // The panel's heading: Keys while the ring is on a cell, Type while the box is open.
    keysTitle: 'Keys',
    typeTitle: 'Type',
    // The keys themselves are the bindings, so a row pairs one with what it does. These are
    // here rather than in the component because a keyboard in another language does not
    // label them these words.
    //
    // Both take whether this is a Mac, because a key cap is a different word there and the
    // app was printing the Windows one on both. The handlers never needed telling apart --
    // every one of them takes Ctrl and Command alike -- so this is only about what is said.
    // The glyphs are the ones printed on the keys themselves, which is what a teacher is
    // looking at while they read the panel.
    del: (mac: boolean) => (mac ? '⌫' : 'Del'),
    chord: (mac: boolean, letter: string) => (mac ? `⌘${letter}` : `Ctrl+${letter}`),
    // Stands where a key cap would for the one entry that is the absence of typing.
    nothing: 'Empty',
    keys: {
      missing: 'Missing',
      // L turns late on across everything selected, and off again once all of it is late.
      late: 'Late',
      excused: 'Excused',
      clear: 'Clear',
      copy: 'Copy',
      cut: 'Cut',
      paste: 'Paste',
    },
    // What the box accepts. These name the forms rather than repeat the example beside
    // them, which is what the example is for.
    typed: {
      points: 'Points',
      outOf: 'Out of the total',
      // Marks out of a total the column does not carry, for the student who sat a shorter
      // version. Named for what it is rather than for the odd case, because a teacher
      // reading the panel is being told what they may type, not what is unusual.
      outOfOwn: 'Out of any total',
      // Beside an example such as "80%", on a percent assignment.
      percent: 'Percent',
      // Beside an example level number, on a level-scored assignment. The range is in the
      // words, so the example beside it is a single level a teacher could type.
      level: (highest: number) => `Level 1 to ${String(highest)}`,
      // Beside an example level label, on a level-scored assignment whose scale has labels.
      levelName: 'Level name',
      complete: 'Done',
      incomplete: 'Not done',
      // Beside a score with a trailing L.
      late: 'Late',
      missing: 'Missing',
      excused: 'Excused',
      // Beside the entry for an emptied box. The same words as cellMenu.clear.
      clear: 'Clear score',
    },
  },

  // Right-click on a cell. Everything the keyboard shortcuts do, for the mouse.
  cellMenu: {
    // Whose cell this is, above the items.
    target: (student: string, assignment: string) => bullets([student, assignment]),
    // The marks. Capitalised as menu items; scores.hover holds the same ideas as the
    // words a cell's hover spells out, which is a different sentence position.
    late: 'Late',
    missing: 'Missing',
    excused: 'Excused',
    // Clear empties the cell and keeps it, which is the promise docs/copy.md makes for
    // the word.
    clear: 'Clear score',
    addComment: 'Add comment',
    editComment: 'Edit comment',
    commentTitle: (student: string, assignment: string) =>
      `Comment for ${student} on ${assignment}`,
  },

  // How the grid looks, behind one button. The key for the shading lives here too: it is
  // not a control, and on the toolbar it pushed the filters onto a second line.
  display: {
    button: 'Display',
    headerColor: 'Header color',
    shade: 'Shade cells by level',
    // Named for what it shows rather than for the panel it shows it in, because a teacher
    // turning it off is turning off the help, not a piece of furniture.
    hints: 'Show editor controls',
    // Shown in the Display menu in place of the shading key, when the class has no level
    // scale.
    noScale: 'No level scale to shade by.',
  },

  // What the grid says when there is nothing to show, and what to do about it. Each one
  // names the screen the fix is on, because the fix is never on this one.
  empty: {
    noStudents: common.empty.noStudents,
    noStudentsBody: common.empty.noStudentsBody,
    goToSetup: common.goToSetup,
    // The grid's empty state when the class has assignments and the filters leave none.
    noMatch: common.nothingMatches,
    noAssignments: 'No assignments yet',
    // The line under "No assignments yet", above the Add assignment button.
    noAssignmentsBody: 'Add one to enter scores.',
  },

  // The side panel an assignment is set up in, and the menu on its header.
  assignment: {
    // The panel's heading, which doubles as its name for a screen reader.
    new: 'New assignment',
    edit: 'Edit assignment',

    // The fields.
    //
    // Name, not Title. What a thing is called is "name" everywhere else in the app -- a
    // class name, a subject name, a report name -- and an assignment saying "Title" made
    // one idea two words. The stored field is still Assignment.title, which nothing a
    // teacher reads goes near.
    title: common.name,
    // What the empty box is, in the words the class name field and the subjects add row
    // use for theirs, rather than an example of a quiz to name.
    titlePlaceholder: 'New assignment',
    dueDate: 'Due date',
    // Shown where the grading period is named, when the due date falls outside every one
    // the class has. Work like that counts toward no period's grade, so the panel says so
    // while the date is being typed.
    noGradingPeriod: 'None',
    scoring: 'Scoring',
    // The four ways an assignment can be marked, as the tabs that choose between them.
    points: 'Points',
    percent: 'Percent',
    levels: 'Levels',
    completeIncomplete: 'Done',
    // The number beside the Points tab, labeled for a screen reader and again in words
    // after the box, which is where a sighted teacher reads it.
    pointsPossibleLabel: 'Points possible',
    pointsPossible: 'points possible',
    scale: 'Level scale',
    chooseScale: 'Choose a scale',
    // A scale offered by name with its levels, so two scales that sound alike can be
    // told apart without opening setup.
    scaleOption: (name: string, levels: readonly string[]) => `${name} (${commaList(levels)})`,
    countsTowardGrade: 'Counts toward grade',
    extraCredit: 'Extra credit',
    // Said under the standards field when the subject has none to offer, so an empty
    // picker is explained rather than simply disabled.
    noStandards: 'No standards for this subject yet.',

    // Added rather than saved: a teacher who has just filled a form wants to know the
    // assignment now exists.
    added: (title: string) => `Added "${title}"`,

    // Making a second assignment from this one, in the same class. The same two choices
    // a list offers, in an assignment's own word for what it holds.
    duplicate: 'Duplicate',
    duplicateEmpty: 'Duplicate without scores',
    duplicateWithScores: 'Duplicate with scores',
    // The toasts after a delete are assignments.deleted and assignments.deletedWithScores.

    // The dialog asked on Save when the scoring of an assignment that already has scores
    // is changed. The scores are converted to the new scoring; a score converted to a
    // level and back returns as the middle of that level's band.
    //
    // The dialog's title, naming the assignment.
    rescoreTitle: (title: string) => `Convert scores for "${title}"?`,
    // The dialog's body: how many scores, the old units and the new, in the words the
    // column header uses for them.
    rescoreBody: (scores: number, from: string, to: string) =>
      `Converts ${count(scores, { one: 'score', other: 'scores' })} from ${from} to ${to}.`,
    // Added to the body when the new scoring is the coarser of the two.
    rescoreCoarse: 'Each score keeps its grade. The original marks cannot be restored.',
    // The body instead, when the new scoring is done / not done, which holds no mark.
    rescoreCleared: (scores: number) =>
      `${count(scores, { one: 'score', other: 'scores' })} cannot be converted and will be erased.`,
    rescoreConfirm: 'Convert',
    // Shown under the points-possible box while the total of an assignment with scores is
    // being edited. No dialog is asked for a change of total alone.
    totalChanged: (scores: number) =>
      `${count(scores, { one: 'existing score', other: 'existing scores' })} will be out of the new total.`,
  },

  // Tagging an assignment with what it assesses.
  standardPicker: {
    add: 'Add standard',
    // The placeholder of the picker's search box, which matches a standard's code or name.
    search: common.search,
    // Shown in the picker when the typed text matches no standard.
    none: common.nothingMatches,
  },
}
