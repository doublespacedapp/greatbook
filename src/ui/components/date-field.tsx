import { useEffect, useRef, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'

import { dates } from '@/copy'
import { CalendarDate, todayLocal, weekdayOf } from '@/domain/dates'

import { Button } from './ui/button'
import { Input } from './ui/input'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'

type Part = 'month' | 'day' | 'year'
type Parts = Record<Part, string>

type Props = {
  value: CalendarDate | undefined
  // how says where the change came from. Typing a date walks through whole dates on the
  // way to the one meant -- changing the month of an end date passes through that month
  // with the old day still in the box -- while a date picked from the calendar is finished
  // the moment it arrives. An owner that answers back needs to tell the two apart; see
  // ProposedDate.
  onChange: (value: CalendarDate | undefined, how: 'typed' | 'picked') => void
  // Put on the first box, so a Field label points at the first thing a teacher types into.
  id?: string
  // What this date is, for the boxes' own labels. Needed where a screen holds several
  // dates and Month on its own does not say which: a row of grading periods has six boxes
  // and a visible label per column rather than per field.
  label?: string
  size?: 'sm' | 'default'
  // Whether emptying the field is worth offering a button for. Off nearly everywhere,
  // because a date is required nearly everywhere -- an assignment has a due date and a
  // period has both its ends. The date filter is where it is not: a cleared end there is a
  // real answer, a range open on that side, "since October".
  clearable?: boolean
}

// A calendar date, typed -- TimeField's sibling, and here for the same kind of reason.
//
// <input type="date"> reports a complete value on every keystroke of a year, so typing 2026
// arrives as 0002, then 0020, then 0202 before it arrives as 2026. Every one of those is a
// real date as far as the box is concerned, and every place in this app that used one grew
// its own guard against them: a try/catch here, a safeParse there, a raw string kept beside
// the real value somewhere else, and in the date filter a whole draft-and-commit dance,
// because a range two thousand years wide turns a grid into ~740,000 day columns.
//
// So the app owns the field, and the half-typed dates stop existing rather than being caught
// one call site at a time. Three boxes hand up a date only when all three make one, and
// undefined therefore means exactly one thing: no date.
//
// Typed rather than only picked, because a due date three weeks out is faster to type than
// to page to; and pickable as well as typed, because "the Tuesday after next" is a question
// only a calendar answers.
export function DateField({ value, onChange, id, label: what, size, clearable = false }: Props) {
  const [parts, setParts] = useState<Parts>(() => splitDate(value))
  const [open, setOpen] = useState(false)
  const boxes = {
    month: useRef<HTMLInputElement>(null),
    day: useRef<HTMLInputElement>(null),
    year: useRef<HTMLInputElement>(null),
  }

  // The boxes follow the value when it is set from outside -- the calendar, or the
  // panel being pointed at another record -- and are otherwise left alone.
  //
  // During render rather than in an effect, for the reason TimeField gives: an effect would
  // paint the old boxes first and then correct them.
  //
  // The test is whether the value changed since it was last seen, rather than whether it
  // still matches the boxes, and the difference matters here in a way it does not for a
  // clock. Half a date is no date, so every keystroke on the way to one hands up undefined
  // -- and some owners refuse it, because a panel about a day cannot be about no day. Ask
  // whether the boxes still match and those refusals read as a change from outside: the
  // field snaps back to the day it was on, and the teacher cannot clear a box at all.
  const [seen, setSeen] = useState<CalendarDate | undefined>(value)
  if (value !== seen) {
    setSeen(value)
    setParts(splitDate(value))
  }

  // What the boxes hold right now, for the handlers that can run after a render has been
  // queued but before it has happened.
  //
  // Blur is the one that needs it. Handing a date up can take the field off the screen --
  // the behaviors panel is keyed on the day and remounts -- and the box being unmounted
  // blurs on its way out, with a closure still holding the half-typed day from before the
  // keystroke that completed it. Read from the closure, that blur undoes the date that
  // caused it.
  const latest = useRef(parts)
  useEffect(() => {
    latest.current = parts
  }, [parts])

  // Every path that changes the boxes writes the ref itself rather than waiting for that
  // effect, because the blur this exists for happens in the same event as the keystroke
  // that caused it, before any effect has run.
  const put = (next: Parts) => {
    latest.current = next
    setParts(next)
  }

  const settle = (next: Parts, how: 'typed' | 'picked' = 'typed') => {
    put(next)
    onChange(compose(next), how)
  }

  const order = dates.dateField.order

  // Typing runs left to right without being asked to. A filled box moves to the next one,
  // and a month or day that can only be one thing counts as filled at a single digit --
  // 5 is May, and no month starts with 5.
  const advance = (part: Part) => {
    const at = order.indexOf(part)
    const next = order[at + 1]
    if (next !== undefined) boxes[next].current?.focus()
  }

  // A box mid-way through being typed into says nothing yet, even when what is in it
  // already makes a date.
  //
  // The day box holding 1 is the case that matters: a teacher typing 14 has typed a valid
  // first of the month on the way, and handing that up moves whatever owns the field --
  // the behaviors panel is keyed on the day and remounts, taking the box out from under
  // the 4 that was about to be typed. So a segment counts when it is full, or when the
  // teacher leaves it, and not in between.
  const type = (part: Part, raw: string) => {
    // A whole date typed or pasted into any box fills all three, so "9/14/26", "2026-09-14"
    // and "sep 14" all land the way a teacher meant them.
    const whole = readWholeDate(raw, parts.year)
    if (whole !== undefined) {
      settle(whole)
      boxes.year.current?.focus()
      return
    }
    const limit = width(part)
    const digits = onlyDigits(raw).slice(0, limit)
    const next = { ...parts, [part]: digits }
    if (digits.length === limit) {
      settle(next)
      advance(part)
      return
    }
    put(next)
    // A single digit that can only be one month or one day is full without a second
    // character: 5 is May, and no month starts with 5. Moving on blurs the box, which is
    // what hands the value up.
    if (part !== 'year' && digits.length === 1 && leads(part, digits)) advance(part)
  }

  const step = (part: Part, by: number) => {
    const current = Number(parts[part])
    if (!Number.isInteger(current)) return
    const bounds = part === 'month' ? [1, 12] : part === 'day' ? [1, 31] : [1900, 2200]
    const [low, high] = bounds as [number, number]
    const next = current + by
    if (next < low || next > high) return
    settle({ ...parts, [part]: part === 'year' ? String(next) : String(next).padStart(2, '0') })
  }

  const keys = (part: Part) => (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      step(part, e.key === 'ArrowUp' ? 1 : -1)
      return
    }
    // Backspace in a box already empty goes back rather than doing nothing, which is how a
    // teacher who overshot gets to the part they meant to fix.
    if (e.key === 'Backspace' && parts[part] === '') {
      const at = order.indexOf(part)
      const previous = order[at - 1]
      if (previous !== undefined) {
        e.preventDefault()
        boxes[previous].current?.focus()
      }
    }
  }

  const named = (part: Part) => {
    const box = {
      month: dates.dateField.month,
      day: dates.dateField.day,
      year: dates.dateField.year,
    }[part]
    return what === undefined ? box : dates.dateField.boxIn(what, box)
  }
  const filled = order.some((part) => parts[part] !== '')

  return (
    // The boxes and the calendar stay on one line, whatever they are put in. A calendar
    // button on a line of its own under the date reads as a second field rather than as
    // part of this one, so where the two do not fit, the thing that gives is whatever is
    // holding them: the sheets that show a date are wide enough for one.
    //
    // Clear is the exception, and may wrap. It only appears in the date filter, where it
    // sits under its boxes and is the one part that is plainly an action rather than the
    // field itself.
    <div className="flex flex-wrap items-center gap-1.5">
      {/* One box, not five controls in a row.

          The segments and the calendar sit inside a single border that lights up as a
          whole when any of them has focus, so a date reads as one field the way the box
          it replaced did. Spelled out as three inputs and a button, it read as a row of
          little controls -- and a row of grading periods, which is two dates and a name,
          read as a toolbar. */}
      <div
        className={
          'border-input focus-within:border-ring focus-within:ring-ring/50 dark:bg-input/30 ' +
          'flex flex-none items-center rounded-md border bg-transparent pr-1 pl-1.5 ' +
          'shadow-xs transition-[color,box-shadow] focus-within:ring-[3px] ' +
          (size === 'sm' ? 'h-8' : 'h-9')
        }
      >
        {order.map((part, at) => (
          <span key={part} className="flex items-center">
            {at > 0 && (
              <span aria-hidden className="text-muted-foreground px-0.5">
                /
              </span>
            )}
            {/* The segments carry none of the box's own chrome -- no border, no ring, no
                background -- because the border around all of them is the field's. */}
            <Input
              {...(at === 0 && id !== undefined ? { id } : {})}
              ref={boxes[part]}
              aria-label={named(part)}
              // Wide enough for the digits and no wider. The app's root is 20px rather than
              // 16, so these are 1.25 times what the numbers read as, and a whole date has to fit
              // into a panel cell half a sheet across.
              className={
                (part === 'year' ? 'w-9' : 'w-5') +
                ' h-auto rounded-none border-0 bg-transparent p-0 text-center shadow-none' +
                ' focus-visible:border-0 focus-visible:ring-0 dark:bg-transparent'
              }
              inputMode="numeric"
              autoComplete="off"
              {...(size === undefined ? {} : { size })}
              value={parts[part]}
              onChange={(e) => {
                type(part, e.target.value)
              }}
              // Leaving a box is the other way a segment settles. A day typed as 1 and
              // tabbed away from is the first of the month, and is meant.
              onBlur={() => {
                onChange(compose(latest.current), 'typed')
              }}
              onKeyDown={keys(part)}
            />
          </span>
        ))}

        {/* The calendar answers the question the boxes cannot: which date the Tuesday after
            next actually is. It opens on the month showing, or on this one when nothing is
            typed yet. Inside the field's border and quiet, because it is part of the field
            rather than a button beside it. */}
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              size="icon-xs"
              variant="ghost"
              className="text-muted-foreground ml-0.5"
              aria-label={dates.dateField.calendar}
            >
              <CalendarDays className="size-4" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-auto p-3">
            <MonthGrid
              value={compose(parts)}
              onPick={(picked) => {
                settle(splitDate(picked), 'picked')
                setOpen(false)
              }}
            />
          </PopoverContent>
        </Popover>
      </div>

      {/* No Today button. It was one, and it earned nothing the calendar beside it does
          not already do: the calendar opens on the month showing, or on this one when the
          field is empty, and marks today wherever it is. What it cost was a word wide
          enough to push the boxes onto a second line in a half-width panel cell. */}
      {clearable && filled && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => {
            settle({ month: '', day: '', year: '' }, 'picked')
          }}
        >
          {dates.dateField.clear}
        </Button>
      )}
    </div>
  )
}

