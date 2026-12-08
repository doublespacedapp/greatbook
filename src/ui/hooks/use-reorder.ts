import { useState } from 'react'

// Drag a thing by its grip to move it, or focus the grip and press the arrow keys. Both
// paths call back with the ids in their new order, so a caller only has to save that list.
//
// A column set passes { axis: 'column' } and gets the same gesture turned sideways: the
// left and right arrows instead of up and down, and a drop edge on the side rather than
// the top. Everything else is shared, because there is only one gesture here -- the two
// column headers in the app have no chrome in common, only this.

export type ReorderAxis = 'row' | 'column'

export type HandleProps = {
  name: string
  // The grip reads this to name the right pair of arrow keys out loud. It must not reach
  // the DOM, so DragHandle destructures it rather than spreading it.
  axis: ReorderAxis
  dragging: boolean
  onDragStart: (e: React.DragEvent) => void
  onDragEnd: () => void
  onKeyDown: (e: React.KeyboardEvent) => void
}

export type RowProps = {
  onDragOver: (e: React.DragEvent) => void
  onDrop: (e: React.DragEvent) => void
  // Which side of the hovered thing the carried one would land on. Tailwind's data-over:
  // and data-[over]: variants test for the attribute rather than its value, so a caller
  // that only wants "something is hovering here" keeps working without knowing about this.
  'data-over'?: 'before' | 'after' | undefined
}

export type Reorder = {
  // Named for the common case. A column set spreads this on its <th> and reads no
  // differently; renaming it would touch every surface to say nothing new.
  row: (index: number) => RowProps
  handle: (index: number, name: string) => HandleProps
}

export function useReorder(
  ids: readonly string[],
  onReorder: (ids: string[]) => void,
  options?: {
    axis?: ReorderAxis
    // Where the moved thing ended up, for a caller that windows its rows or columns.
    //
    // A windowed grid draws only what is on screen, so a grip walked to the edge of the
    // window is a grip whose element is about to stop existing -- and an element that
    // unmounts takes the keyboard with it, leaving the move half done with focus on the
    // page. The caller answers this by bringing that index into view, which keeps the
    // element mounted; because a header is keyed by its column rather than by its
    // position, the element travels with the thing that moved and the focus on it
    // travels too.
    onMoved?: (index: number) => void
  },
): Reorder {
  const axis = options?.axis ?? 'row'
  const onMoved = options?.onMoved
  const [from, setFrom] = useState<number | null>(null)
  const [over, setOver] = useState<number | null>(null)

  const move = (start: number, end: number) => {
    if (start === end || start < 0 || end < 0 || end >= ids.length) return
    const next = [...ids]
    const [moved] = next.splice(start, 1)
    if (moved === undefined) return
    next.splice(end, 0, moved)
    onReorder(next)
    onMoved?.(end)
  }

  return {
    row: (index) => ({
      onDragOver: (e) => {
        if (from === null) return
        e.preventDefault()
        setOver(index)
      },
      onDrop: (e) => {
        e.preventDefault()
        if (from !== null) move(from, index)
        setFrom(null)
        setOver(null)
      },
      // Dropping onto an earlier index lands before that thing, onto a later one lands
      // after it, because taking the carried one out first shifts everything below it up.
      ...(over === index && from !== null && from !== index
        ? { 'data-over': from > index ? ('before' as const) : ('after' as const) }
        : {}),
    }),
    handle: (index, name) => ({
      name,
      axis,
      dragging: from === index,
      onDragStart: (e) => {
        setFrom(index)
        e.dataTransfer.effectAllowed = 'move'
        // Firefox ignores a drag that carries nothing.
        e.dataTransfer.setData('text/plain', String(index))
      },
      onDragEnd: () => {
        setFrom(null)
        setOver(null)
      },
      onKeyDown: (e) => {
        const back = axis === 'column' ? 'ArrowLeft' : 'ArrowUp'
        const forward = axis === 'column' ? 'ArrowRight' : 'ArrowDown'
        if (e.key !== back && e.key !== forward) return
        e.preventDefault()
        // A grip can sit inside something that steers a cursor with the same keys -- the
        // lists grid moves its cell ring on every arrow. Stopping here only ever swallows
        // a key this hook just acted on, so nothing else loses Tab, Enter or Escape.
        e.stopPropagation()
        move(index, index + (e.key === back ? -1 : 1))
      },
    }),
  }
}
