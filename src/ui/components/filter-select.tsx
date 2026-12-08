import { labeled } from '@/copy'

import { type Anchor, anchor } from '../tour/anchors'
import type { FilterOption } from './filter-picker'
import { HoverHint } from './hover-hint'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select'

// One definition for both filter controls, since a tab may hold each and the same list of
// options should be able to go to either. Its `short` field is the multiselect's business
// and is ignored here, where the trigger asks for `shown` instead.
export type { FilterOption }

type Props = {
  label: string
  value: string
  onChange: (value: string) => void
  options: FilterOption[]
  // What the trigger shows. Defaults to the chosen option's text.
  shown?: string | undefined
  // What the trigger shows on hover. Defaults to the label and the chosen text.
  hover?: string | undefined
  // Which tour stop, if any, points at this filter. Passed in rather than fixed here
  // because the same dropdown is used on three tabs, and given to each filter in a row
  // so a stop can spotlight the row without a wrapper element changing how it wraps.
  tourAnchor?: Anchor | undefined
}

// A labeled dropdown whose trigger stays short while the list shows the full text.
// The trigger never repeats the item's contents.
export function FilterSelect({ label, value, shown, hover, onChange, options, tourAnchor }: Props) {
  const current = shown ?? options.find((o) => o.value === value)?.label ?? ''
  return (
    <Select value={value} onValueChange={onChange}>
      {/* The hover wraps the trigger rather than being the trigger, because the trigger is
          already Radix's and opening the list is its job. */}
      <HoverHint hint={hover ?? labeled(label, current)} wrapper>
        <SelectTrigger
          size="sm"
          className="max-w-64 gap-1.5"
          aria-label={label}
          {...(tourAnchor === undefined ? {} : anchor(tourAnchor))}
        >
          <span className="text-muted-foreground">{label}</span>
          <SelectValue>{current}</SelectValue>
        </SelectTrigger>
      </HoverHint>
      <SelectContent className="max-w-[28rem]">
        {options.map((o) => (
          <SelectItem
            key={o.value}
            value={o.value}
            style={{ paddingLeft: `${String(0.5 + (o.indent ?? 0))}rem` }}
          >
            {/* Wraps rather than being cut short with the rest on a hover. An option is
                the thing being chosen, so hiding half of it behind a pointer -- inside a
                list that is already open -- is the wrong half of the trade. */}
            <span>{o.label}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
