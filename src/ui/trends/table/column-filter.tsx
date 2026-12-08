import { useState } from 'react'
import { Check, Funnel } from 'lucide-react'

import { common, dates, explore } from '@/copy'
import type { Dimension, FilterValue } from '@/domain/explore'
import type { CalendarDate, TimeOfDay } from '@/domain/dates'
import type { Term } from '@/domain/schema'

import { Button } from '../../components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '../../components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '../../components/ui/popover'
import { DateFilter } from '../../components/date-filter'
import { FilterTrigger } from '../../components/filter-trigger'
import { TimeField } from '../../components/time-field'
import { Field } from '../../components/field'
import { rangeLabel } from '../../lib/date-range'
import { formatTimeShort } from '../../lib/format'

// One column's narrowing.
//
// A picker per column rather than one search box over the whole table, because the
// questions a teacher actually asks of these figures are about a named thing: this child,
// this standard, the interfering behaviors. A single box cannot express "only interfering"
// without the teacher knowing what is written in the cells.
//
// Its own list is searchable, which is why this is a popover over a command list rather
// than a Select: a class has thirty children and a framework has ninety standards, and a
// teacher should be able to type three letters instead of scrolling. The control is
// NamePicker's shape -- the same trigger, the same command list, the same empty line -- so
// it is a control a teacher has already met, with the add row left out because there is
// nothing here to add.
//
// Several values may be chosen at once, and choosing several means any of them. A teacher
// comparing two children wants both, and asking them to open the picker twice would be
// asking them to look at one child at a time to answer a question about two.
export function ColumnFilter({
  field,
  values,
  chosen,
  onChange,
  range,
  onRange,
  terms,
  clock,
  onClock,
  as = 'rail',
}: {
  field: Dimension
  // Worked out on demand rather than handed over ready-made.
  //
  // Counting the values in a column is a pass over every row, and there is one of these per
  // column: doing it eagerly meant every render of the table counted every value in every
  // column, which is what made sweeping a selection feel heavy. A closed picker needs none
  // of it.
  values: () => readonly FilterValue[]
  chosen: readonly string[]
  onChange: (keys: readonly string[]) => void
  // The two ends of a date column's range, and the way to move them. Only a column whose
  // picker is 'dates' uses these.
  range: { from: CalendarDate | undefined; to: CalendarDate | undefined }
  onRange: (from: CalendarDate | undefined, to: CalendarDate | undefined) => void
  // The class's grading periods, so a date column can be narrowed to one by name. Read only
  // by a date column; the app's date control is what turns them into choices.
  terms: Term[]
  // The two ends of a clock column's range, as they were typed. Only a column whose picker
  // is 'clock' uses these; reading each end to the hour it falls in is the filter's job.
  clock: { from: TimeOfDay | undefined; to: TimeOfDay | undefined }
  onClock: (from: TimeOfDay | undefined, to: TimeOfDay | undefined) => void
  // Where this picker is being drawn.
  //
  // On a column heading it is a funnel the width of an icon, because the heading already
  // says which column it belongs to and the space belongs to the table. In the rail it is
  // a full-width control that names its column, because there it is one of several and
  // nothing else says what it narrows.
  as?: 'rail' | 'header'
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')

  const picker = field.picker ?? 'values'
  const dated = picker === 'dates'
  const timed = picker === 'clock'
  // A range column is narrowed when either end is set; every other kind when something is
  // ticked. Grouped here so the trigger, the "All" reset and the funnel's color all read the
  // same answer rather than each working it out again.
  const narrowed = dated
    ? range.from !== undefined || range.to !== undefined
    : timed
      ? clock.from !== undefined || clock.to !== undefined
      : chosen.length > 0

  // The five school days, always all five.
  //
  // Not the days the rows happen to fall on, which is what every other column offers: a week
  // has five school days whether or not anything was recorded on each, and a teacher looking
  // for "did anything happen on Fridays" is asking a question a missing Friday button
  // answers by disappearing. The count beside each still comes from the rows, so a day with
  // nothing on it reads as nothing rather than as absent.
  //
  // It is the same rule behaviorTrends keeps for its weekday bars, and for the same reason.
  // Counted only while the picker is open, and never for a date column, which offers two
  // typed boxes rather than a list of every day it holds.
  const present = open && !dated && !timed ? values() : []
  const schoolDays: readonly FilterValue[] = [1, 2, 3, 4, 5].map((day) => ({
    key: String(day),
    label: dates.weekday(day),
    count: present.find((v) => v.key === String(day))?.count ?? 0,
  }))
  const offered = picker === 'weekday' ? schoolDays : present

  // What the trigger says.
  //
  // The name while one value is chosen, and the count once several are: three names do not
  // fit in a rail this wide, and a trigger showing the first and hiding the rest would be a
  // narrowing a teacher cannot see. Nothing chosen reads "All", because the trigger has
  // already said which column it is and "Every student" beside the word Student says it
  // twice.
  // The name of the one value kept, looked up even while the picker is shut.
  //
  // Counting a column is a pass over the rows, which is why it is not done for every column
  // on every render -- but a closed trigger still has to say what it is narrowed to, and
  // falling back to the key put a raw identifier on screen. This is one pass, for the one
  // column that is narrowed to a single value.
  const named =
    chosen.length === 1 && !dated && !timed
      ? ((picker === 'weekday' ? schoolDays : open ? present : values()).find(
          (v) => v.key === chosen[0],
        )?.label ?? common.all)
      : undefined

  const shown = dated
    ? // The app's own words for a stretch of the calendar: a period by name where the range
      // is one, the two dates where it is not, and "All dates" where it is open. The same
      // label the control behind it will show once it is opened.
      rangeLabel(
        {
          ...(range.from === undefined ? {} : { start: range.from }),
          ...(range.to === undefined ? {} : { end: range.to }),
        },
        terms,
      )
    : timed
      ? narrowed
        ? dates.range(
            clock.from === undefined ? '' : formatTimeShort(clock.from),
            clock.to === undefined ? '' : formatTimeShort(clock.to),
          )
        : common.all
      : chosen.length === 0
        ? common.all
        : (named ?? String(chosen.length))

  const toggle = (key: string) => {
    onChange(chosen.includes(key) ? chosen.filter((k) => k !== key) : [...chosen, key])
  }

  // What opens this picker, wherever it is drawn. Made once, because a date column hands it
  // to the app's own date control instead of opening a list of its own.
  const trigger =
    as === 'header' ? (
      <Button
        variant="ghost"
        size="icon-xs"
        // Named with the column and with what it is narrowed to, because the funnel
        // itself says neither and it is the only thing a screen reader gets.
        aria-label={explore.filterBy(field.label)}
        className={narrowed ? 'text-primary' : 'text-muted-foreground'}
      >
        <Funnel aria-hidden />
        {/* How many values are kept, where it is more than one. A funnel that only
                changed color could not say whether it was narrowed to one child or four. */}
        {!dated && !timed && chosen.length > 1 && (
          <span className="text-[10px] tabular-nums">{String(chosen.length)}</span>
        )}
      </Button>
    ) : (
      // The dropdown every other tab filters with, which is a control of its own so that
      // the tabs' own filter pickers open the same way. Full width because the rail is a
      // column of them and nothing else says what each narrows.
      <FilterTrigger label={field.label} shown={shown} className="w-full" />
    )

  // A date column is the app's own date control, hanging off this trigger.
  //
  // Not two boxes of its own. The question "which stretch of the calendar" already has one
  // answer everywhere else in the app -- the periods by name, a custom pair of dates, and
  // the way back to all of them -- and a teacher narrowing a table to Quarter 1 should not
  // have to look up when Quarter 1 started.
  if (dated)
    return (
      <DateFilter
        terms={terms}
        range={{
          ...(range.from === undefined ? {} : { start: range.from }),
          ...(range.to === undefined ? {} : { end: range.to }),
        }}
        onChange={(next) => {
          onRange(next.start, next.end)
        }}
        trigger={trigger}
      />
    )

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setSearch('')
      }}
    >
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        // Sized to the trigger for a list, and to its own contents for the clock.
        //
        // A list wants to line up under the control it belongs to, and a minimum keeps it
        // usable when that control is a funnel on a heading. The clock cannot: it is one row
        // holding two boxes, the two meridiem buttons, Now and Clear, and a popover the width
        // of a rail cut Now and Clear off the end of it.
        className={timed ? 'w-auto p-0' : 'w-(--radix-popover-trigger-width) min-w-56 p-0'}
        align="start"
        side="bottom"
        // So a picker on the last heading of a wide table stops short of the window rather
        // than against it, which is what the clock's own width made visible.
        collisionPadding={8}
      >
        {timed ? (
          // The app's own clock, twice, rather than a list of the hours the rows happen to
          // hold. "Before lunch" is a stretch, and a teacher reading it off a column of
          // ticked hours is doing arithmetic the control should do. The same two boxes,
          // meridiem buttons, Now and Clear a teacher meets on a behavior record, so there
          // is one way to write a time down in this app rather than two.
          //
          // What was typed is left alone, minutes and all, and the narrowing reads each end
          // to the hour it falls in -- see hourOf, since the column holds the hour a record
          // sits in. Rewriting half past ten as ten o'clock would be the control changing an
          // answer under the teacher who gave it.
          <div className="flex flex-col gap-3 p-3">
            <Field label={common.from}>
              <TimeField
                value={clock.from}
                onChange={(next, how) => {
                  // A half-typed time is not a time yet. Acting on every keystroke would
                  // narrow the table to the hour of "1" on the way to eleven o'clock, and
                  // the rows would leave under the hand typing.
                  if (how === 'typed' && next === undefined) return
                  onClock(next, clock.to)
                }}
              />
            </Field>
            <Field label={common.to}>
              <TimeField
                value={clock.to}
                onChange={(next, how) => {
                  if (how === 'typed' && next === undefined) return
                  onClock(clock.from, next)
                }}
              />
            </Field>
            {narrowed && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  onClock(undefined, undefined)
                }}
              >
                {common.all}
              </Button>
            )}
          </div>
        ) : picker === 'weekday' ? (
          // Five buttons, because there are five school days and a list to open and search
          // is a heavier control than the answer deserves. Pressed together rather than one
          // at a time: "Mondays and Fridays" is the question this column exists to answer.
          <div className="flex flex-col gap-2 p-3">
            <div className="flex gap-1">
              {offered.map((value) => (
                <button
                  key={value.key}
                  type="button"
                  aria-pressed={chosen.includes(value.key)}
                  onClick={() => {
                    toggle(value.key)
                  }}
                  className={
                    'flex-1 rounded-md border px-1 py-1.5 text-xs font-medium ' +
                    (chosen.includes(value.key)
                      ? 'bg-accent text-primary border-primary'
                      : 'text-muted-foreground hover:bg-muted')
                  }
                >
                  {/* The initial, because five buttons across a rail have room for one
                      letter. The whole word is the button's name for a screen reader. */}
                  <span aria-hidden>{value.label.slice(0, 1)}</span>
                  <span className="sr-only">{value.label}</span>
                </button>
              ))}
            </div>
            {narrowed && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  onChange([])
                }}
              >
                {common.all}
              </Button>
            )}
          </div>
        ) : (
          <Command>
            <CommandInput placeholder={field.label} value={search} onValueChange={setSearch} />
            <CommandList>
              <CommandEmpty>{common.nothingMatches}</CommandEmpty>
              <CommandGroup>
                {/* The way back to everything. Present only once something has been chosen,
                so an untouched picker offers no way to undo nothing. */}
                {chosen.length > 0 && (
                  <CommandItem
                    value="__every"
                    onSelect={() => {
                      onChange([])
                    }}
                  >
                    <span className="text-muted-foreground">{common.all}</span>
                  </CommandItem>
                )}
                {present.map((value) => (
                  <CommandItem
                    key={value.key}
                    // Identified by the key and searched by the label. Two values can read
                    // the same -- two children who share a name, two choices worded alike
                    // -- and identified by the label both rows highlighted at once and the
                    // keyboard ticked whichever came first.
                    value={value.key}
                    keywords={[value.label]}
                    onSelect={() => {
                      toggle(value.key)
                    }}
                  >
                    <span className="truncate">{value.label}</span>
                    {/* How many rows hold this value. On a fanned column these add up to
                    more than the table holds, which the dataset's own note explains. */}
                    <span className="text-muted-foreground ml-auto pl-2 tabular-nums">
                      {String(value.count)}
                    </span>
                    {chosen.includes(value.key) && <Check className="ml-1 size-4" />}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        )}
      </PopoverContent>
    </Popover>
  )
}
