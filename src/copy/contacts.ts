import { common } from './common'

// The initials down the grid's column headers. The same Sunday-first array the behaviors
// grid keeps, and here for the same reason: these belong with the weekday names in
// dates.ts, and the two grids that say them are the only things that do.
const weekdayInitials = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

// Who has been contacted: the term at a glance, the log read before a meeting, and the day
// panel a contact is actually written in.
//
// The grid and the list are the same records twice, so the words that name a record are
// shared between them and the ones that describe a layout are not.
export const contacts = {
  // The button that opens today's panel, and the name a screen reader gives the layout
  // switch. Said on other tabs too and repeated here rather than shared, because
  // src/copy/common.ts holds only words agreed as one idea everywhere.
  //
  // Record, not Log. Log is still the noun for what the tab holds -- the contact log --
  // but the verb is Record here and on the behaviors tab, which are the two tabs where a
  // teacher writes down something that happened rather than adding something new.
  record: 'Record contact',
  showAs: 'Show contacts as',

  // Taking a contact back out. The method is named because a teacher pressing this has
  // several rows in front of them and needs to know which one went.
  removed: (name: string) => `Removed ${name}`,

  grid: {
    // The column this tab exists for. "Last" rather than "Last contacted" because the
    // header sits over dates in a narrow column and the dates say the rest.
    last: 'Last',

    // A child nobody has reached yet. Said in words rather than left blank, because a
    // blank cell reads as missing data and this is a fact.
    never: 'Never',

    // The row's count, beside the name and sticky with it. What it counts is the grading
    // period on show rather than the year, which the grid's own period filter already
    // says, so the column needs no word of its own for it.
    total: 'Total',

    weekdayInitial: (index: number) => weekdayInitials[index] ?? '',

    // Said in words as well as in color, because the tint and the dot mean nothing to
    // anyone reading the grid through a screen reader. An empty cell says so rather than
    // saying nothing, so tabbing across a quiet week is not silence.
    cell: (name: string, date: string, count: number) => {
      if (count === 0) return `${name}, ${date}, no contact`
      if (count === 1) return `${name}, ${date}, 1 contact`
      return `${name}, ${date}, ${String(count)} contacts`
    },
  },

  log: {
    label: 'Contacts',

    // The name shown on a row of the log whose student is no longer in the gradebook.
    departed: 'Former student',

    // Who was spoken to, following the method on a row. The separator leads rather than
    // joins because the part can be absent, and it is part of what the row says rather
    // than something the markup adds around it.
    withPerson: (who: string) => ` · ${who}`,

    // Which contact a row's edit and remove buttons act on. Two names, because the log
    // runs across every child in the class and the method alone would not say whose.
    contactFor: (method: string, student: string) => `${method} for ${student}`,

    // The log with no contacts in it, in the list layout.
    empty: {
      title: 'No contacts yet',
    },
  },

  panel: {
    // The panel is one of two screens at a time: a child's day, which is read, and one
    // contact, which is written.
    //
    // The date box on the contact screen, beside the student. Both belong to the contact,
    // so changing either on a contact that exists moves it.
    date: 'Date',
    // Under the contact screen's heading: who the contact is about and the day it is on,
    // which follow the two boxes below it as they are changed.
    about: (student: string, day: string) => `${student} · ${day}`,

    // The day screen with nothing on it, which is what is left when its last contact is
    // removed.
    nothing: 'Nothing recorded on this day.',
    // The day screen's button for a new contact on a day that already has some. A day with
    // none says addTitle instead.
    another: 'Record another',

    // The name of the list on the day screen: what is down for this child on this day.
    //
    // Recorded, not logged. Log stays as the noun for what the tab holds -- the contact
    // log -- but the verb is Record, matching the button that opens this panel and the
    // behaviors panel that does the same job. Written out rather than shared with that
    // one, for the reason given above `record`: two sibling areas do not read each other,
    // and common.ts holds only words agreed as one idea everywhere.
    recorded: 'Already recorded',

    // The contact screen's heading. One form adds a contact and edits one, and the heading
    // says which. addTitle is the same words as `record`, the button that opens the panel.
    addTitle: 'Record contact',
    editTitle: 'Edit contact',
    // The second of a new contact's two finishing buttons. Save closes the panel; this one
    // saves and leaves the panel open for the next contact.
    addAndContinue: 'Save and record another',

    // The picker says what to do rather than naming the field again, because the field is
    // already labeled beside it. It offers adding, since a teacher meets a new way of
    // reaching a family in the middle of writing one up rather than before they start.
    chooseMethod: 'Choose or add a contact method',

    // Who was actually spoken to. The field takes whatever a teacher would say out loud,
    // and the label says so, so it carries no example placeholder: a hint that repeats
    // what the label already covers is one more thing to read past.
    contacted: 'Contacted',

    note: 'Note',

    // Putting the clipboard into the note, for the ordinary case of writing up a call from
    // an email that is already open. The word is Paste, which is what the grades grid's
    // cell menu calls the same act.
    pasteNote: 'Paste',
    // What the button adds to, said in its accessible name because the word Paste alone
    // does not say which of the panel's boxes it fills.
    pasteNoteLabel: 'Paste into the note',
    // The toast shown when the Paste button gets no text: the clipboard is empty, was
    // refused, or is not available to the page.
    notePasteFailed: 'No text on the clipboard.',
  },

  empty: {
    noStudents: {
      title: common.empty.noStudents,
      body: common.empty.noStudentsBody,
    },
    // The tab for a class with no grading periods. The body follows the title, which
    // names what "them" refers to.
    noGradingPeriods: {
      title: common.empty.noGradingPeriods,
      body: 'Add them in Setup.',
    },
  },
}
