import { LayoutGrid, List } from 'lucide-react'

import { common, shell } from '@/copy'
import type { Layout } from '@/store'

import { type Anchor, anchor } from '../tour/anchors'
import { HoverHint } from './hover-hint'
import { usePartUnfinished } from './unfinished-mark'

// Sits at the start of a tab's own toolbar, ahead of the filters, because it says which
// way you are looking at the tab and everything after it belongs to that way.
//
// Two choices for the four tabs that are a spreadsheet or a list, three for the Schedule
// tab's day, week and month. One control rather than two, because a second segmented switch
// doing the same job in the same slot is the kind of near-miss that reads as a bug.
//
// A choice is a picture *or* a word, and which one is not a matter of taste. Grid against
// list is genuinely pictorial and has to stay narrow enough to earn the leading position,
// so those two are icons with the name on the hover. No glyph says "week", which is the
// reason tab-strip.tsx gives for the tabs themselves being words, so those three are words.

export type SwitchChoice<T extends string> = {
  value: T
  // The name, always: it is the label a screen reader reads and the word on the hover, and
  // it is the face of the control where there is no icon.
  text: string
  // Shown instead of the text where a picture says it better.
  icon?: React.ReactNode
}

type Props<T extends string> = {
  value: T
  onChange: (value: T) => void
  choices: readonly SwitchChoice<T>[]
  // Named so two switches read apart to a screen reader.
  label: string
  // Which tour stop points at this switch. Passed in for the same reason the label is:
  // there are several of these on several tabs, and they are not interchangeable.
  tourAnchor?: Anchor | undefined
}

export function WaySwitch<T extends string>({
  value,
  onChange,
  choices,
  label,
  tourAnchor,
}: Props<T>) {
  // A choice that is a kept part of the tab, left with something open on it, says so.
  // The part is named for the value of its choice: see KeptPart.
  const leftOpen = usePartUnfinished()
  return (
    <>
      <div
        role="group"
        aria-label={label}
        className="flex items-center gap-0.5"
        {...(tourAnchor === undefined ? {} : anchor(tourAnchor))}
      >
        {choices.map((choice) => (
          <Choice
            key={choice.value}
            icon={choice.icon}
            text={choice.text}
            active={choice.value === value}
            unfinished={choice.value !== value && leftOpen(choice.value)}
            onClick={() => {
              onChange(choice.value)
            }}
          />
        ))}
      </div>
      <span className="bg-border mx-1 h-5 w-px" />
    </>
  )
}

// The spreadsheet-or-list switch the four data tabs use, which is the same control with
// its two choices filled in. Kept as its own export so those four call sites say what they
// mean rather than each restating the icons.
export function LayoutSwitch({
  value,
  onChange,
  label,
  tourAnchor,
}: {
  value: Layout
  onChange: (layout: Layout) => void
  label: string
  tourAnchor?: Anchor | undefined
}) {
  return (
    <WaySwitch<Layout>
      value={value}
      onChange={onChange}
      label={label}
      {...(tourAnchor === undefined ? {} : { tourAnchor })}
      choices={[
        { value: 'grid', text: common.layout.grid, icon: <LayoutGrid /> },
        { value: 'list', text: common.layout.list, icon: <List /> },
      ]}
    />
  )
}

function Choice({
  icon,
  text,
  active,
  unfinished,
  onClick,
}: {
  icon?: React.ReactNode
  text: string
  active: boolean
  unfinished: boolean
  onClick: () => void
}) {
  const shown =
    icon === undefined ? <span className="px-1.5 text-xs font-medium">{text}</span> : icon
  // One hint and one name, both of which already belong to the button, so the sentence
  // goes after the name in each rather than in a hint of its own inside this one.
  const said = unfinished ? `${text}. ${shell.keptTab.unfinished(text)}` : text
  return (
    <HoverHint hint={said}>
      <button
        type="button"
        aria-pressed={active}
        aria-label={said}
        onClick={onClick}
        className={
          'relative flex h-8 min-w-8 items-center justify-center rounded-lg [&_svg]:size-4 ' +
          (active
            ? 'bg-accent text-primary'
            : 'text-muted-foreground hover:bg-muted hover:text-foreground')
        }
      >
        {shown}
        {unfinished && (
          <span
            aria-hidden
            data-unfinished=""
            className="text-primary absolute top-0 right-0.5 text-[8px] leading-none"
          >
            ●
          </span>
        )}
      </button>
    </HoverHint>
  )
}
