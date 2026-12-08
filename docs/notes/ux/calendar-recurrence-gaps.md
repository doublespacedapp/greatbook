# Calendar: what recurrence still needs from the interface

Written after moving recurrence onto the block, so that what is missing is recorded rather
than remembered.
The model and the resolver are complete; this is a list of places where the screen does not
yet say what the document knows.

Ordered by what a teacher loses when it is wrong, not by how much work it is.

## The rules the interface has to make visible

Three rules decide when a repeating block happens, and a teacher cannot derive any of them
from one week on screen.

A closure passes a turn on; a day the class was out spends it.
A snow day on a biweekly band lesson moves that lesson to the next week and every
lesson after it with it, because the lesson is still owed.
A field trip does not, because the school ran.
This is the same rule the rotation follows and it is written once, in `turnsTo`.

A skipped date spends its turn.
"Just this one" means the lesson is gone, which is what the teacher chose.
"Move this and the rest on a week" is the other answer, and it works by splitting the block
rather than by moving an anchor -- one moved anchor would flip the parity of every
occurrence already past.

A month keeps its place, not its date.
A block starting on the second Monday is the second Monday of every month after.

## Gaps, worst first

### A moved turn is silent

When a closure pushes band from the 23rd to the 30th, the 30th shows band with no
explanation and the 23rd shows nothing.
The teacher who marked the snow day cannot see that the app moved the lesson, and the
teacher who did not mark it cannot see why band is a week late.

This is the same class of problem the whole feature was designed against: a rule that is
right and invisible.
Every other rule here got a sentence on the screen -- a changed day says "Changed" and
offers the way back, a no-school day says so -- and this one has none.

Needs `ScheduledBlock` to carry why it is on this date (`movedFrom`), and a line on the
block in Day view and in the panel.
The resolver already computes it inside `turnsTo`; it is thrown away.

### A skipped occurrence leaves no trace

A date on `except` is simply absent.
There is nothing on that day saying a lesson was due and was canceled, and no way to put
it back except by finding the block on another week and editing it -- and nothing in the
interface can even show that the date is on the list.

Needs the day to say "Band was skipped" with an undo, and the panel to list the skipped
dates of the block it is showing.

### The panel does not say when the block actually happens

It shows the controls -- days, how often, starts, stops -- but never the answer.
"Every 2 weeks on Wednesday from 9 September" is four fields a teacher has to assemble in
their head, and the fifth Monday case ("some months have none") is not derivable from them
at all.

Needs one sentence under the controls, generated from the same values, plus the next two or
three dates it will fall on.
The dates are the part that would have caught the parity questions in this note without
anyone reasoning about them.

### Nothing shows a block's window on the calendar

`from` and `until` are the semester change, and the Month view -- which is the calendar --
does not mark either.
A teacher looking at January cannot see that Math stops on the 22nd.

Needs a mark in the Month cell where a block starts or stops, in the way grading period
boundaries are already drawn there.

### The mark on a block says only that something is unusual

`↻` on the block face covers "every other week" and "just once" with one glyph and one
hover.
It is enough to stop the week reading as the whole truth, which was the point, but it does
not distinguish the two and it says nothing about which.

Lower priority than the rest of this list: the panel behind it holds the detail, and the
alternative -- text in a seventy-pixel column -- is worse.

### The rotation's anchor is typed rather than pointed at

The plan called for showing the next two weeks as squares and asking which one is Day 1.
What exists is a date box and a dropdown.
It works and it is honest, but "nobody types an anchor" was the original judgement and it
was probably right.

### A cycle shift has no control

`DayPlan.cycleDay` and `shiftCycleFrom` exist and are tested -- "the assembly ate Thursday,
so today is A again" corrects the rest of the year in one edit -- and there is no way to
say it from the interface.
The day's own popover in the week is where it belongs.

### A block on a cycle day in a class with no rotation is invisible

Turning the rotation off leaves its blocks in the document, drawn nowhere.
That is the deliberate choice -- deleting a term of work because a dropdown changed would
be worse -- but the teacher is not told.
Needs a line on the Setup panel: so many blocks are on cycle days and nothing is showing
them.

## One weekday of a block

Saving or dragging a block that meets weekly on more than one day offers two more answers, named for the day the block was opened from: "All following Tuesdays" and "All Tuesdays".
"All Tuesdays" splits the block into two rows: the original without that weekday, and a new row on that weekday alone carrying the edit, past dates included.
"All following Tuesdays" makes the same split with nothing changed and then splits the Tuesday row at the date, so earlier Tuesdays keep what they had.
That is three rows, or two when the date is the block's first Tuesday.
The new rows leave the copy group, so other classes keep the block as it was.
Plans and skipped dates on that weekday move to the row that holds their date.
See `splitWeekday` and `editOccurrence` in `src/store/actions/schedule.ts`.

## Checked in a browser

Three walks, because these are the parts jsdom cannot reach:

- `scripts/schedule-repeat-shot.mjs` builds a biweekly block through the panel and reads
  the three weeks after it.
- `scripts/schedule-drop-shot.mjs` takes one occurrence off each of the three ways and reads
  the weeks either side of each. One run of the app per answer, because each changes the
  document and the three cannot be told apart from a single walk.
- `scripts/schedule-marks-shot.mjs` marks a day from the week's heading and names a run of
  days in the month.

Two defects came out of writing them, and neither could have come out of the suite: the
panel squeezed its time fields until the digits were unreadable at 340px, and a check that
counted the block's name across the whole page was matching the toast that confirmed the
removal, so it reported the block present every time and proved nothing.
