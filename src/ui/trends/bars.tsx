import { useState } from 'react'

import { trends } from '@/copy'

import { Button } from '../components/ui/button'
import { usePointerHint } from './pointer-hint'

// Amounts against their neighbours: a row each, in the color the thing is already drawn in
// on the week.
//
// The color follows the thing rather than the row's rank, so narrowing the range never
// repaints them.
//
// Every row of a card sits on one grid, so the names, the bars and each column of figures
// line up down the card, and across its groups where it has them. The name column is as
// wide as the longest name and no wider, and a name stays on one line. Nothing is cut off.
//
// A row's figures are columns rather than a sentence. What a column holds is said once, over
// it, where the caller names the columns; the same words are on every figure for a screen
// reader, which does not read a list by column.
//
// What a card leaves off its face is on the hover of the bar it belongs to, at the pointer:
// what a part of a bar is, or what an amount was out of. A row whose name leads somewhere
// is a button.
//
// A bar has a grey track behind it only where a full bar is a whole: a share of a total, or
// a requirement met. Bars that are only read against each other have none, because the
// longest of them filled its track and read as a hundred percent of something.
export type Part = {
  value: number
  color: string
  // Drawn lighter, to tell it from a part beside it in the same color.
  faded?: boolean | undefined
  // What this part is, on hover.
  hint?: readonly string[] | undefined
}

export type Bar = {
  id: string
  name: string
  // What the bar's length is drawn from. Read against `of` where the row has one, the
  // card's `scale` where it has one, and otherwise the largest on the card.
  value: number
  // What a full bar would be for this row: what the value is a share of.
  of?: number | undefined
  color: string
  // The value cut in two or more parts along the one bar.
  parts?: readonly Part[] | undefined
  // The words beside the bar, one for each column. An empty one leaves its place blank.
  figures: readonly string[]
  // A row that fell short of something. Its figures are drawn in the color of a shortfall.
  flagged?: boolean | undefined
  // More about the row, on hover of its bar. A part's own hint wins over it on that part.
  hint?: readonly string[] | undefined
  // Where the row's name leads, which makes the name a button.
  onPick?: (() => void) | undefined
}

// What a column of figures holds. A color is the part of the bar the column counts.
export type Column = { label: string; color?: string | undefined }

// Rows under a heading of their own, with a note at the end of the heading's line.
export type BarGroup = {
  id: string
  name: string
  note?: string | undefined
  // A group that fell short of something, which its note then says in that color.
  flagged?: boolean | undefined
  rows: readonly Bar[]
}

type Props = {
  columns?: readonly Column[] | undefined
  // What the names are, over their column, where a row's name is not a name: a date, say.
  nameLabel?: string | undefined
  // What a full bar is, where the rows are read against a target rather than against the
  // largest of each other.
  scale?: number | undefined
  // Names wrap onto more lines rather than setting the width of their column. For a card
  // too narrow to give its longest name one line: three cards in a row, say.
  wrap?: boolean | undefined
} & (
  | { rows: readonly Bar[] }
  // `fold` is how many rows a group shows before it scrolls. Left off, a group is as long
  // as its rows.
  | { groups: readonly BarGroup[]; fold?: number | undefined }
)

export function Bars(props: Props) {
  const { columns, nameLabel, scale, wrap = false } = props
  const all = 'groups' in props ? props.groups.flatMap((g) => g.rows) : props.rows
  const max = scale ?? Math.max(1, ...all.map((r) => r.value))
  const figures = columns?.length ?? Math.max(0, ...all.map((r) => r.figures.length))
  const { over, hint } = usePointerHint()
  const shared = { max, whole: scale !== undefined, figures, columns, nameLabel, over, wrap }
  return (
    <div
      className="grid items-center gap-x-3 gap-y-1.5 text-sm"
      style={{
        gridTemplateColumns: [
          wrap ? 'minmax(0, max-content)' : 'auto',
          'minmax(4rem, 1fr)',
          ...(figures > 0 ? [`repeat(${String(figures)}, auto)`] : []),
        ].join(' '),
      }}
    >
      {columns !== undefined && (
        // Not read out: each figure below carries its column's words itself.
        <div
          aria-hidden
          className="text-muted-foreground col-span-full grid grid-cols-subgrid items-end text-xs"
        >
          <span className="col-span-2">{nameLabel}</span>
          {columns.map((column) => (
            <span key={column.label} className="flex items-center justify-end gap-1.5">
              {column.color !== undefined && (
                <span
                  className="size-2.5 flex-none rounded-sm"
                  style={{ background: column.color }}
                />
              )}
              {column.label}
            </span>
          ))}
        </div>
      )}
      {'groups' in props ? (
        props.groups.map((group) => (
          <Group key={group.id} group={group} fold={props.fold} shared={shared} />
        ))
      ) : (
        <Rows rows={props.rows} {...shared} />
      )}
      {hint}
    </div>
  )
}

