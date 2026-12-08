import { useState } from 'react'

import type { CalendarDate } from '@/domain/dates'

import { formatDate } from '../lib/format'

// A point sits at a height between 0 and 1. `value` is how that height reads out, for a
// chart whose numbers are not the height: a screener reports words a minute, and the
// height is only where that lands between the bottom of its ranges and the top of the
// test. Left off, the height reads as a percentage, which is what a chart of fractions
// wants.
export type ChartPoint = { x: CalendarDate; y: number; title: string; value?: string }
export type ChartSeries = {
  id: string
  label: string
  color: string
  points: ChartPoint[]
  muted?: boolean
}

// What the side of the chart says, for a caller whose heights are not percentages.
export type YAxis = {
  // Where to rule the chart, and what to call each line. Heights between 0 and 1.
  ticks: readonly { at: number; label: string }[]
  // What the side is measuring, said once beside it.
  caption?: string
  // Lines drawn across the plot at a named height -- a benchmark's ranges, so "at
  // benchmark" is somewhere a teacher can see rather than a number to look up.
  marks?: readonly { at: number; label: string; color?: string }[]
}

type Props = {
  series: ChartSeries[]
  start: CalendarDate
  end: CalendarDate
  height?: number
  ariaLabel: string
  yAxis?: YAxis
}

const W = 900

const dayOf = (d: string) => Date.parse(d)

