import { GripVertical } from 'lucide-react'

import { common } from '@/copy'

import type { HandleProps } from '../hooks/use-reorder'

// The grip. Keep it first in the row so the drag target is where people reach for it.
// Every reorderable thing in the app uses this one, so the drag source is built the same
// way everywhere.
//
// A span rather than a button: WebKit does not start a native drag from a form control,
// so a <button draggable> grip does nothing on macOS while working everywhere else. role
// and tabIndex keep it a button to the keyboard and to screen readers, select-none keeps
// a press from starting a text selection instead, and -webkit-user-drag names the element
// as the drag source for WebKit.
export function DragHandle({
  name,
  axis,
  dragging,
  label,
  className,
  ...rest
}: HandleProps & { label?: string; className?: string }) {
  return (
    <span
      role="button"
      tabIndex={0}
      draggable
      // The sentence has to name the keys that actually work, so it follows the axis. The
      // grip itself stays the same either way: one gesture, one thing to recognise.
      aria-label={label ?? (axis === 'column' ? common.moveColumn(name) : common.moveRow(name))}
      className={
        'text-muted-foreground hover:bg-muted focus-visible:ring-ring flex flex-none cursor-grab rounded-lg px-0.5 py-1 select-none [-webkit-user-drag:element] focus-visible:ring-2 focus-visible:outline-none ' +
        (dragging ? 'opacity-40 ' : '') +
        (className ?? '')
      }
      {...rest}
    >
      <GripVertical className="size-4" />
    </span>
  )
}