// One month, and the days in it. Built from weekdayOf and plain arithmetic on the parts,
// which is all a month grid needs: no Date in local time, so no date slides a day west of
// Greenwich, and no library for six lines of counting.
function MonthGrid({
  value,
  onPick,
}: {
  value: CalendarDate | undefined
  onPick: (date: CalendarDate) => void
}) {
  const start = value ?? todayLocal()
  const [shown, setShown] = useState<{ year: number; month: number }>(() => ({
    year: Number(start.slice(0, 4)),
    month: Number(start.slice(5, 7)),
  }))

  const first = dateOf(shown.year, shown.month, 1)
  const blanks = weekdayOf(first)
  const length = daysIn(shown.year, shown.month)
  const today = todayLocal()

  const move = (by: number) => {
    setShown((s) => {
      const at = s.month + by
      if (at < 1) return { year: s.year - 1, month: 12 }
      if (at > 12) return { year: s.year + 1, month: 1 }
      return { ...s, month: at }
    })
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          aria-label={dates.dateField.previousMonth}
          onClick={() => {
            move(-1)
          }}
        >
          <ChevronLeft className="size-4" />
        </Button>
        <span className="text-sm font-medium">
          {dates.monthLong(shown.month - 1, '')} {String(shown.year)}
        </span>
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          aria-label={dates.dateField.nextMonth}
          onClick={() => {
            move(1)
          }}
        >
          <ChevronRight className="size-4" />
        </Button>
      </div>

      <div className="grid grid-cols-7 gap-0.5">
        {[0, 1, 2, 3, 4, 5, 6].map((day) => (
          <span
            key={day}
            aria-hidden
            className="text-muted-foreground flex size-8 items-center justify-center text-xs"
          >
            {dates.dateField.weekdayInitial(day)}
          </span>
        ))}
        {Array.from({ length: blanks }, (_, i) => (
          <span key={`blank-${String(i)}`} className="size-8" />
        ))}
        {Array.from({ length }, (_, i) => {
          const date = dateOf(shown.year, shown.month, i + 1)
          const chosen = date === value
          return (
            <Button
              key={date}
              type="button"
              size="icon-sm"
              variant={chosen ? 'default' : 'ghost'}
              // The day the teacher is standing in is marked when it is not the one chosen,
              // so a calendar opened on another month still says where now is.
              className={!chosen && date === today ? 'ring-ring ring-1' : undefined}
              aria-label={date}
              aria-pressed={chosen}
              onClick={() => {
                onPick(date)
              }}
            >
              {String(i + 1)}
            </Button>
          )
        })}
      </div>
    </div>
  )
}

