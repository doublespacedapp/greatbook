import { useState } from 'react'

import { trends } from '@/copy'
import type { BehaviorLines, BehaviorSeries } from '@/domain/compute'

import { subjectPalette } from '../lib/palette'
import { usePointerHint } from './pointer-hint'

// One point of the axis: a day of the week, or an hour.
export type LinePoint = {
  key: string
  // What the axis says under it: "Mon", "9am".
  label: string
  // How many units fell on it, written in the Total row.
  total: number
  // The total read out, for a screen reader, which does not reach the hover.
  totalLabel: string
  // What the point says on hover before the lines' own figures: its total, its two kinds,
  // and who or what made it up.
  hint: readonly string[]
}

type List = keyof BehaviorLines

const LISTS: readonly List[] = ['antecedents', 'behaviors', 'consequences']

// Which list a line comes from is said by how it is drawn, so the color is left free to
// tell the names apart: antecedents dashed, behaviors solid, consequences dotted. The order
// is the order a record is read in, what came before, what happened, what was done.
const DASH: Record<List, string | undefined> = {
  antecedents: '7 5',
  behaviors: undefined,
  consequences: '1 5',
}

// How many names a list draws. One list on its own can carry five lines; with two or three
// on, three each keeps the chart to nine at most.
const ALONE = 5
const TOGETHER = 3

type Drawn = BehaviorSeries & { list: List; color: string; key: string }

