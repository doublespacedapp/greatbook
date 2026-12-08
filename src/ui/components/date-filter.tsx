import { Check, ChevronDown } from 'lucide-react'
import { useState } from 'react'

import { common, labeled } from '@/copy'
import { CalendarDate, type DateRange, everyDate } from '@/domain/dates'
import type { Term } from '@/domain/schema'

import { rangeLabel, termMatching } from '../lib/date-range'
import { type Anchor, anchor } from '../tour/anchors'
import { HoverHint } from './hover-hint'
import { Button } from './ui/button'
import { DateField } from './date-field'
import { Label } from './ui/label'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'

type Props = {
  terms: Term[]
  range: DateRange
  onChange: (range: DateRange) => void
  // Whether every date is one of the choices. False where a range is required rather than
  // optional: a report card has to cover a stretch of the calendar, and "all of them" is
  // not a stretch anyone issues a report for.
  offerAllDates?: boolean | undefined
  tourAnchor?: Anchor | undefined
  // Something else to open it with, in place of the toolbar button.
  //
  // The Data tab narrows its table by adding a Date filter, and that filter is this control:
  // the periods, the custom boxes and the way back to every date are the same question asked
  // in the same words, and a second date control built beside this one would be the drift
  // this component exists to have stopped. What differs is only what it hangs off -- a
  // funnel on a column heading, or a row in a rail of filters.
  trigger?: React.ReactNode
}

const ALL_DATES = 'all'
const CUSTOM = 'custom'

