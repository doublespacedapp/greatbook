import { useCallback, useEffect, useRef, useState } from 'react'

import { common } from '@/copy'

import { Input } from './ui/input'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'
import { subjectPalette } from '../lib/palette'

type Props = {
  value: string
  onChange: (color: string) => void
  label?: string
  disabled?: boolean
}

const HEX = /^#[0-9a-f]{6}$/i

// How long the color wheel has to sit still before the pick is passed on.
const SETTLE_MS = 90

// A color swatch that opens a picker: the eight suggested colors for one click, and
// the operating system's own color wheel for anything else. Whatever a teacher picks
// is stored as a plain hex value, so there is no fixed set to run out of.
//
// Dragging through the color wheel reports every color it passes over. The swatch
// follows along on its own, and only the color the drag settles on is passed up, so
// a drag costs one change rather than hundreds.
export function ColorPicker({
  value,
  onChange,
  label = common.colorLabel,
  disabled = false,
}: Props) {
  const [open, setOpen] = useState(false)
  const [dragged, setDragged] = useState<string | null>(null)

  const latest = useRef({ value, onChange })
  useEffect(() => {
    latest.current = { value, onChange }
  })

  const waiting = useRef<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const send = useCallback((next: string) => {
    if (next.toLowerCase() !== latest.current.value.toLowerCase()) {
      latest.current.onChange(next.toLowerCase())
    }
  }, [])

  const settle = useCallback(() => {
    if (timer.current !== null) {
      clearTimeout(timer.current)
      timer.current = null
    }
    const next = waiting.current
    waiting.current = null
    if (next !== null) send(next)
  }, [send])

  // Whatever the drag last landed on is still passed up if the picker goes away first.
  useEffect(() => settle, [settle])

  const commit = (next: string) => {
    if (!HEX.test(next)) return
    settle()
    send(next)
  }

  const drag = (next: string) => {
    if (!HEX.test(next)) return
    setDragged(next)
    waiting.current = next
    if (timer.current !== null) clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      timer.current = null
      settle()
      // The swatch goes back to following the stored color, so a change the gradebook
      // turns down is not left showing.
      setDragged(null)
    }, SETTLE_MS)
  }

  const shown = dragged ?? value

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          settle()
          setDragged(null)
        }
        setOpen(next)
      }}
    >
      <PopoverTrigger
        aria-label={label}
        disabled={disabled}
        className="size-6 flex-none rounded-sm border disabled:opacity-50"
        style={{ background: shown }}
      />
      <PopoverContent align="start" className="w-56 p-3">
        <div className="grid grid-cols-8 gap-1.5">
          {subjectPalette.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c}
              aria-pressed={c.toLowerCase() === shown.toLowerCase()}
              className={
                'size-5 rounded-sm border ' +
                (c.toLowerCase() === shown.toLowerCase()
                  ? 'ring-primary ring-2 ring-offset-1'
                  : 'border-input')
              }
              style={{ background: c }}
              onClick={() => {
                waiting.current = null
                setDragged(null)
                commit(c)
                setOpen(false)
              }}
            />
          ))}
        </div>
        <div className="mt-3 flex items-center gap-2">
          <input
            type="color"
            aria-label={common.pickAnyColor}
            value={shown}
            className="border-input size-9 flex-none rounded-lg border bg-transparent p-0.5"
            onChange={(e) => {
              drag(e.target.value)
            }}
            onBlur={settle}
          />
          <Input
            // Keyed on the value so picking a swatch refills the box.
            key={value}
            aria-label={common.hexCode}
            defaultValue={value}
            spellCheck={false}
            className="font-mono"
            onBlur={(e) => {
              const typed = e.target.value.trim()
              const next = typed.startsWith('#') ? typed : `#${typed}`
              if (HEX.test(next)) commit(next)
              else e.target.value = value
            }}
          />
        </div>
      </PopoverContent>
    </Popover>
  )
}
