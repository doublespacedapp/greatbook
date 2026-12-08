import { HoverHint } from '../components/hover-hint'

// The days a block comes round on: a row of boxes, as many pressed as apply.
//
// One control where there were two. The weekdays and the days of a rotation were written out
// separately in the block panel, thirty lines apart, as two near-identical rows of
// `aria-pressed` buttons whose classes had already begun to drift -- one sized itself by
// dividing the row and the other by its own contents, so a class on a six-day cycle got
// boxes a different height from the weekday boxes above them.
//
// They are the same question asked of two lists, and a block may now answer both at once:
// Mondays and Wednesdays, and every C day. See whenOf in block-panel.
export type DayChoice = {
  // The weekday number, or the place in the cycle. Only this component's caller knows which.
  value: number
  // What goes in the box: "Mon", "C", "3".
  short: string
  // What the box is called where that is longer than what fits in it. A hover and the
  // accessible name both, so the short form is never the only way to know what was pressed.
  full: string
}

export function PickDays({
  choices,
  values,
  onChange,
  // Whether a box stretches to its share of the row. Five weekdays divide it evenly; a
  // rotation has anywhere from two to ten days and wraps, so its boxes size to their words.
  fill = false,
}: {
  choices: readonly DayChoice[]
  values: readonly number[]
  onChange: (values: number[]) => void
  fill?: boolean
}) {
  // The tray and the boxes are the tabs' own: the same ground, the same corner, the same
  // lift on the one that is pressed. Written out rather than reached for, because Tabs picks
  // exactly one and these pick as many as apply -- but a control that behaves differently
  // should not also look different, and the pair of outlined boxes this replaced looked like
  // nothing else in the app.
  //
  // Including the heights, which is the part that has to be arithmetic rather than a guess.
  // A TabsList is one control tall with three pixels of padding and its triggers are a pixel
  // shy of the space left inside, so a box of h-7 sat three pixels shorter than the Repeats
  // buttons immediately above it -- close enough to look like a mistake and not close enough
  // to look deliberate. `min-h` rather than a fixed tray, because ten days of a cycle wrap
  // onto a second line and a fixed one would cut them off.
  return (
    <div className="bg-muted flex min-h-9 flex-wrap items-center gap-0.5 rounded-lg p-[3px]">
      {choices.map((choice) => {
        const on = values.includes(choice.value)
        return (
          <HoverHint key={choice.value} hint={choice.full}>
            <button
              type="button"
              aria-pressed={on}
              aria-label={choice.full}
              onClick={() => {
                onChange(
                  on
                    ? values.filter((v) => v !== choice.value)
                    : [...values, choice.value].sort((a, b) => a - b),
                )
              }}
              className={
                'inline-flex h-[calc(2.25rem-7px)] items-center justify-center rounded-md px-2 text-sm font-medium transition-all ' +
                (fill ? 'flex-1 ' : 'min-w-9 ') +
                (on
                  ? 'bg-background text-foreground dark:bg-input/30 shadow-sm'
                  : 'text-foreground/60 hover:text-foreground')
              }
            >
              {choice.short}
            </button>
          </HoverHint>
        )
      })}
    </div>
  )
}
