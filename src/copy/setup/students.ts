import { firstRun } from '../first-run'

// The roster: the order it is read in, the three parts of a name, and the two ways more
// students arrive.
export const students = {
  // The description under the Students panel's title: how many are in this class, and a
  // second sentence when the roster is already in last-name order.
  //
  // The second sentence is here rather than a hover on the Sort button, because it is true
  // exactly when that button is switched off, and a switched-off control never reports a
  // hover. Assembled here rather than in the panel: a second language may not join two
  // sentences with a space, and may not put them in this order.
  description: (n: number, className: string, inOrder: boolean) =>
    inOrder
      ? `${String(n)} in ${className}. Sorted by last name.`
      : `${String(n)} in ${className}.`,

  // The order teachers reach for most, offered as one button rather than a drag per
  // student. Dragging still wins afterwards; this only sets a starting point. `sorted` is
  // the toast after the button is pressed.
  sort: 'Sort A to Z',
  sortHow: 'A to Z by last name, then first',
  sorted: 'Sorted by last name.',

  // The columns. A name is kept in three parts so a roster can be read back in either
  // order, and each part is a column of its own.
  first: 'First',
  middle: 'Middle',
  last: 'Last',
  status: 'Status',
  firstName: 'First name',
  middleName: 'Middle name',
  lastName: 'Last name',

  // Whether a student is still in this class. Leaving is not the same as never having
  // been here: both keep the work they did.
  active: 'Active',
  withdrawn: 'Withdrawn',
  transferred: 'Transferred',

  // Taking a student out of one class. They stay in the gradebook, so the class is named.
  removeFrom: (name: string, className: string) => `${name} from ${className}`,
  removed: (name: string, className: string) => `Removed ${name} from ${className}.`,

  none: 'No students yet.',

  // The label for adding one student at a time. No component reads it at present; the add
  // row under the roster uses the three labels below.
  addOne: 'Add student',
  newFirstName: 'New student first name',
  newMiddleName: 'New student middle name',
  newLastName: 'New student last name',

  // The label over the paste box under the roster, where several names are added at once.
  addMany: 'Add several',
  addManyHelp: firstRun.roster.help,

  // What the pasted text was read as, before any of it is written.
  toAdd: (n: number) => `${String(n)} to add`,
  addTo: (className: string) => `Add to ${className}`,

  // The split beside the box, in the words first run uses for the same box, because it is
  // the same box: a paste on the left and every name it made on the right, each part in a
  // field a teacher can correct before anything is written.
  split: firstRun.roster.split,
  namePart: firstRun.roster.namePart,
}
