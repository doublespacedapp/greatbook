// Matching what a teacher typed against what a record says.
//
// One function, used by every tab with a search box, rather than a `.includes()` written
// out per tab. The tabs that had search each spelled it differently -- lowercase one side
// only, or trimmed and not trimmed -- which is the kind of difference nobody notices until
// a search finds nothing for a reason that cannot be seen on screen.

// Whether every word of a query appears somewhere in a record's text.
//
// Every word rather than the whole string, and across the fields together rather than
// within one of them. What a teacher types is remembered fragments of a row, not a
// substring of it: "call mum" is a phone call to Mum, where the two words are in different
// fields and in the other order, and a single-substring search finds nothing. Splitting on
// whitespace and asking for all of them finds the row and still narrows as more is typed.
//
// An empty query matches everything, so a box nobody has typed in filters nothing.
export function matchesText(query: string, fields: readonly (string | undefined)[]): boolean {
  const words = query
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w !== '')
  if (words.length === 0) return true
  const haystack = fields
    .filter((f): f is string => f !== undefined)
    .join('\n')
    .toLowerCase()
  return words.every((w) => haystack.includes(w))
}
