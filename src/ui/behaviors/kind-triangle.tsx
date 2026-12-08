import { kindStroke } from './kind-color'
import type { BehaviorKind } from '@/domain/schema'

// A behavior's kind as a triangle, for the calendar, where a record is a thing that
// happened at a moment rather than a row in a list.
//
// Beside KindDot rather than inside the calendar, so every drawing of a kind is filled from
// kindStroke and the two cannot drift into two reds. The dot stays what the picker, the log
// and the day panel use: those are lists, a list has room for the word beside the mark, and
// a dot there says only "this row is of that kind".
//
// A triangle here because the calendar has no room for the word and needs the mark to carry
// direction as well as color. Two of these over a day say which way the day went before any
// of it is read, which is the question a month is opened with.
//
// Which way each one points follows the diverging chart in the Data tab, where interfering
// is drawn up and desired down. Not the other way round, which reads better in the
// abstract: the two screens answer the same question about the same records, and a teacher
// who learns the shape of a bad week on one must not meet it upside down on the other.
//
// Equilateral rather than an arrow. At the size a month cell affords, an arrow's stem and
// head become one smudge, and what survives shrinking is a solid wedge with one clear point.
//
// aria-hidden, following the rule KindDot states: the color and the direction say nothing
// to anyone who cannot see them, so every place that draws one also says the kind in words.
// On the calendar that is the hover and, on a block, the face.
export function KindTriangle({ kind, size = 8 }: { kind: BehaviorKind; size?: number }) {
  const up = kind === 'interfering'
  // An equilateral triangle on a width of `size`, so two of them side by side are the same
  // weight whichever way they point. Height is width * sqrt(3) / 2.
  const height = size * 0.866
  const points = up
    ? `${String(size / 2)},0 ${String(size)},${String(height)} 0,${String(height)}`
    : `0,0 ${String(size)},0 ${String(size / 2)},${String(height)}`
  return (
    <svg
      aria-hidden
      // block, not the default inline. An inline SVG sits on the text baseline and reserves
      // the descender space under it, so a triangle beside a name was pushed a pixel or two
      // high and a triangle on its own in a short block was not where the block's middle is.
      className="block flex-none"
      width={size}
      height={height}
      viewBox={`0 0 ${String(size)} ${String(height)}`}
      // A hairline in the surface behind it, so a run of these close together stays a run of
      // separate points rather than one saw-toothed band. Drawn outside the fill by half the
      // stroke, which is why the shape is not inset: at this size insetting it costs more of
      // the point than the outline buys.
      stroke="var(--background)"
      strokeWidth={0.5}
      strokeLinejoin="round"
    >
      <polygon points={points} fill={kindStroke[kind]} />
    </svg>
  )
}
