// The date and clock formatters, from where they live now.
//
// They moved into src/domain/format.ts when the table viewer needed a date cell to carry
// its own display text: a dataset is built in the domain, and the domain cannot import the
// interface. Nothing about them was ever about a screen.
//
// Re-exported from here so every component keeps importing them from where it always did.
export {
  formatDate,
  formatDateRange,
  formatDuration,
  formatFullDate,
  formatMonth,
  formatTimeOfDay,
  formatTimeShort,
} from '@/domain/format'

export { gradeLevelLabel } from '@/domain/schema'
