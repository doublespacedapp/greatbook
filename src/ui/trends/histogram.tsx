import type { DistributionBin } from '@/domain/compute'

import { usePointerHint } from './pointer-hint'

type Props = {
  bins: DistributionBin[]
  // Indexes of the bins to call out: the selected student's, one per assignment shown.
  highlight: readonly number[]
  highlightLabel: string | undefined
  ariaLabel: string
}

const W = 900
const H = 150
const M = { l: 44, r: 20, t: 22, b: 28 }

// How the class did on the assignments chosen: thin bars, rounded at the top, one hue with
// the highlighted bin darker and labeled.
export function Histogram({ bins, highlight, highlightLabel, ariaLabel }: Props) {
  const max = Math.max(1, ...bins.map((b) => b.count))
  const slot = (W - M.l - M.r) / bins.length
  const { over, hint } = usePointerHint()
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="block h-auto w-full"
      role="img"
      aria-label={ariaLabel}
    >
      {bins.map((bin, i) => {
        const h = (bin.count / max) * (H - M.t - M.b)
        const x = M.l + i * slot + slot / 2 - 12
        const y = H - M.b - h
        const on = highlight.includes(i)
        return (
          <g key={bin.label} {...over([`${bin.label}: ${String(bin.count)}`])}>
            {/* The whole of the bin's slot answers, so an empty bin does too. */}
            <rect x={M.l + i * slot} y={M.t} width={slot} height={H - M.t} fill="transparent" />
            {bin.count > 0 && (
              <path
                d={`M${x} ${H - M.b} V${y + 4} a4 4 0 0 1 4 -4 h16 a4 4 0 0 1 4 4 V${H - M.b} Z`}
                fill={on ? '#2a78d6' : '#9ec5f4'}
              />
            )}
            <text
              x={x + 12}
              y={H - M.b + 18}
              textAnchor="middle"
              fontSize={11}
              fill="var(--muted-foreground)"
            >
              {bin.label}
            </text>
            <text
              x={x + 40}
              y={Math.min(y + 14, H - M.b - 4)}
              fontSize={11}
              fill="var(--muted-foreground)"
            >
              {bin.count}
            </text>
            {on && highlightLabel !== undefined && (
              <text
                x={x + 12}
                y={y - 8}
                textAnchor="middle"
                fontSize={11}
                fontWeight={600}
                fill="var(--foreground)"
              >
                {highlightLabel}
              </text>
            )}
          </g>
        )
      })}
      {hint}
    </svg>
  )
}
