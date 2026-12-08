import type { ScheduledBlock, ScheduledDay } from '@/domain/compute'
import { isWeekend } from '@/domain/dates'
import { formatTimeShort } from '@/domain/format'
import { calendar } from '@/copy'

// What an empty day says, and which of the three marks it is showing as pressed.
//
// One copy of each, read by the week and by the day. The two had written their own and
// drifted apart on the case that matters most: a weekday with nothing on it. The week drew
// an empty grid, which is right -- a teacher can drag a block onto it. The day printed
// "Not a school day" across a Tuesday and drew no grid at all, so the one view with room
// to build a day in was the one that said the day did not exist.
//
// The weekend test is the date's, not the absence of blocks. A Saturday is not a school day
// whether or not something is on it, and a Tuesday with nothing on it is still a Tuesday.
export function emptyWord(day: ScheduledDay): string | undefined {
  const something =
    day.classBlocks.length > 0 ||
    day.outBlocks.length > 0 ||
    day.groupBlocks.length > 0 ||
    day.ownBlocks.length > 0
  if (something) return undefined
  switch (day.source.kind) {
    case 'closed':
      return calendar.nothing.closed
    case 'nothingSetUp':
      return calendar.nothing.nothingSetUp
    case 'usual':
      return isWeekend(day.date) ? calendar.nothing.weekend : undefined
  }
}

// Which of the three shapes a resolved day came out as, which is what the day marks show
// as pressed.
//
// Off the resolved day rather than the dayPlans map: a day with no plan row of its own is
// what the blocks say, and asking the map would mean handing the whole gradebook to a
// column that otherwise needs nothing but its own day.
export function shapeOf(day: ScheduledDay): 'asUsual' | 'closed' {
  return day.source.kind === 'closed' ? 'closed' : 'asUsual'
}

// Who else is on a block: the adults the class keeps, named.
//
// One copy, read by the week and by the day, for the reason emptyWord above is one copy:
// two renderers writing their own sentence about the same block is how the two views come
// to describe one Tuesday differently.
//
// The teacher is not in this line, though they were. Whether the teacher is with them is
// the one thing here that is true of most of a week or none of it, so as words it printed
// a line under half the blocks on the screen to say the ordinary thing -- and it is the
// kind of fact a mark says better than a sentence. It is the hatch on the block now, which
// is what the hatch used to say about "away" before away got a column of its own. See
// withoutYou and the note where the hatch is drawn.
export function alsoThereOn(block: ScheduledBlock): string {
  return block.adults
    .map((a) => (a.symbol === undefined ? a.name : `${a.symbol} ${a.name}`))
    .join(' · ')
}

// The whole of a block, in the order its own face says it, for the hover.
//
// A block is as tall as it is long, so what fits on it is decided by the clock and not by
// how much there is to say: the times, the students, the adults and the note each drop out
// at a height, and under a line of its own text the name goes too. The hover is where all
// of it is, at every size -- which is what makes a twenty-minute block readable rather than
// merely tidy.
//
// One copy, read by the week and by the day, for the reason alsoThereOn above is one copy.
// Both the block's face and this list come from the same fields in the same order, so a
// teacher reading the card recognises the box they are pointing at.
//
// One form of the clock for both views, though their faces differ -- the week prints
// "9:15" where the day prints "9:15 AM". The card is one sentence about one block and does
// not change depending on which screen it was opened from.
export function blockHint(block: ScheduledBlock): readonly string[] {
  const name = block.symbol === undefined ? block.title : `${block.symbol} ${block.title}`
  // The adults by name only, though the block's face draws each with their symbol.
  // The face has seventy pixels and uses a glyph to save them; the card has a line per
  // fact and no such shortage, and a row of faces where the other lines are plain words
  // reads as decoration rather than as the answer to "who else is in the room".
  const alsoThere = block.adults.map((a) => a.name).join(', ')
  return [
    name,
    `${formatTimeShort(block.start)}–${formatTimeShort(block.end)}`,
    ...(block.comesRound === undefined
      ? []
      : [calendar.comesRound.said(block.comesRound.every, block.comesRound.unit)]),
    ...(block.who.kind === 'theseStudents' ? [block.who.names.join(', ')] : []),
    ...(alsoThere === '' ? [] : [alsoThere]),
    // The hatch, in words. On the face it is a pattern in the background and nothing at all
    // to a screen reader; here it is the line it always was. See calendar.block.withoutYou.
    ...(block.teacher === 'notWithThem' ? [calendar.block.withoutYou] : []),
    ...(block.note === undefined ? [] : [block.note]),
  ]
}