// Each name's count along a short axis, a line per name, from any of the three lists at
// once.
//
// The axis labels and the Total row are text in a grid under the plot rather than text in
// the SVG, so they keep their size however wide the card is, and the plot stretches to fill
// the width between them. Points are drawn over the plot in the same grid of columns, which
// is what keeps a point, its label and its total in one column.
export function BehaviorLineChart({
  lines,
  points,
  ariaLabel,
}: {
  lines: BehaviorLines
  points: readonly LinePoint[]
  ariaLabel: string
}) {
  const [on, setOn] = useState<readonly List[]>(['antecedents', 'behaviors'])
  // The line whose key entry is under the pointer, drawn over the others.
  const [focus, setFocus] = useState<string | null>(null)
  const { over, hint } = usePointerHint()

  const per = on.length === 1 ? ALONE : TOGETHER
  const drawn: Drawn[] = LISTS.filter((list) => on.includes(list))
    .flatMap((list) => lines[list].slice(0, per).map((s) => ({ ...s, list })))
    .map((s, i) => ({
      ...s,
      key: `${s.list}:${s.id}`,
      color: subjectPalette[i % subjectPalette.length] ?? '#2a78d6',
    }))

  const n = points.length
  const max = Math.max(1, ...drawn.flatMap((s) => s.counts))
  const ticks = [...new Set(max >= 2 ? [0, Math.round(max / 2), max] : [0, max])]
  // Heights as a share of the plot, from the top, with a little room above the highest
  // point and below the lowest so a dot is never cut in half by the edge.
  const top = (v: number) => 5 + (1 - v / max) * 90
  const left = (i: number) => ((i + 0.5) / n) * 100
  const columns = { gridTemplateColumns: `repeat(${String(n)}, minmax(0, 1fr))` }

  // What a day or an hour says on hover, from its column or its total: what the caller
  // knows about it, then each line drawn through it.
  //
  // A line the caller already said -- one child's behaviors are its breakdown -- is not
  // said twice.
  const columnHint = (i: number): string[] => {
    const known = points[i]?.hint ?? []
    const drawnHere = drawn
      .map((s) => trends.behaviors.breakdownLine(s.name, s.counts[i] ?? 0))
      .filter((line) => !known.includes(line))
    return [...known, ...drawnHere]
  }

  const toggle = (list: List) => {
    const next = on.includes(list) ? on.filter((l) => l !== list) : [...on, list]
    // One list stays on: a chart with nothing to draw is a chart that looks broken.
    if (next.length > 0) setOn(LISTS.filter((l) => next.includes(l)))
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-1.5">
        {LISTS.map((list) => {
          const pressed = on.includes(list)
          return (
            <button
              key={list}
              type="button"
              aria-pressed={pressed}
              onClick={() => {
                toggle(list)
              }}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-sm ${
                pressed
                  ? 'border-primary bg-primary/10 text-foreground font-medium'
                  : 'text-muted-foreground bg-background'
              }`}
            >
              <Swatch dash={DASH[list]} color={pressed ? 'var(--primary)' : 'currentColor'} />
              {trends.behaviors.lines[list]}
            </button>
          )
        })}
      </div>

      <div className="grid grid-cols-[2rem_minmax(0,1fr)] gap-y-1">
        {/* The side: a number at each ruled height. */}
        <div className="relative h-44" aria-hidden>
          {ticks.map((v) => (
            <span
              key={v}
              className="text-muted-foreground absolute right-2 -translate-y-1/2 text-xs tabular-nums"
              style={{ top: `${String(top(v))}%` }}
            >
              {v}
            </span>
          ))}
        </div>

        <div className="relative h-44">
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full overflow-visible"
            role="img"
            aria-label={`${ariaLabel}. ${drawn
              .map((s) =>
                trends.behaviors.lines.series(
                  s.name,
                  s.counts.map((c, i) => `${points[i]?.label ?? ''} ${String(c)}`),
                ),
              )
              .join('. ')}`}
          >
            {ticks.map((v) => (
              <line
                key={v}
                x1={0}
                x2={100}
                y1={top(v)}
                y2={top(v)}
                className={v === 0 ? 'stroke-muted-foreground/60' : 'stroke-border'}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {drawn.map((s) => (
              <path
                key={s.key}
                d={s.counts
                  .map((c, i) => `${i === 0 ? 'M' : 'L'}${String(left(i))} ${String(top(c))}`)
                  .join(' ')}
                fill="none"
                stroke={s.color}
                strokeWidth={focus === s.key ? 3 : 2}
                strokeDasharray={DASH[s.list]}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={focus === null || focus === s.key ? 1 : 0.2}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>

          {/* A column per point, the full height of the plot, so hovering anywhere over a
              day or an hour reads every line there at once. */}
          <div className="absolute inset-0 grid" style={columns}>
            {points.map((p, i) => (
              <span key={p.key} className="hover:bg-muted/50 h-full" {...over(columnHint(i))} />
            ))}
          </div>

          {/* The points, over the columns, so the one under the pointer answers for itself. */}
          {drawn.flatMap((s) =>
            s.counts.map((c, i) => (
              <span
                key={`${s.key}:${String(i)}`}
                className="border-background absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2"
                style={{
                  left: `${String(left(i))}%`,
                  top: `${String(top(c))}%`,
                  background: s.color,
                  opacity: focus === null || focus === s.key ? 1 : 0.2,
                }}
                data-point={`${s.name} ${points[i]?.label ?? ''}`}
                {...over([trends.behaviors.lines.point(s.name, points[i]?.label ?? '', c)])}
              />
            )),
          )}
        </div>

        <span />
        <div className="grid" style={columns} aria-hidden>
          {points.map((p) => (
            <span
              key={p.key}
              className="text-muted-foreground text-center text-xs whitespace-nowrap"
            >
              {p.label}
            </span>
          ))}
        </div>

        <span className="text-muted-foreground self-center text-xs">
          {trends.behaviors.lines.total}
        </span>
        <div className="grid border-t" style={columns}>
          {points.map((p, i) => (
            <span
              key={p.key}
              role="img"
              aria-label={p.totalLabel}
              className="py-1 text-center text-sm font-semibold tabular-nums"
              {...over(columnHint(i))}
            >
              {p.total}
            </span>
          ))}
        </div>
      </div>

      {/* The key, a row per list, so which list a name is from is read off the row as well
          as off the line. */}
      <div className="flex flex-col gap-1.5 border-t pt-2 text-xs">
        {LISTS.filter((list) => on.includes(list)).map((list) => (
          <div key={list} className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
            <span className="text-muted-foreground w-24 flex-none">
              {trends.behaviors.lines[list]}
            </span>
            {drawn
              .filter((s) => s.list === list)
              .map((s) => (
                <span
                  key={s.key}
                  className="inline-flex items-center gap-1.5"
                  onPointerEnter={() => {
                    setFocus(s.key)
                  }}
                  onPointerLeave={() => {
                    setFocus(null)
                  }}
                >
                  <Swatch dash={DASH[list]} color={s.color} />
                  {s.name}
                </span>
              ))}
          </div>
        ))}
      </div>
      {hint}
    </div>
  )
}

// A short piece of line in a list's style: the key's mark, and the toggle's.
function Swatch({ dash, color }: { dash: string | undefined; color: string }) {
  return (
    <svg width="22" height="8" viewBox="0 0 22 8" aria-hidden className="flex-none">
      <line
        x1={1}
        y1={4}
        x2={21}
        y2={4}
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeDasharray={dash}
      />
    </svg>
  )
}