type Shared = {
  max: number
  // Whether the card's bars are read against a whole, and so drawn on a track.
  whole: boolean
  over: ReturnType<typeof usePointerHint>['over']
  figures: number
  columns: readonly Column[] | undefined
  nameLabel: string | undefined
  wrap: boolean
}

// A heading, its note, and the rows under it.
//
// A long group is folded: it keeps the height of a few rows and scrolls inside that, so one
// activity with a term of weeks does not push every card after it off the screen. The rows
// are all still there to scroll to, part of the next one shows so the scroll is evident,
// and a button beside the heading opens the group to its full length and closes it again.
function Group({
  group,
  fold,
  shared,
}: {
  group: BarGroup
  fold: number | undefined
  shared: Shared
}) {
  const [open, setOpen] = useState(false)
  const folds = fold !== undefined && group.rows.length > fold
  return (
    <div className="col-span-full grid grid-cols-subgrid gap-y-1.5 not-first:mt-2">
      <div className="col-span-full flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium">{group.name}</h3>
        <span className="flex items-center gap-2">
          {group.note !== undefined && (
            <span
              className={`text-xs tabular-nums ${
                group.flagged === true ? 'text-destructive' : 'text-muted-foreground'
              }`}
            >
              {group.note}
            </span>
          )}
          {folds && (
            <Button
              variant="outline"
              size="xs"
              aria-expanded={open}
              onClick={() => {
                setOpen(!open)
              }}
            >
              {open ? trends.showFewer : trends.showAll(group.rows.length)}
            </Button>
          )}
        </span>
      </div>
      <Rows rows={group.rows} {...shared} indented folded={folds && !open ? fold : undefined} />
    </div>
  )
}

// A row's height and the gap under it, in rem: a line of text-sm and gap-y-1.5.
const ROW = 1.25
const GAP = 0.375

function Rows({
  rows,
  max,
  whole,
  over,
  figures,
  columns,
  nameLabel,
  wrap,
  indented = false,
  folded,
}: Shared & {
  rows: readonly Bar[]
  indented?: boolean
  // How many rows to keep the height of, scrolling to the rest.
  folded?: number | undefined
}) {
  return (
    <ul
      className={`col-span-full grid grid-cols-subgrid gap-y-1.5 ${
        folded === undefined ? '' : 'overflow-y-auto'
      }`}
      // And half of the next row, so there is visibly more.
      style={
        folded === undefined
          ? undefined
          : { maxHeight: `${String(folded * (ROW + GAP) + ROW / 2)}rem` }
      }
    >
      {rows.map((r) => (
        <li key={r.id} className="col-span-full grid grid-cols-subgrid items-center">
          <span
            className={`${wrap ? 'min-w-0 break-words' : 'whitespace-nowrap'} ${indented ? 'pl-3' : ''}`}
          >
            {nameLabel !== undefined && <span className="sr-only">{`${nameLabel} `}</span>}
            {r.onPick === undefined ? (
              r.name
            ) : (
              <button
                type="button"
                className="hover:text-primary cursor-pointer underline-offset-2 hover:underline"
                onClick={r.onPick}
              >
                {r.name}
              </button>
            )}
          </span>
          <Track bar={r} max={r.of ?? max} whole={whole || r.of !== undefined} over={over} />
          {Array.from({ length: figures }, (_, i) => {
            const figure = r.figures[i] ?? ''
            const column = columns?.[i]
            return (
              <span
                key={i}
                className={`text-right text-xs whitespace-nowrap tabular-nums ${
                  r.flagged === true ? 'text-destructive' : 'text-muted-foreground'
                }`}
              >
                {figure !== '' && column !== undefined && (
                  <span className="sr-only">{`${column.label} `}</span>
                )}
                {figure}
              </span>
            )
          })}
        </li>
      ))}
    </ul>
  )
}

// The bar, and its track where it has one. The whole width of the row is what catches the
// pointer for a row's own hover, so a bar too short to point at still answers; a part with
// words of its own answers for itself.
function Track({
  bar,
  max,
  whole,
  over,
}: {
  bar: Bar
  max: number
  whole: boolean
  over: Shared['over']
}) {
  const parts = bar.parts ?? [{ value: bar.value, color: bar.color }]
  // A hairline between parts, so two parts in one color are still two.
  const split = parts.filter((part) => part.value > 0).length > 1
  return (
    <span
      className={`flex h-4 min-w-0 overflow-hidden rounded-sm ${whole ? 'bg-muted' : ''} ${
        split ? 'gap-px' : ''
      }`}
      {...over(bar.hint)}
    >
      {parts.map((part, i) =>
        part.value <= 0 || max <= 0 ? null : (
          <span
            key={i}
            className={`block h-full flex-none first:rounded-l-sm last:rounded-r-sm ${
              part.faded === true ? 'opacity-55' : ''
            }`}
            style={{
              width: `${String(Math.min(1, part.value / max) * 100)}%`,
              background: part.color,
            }}
            {...over(part.hint)}
          />
        ),
      )}
    </span>
  )
}
