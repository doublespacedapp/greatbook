// The frame the Data tab draws every chart in. Same padding, same heading size, same place
// for the note over it, so the sources of the tab read as one tab rather than several.
//
// Its own file now. It was a local component in behavior-trends, matching what the grades
// and benchmark sources do inline, and the schedule source would have been a fourth copy of
// a frame whose whole job is that the sources look alike.
//
// It used to carry a link that swapped its chart for a hand-written table of the same
// numbers. Every source had one, seven in all, and not one of those tables could be sorted,
// narrowed or taken away. They are one table now, reached from the switch at the head of the
// toolbar, so a card is a chart and nothing else.
export function Card({
  title,
  hint,
  note,
  children,
}: {
  title: string
  hint?: string | undefined
  note?: string | undefined
  children: React.ReactNode
}) {
  return (
    <section className="bg-card rounded-lg border px-5 pt-4 pb-2">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-sm font-semibold">{title}</h2>
        {note !== undefined && <span className="text-muted-foreground text-xs">{note}</span>}
      </div>
      {hint !== undefined && <p className="text-muted-foreground mt-0.5 text-xs">{hint}</p>}
      <div className="mt-2">{children}</div>
    </section>
  )
}
