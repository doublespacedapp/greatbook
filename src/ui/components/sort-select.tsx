import { common, labeled } from '@/copy'

import { type Anchor, anchor } from '../tour/anchors'
import { HoverHint } from './hover-hint'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select'

export type SortOption<T extends string> = { value: T; label: string }

type Props<T extends string> = {
  value: T
  onChange: (value: T) => void
  // Declared as data by the tab rather than assembled as JSX, so adding a way to sort is
  // one line in a list instead of another SelectItem in another toolbar.
  options: readonly SortOption<T>[]
  tourAnchor?: Anchor | undefined
}

// How a list is ordered, the same control on every tab that offers a choice.
//
// Generic over the tab's own sort keys, so a tab keeps its exhaustive union and the switch
// that reads it: nothing here knows what "newest" means, only that it is one of the
// options it was handed.
export function SortSelect<T extends string>({ value, onChange, options, tourAnchor }: Props<T>) {
  const current = options.find((o) => o.value === value)?.label ?? ''
  return (
    <Select
      value={value}
      onValueChange={(v) => {
        onChange(v as T)
      }}
    >
      <HoverHint hint={labeled(common.sortBy, current)} wrapper>
        <SelectTrigger
          size="sm"
          className="max-w-64 gap-1.5"
          aria-label={common.sortBy}
          {...(tourAnchor === undefined ? {} : anchor(tourAnchor))}
        >
          <span className="text-muted-foreground">{common.sortBy}</span>
          <SelectValue>{current}</SelectValue>
        </SelectTrigger>
      </HoverHint>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
