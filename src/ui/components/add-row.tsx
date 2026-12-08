import { cn } from 'cn'

// The last row of a list: the fields that add one more.
//
// Inside the frame the rows are in, under a top border, on the same tracks -- so what adds
// a category sits under the categories and reads as the next row of the list. Four panels
// had it floating in the space below their card instead, each with its own margin and its
// own layout, which read as an unrelated form that happened to be nearby.
//
// Two shapes, because Setup has two shapes of list: `cols` for a list of rows inside one
// bordered card, and `card` for a list whose rows are each their own card, where the add
// row is one more of those.
export function AddRow({
  cols,
  card = false,
  children,
}: {
  // The panel's track list, so the add row's fields line up with the columns above. Left
  // out for a row of controls that lines up with nothing -- a single box and a button.
  cols?: string
  card?: boolean
  children: React.ReactNode
}) {
  return (
    <div
      className={cn(
        cols === undefined ? 'flex' : `grid ${cols}`,
        'items-center gap-2 px-3 py-2',
        card ? 'bg-card rounded-lg border' : 'border-t',
      )}
    >
      {children}
    </div>
  )
}
