import type { CellValue } from '../field'

// Words that know where they stand.
//
// Most columns of names in these tables are names of things a teacher arranged, or that
// have an order of their own: subjects and categories as they were dragged in Setup, work
// in the order the grid draws its columns, a screener's sessions through the year, a
// block's start through the day. Read as words they sort alphabetically and a summary
// draws their headings in whatever order they were first met, which is neither.
//
// So a builder that knows the order says it, on the cell, and the sorter and the summary
// read it from there. A column either says it on every cell or on none: headingsOf orders
// by it only when every heading has one.
export const placed = (text: string, order: number): CellValue => ({ kind: 'text', text, order })

// A time of day as minutes since midnight, which is what "9:05" and "13:40" order by.
export function minutesIntoDay(time: string): number {
  const [hours, minutes] = time.split(':')
  const total = Number(hours) * 60 + Number(minutes ?? 0)
  return Number.isFinite(total) ? total : 0
}