function onlyDigits(text: string): string {
  return text.replace(/\D/g, '')
}

// How many characters a box holds when it is full.
function width(part: Part): number {
  return part === 'year' ? 4 : 2
}

// Whether a single digit can only start one month or one day. 2 could still become 12 or
// 25; 4 could not be anything but April or the fourth.
function leads(part: Part, digit: string): boolean {
  return part === 'month' ? Number(digit) > 1 : Number(digit) > 3
}

function dateOf(year: number, month: number, day: number): CalendarDate {
  return CalendarDate.parse(
    `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
  )
}

// How many days the month has, leap years included. The zeroth day of the next month is
// the last day of this one, and the arithmetic is done in UTC for the reason weekdayOf is.
function daysIn(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

// The stored date as the three things the boxes show. An absent date leaves all three
// empty, which is the field saying no date rather than saying a wrong one.
export function splitDate(value: CalendarDate | undefined): Parts {
  if (value === undefined) return { month: '', day: '', year: '' }
  return { month: value.slice(5, 7), day: value.slice(8, 10), year: value.slice(0, 4) }
}

// The three boxes as a stored date, or nothing while they do not yet make one.
//
// Total: it returns undefined rather than throwing for anything the schema will not take,
// so the caller's undefined means one thing only -- no date. An impossible day is one of
// those: 31 February is three filled boxes and still not a date, and the field holds what
// was typed while saying it has nothing to give.
//
// A year is held back until all four digits are there, which is the half-typed year this
// whole component exists to stop: 2, 20 and 202 are three keystrokes on the way to 2026,
// and a native date input hands every one of them over as a real date.
//
// Which days a month has is not checked here. CalendarDate is z.iso.date(), which knows
// February and knows its leap years, so a second rule beside it could only ever disagree
// with it.
export function compose(parts: Parts): CalendarDate | undefined {
  const { month, day, year } = parts
  if (month === '' || day === '' || year.length !== 4) return undefined
  const m = Number(month)
  const d = Number(day)
  const y = Number(year)
  if (!Number.isInteger(m) || !Number.isInteger(d) || !Number.isInteger(y)) return undefined
  const parsed = CalendarDate.safeParse(
    `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
  )
  return parsed.success ? parsed.data : undefined
}

