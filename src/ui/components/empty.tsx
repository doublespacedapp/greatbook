// What a screen says when it has nothing to show. The full form fills the area with a
// heading, a line saying what to do about it, and sometimes the button that does it.
// The compact form is one quiet line inside a card or a list.
export function Empty({
  title,
  body,
  action,
  compact = false,
}: {
  title: string
  body?: string
  action?: React.ReactNode
  compact?: boolean
}) {
  if (compact) return <p className="text-muted-foreground py-8 text-center text-sm">{title}</p>
  return (
    <div className="flex flex-1 items-center justify-center p-8">
      <div className="max-w-sm text-center">
        <h2 className="text-base font-semibold">{title}</h2>
        {body !== undefined && <p className="text-muted-foreground mt-1 text-sm">{body}</p>}
        {action !== undefined && <div className="mt-4">{action}</div>}
      </div>
    </div>
  )
}
