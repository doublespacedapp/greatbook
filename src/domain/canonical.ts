// One definition of what it means for two gradebooks to hold the same values.
//
// It sat beside the file repository while comparing two copies was only ever something
// persistence did. Bringing two copies together needs the same definition, in the domain,
// and there must not be a second one: the whole point of this function is that the app has
// exactly one answer to whether two copies agree, and a merge that decided it some other
// way could quietly disagree with the open that had just called them identical.
//
// Key order is not a difference a teacher made: reading a document orders its keys the
// way the schema declares them, while a document held in memory keeps the order it was
// built in. Comparing the raw text would call that a difference and refuse to open a
// gradebook that is perfectly fine.
//
// This is also the only thing that decides whether two copies agree. Timestamps do not:
// undo moves meta.updatedAt backwards, and noting a backup changes bytes without moving
// it, so it orders nothing. Comparing values is what finds a difference; the stamps are
// only ever worth printing afterwards, to say when each side was last touched.
//
// A gradebook at the top of the expected range takes about a tenth of a second to write
// out this way, which makes it the most expensive part of opening one. Callers are meant
// to do it once per copy and keep the answer rather than ask twice. Building the string
// directly instead of rebuilding each object was tried and came out slower: JSON.stringify
// has a buffer that nothing written here can match.
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, inner: unknown) =>
    inner !== null && typeof inner === 'object' && !Array.isArray(inner)
      ? Object.fromEntries(
          Object.entries(inner as Record<string, unknown>).sort(([x], [y]) =>
            x < y ? -1 : x > y ? 1 : 0,
          ),
        )
      : inner,
  )
}
