import { common } from './common'
import { count, list } from './format'

// When the class meets, what it is doing, and who is out of the room.
export const calendar = {
  // The toolbar's create action. A plus and the word, like every other tab's, and it does
  // not rename itself once the week has something in it.
  add: 'Add block',

  // The step either side of the date. Words rather than the bare arrows a screen reader
  // would read as nothing, and the sentence changes with the span because "next week" and
  // "next month" are what a teacher pressing it expects to get.
  back: { day: 'Previous day', week: 'Previous week', month: 'Previous month' },
  forward: { day: 'Next day', week: 'Next week', month: 'Next month' },
  today: 'Today',

  // What the week is narrowed to. The label is the shared noun, and the unfiltered state
  // is the shared word for the whole of a set.
  student: common.student,
  everyStudent: common.all,

  // The empty state of the Schedule, for a class with no blocks.
  empty: {
    title: 'No blocks yet',
    body: 'Draw a block on the week, or add one.',
  },

  // A day with nothing on it, said three ways, because the three are different facts and a
  // blank column would be the app declining to say which.
  //
  // There were four. "Class not meeting" went with the day shape behind it: a date the
  // school ran on that this class has no blocks for is a date with nothing on it, and the
  // note the teacher wrote on it -- "Field trip to the aquarium" -- says what it was far
  // better than a stock phrase could.
  nothing: {
    closed: 'No school',
    weekend: 'Not a school day',
    // A school day the class has no blocks on, in a day's column in the Schedule and in Plan.
    nothingSetUp: 'No blocks',
    // Over the class picker above the two switches. "Classes" named the subject of the
    // question and answered none of it -- and read as the picker in the top bar, or as the
    // toolbar's Other classes, both of which mean something else.
    inClasses: 'Mark these classes',
  },

  // What a block says on its face. The time is under the name, and the names of the
  // students come under that where the block is for some of them.
  block: {
    // A block a teacher is drawing, which says how long it is so far. The count is what
    // makes a drag precise enough to trust rather than a guess to be corrected afterwards.
    drawing: (span: string, days: number) => (days > 1 ? `${span} on ${String(days)} days` : span),
    // How long the block is has no entry here. It is formatDuration and nothing else: the
    // wording of a length lives in dates.duration, beside the clock formats, and a second
    // entry wrapping it would be a place for the two to disagree.
    // The accessible name of the block being added, left on the week while the editor is
    // open. takeOffDay is used where the block is on more than one day, and stopAdding
    // where it is on one.
    takeOffDay: (day: string) => `Remove from ${day}`,
    stopAdding: 'Stop adding this block',
    // What the hatch on a block means, for anyone who cannot see a hatch.
    //
    // It was a line of text on the face of the block and is a mark now: with them is what
    // nearly every block is, so as words it printed the ordinary thing under half the boxes
    // on the week, which is a line a teacher stops reading. A mark leaves the exception to
    // be the thing that catches the eye, which is what the exception is for.
    //
    // Still said in words in the document, because a pattern in a background is nothing at
    // all to a screen reader. See the sr-only span in week-grid.
    withoutYou: 'without you',
  },
  // Rules a block has to follow, said where a teacher has just broken one.
  blockBackwards: 'A block must end after it starts',
  // A block that says nothing about what it is. The two dropdowns and the box are three ways
  // to answer one question, so any one of them will do and none of them will not.
  blockNeedsWhat: 'A block needs a subject, an activity, or a name',
  blockBackwardsDates: 'A block must stop on or after it starts',

  // How much of the calendar is on screen, as the switch at the start of the toolbar.
  //
  // "Show the calendar by" rather than the other tabs' "Show grades as", because these
  // three are not three shapes of one thing the way a spreadsheet and a list are: they are
  // three amounts of calendar. The three words repeat dates.dateField.day and .month, which
  // name the boxes of a date field and are a different idea wearing the same word.
  span: {
    label: 'Show the calendar by',
    day: 'Day',
    week: 'Week',
    month: 'Month',
  },

  // Which of the two readings of the calendar is on show.
  //
  // The same switch the four data tabs use for their spreadsheet and their list, at the
  // start of the toolbar where those sit: a teacher reading the tabs side by side meets
  // one control for "which way am I looking at this", and a dropdown here would have been
  // the odd one out. It leads the whole row, ahead of the date, because the mode decides
  // what the date is a date of.
  //
  // Drawn as glyphs, so these two words are read on a hover and by a screen reader rather
  // than off the bar. They still have to be right: the hover is where a teacher who cannot
  // tell the two pictures apart finds out which is which.
  //
  // "Show" rather than "View", which is what the app calls a tab, and rather than "Mode",
  // which is not a word a teacher uses about their own week.
  mode: {
    label: 'Show',
    schedule: 'Schedule',
    plan: 'Plan',
  },

  // What the class is doing in each block, and the work that comes out of it.
  plan: {
    // The two boxes. Named for what a lesson-plan template asks for, because a teacher
    // copying from one should find the same words here.
    //
    // There was a third, for homework. It went: homework a teacher sets is an assignment,
    // and the list below already holds those.
    objective: 'Objective',
    activities: 'Activities',
    // What a block with nothing written in it says. A sentence rather than a blank card,
    // so the block reads as unplanned rather than as missing.
    nothingYet: 'Add a plan',
    // The whole-day note, in the same words as calendar.dayNote, which is the entry the
    // note box reads. No component reads this one.
    dayNote: 'Day note',
    // What this meeting covers, and the work that came out of it.
    standards: 'Standards',
    addStandard: 'Add standard',
    // Just the noun. It was "Assignments set here", which was three words doing the work of
    // one: the panel is about this meeting, so "here" is the only place it could mean.
    workSetHere: 'Assignments',
    // Two ways to fill that list, because there are two cases and the commoner one was
    // missing. Work made here and now is "Add", which is the verb this app uses wherever
    // something new is being made. Work the class already has is "Choose", which is the
    // word it uses wherever something existing is being picked out of a list -- and
    // without it the only way to record an existing quiz was to make a second copy of it.
    addWork: 'Add assignment',
    chooseWork: 'Choose assignment',
    // The search box in the Choose assignment list, and what the list says when the typed
    // text matches no assignment. Both are the shared words.
    findWork: common.search,
    noWorkMatches: common.nothingMatches,
    noWorkSetHere: 'None yet',
    // Facts the app already holds, shown under the boxes rather than typed into them.
    nextTime: (what: string) => `Next ${what}`,
    gradingPeriod: 'Grading period',
    // The scope band, which is the one sentence that makes one tab safe for two modes:
    // the block editor changes every week, and this changes one day.
    //
    // Named by the weekday rather than "this lesson only", because the risk being guarded
    // against is a teacher believing they are editing the block -- and the block editor is
    // reached from the same card. A weekday is the plainest way to say which one this is.
    thisDayOnly: (day: string) => `${day} only.`,
    editTheBlock: (what: string) => `Edit ${what} on every week`,
    // Sliding a lesson on. The button says where it is going, so nothing has to be guessed
    // before it is pressed.
    moveOn: (day: string) => `Move to ${day}`,
    // For a plan whose block has no later meeting. No component reads this entry.
    moveNowhere: 'No later meeting',
    // For after a plan is moved: the day it went to and the number of later plans that
    // moved along with it. No component reads this entry.
    moved: (day: string, others: number) =>
      others === 0
        ? `Moved to ${day}.`
        : others === 1
          ? `Moved to ${day}, with 1 later plan.`
          : `Moved to ${day}, with ${String(others)} later plans.`,
    // An empty state for Plan, for a class with blocks and no plans. No component reads
    // this entry.
    empty: {
      title: 'No plans yet',
      body: 'Choose a block to plan it.',
    },
    // The empty state of Plan for a class with no blocks. The body names the mode where a
    // block is added.
    noBlocks: {
      title: 'No blocks to plan',
      body: 'Add a block in Schedule first.',
    },
    // How much of a date has been planned, under the row of dots that says the same thing
    // as a picture.
    //
    // The bare figures. Five cells across a week are read as a column, and the two numbers
    // are what makes two dates comparable at a glance -- which a word like "most" would
    // throw away, and which a sentence in every cell would bury under four words of
    // furniture per date. A date with nothing on it reads "0 of 5" for the same reason:
    // one shape all the way down, so the eye compares the figures rather than sorting
    // words from numbers first.
    covered: (planned: number, meetings: number) => `${String(planned)} of ${String(meetings)}`,
    // What a screen reader says for one date of the month.
    //
    // The dots carry no text and the figures beside them are two numbers with no noun, so
    // this is the only reading of the cell there is. It names the date because the cell
    // says only the number, and the weekday is up in the heading rather than in the cell.
    monthCell: (day: string, planned: number, meetings: number) =>
      `${day}. ${String(planned)} of ${count(meetings, { one: 'class', other: 'classes' })} planned.`,
    // One dot in a month cell, on its hover and to a screen reader.
    //
    // The block first and what the lesson is for after it, because on a month the dots down
    // a date are told apart by which class they are. A meeting with nothing written says so
    // in the words the rest of Plan uses for it, rather than trailing off after the name.
    monthDot: (what: string, objective: string | undefined) =>
      objective === undefined ? `${what} · Add a plan` : `${what} · ${objective}`,
    // The grip at the head of a plan's row on the day, as its hover and its accessible name.
    // A drag is the only way a plan moves; see movePlanTo.
    moveThis: 'Drag to move',
  },

  // What happened, drawn over when the class meets.
  //
  // The calendar is the only screen that can answer when in the day something happened: the
  // behaviors grid is one column a day, and a day is where the answer lives. A teacher who
  // suspects the calling out comes off the transition into independent work can see it here
  // and nowhere else.
  //
  // Off unless asked for, and absent altogether for a class that keeps no behavior log.
  behaviors: {
    // The dropdown's own label, which sits on the trigger beside the chosen answer the way
    // every other filter on this toolbar does. The tab's word, so a teacher can see which
    // tab the marks came from and which one a press will take them to.
    label: common.behaviors,

    // What the trigger says with neither kind ticked. "None" rather than "Off", because a
    // teacher reads the row as "Behaviors: none" rather than as a switch that has been
    // thrown -- and because this is the one picker in the app whose empty list means
    // nothing rather than everything, so it must not say All.
    //
    // There is no word for "both" here, and no "all": the picker counts what is ticked, and
    // with two kinds ticking both is what all of them means. The kinds' own names come from
    // the behaviors catalog, so this screen and a record cannot come to disagree about them.
    none: common.none,

    // The hover on a block and on a symbol. The kind in words as well as in color and
    // direction, because neither says anything to a teacher who cannot see them.
    //
    // The student first, because on a calendar the question a mark raises is who: the
    // behaviors tab is already arranged by child and this one is not.
    said: (student: string, names: string[], kinds: string[]) =>
      `${student} · ${list(names)} · ${list(kinds)}`,
    // When it happened, where a time was noted. Separate from the sentence above so a
    // record without one simply has one fewer line rather than a dangling preposition.
    at: (time: string) => `at ${time}`,
    // How long it lasted has no entry here either, for the reason block.minutes has none:
    // a length is written by formatDuration and nowhere else.

    // The last line of the hover on a behavior block and on a behavior symbol. Pressing
    // either opens the record in the Behaviors tab.
    opens: 'Edit in Behaviors',

    // A record with no time on it, on its symbol's hover in the month. The month draws
    // these at the left of its row; the day and the week leave them out. The same words as
    // dates.clockField.noTime and the data table's.
    noTime: 'No time recorded',
  },

  // The two tracks either side of what the class is doing.
  //
  // "All in class" rather than "Everyone here", because the app's word for the whole of a
  // set is already All -- it is what every filter says when it is not filtering, and a
  // second word for the same idea is a second word to learn.
  // The two halves each day is drawn in, headed under the day's own name.
  //
  // Labelled at all, which the lane they replace never was: a dashed strip down the side of
  // every column, holding some of the blocks and not others by a rule nothing on the screen
  // stated, is a division a teacher has to work out rather than read. The words are the
  // block editor's own -- see panel.inTheRoom -- so the question the column asks and the
  // question the editor asks are recognisably the same question.
  tracks: { inRoom: 'In class', away: 'Out of class' },
  allInClass: 'All in class',
  // The same track with the tab narrowed to one child, where "all" is one person. Narrowed,
  // the gaps are that child's own: the week answers when they are here, not when nobody in
  // the class is out.
  inClass: 'In class',
  outOfClass: 'Out of class',

  // The mark on a block whose turns are more than a week apart, which is the one thing
  // about recurrence a teacher cannot see off the week in front of them.
  //
  // The number is on the mark rather than only in the hover, because "↻" alone says a
  // block is unusual without saying how, and two characters fit where a sentence does not.
  // Read out in full by a screen reader and on hover.
  comesRound: {
    mark: (n: number) => `↻${String(n)}`,
    said: (n: number, unit: 'weeks' | 'months') =>
      unit === 'weeks'
        ? n === 2
          ? 'Every other week'
          : `Every ${String(n)} weeks`
        : n === 2
          ? 'Every other month'
          : `Every ${String(n)} months`,
  },

  // The teacher's other classes, drawn behind this one's week.
  //
  // "Other classes" rather than "Classes", which is what the picker in the top bar means:
  // that one changes which class the whole app is about, and this one only adds to what is
  // drawn. The two sit a few inches apart and must not read as the same question.
  others: {
    button: 'Other classes',
    showing: (n: number) => `${String(n)} other ${n === 1 ? 'class' : 'classes'}`,
    // The line at the head of the Other classes popover, over the list of classes.
    hint: "Not counted in this class's minutes.",
    // The second line of the hover on a block drawn from another class, in the day, the
    // week and the month. It names the class and says where the block is edited; these
    // blocks do not answer a press. See Elsewhere.
    from: (className: string) => `From ${className}. Edit it in that class.`,
  },

  // Which hours the grid shows, where a teacher wants hours other than the school day the
  // app assumes. Kept per class, because the one teacher who needs this is the one whose
  // classes do not all run at the same time of day.
  hours: {
    button: 'Hours',
    // The same two words the block editor labels a pair of clock times with, because they
    // are a pair of clock times. Their own entries rather than the panel's: one group of
    // copy reaching into another is how a change to a block's form comes to reword a
    // toolbar, and a parameter carrying English is what a locale cannot work with.
    from: 'From',
    to: 'To',
    // No Reset. Each end clears on its own -- the field's own Clear button -- and clearing
    // both is the same thing a Reset would have done, so it was a third control for what
    // the two already do.
    // How many blocks the chosen hours are leaving out, beside the button.
    //
    // The one thing on screen that says a block exists, once the hours have hidden it: the
    // grid is the only way to a block, so a teacher who narrowed the hours in September and
    // forgot would otherwise have nothing to tell them in March.
    hiding: (n: number) => `${count(n, { one: 'block', other: 'blocks' })} outside`,
    // A pair of hours the wrong way round. The control does not refuse it -- it says so and
    // keeps the last good answer, which is what every other field in the app does.
    backwards: 'The selection must end after it starts',
  },

  // Taking a block back off the week. The block is named because a teacher pressing this
  // has a whole week in front of them and needs to know which one went.
  removed: (name: string) => `Removed ${name}`,
  // The toasts after the three narrower removals of a repeating block, one for each answer
  // in the remove menu: this occurrence only, this and all following moved a week later,
  // and all following removed.
  dropped: {
    skipIt: (name: string) => `${name} skipped once`,
    moveTheRest: (name: string) => `${name} and all following moved a week`,
    endItHere: (name: string) => `${name} stops here`,
  },

  // What a teacher wants at half past ten. Three labels rather than one sentence, because
  // which of the three is there depends on the time: a day has no next block at the end of
  // it and nobody out at the start of it.
  now: 'Now',
  next: 'Next',
  until: (time: string) => `, until ${time}`,
  at: (time: string) => ` at ${time}`,
  backAt: (who: string, time: string) => `${who}, back at ${time}`,

  // The placeholder and accessible name of the note box in a day's marks, between the two
  // buttons that mark the day as having no school.
  dayNote: 'Day note',
  // The day's own heading in the week, which opens the controls above. Named after what
  // pressing it does rather than what it shows, because what it shows is already read: a
  // screen reader saying only "Monday" for a button gives no reason to press it.
  markDay: (day: string) => `Mark ${day}`,

  // The month, which is the calendar.
  month: {
    // The toolbar button that opens the marks over a run of dates a drag picked up. The
    // same verb the week's day heading uses, over a count rather than a weekday name.
    //
    // The count is what matters: a run from a Friday to a Monday is two days off, not four.
    markChosen: (n: number) => `Mark ${count(n, { one: 'school day', other: 'school days' })}`,
    // A grading period starting on a date, drawn across the calendar. Free, because the
    // class already keeps its periods with their dates.
    begins: (name: string) => `${name} begins`,
    // What a cell could not fit of the things that make its day different. Short, and not
    // integrity's "and 3 more": a month cell is an inch wide and the line has to leave room
    // for the names it is counting.
    andMore: (n: number) => `+${String(n)} more`,
  },
  // Setting a block up, typed. The panel's own words; the nouns it shares with the rest of
  // the app -- subject, name, students -- come from common.
  panel: {
    newBlock: 'New block',
    editBlock: 'Edit block',
    // How often the block comes round, which is the block's own answer rather than a
    // property of a schedule it belongs to. The word every calendar uses, because this is
    // the control teachers already know from every calendar they use.
    repeats: 'Repeats',
    // The two answers, and there are only two. It was a list of three -- on these days, on a
    // day of the cycle, just once -- which made the kind of repetition a thing to choose
    // before the days could be ticked, and made the two kinds of day exclusive when a block
    // can perfectly well be on Mondays and on every C day. The days themselves are the rest
    // of the question, and they are asked underneath.
    doesRepeat: 'Repeats',
    justOnce: 'Does not repeat',

    // "Days" rather than "Repeats on", because the boxes are the days themselves and a
    // label describing the control rather than its contents reads as instructions.
    days: 'Days',
    cycleDay: 'Days of the cycle',
    // What a block that is on nothing needs to be told. It saves to no day and would be
    // drawn nowhere, so it is refused here rather than saved and lost.
    pickADay: 'Choose at least one day.',
    // The error under the date of a block that does not repeat and is dated to a Saturday
    // or a Sunday. The schedule draws no weekend, so the panel refuses the date.
    notASchoolDay: 'Choose a school day.',
    // The headings of the three groups of fields in the block panel. whatItIs is over the
    // subject and activity, whenItHappens over the times, days and dates, and whoItIsFor
    // over the students, the place, the teacher and the other adults.
    whatItIs: 'Block',
    whenItHappens: 'Time',
    whoItIsFor: 'People',
    // The label over the number and unit of a repeating block's interval. everyWord sits
    // beside the number, and weeks and months are the unit: "Every 2 weeks".
    howOften: 'Interval',
    everyWord: 'Every',
    weeks: (n: number) => (n === 1 ? 'week' : 'weeks'),
    months: (n: number) => (n === 1 ? 'month' : 'months'),
    // The line under the interval of a monthly block, saying which of the month's weekdays
    // it falls on: the second Monday rather than the 14th.
    sameWeekOfMonth: (nth: number) =>
      `On the ${nth === 1 ? 'first' : nth === 2 ? 'second' : nth === 3 ? 'third' : nth === 4 ? 'fourth' : 'fifth'} such day of each month.`,
    // The stretch of calendar the block runs over, which is how a class changes at the
    // semester: one block stops and another starts. "Stops" rather than "Ends" because a
    // block that is still running has no end, and blank is the ordinary answer.
    starts: 'Starts',
    stops: 'Stops',
    from: 'From',
    to: 'To',
    // The second of the two things a block can be, and the one control that both chooses one
    // and adds one -- which is what the contacts panel does with contact methods. The picker
    // says how to add, in common.picker.
    //
    // "Activity" rather than "Time out of class", which is what this was called while it was
    // the only way to say a student had left the room. It is not that any more: whether
    // anybody leaves is the toggle under Who, and the list is now the neutral one it always
    // wanted to be -- Speech and OT sit in it beside Assembly, Lunch and Prep, and the word
    // over it has to fit all six. See the note on Pullout in the schema, which has been
    // arguing with its own noun since the day it was written.
    anActivity: 'Activity',
    // What each picker says with nothing chosen. Not "Choose one": either may be left alone,
    // and a placeholder that reads as an instruction makes an optional field look like a
    // missed one.
    noSubject: 'No subject',
    noActivity: 'No activity',
    // The box for what the teacher wants this one block called, which is on screen whatever
    // else the block names.
    //
    // "Label" rather than "Name", which is what it was called and which claimed too much.
    // A name is what a thing is; this is what one block is shown as instead of the subject
    // and activity it still counts towards -- "Fall assembly" over a block that is Reading
    // and an Assembly. A teacher meeting a box called Name above an empty subject picker
    // reasonably typed the lesson's name into it, which is the list's job and not this
    // box's. Label is a tag on something already named, which is what this is.
    //
    // Not "Call it" or "Show it as", both of which read as an instruction where the two
    // boxes beside it -- Label and Note -- are nouns for what is in them.
    label: 'Label',
    // "Optional" rather than an instruction, because it is: most blocks are called after
    // their subject and never need this.
    nameOptional: 'Optional',
    // The line under the Label box at the foot of the block panel, saying what a label does.
    labelWins: 'Replaces the subject and activity.',
    // The placeholder of the Students picker in the block panel while it holds named
    // students. The shared word; the picker's accessible name is panel.students.
    findStudent: common.search,
    // The heading over the answers when a repeating block is removed from the block panel.
    // It names the date of the occurrence that was opened.
    removeWhich: (date: string) => `Remove ${date}:`,
    // The same heading in the menu over a selection of blocks, which gives a count because
    // the selection may span several dates.
    removeChosen: (blocks: number) =>
      blocks === 1 ? 'Remove 1 block:' : `Remove ${String(blocks)} blocks:`,
    // The toast after a selection of blocks is removed, beside its undo.
    droppedChosen: (n: number) => (n === 1 ? 'Removed 1 block.' : `Removed ${String(n)} blocks.`),
    justThisOne: 'Only this block',
    moveTheRest: 'Shift schedule by a week',
    endItHere: 'All following occurrences',
    allOfIt: 'All occurrences',
    // The heading over the answers when an edit to a repeating block is saved from the
    // block panel, and when one is dragged to a new time. It names the date of the
    // occurrence that was edited, and is worded to match removeWhich.
    changeWhich: (date: string) => `Edit ${date}:`,
    // The same heading where several blocks were dragged together, which gives a count
    // because the blocks may be on different days.
    changeWhichMany: (blocks: number) => `Edit ${String(blocks)} blocks:`,
    // Named the way the rows above it are, which is what keeps the two menus recognisably
    // one choice -- and, since the edit menu lost its "shift by a week" row, what keeps its
    // three answers three different sentences. Worded "only this block" here as well, this
    // one read the same as justThisOne and the menu offered the same words twice.
    thisAndTheRest: 'All following occurrences',
    everyOne: 'All occurrences',
    // One weekday of a block that meets on several, named by the day and worded to sit
    // beside the two rows about every day: "All following Tuesdays", "All Tuesdays".
    thisWeekdayOnward: (day: string) => `All following ${day}s`,
    thisWeekday: (day: string) => `All ${day}s`,
    // Which children the block is for: all of them, none of them, or the ones named.
    //
    // "Students" rather than "Who", which was right while the only answers were the class
    // and some of it and became wrong when None arrived: a row headed Who whose answer is
    // None reads as a block belonging to nobody, where what it means is a block with no
    // children on it. There are two rows about who is there now, and naming this one for
    // the people it is about is what keeps it apart from the one below it.
    students: 'Students',
    // The label of the row saying whether the block's students are in the room, with its
    // two answers. The same word as the Place column of the data table.
    where: 'Place',
    inTheRoom: 'In class',
    away: 'Out of class',
    // The label of the row saying whether the teacher is with the block's students, with
    // its two answers. A separate row from Place: the class is at Art whether or not the
    // teacher went too. The same words as the Teacher column of the data table.
    you: 'Teacher',
    withThem: 'With class',
    notWithThem: 'Elsewhere',
    // Whether Plan draws the block, for a block the teacher is at and plans nothing for:
    // recess, lunch duty, a prep period. Asked as a yes-or-no question because that is what
    // it is -- unlike the two rows above, neither answer is a thing that happens.
    addToPlanner: 'Add to planner',
    plannerYes: 'Yes',
    plannerNo: 'No',
    // The other adults in the room, from the class's own list. The word the Setup list uses,
    // so the list and the picker that reads it are called the same thing.
    otherAdults: 'Other adults',
    // The placeholder of the Other adults picker: noAdults while the block names no adult,
    // and findAdult, the shared word, once it names one.
    noAdults: 'None',
    findAdult: common.search,
    note: 'Note',
  },

  // The Setup panel: the lists the week is written in, which is the part of a schedule
  // that is vocabulary rather than a week. The switch that turns the tab on is not here --
  // it sits under Class with the other three, because what it decides is which tabs a
  // class has rather than anything about schedules.
  setup: {
    // The class's own list of the things that are not a subject: speech, OT, resource room,
    // band, lunch, an assembly, work-study.
    //
    // "Activities", which is the word the block editor's own dropdown uses, so the list and
    // the picker that reads it are called the same thing. It replaced "Out of class", which
    // said where rather than what and was wrong about half the rows: an assembly and a
    // reading group on the rug are activities the class is in the room for, and whether
    // anybody leaves is a separate toggle on the block.
    //
    // Not "Services", which is what this was first called. Service is exactly the right word
    // for speech, OT and ELL -- it is the term the paperwork uses, and those are the rows
    // with minutes attached -- and the wrong word for a band lesson or an athletics
    // dismissal, which are most of the secondary cases.
    //
    // The rows are called pullouts in the code, the way a class is a Section and a grading
    // period is a Term: the schema's noun and the teacher's are allowed to differ, and only
    // one of them is read by a teacher.
    pullouts: 'Activities',
    pulloutName: 'Name',
    // The accessible name of the box and the button in the last row of the Activities list.
    addPullout: 'Add activity',
    // The toast when an activity is added or renamed to a name the list already has.
    activityTaken: (name: string) => `An activity named "${name}" already exists.`,
    // The people, where the list above is the things. Kept the same way and for the same
    // reasons: a name typed onto each block separately cannot be counted, cannot be
    // renamed in one place, and reads as two people the week somebody spells it
    // differently -- which is what the note on a block was being used for.
    //
    // "Other adults" rather than "Staff", which claims an employment relationship the app
    // cannot know: a parent volunteer and a student teacher are neither staff nor
    // specialists, and are exactly who a teacher wants to write down.
    adults: 'Other adults',
    adultName: 'Name',
    // The heading of the column for what an adult does, and the hover on that heading.
    adultRole: 'Role',
    adultRoleHint: 'Optional',
    // The accessible name of the box and the button in the last row of the Other adults
    // list.
    addAdult: 'Add adult',
    // The toast when an adult is added or renamed to a name the list already has.
    adultTaken: (name: string) => `An adult named "${name}" already exists.`,
    // The toast after an adult who is named on blocks is removed from the list. Removing
    // an adult is not refused; the blocks stay and no longer name them.
    adultRemoved: (name: string, blocks: number) =>
      blocks === 1
        ? `Removed ${name} from the list and 1 block.`
        : `Removed ${name} from the list and ${String(blocks)} blocks.`,
    // The heading of the column for the minutes an activity requires each week, and the
    // hover on that heading.
    minutesPerWeek: 'Minutes a week',
    minutesPerWeekHint:
      'Blank if none required. Applies to every student without their own figure.',
    blocks: 'Blocks',

    // The heading of the column for one student's own figure, where it differs from the
    // class-wide one, and the hover on that heading.
    perStudent: 'Per student',
    perStudentHint: 'For a student with a different requirement.',
    // How many children the activity concerns, read at a glance on the closed row.
    //
    // The children on it, not the ones with a figure of their own, which is what it counted
    // first: an activity whose children are all read against the class's figure counted none
    // of them, so a row with a child on it read as empty from the outside and the list looked
    // like it had lost them.
    perStudentSet: (n: number) =>
      n === 0 ? 'Add' : count(n, { one: 'student', other: 'students' }),
    // Beside a student who has no figure of their own, in the per-student rows of an
    // activity. Their minutes are read against the class-wide figure.
    sameAsClass: 'Same as class',
    // The line at the head of the per-student rows of an activity with no class-wide figure.
    noClassFigure: 'No minutes required yet.',
    // The placeholder and accessible name of the student picker in the last per-student
    // row, and the second half of the accessible name of the minutes box beside it.
    addStudentMinutes: 'Add student',
    // A child owed the service who is on no block yet. Said plainly, because this is the
    // case the screen exists to catch: nothing scheduled reads as the whole amount short.
    nothingScheduled: 'Nothing scheduled yet',
    // Goes inside common.removeThing, which supplies the verb: "Remove the minutes set for
    // Maya Torres". What goes is the figure, not the child -- a label naming only the child
    // would read as removing them from the class.
    clearStudentMinutes: (who: string) => `the minutes set for ${who}`,
    // The toast when the remove control is pressed for a student who is in the per-student
    // rows because a block names them, and so has no figure to remove. onABlock is its
    // title and onABlockFix its description.
    onABlock: (who: string) => `${who} is on a block for this activity`,
    onABlockFix: 'Remove them from the block in Calendar, or set their own minutes.',
    showTheWeek: 'Show the week',

    // The rotation, which is the only thing left in Setup about when the class meets:
    // every block says its own days and dates, so there is no list of schedules.
    rotation: 'Rotation',
    // The line under the Rotation heading in Setup.
    rotationHint: 'For A/B or numbered days.',
    rotationName: 'Rotation',
    // The label and accessible name of the box holding the rotation's name.
    rotationNameLabel: 'Name',
    // The toast that asks before a rotation is turned off, beside its confirming action.
    // The toast after a rotation is turned off, which carries Undo.
    removedRotation: (name: string) => `Turned off ${name}. Its blocks stop showing.`,
    // The button that gives the class a rotation, shown while it has none.
    onACycle: 'Uses a cycle',
    cycleDays: 'Days in the cycle',
    // The heading over the boxes naming each day of the rotation: A to G, or 1 to 6. One
    // box per day.
    dayNames: 'Day names',
    dayNamesHint: 'Leave blank to number them.',
    dayName: (n: number) => `Day ${String(n)} of the cycle`,
    // The label of the date the rotation is pinned to. cycleStartsAs follows it, over the
    // day of the cycle that date is.
    cycleStartsOn: 'Cycle starts on',
    cycleStartsAs: 'and that day is',
  },
}