// A whole date typed or pasted into one box: "9/14/26", "9-14-2026", "2026-09-14",
// "sep 14", "14 September 2026".
//
// Undefined for anything shorter, which is the ordinary case of a teacher part-way through
// the month, and the caller then treats what was typed as just that box.
//
// A year left off is the year already in the field, or this one -- a teacher writing 9/14
// in September means this September. Two digits become this century, because a gradebook
// has no reason to hold 1926.
export function readWholeDate(text: string, fallbackYear: string): Parts | undefined {
  const trimmed = text.trim()
  if (trimmed === '') return undefined

  // ISO first, since it is unambiguous and arrives by paste from the app's own copy.
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(trimmed)
  if (iso !== null) return took(iso[2], iso[3], iso[1], fallbackYear)

  const named = readNamedMonth(trimmed)
  if (named !== undefined) return named

  const numeric = /^(\d{1,2})[-/.\s](\d{1,2})(?:[-/.\s](\d{2}|\d{4}))?$/.exec(trimmed)
  if (numeric !== null) return took(numeric[1], numeric[2], numeric[3], fallbackYear)

  return undefined
}

// "sep 14", "14 September 2026", "September 14, 2026". The month may be written either
// side of the day, because both are things a teacher types and neither is ambiguous once
// the month is a word.
function readNamedMonth(text: string): Parts | undefined {
  const match = /^(?:(\d{1,2})\s+)?([a-z]{3,})\.?,?(?:\s+(\d{1,2}))?,?(?:\s+(\d{2}|\d{4}))?$/i.exec(
    text,
  )
  if (match === null) return undefined
  const [, before, word, after, year] = match
  const month = monthNumbered(word ?? '')
  if (month === undefined) return undefined
  const day = before ?? after
  if (day === undefined) return undefined
  return took(String(month), day, year, String(new Date().getFullYear()))
}

// Which month a word names, by its first three letters, so both "Sep" and "September"
// answer. The names come from copy, so a language that renames the months is understood
// here without this function changing.
function monthNumbered(word: string): number | undefined {
  const start = word.slice(0, 3).toLowerCase()
  for (let i = 0; i < 12; i += 1) {
    if (dates.monthShort(i, '').slice(0, 3).toLowerCase() === start) return i + 1
  }
  return undefined
}

// The three matched pieces as boxes, once they are known to be a real date. A two-digit
// year is this century; an absent one is whatever the field already held.
function took(
  month: string | undefined,
  day: string | undefined,
  year: string | undefined,
  fallbackYear: string,
): Parts | undefined {
  if (month === undefined || day === undefined) return undefined
  const written =
    year === undefined
      ? fallbackYear === ''
        ? String(new Date().getFullYear())
        : fallbackYear
      : year.length === 2
        ? String(Math.floor(new Date().getFullYear() / 100)) + year
        : year
  const parts = {
    month: String(Number(month)).padStart(2, '0'),
    day: String(Number(day)).padStart(2, '0'),
    year: written,
  }
  return compose(parts) === undefined ? undefined : parts
}
