// A small line for a series of fractions (0..1) with a dot on the last point.
export function Sparkline({
  values,
  color,
  width = 72,
  height = 20,
  label,
}: {
  values: readonly number[]
  color: string
  width?: number
  height?: number
  label?: string
}) {
  if (values.length === 0) return null
  const pad = 3
  const y = (v: number) => height - pad - Math.min(1, Math.max(0, v)) * (height - pad * 2)
  const pts = values.map((v, i) => [
    values.length === 1 ? width / 2 : pad + (i / (values.length - 1)) * (width - pad * 2),
    y(v),
  ])
  const d = pts
    .map(([px, py], i) => `${i === 0 ? 'M' : 'L'}${px?.toFixed(1)} ${py?.toFixed(1)}`)
    .join(' ')
  const last = pts[pts.length - 1]
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-label={label}
      role={label === undefined ? 'presentation' : 'img'}
    >
      {pts.length > 1 && (
        <path
          d={d}
          fill="none"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {last !== undefined && (
        <circle cx={last[0]} cy={last[1]} r={3} fill={color} stroke="var(--card)" strokeWidth={2} />
      )}
    </svg>
  )
}
