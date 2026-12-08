import { type DayWindow, hoursIn, topOf } from './calendar-geometry'

// The hour rules behind a column.
//
// Faint, and under whatever is drawn in the column rather than among it. At full strength
// they carried on across the blocks they passed and the week looked ruled through rather
// than ruled between; at half they are a grid a teacher reads a time off and nothing else.
//
// One component in one file, used by both views and by every column of each. It began inside
// the week's middle track, which is how the rules came to stop at the edge of the class's own
// blocks: the rail beside them -- the pull-outs and the all-in bands -- had no rules at all,
// so a band's top edge could not be read against an hour, and a day with nothing set up was a
// blank box in a row of ruled ones. A time grid is ruled all the way across or it is not a
// time grid.
//
// Absolute against the nearest positioned ancestor, so every caller is a `relative` box of
// the column's full height and the rules land on the same hours in each.
export function HourLines({ window }: { window: DayWindow }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-0" aria-hidden="true">
      {hoursIn(window).map((m) => (
        <div
          key={m}
          className="border-border/50 absolute inset-x-0 border-t"
          style={{ top: topOf(window, m) }}
        />
      ))}
    </div>
  )
}
