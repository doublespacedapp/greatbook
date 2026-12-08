import { common } from '@/copy'

import { type Anchor, anchor } from '../tour/anchors'
import { Input } from './ui/input'

type Props = {
  value: string
  onChange: (value: string) => void
  // Fills what it is given instead of taking a toolbar's width. For the Reports sidebar,
  // which is narrower than the box's own width and was being overflowed by it.
  fill?: boolean | undefined
  tourAnchor?: Anchor | undefined
}

// The search box, the same on every tab that has one.
//
// There were three of these written out separately, and they had already drifted: each
// kept its own state, each trimmed and lowercased in its own way, and only one had a tour
// anchor. What they search is the tab's business; how they look and behave is this.
//
// It says Search on every tab, with no label of its own to pass. Each tab used to name what
// it searched -- "Find an assignment", "Find a record" -- which was five phrasings of one
// idea, and the app says one word per idea.
export function SearchInput({ value, onChange, fill, tourAnchor }: Props) {
  return (
    <Input
      value={value}
      aria-label={common.search}
      placeholder={common.search}
      size="sm"
      className={fill === true ? 'w-full' : 'w-56'}
      {...(tourAnchor === undefined ? {} : anchor(tourAnchor))}
      onChange={(e) => {
        onChange(e.target.value)
      }}
    />
  )
}
