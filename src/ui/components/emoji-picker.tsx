import { useState } from 'react'

import { common } from '@/copy'

import { Button } from './ui/button'
import { Input } from './ui/input'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'
import { emojiGroups, searchEmoji } from '../lib/emoji'

type Props = {
  value: string | undefined
  onChange: (emoji: string | undefined) => void
  // Shown in the trigger when nothing is chosen.
  placeholder?: string
  'aria-label'?: string
}

// A window of emoji to click, grouped and searchable. The trigger shows the current
// pick; "None" clears it.
export function EmojiPicker({
  value,
  onChange,
  placeholder = common.choose,
  'aria-label': ariaLabel = common.symbol,
}: Props) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [showing, setShowing] = useState<string | undefined>()
  const results = searchEmoji(query)

  const pick = (emoji: string | undefined) => {
    onChange(emoji)
    setOpen(false)
    setQuery('')
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" className="min-w-12 px-2 text-lg" aria-label={ariaLabel}>
          {value ?? (
            <span className="text-muted-foreground text-sm font-normal">{placeholder}</span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-2" align="start">
        <Input
          value={query}
          placeholder={common.search}
          aria-label={common.searchEmoji}
          autoFocus
          onChange={(e) => {
            setQuery(e.target.value)
          }}
        />
        <div className="mt-2 max-h-72 overflow-y-auto pr-1">
          {query.trim() !== '' ? (
            results.length === 0 ? (
              <p className="text-muted-foreground px-1 py-4 text-center text-sm">
                {common.nothingMatches}
              </p>
            ) : (
              <EmojiGrid items={results} onPick={pick} onShow={setShowing} />
            )
          ) : (
            emojiGroups.map((group) => (
              <div key={group.name} className="mb-2">
                <div className="text-muted-foreground px-1 pb-1 text-xs font-semibold">
                  {group.name}
                </div>
                <EmojiGrid items={group.items} onPick={pick} onShow={setShowing} />
              </div>
            ))
          )}
        </div>
        {/* Always here, empty or not, so the grid above does not move up and down under the
            pointer as names come and go. */}
        <p className="text-muted-foreground mt-2 min-h-5 px-1 text-xs">{showing ?? ''}</p>
        <div className="mt-1 flex justify-between border-t pt-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={value === undefined}
            onClick={() => {
              pick(undefined)
            }}
          >
            {common.none}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setOpen(false)
            }}
          >
            {common.close}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

// The name of one emoji goes in the picker's own line rather than on a card over the grid.
//
// Two reasons, and neither is the usual one. A card in a grid of eight columns covers the
// neighbours a teacher is comparing this one against, and there are four hundred and
// forty-one of these, so a hover surface each is four hundred and forty-one of them alive
// while the window is open. One line, one place to read, and it answers to the keyboard as
// well as the mouse because these are real buttons that take focus.
function EmojiGrid({
  items,
  onPick,
  onShow,
}: {
  items: { char: string; name: string }[]
  onPick: (emoji: string) => void
  onShow: (name: string | undefined) => void
}) {
  return (
    <div
      className="grid grid-cols-8 gap-0.5"
      onMouseLeave={() => {
        onShow(undefined)
      }}
    >
      {items.map((item) => (
        <button
          key={item.char}
          type="button"
          aria-label={item.name}
          className="hover:bg-muted focus-visible:bg-muted flex size-9 items-center justify-center rounded-lg text-xl focus-visible:outline-none"
          onMouseEnter={() => {
            onShow(item.name)
          }}
          onFocus={() => {
            onShow(item.name)
          }}
          onClick={() => {
            onPick(item.char)
          }}
        >
          {item.char}
        </button>
      ))}
    </div>
  )
}
