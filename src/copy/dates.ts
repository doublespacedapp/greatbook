// The names of months and weekdays, and the order a date is said in.
//
// The order is here with the names because it is just as much a property of the language:
// "Oct 16, 2026" and "Monday 14 September" are English arrangements, and a locale that
// writes the day first changes this file rather than the code that formats dates.
//
// These are deliberately not toLocaleDateString. src/ui/lib/format.ts explains why, and
// the reason survives the move: a CalendarDate is a day rather than a moment, so the
// string has to be stable whatever the machine is set to.
const monthShort = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

const monthLong = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

const weekdayLong = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export const dates = {
  // A month out of range keeps whatever the date string held, so a damaged date still
  // shows something rather than the word undefined. noUncheckedIndexedAccess is what
  // makes that explicit here.
  monthShort: (index: number, fallback: string) => monthShort[index] ?? fallback,
  monthLong: (index: number, fallback: string) => monthLong[index] ?? fallback,
  weekday: (index: number) => weekdayLong[index] ?? '',
  // Three letters, for a row of days narrow enough that the whole word will not fit and
  // wide enough that an initial should not be asked to do the job. The initials the two
  // log grids use work there because the column position says which T is which; a row of
  // five boxes a teacher ticks has no such help.
  //
  // Sliced from the long names rather than written out, so a language that renames the
  // days renames these too -- which is what weekdayInitial below already does.
  weekdayShort: (index: number) => (weekdayLong[index] ?? '').slice(0, 3),

  // "Oct 16"
  short: (month: string, day: string) => `${month} ${day}`,
  // "September 2026", over a month of the calendar. No comma, unlike the date form: a
  // month and a year read as one thing.
  monthAndYear: (month: string, year: string) => `${month} ${year}`,
  // "Oct 16, 2026"
  withYear: (month: string, day: string, year: string) => `${month} ${day}, ${year}`,
  // "Monday 14 September", the way a heading says a whole date.
  full: (weekday: string, day: string, month: string) => `${weekday} ${day} ${month}`,
  // "Oct 16 to Nov 3, 2026"
  range: (from: string, to: string) => `${from} to ${to}`,

  // "1:30 PM". A clock time is stored as 24-hour "HH:MM" and said as 12-hour here, for the
  // same reason the months above are words rather than toLocaleDateString: a TimeOfDay is
  // what the classroom clock said, not a moment, so the string has to be stable whatever
  // the machine is set to. A locale that says 13:30 changes this file.
  clock: (hour: string, minute: string, meridiem: string) => `${hour}:${minute} ${meridiem}`,
  // The same clock without the meridiem, for the week's blocks. See formatTimeShort: the
  // hours down either edge of the grid carry the AM and the PM, and a block is read against
  // them.
  shortClock: (hour: string, minute: string) => `${hour}:${minute}`,
  am: 'AM',
  pm: 'PM',

  // How long something lasted, as against what the clock said. A block's length, a
  // behavior's, and every minutes figure on the Trends tab come through here.
  //
  // Hours and minutes rather than a count of minutes, because a count stops being a
  // quantity anyone can picture somewhere around ninety: "225 min" of resource room a week
  // is a number a teacher has to divide before it means anything, and it is a number they
  // put in a meeting. The units are on both halves rather than a colon -- "3h 45m" cannot
  // be misread as a clock time, where "3:45" beside a column of real clock times can.
  //
  // Under an hour is minutes alone and a whole hour drops the minutes, so the common short
  // block stays as short as it was.
  duration: (hours: number, minutes: number) =>
    hours === 0
      ? `${String(minutes)}m`
      : minutes === 0
        ? `${String(hours)}h`
        : `${String(hours)}h ${String(minutes)}m`,

  // The boxes a clock time is typed into. The two halves are labeled because they are
  // two-character boxes with nothing in them to say which is which.
  clockField: {
    hour: 'Hour',
    minute: 'Minute',
    // What an empty box is waiting for. Shown only while it is empty, and the minute box
    // shows this only while there is no hour in front of it: once the hour reads, an empty
    // minute box means o'clock and says so with a 00. See TimeField.
    hourHint: 'hh',
    minuteHint: 'mm',
    now: 'Now',
    clear: 'Clear',
    // For a clock field holding no time, in the same words as calendar.behaviors.noTime.
    // No component reads this entry.
    noTime: 'No time recorded',
  },

  // The boxes a date is typed into, and the calendar beside them. Labeled for the same
  // reason the clock's halves are: a two-character box says nothing about which part of a
  // date it holds.
  //
  // The order of the boxes is here rather than in the component, like the arrangements
  // above and for the same reason. English says a date month first, so the field reads
  // month, day, year; a language that says the day first changes this line.
  dateField: {
    order: ['month', 'day', 'year'] as const,
    month: 'Month',
    day: 'Day',
    year: 'Year',

    clear: 'Clear',
    calendar: 'Choose from a calendar',
    previousMonth: 'Previous month',
    nextMonth: 'Next month',
    // The single-letter column heads over the calendar. Taken from the weekday names
    // rather than written out, so a language that renames the days renames these too.
    weekdayInitial: (index: number) => (weekdayLong[index] ?? '').slice(0, 1),
    // Which box, of which date, for a screen reader: "Quarter 1 ends month". Three boxes
    // labeled Month, Day and Year say nothing about which date they belong to when a
    // screen holds several -- a row of grading periods has six.
    boxIn: (what: string, box: string) => `${what} ${box.toLowerCase()}`,
  },
}