// Heights between 0 and 1 over time, read out as percentages unless the caller says
// otherwise. Hairline gridlines, 2px lines, dots big enough to see, a direct label at the
// end of each line, and a crosshair that snaps to the nearest date and lists every series
// there.
export function LineChart({ series, start, end, height = 340, ariaLabel, yAxis }: Props) {
  const [hover, setHover] = useState<CalendarDate | null>(null)
  // What a point says it is, falling back to its height as a percentage.
  const readOut = (point: ChartPoint) => point.value ?? `${String(Math.round(point.y * 100))}%`

  // Margins sized to what has to fit in them rather than fixed.
  //
  // A caption turned on its side needs room beside the ticks, and the label at the end of
  // each line needs room for its widest figure: 130 was cut for "Class average 82%" and
  // clipped "Class average 119.85 wcpm" to "Class average 119.85 w". Measured in characters
  // at roughly the width of this font, which is close enough -- the label is left-aligned,
  // so a few pixels spare are invisible and a few short are not.
  const ends = series.map((s) => {
    const last = s.points[s.points.length - 1]
    return last === undefined ? 0 : `${s.label} ${readOut(last)}`.length
  })
  const M = {
    l: yAxis?.caption === undefined ? 44 : 64,
    r: Math.min(280, Math.max(130, 16 + Math.max(0, ...ends) * 6.7)),
    t: 16,
    b: 32,
  }
  const x0 = M.l
  const x1 = W - M.r
  const y0 = height - M.b
  const y1 = M.t
  const t0 = dayOf(start)
  const t1 = Math.max(dayOf(end), t0 + 86_400_000)
  const xFor = (d: string) => x0 + ((dayOf(d) - t0) / (t1 - t0)) * (x1 - x0)
  const yFor = (v: number) => y0 - Math.min(1, Math.max(0, v)) * (y0 - y1)

  const dates = [...new Set(series.flatMap((s) => s.points.map((p) => p.x)))].sort()
  // Each date once. A series given on a single day has a start and an end that are the
  // same day, and five labels for it would be one label drawn five times over itself.
  const ticks = [...new Set(pickTicks(start, end))]
  // Quarters read as percentages, which is what a chart of fractions is.
  const ruled =
    yAxis?.ticks ?? [0, 0.25, 0.5, 0.75, 1].map((v) => ({ at: v, label: `${String(v * 100)}%` }))

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dates.length === 0) return
    const rect = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - rect.left) / rect.width) * W
    let best: CalendarDate | null = null
    let bestDist = Infinity
    for (const d of dates) {
      const dist = Math.abs(xFor(d) - px)
      if (dist < bestDist) {
        bestDist = dist
        best = d
      }
    }
    setHover(best)
  }

  // One label per series, at its last point, nudged apart where they collide.
  const labelY = spread(
    series.map((s) => {
      const p = s.points[s.points.length - 1]
      return p === undefined ? y0 : yFor(p.y)
    }),
    15,
    y1,
    y0,
  )

  const hoverRows =
    hover === null
      ? []
      : series.flatMap((s) =>
          s.points.filter((p) => p.x === hover).map((p) => ({ series: s, point: p })),
        )

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${W} ${height}`}
        className="block h-auto w-full"
        role="img"
        aria-label={ariaLabel}
        onPointerMove={onMove}
        onPointerLeave={() => {
          setHover(null)
        }}
      >
        {ruled.map((tick) => (
          <g key={tick.label}>
            <line
              x1={x0}
              x2={x1}
              y1={yFor(tick.at)}
              y2={yFor(tick.at)}
              stroke="var(--border)"
              strokeWidth={1}
            />
            <text
              x={x0 - 8}
              y={yFor(tick.at) + 4}
              textAnchor="end"
              fontSize={11}
              fill="var(--muted-foreground)"
            >
              {tick.label}
            </text>
          </g>
        ))}
        {yAxis?.caption !== undefined && (
          <text
            transform={`translate(14 ${(y1 + y0) / 2}) rotate(-90)`}
            textAnchor="middle"
            fontSize={11}
            fill="var(--muted-foreground)"
          >
            {yAxis.caption}
          </text>
        )}
        {/* Drawn before the series, so a line of results passes over its ranges. */}
        {(yAxis?.marks ?? []).map((mark) => (
          <g key={mark.label}>
            <line
              x1={x0}
              x2={x1}
              y1={yFor(mark.at)}
              y2={yFor(mark.at)}
              stroke={mark.color ?? 'var(--muted-foreground)'}
              strokeWidth={1}
              strokeDasharray="4 4"
              opacity={0.7}
            />
            <text x={x0 + 4} y={yFor(mark.at) - 4} fontSize={10} fill="var(--muted-foreground)">
              {mark.label}
            </text>
          </g>
        ))}
        {ticks.map((d) => (
          <text
            key={d}
            x={xFor(d)}
            y={y0 + 20}
            textAnchor="middle"
            fontSize={11}
            fill="var(--muted-foreground)"
          >
            {formatDate(d)}
          </text>
        ))}
        {hover !== null && (
          <line
            x1={xFor(hover)}
            x2={xFor(hover)}
            y1={y1}
            y2={y0}
            stroke="var(--input)"
            strokeWidth={1}
          />
        )}
        {series.map((s, si) => {
          if (s.points.length === 0) return null
          const pts = s.points.map((p) => [xFor(p.x), yFor(p.y)] as const)
          const d = pts
            .map(([px, py], i) => `${i === 0 ? 'M' : 'L'}${px.toFixed(1)} ${py.toFixed(1)}`)
            .join(' ')
          const last = pts[pts.length - 1]
          const lastPoint = s.points[s.points.length - 1]
          return (
            <g key={s.id} opacity={s.muted === true ? 0.9 : 1}>
              <path
                d={d}
                fill="none"
                stroke={s.color}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {pts.map(([px, py], i) => (
                <circle
                  key={i}
                  cx={px}
                  cy={py}
                  r={4}
                  fill={s.color}
                  stroke="var(--card)"
                  strokeWidth={2}
                />
              ))}
              {last !== undefined && lastPoint !== undefined && (
                <>
                  <line
                    x1={last[0] + 6}
                    y1={last[1]}
                    x2={x1 + 6}
                    y2={labelY[si] ?? last[1]}
                    stroke={s.color}
                    strokeWidth={1}
                    opacity={0.5}
                  />
                  <text
                    x={x1 + 10}
                    y={(labelY[si] ?? last[1]) + 4}
                    fontSize={12}
                    fontWeight={s.muted === true ? 400 : 600}
                    fill={s.muted === true ? 'var(--muted-foreground)' : 'var(--foreground)'}
                  >
                    {s.label} {readOut(lastPoint)}
                  </text>
                </>
              )}
            </g>
          )
        })}
      </svg>
      {hover !== null && hoverRows.length > 0 && (
        <div
          role="status"
          className="bg-popover pointer-events-none absolute top-2 w-56 rounded-lg border p-2.5 text-xs shadow-md"
          style={{ left: `min(calc(${(xFor(hover) / W) * 100}% + 14px), calc(100% - 15rem))` }}
        >
          <div className="font-semibold">{hoverRows[0]?.point.title}</div>
          <div className="text-muted-foreground">{formatDate(hover, true)}</div>
          <ul className="mt-1.5 flex flex-col gap-1">
            {hoverRows.map(({ series: s, point }) => (
              <li key={s.id} className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-0.5 w-3" style={{ background: s.color }} />
                  {s.label}
                </span>
                <span className="font-semibold tabular-nums">{readOut(point)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

// End labels want to sit at their line's last value, but two lines can end at almost
// the same height. Push them apart just enough to clear each other, keeping the order
// they came in and staying inside the plot.
function spread(values: number[], gap: number, top: number, bottom: number): number[] {
  const order = values.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y)
  let prev = -Infinity
  for (const item of order) {
    item.y = Math.max(item.y, prev + gap)
    prev = item.y
  }
  const overflow = (order[order.length - 1]?.y ?? 0) - bottom
  if (overflow > 0) {
    let next = Infinity
    for (let k = order.length - 1; k >= 0; k -= 1) {
      const item = order[k]
      if (item === undefined) continue
      item.y = Math.min(item.y, next - gap)
      next = item.y
    }
  }
  const out = values.slice()
  for (const item of order) out[item.i] = Math.max(top, item.y)
  return out
}

// Four or five evenly spaced dates across the range.
function pickTicks(start: CalendarDate, end: CalendarDate): CalendarDate[] {
  const t0 = dayOf(start)
  const t1 = dayOf(end)
  const n = 4
  const out: CalendarDate[] = []
  for (let i = 0; i <= n; i += 1) {
    const t = t0 + ((t1 - t0) * i) / n
    out.push(new Date(t).toISOString().slice(0, 10) as CalendarDate)
  }
  return out
}
