import { cn } from 'cn'

import { type Anchor, anchor } from '../tour/anchors'
import { Label } from './ui/label'

// The three boxes every screen is built out of. Each was copy-pasted at six or seven
// call sites before this, and the copies had drifted: one toolbar was a unit shorter than
// the rest, two had lost the stacking context that keeps a popover above the grid, and
// the page gutters ran from p-4 to px-7 py-5 depending on which tab you were on.

// The strip under the top bar that holds a tab's own controls.
//
// min-h rather than h, because the controls wrap on a narrow window and a fixed height
// would crop the second row. relative and z-10 because a popover opened from here has to
// come out over the grid below, and a stacking context is the only thing that does it.
export function Toolbar({ children, className, ...rest }: React.ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'bg-card relative z-10 flex min-h-12 flex-none flex-wrap items-center gap-2 border-b px-4 py-1.5',
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  )
}

// A scrolling pane of prose-width settings: Setup's panels and the Settings page.
//
// The width is capped rather than filling the window, because these are lines of text
// and a full-width line of text on a classroom projector is unreadable. The grids get
// the whole window instead; they are the screens that need it.
export function Page({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-w-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-3xl px-6 py-5">{children}</div>
    </div>
  )
}

// What a Page is called, at the top of it.
//
// Settings hand-rolled its own out of an h1 while Setup's panels used this, so the two
// pages named themselves at different heading levels in the same slot of the same layout.
// One of them had to be wrong, and an h1 is: the app's name in the top bar is the h1, and
// what a tab is showing sits under it.
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string
  description?: string
  actions?: React.ReactNode
}) {
  return (
    <div className="mb-4 flex items-start justify-between gap-4">
      <div className="min-w-0">
        <h2 className="text-lg font-semibold">{title}</h2>
        {description !== undefined && (
          <p className="text-muted-foreground mt-0.5 text-sm">{description}</p>
        )}
      </div>
      {actions !== undefined && <div className="flex flex-none gap-2">{actions}</div>}
    </div>
  )
}

// One bordered block inside a Page: a heading, a line saying what it is for, and
// whatever the block does.
//
// The heading is a real h3 rather than a bold div. Settings was built out of bold divs
// and had no headings at all, so a screen reader could not jump between its sections.
// h3 because it sits under the Page's own h2, which is what a Page is called.
export function Block({
  title,
  htmlFor,
  description,
  action,
  last = false,
  tourAnchor,
  children,
}: {
  title: string
  // When the block is one switch, the id of that switch. The heading then contains a
  // label for it, so clicking the words still throws the switch: making these real
  // headings must not cost the click target they had as bare labels.
  htmlFor?: string
  description?: string
  // The control the block exists for, when it is a single one, sitting opposite the title.
  action?: React.ReactNode
  // The last block on a page carries no bottom margin, so the page does not end in air.
  last?: boolean
  // What the guided tour points at, for the blocks it has something to say about.
  tourAnchor?: Anchor
  children?: React.ReactNode
}) {
  return (
    <section
      className={cn('bg-card rounded-lg border p-4', last ? undefined : 'mb-8')}
      {...(tourAnchor === undefined ? {} : anchor(tourAnchor))}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">
            {htmlFor === undefined ? (
              title
            ) : (
              <Label htmlFor={htmlFor} className="font-semibold">
                {title}
              </Label>
            )}
          </h3>
          {description !== undefined && (
            <p className="text-muted-foreground mt-0.5 text-sm">{description}</p>
          )}
        </div>
        {action !== undefined && <div className="flex flex-none items-center gap-2">{action}</div>}
      </div>
      {children}
    </section>
  )
}
