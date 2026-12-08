// A share of a larger amount, to the whole percent. Six minutes of fifty hours rounds to
// nought, and "0%" beside a bar with minutes on it reads as nothing missed, so anything
// under one is said as under one. No share of nothing: the place is left blank.
export function shareOf(value: number, of: number): string {
  if (of <= 0) return ''
  const share = (value / of) * 100
  return value > 0 && share < 1 ? '<1%' : `${String(Math.round(share))}%`
}

// Largest share of what it is read against first, which is the order the percents beside
// the bars read in. A row with nothing to be read against has no percent and goes last;
// equal shares fall back to the amount.
export type Shared = { value: number; of?: number | undefined }
const shareIn = ({ value, of }: Shared): number => (of === undefined || of <= 0 ? -1 : value / of)
export const byShare = (a: Shared, b: Shared): number =>
  shareIn(b) - shareIn(a) || b.value - a.value