// The dates a tab is narrowed to, chosen the same way on every tab.
//
// One component rather than the same dropdown assembled seven times, which is how the tabs
// came to disagree: four of them built their own, they offered different options, they
// worded "all of them" two different ways, and one had no way to ask for all of them.
//
// A popover rather than a select, and one toolbar control rather than three. The two date
// boxes sat out on the toolbar beside the dropdown, which made this filter three items wide
// on a row that already wraps. They belong with the choice they qualify, so they are inside
// it, under Custom range. A Select cannot hold them: it takes the keyboard for its own
// typeahead and closes on the first click inside it, so a date box in one cannot be typed
// into at all. DisplayMenu on the grades toolbar is the same pattern for the same reason.
//
// It always renders. The grading-period picker this replaced hid itself in a class with
// fewer than two periods, on the grounds that "all of them" and the only period there is
// would show the same thing. That is no longer true: all dates and a custom range are real
// choices in a class with one period, and in a class with none at all.
export function DateFilter({
  terms,
  range,
  onChange,
  offerAllDates = true,
  tourAnchor,
  trigger,
}: Props) {
  const matched = termMatching(range, terms)
  const isEveryDate = range.start === undefined && range.end === undefined
  // Whether the teacher asked for the boxes, kept here rather than stored.
  //
  // A range is recognized as a period by its dates matching one, which means asking for a
  // custom range while a period is chosen cannot be read back off the range itself: the
  // dates still match, so the choice would snap straight back to the period before a single
  // box could be edited. Nothing about which control is showing belongs in the gradebook or
  // in the saved filters, so it lives here for as long as the toolbar does.
  const [asked, setAsked] = useState(false)
  // A range that is neither every date nor one of the periods is one the teacher typed.
  const custom = asked || (!isEveryDate && matched === undefined)
  const value = custom ? CUSTOM : isEveryDate ? ALL_DATES : (matched?.id ?? CUSTOM)

  // The boxes hold no state of their own and the range below is what they show.
  //
  // They used to keep a draft, committed only on blur or Enter, because a date input
  // reports a complete value on every keystroke: typing 2026 into the year arrived as
  // 0002, then 0020, then 0202 first, and the first of those is a range two thousand years
  // wide, which the grids turn into a day column per weekday -- around 740,000 of them,
  // which is not a slow render but a frozen tab. DateField hands over a date only once
  // all three of its boxes make one, so there is nothing left to hold back.

  // Closed on choosing, the way a dropdown closes on picking -- except for Custom range,
  // which is the one choice that has more to say: its boxes are inside, so closing would
  // shut the teacher out of the thing they just asked for.
  const [open, setOpen] = useState(false)

  const choose = (next: string) => {
    if (next === CUSTOM) {
      // The boxes start from whatever is already showing rather than from two empty ones,
      // so narrowing a quarter by two weeks begins at that quarter's dates. Every date
      // has no dates to start from and leaves both boxes empty for the teacher to fill.
      // Nothing is seeded here any more: the boxes read the range itself, which is already
      // the chosen period's dates.
      setAsked(true)
      return
    }
    setAsked(false)
    setOpen(false)
    if (next === ALL_DATES) {
      onChange(everyDate)
      return
    }
    const term = terms.find((t) => t.id === next)
    if (term !== undefined) onChange({ start: term.startDate, end: term.endDate })
  }

  // An end a teacher has cleared is an end that is not set: the range stays valid and
  // becomes open on that side, which is "since October" and "up to the twentieth".
  //
  // A year outside any plausible school year is dropped rather than taken. The field no
  // longer hands over the half-typed years that made this urgent -- see below -- but a
  // date can still arrive by paste, and this is cheap.
  const commit = (which: 'start' | 'end', value: CalendarDate | undefined) => {
    const taken = value !== undefined && plausibleYear(value)
    const other = which === 'start' ? 'end' : 'start'
    // Built from the ends that are set rather than by deleting one, so a cleared box
    // leaves the key absent instead of present and undefined.
    onChange({
      ...(taken ? { [which]: value } : {}),
      ...(range[other] === undefined ? {} : { [other]: range[other] }),
    })
  }

  const shown = rangeLabel(range, terms)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      {/* Made to read as the filter dropdowns beside it rather than as a button: the label
          in muted text, then what is chosen. FilterSelect's trigger says the same thing the
          same way. */}
      {/* The hover wraps the trigger rather than being it, for the reason FilterSelect's
          does: opening the list is Radix's job on that element. */}
      {/* A given trigger carries its own name and its own hint, because the thing it hangs
          off says what it narrows -- a column heading already reads "Date". */}
      {trigger === undefined ? (
        <HoverHint hint={labeled(common.dates, shown)} wrapper>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className="max-w-64 gap-1.5 font-normal"
              aria-label={common.dates}
              {...(tourAnchor === undefined ? {} : anchor(tourAnchor))}
            >
              <span className="text-muted-foreground">{common.dates}</span>
              <span className="truncate">{shown}</span>
              <ChevronDown className="text-muted-foreground size-4 flex-none" />
            </Button>
          </PopoverTrigger>
        </HoverHint>
      ) : (
        <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      )}
      <PopoverContent align="start" className="w-64 p-1">
        {/* The rows are the app's dropdown rows: the name on the left, a check on the right
            for the one that is chosen. Written out rather than borrowed from Select because
            a Select cannot hold the date boxes below -- see the note on this component --
            but a teacher should not be able to tell the difference. */}
        <div role="radiogroup" aria-label={common.dates} className="flex flex-col">
          {offerAllDates && (
            <Option value={ALL_DATES} label={common.allDates} chosen={value} onChoose={choose} />
          )}
          {terms.map((t) => (
            <Option key={t.id} value={t.id} label={t.name} chosen={value} onChoose={choose} />
          ))}
          <Option value={CUSTOM} label={common.customRange} chosen={value} onChoose={choose} />
        </div>

        {/* Under the choice they qualify, and only while it is the choice. Either box may
            be left empty, which asks for a range open on that side. */}
        {custom && (
          <div className="mt-1 flex flex-col gap-2 border-t px-2 pt-3 pb-1">
            <div className="flex flex-col gap-1">
              <Label htmlFor="date-filter-from">{common.from}</Label>
              <DateField
                id="date-filter-from"
                label={common.from}
                size="sm"
                clearable
                value={range.start}
                onChange={(start) => {
                  commit('start', start)
                }}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="date-filter-to">{common.to}</Label>
              <DateField
                id="date-filter-to"
                label={common.to}
                size="sm"
                clearable
                value={range.end}
                onChange={(end) => {
                  commit('end', end)
                }}
              />
            </div>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}

// Whether a date's year could belong to a school year somebody is keeping a gradebook for.
//
// Deliberately wide: this is not a validation rule about what a teacher may ask for, it is
// a guard against the half-typed years a date input hands over on the way to a real one.
// Anything inside it is accepted exactly as typed.
function plausibleYear(date: CalendarDate): boolean {
  const year = Number(date.slice(0, 4))
  return year >= 1900 && year <= 2200
}

// One row of the list, made to match a Select's item exactly: the same padding, the same
// hover, and the check in the same place on the right.
function Option({
  value,
  label,
  chosen,
  onChoose,
}: {
  value: string
  label: string
  chosen: string
  onChoose: (value: string) => void
}) {
  const on = chosen === value
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      className="hover:bg-accent hover:text-accent-foreground relative flex w-full cursor-default items-center rounded-sm py-1.5 pr-8 pl-2 text-left text-sm outline-hidden select-none"
      onClick={() => {
        onChoose(value)
      }}
    >
      {/* Wraps rather than being cut short with the rest on a hover, like the options in
          FilterSelect: this is the thing being chosen. */}
      <span>{label}</span>
      {on && <Check className="absolute right-2 size-4" />}
    </button>
  )
}
