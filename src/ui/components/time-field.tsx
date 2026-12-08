import type React from 'react'
import { useRef, useState } from 'react'

import { dates } from '@/copy'
import { TimeOfDay, nowTimeLocal } from '@/domain/dates'

import { Button } from './ui/button'
import { Input } from './ui/input'

type Meridiem = 'am' | 'pm'

type Props = {
  value: TimeOfDay | undefined
  // how says where the change came from, as DateField's does, and it matters most when the
  // value is undefined: typing walks through incomplete times on the way to the one meant,
  // so an owner that read undefined as "clear this" erased a stored time the moment a
  // teacher deleted a digit of it. Typed means "not a time yet"; picked means "no time".
  onChange: (value: TimeOfDay | undefined, how: 'typed' | 'picked') => void
  // Put on the hour box, so a Field label points at the first thing a teacher types into.
  id?: string
}

// A clock time, typed.
//
// This exists because <input type="time"> loses times. What it displays is not what its
// value returns: in a 12-hour locale AM/PM is a segment like any other, and until it is
// filled the control reads back the empty string while showing the teacher a time they can
// plainly see. A record saved from such a box arrives with no time on it and says nothing
// about having dropped one.
//
// So the app owns the field. Two boxes and a pair of buttons, all of them visible, and
// nothing about the value depends on what the browser decided a time input looks like
// today. It is typed rather than chosen from a list because 9:47 is a real time to write
// down and a list that stops at five-minute steps cannot say it.
//
// The meridiem always holds one of its two values rather than starting unset. An unset
// third segment is exactly how the native control loses a time, and a teacher who meant
// half past one in the afternoon and got half past one in the morning can see that they
// did and fix it, which is not true of a time that silently went nowhere.
export function TimeField({ value, onChange, id }: Props) {
  const [hourText, setHourText] = useState<string>(() => splitTime(value).hour)
  const [minuteText, setMinuteText] = useState<string>(() => splitTime(value).minute)
  const [meridiem, setMeridiem] = useState<Meridiem>(() => splitTime(value).meridiem)
  const minuteRef = useRef<HTMLInputElement>(null)

  // The boxes follow the value when it is set from outside -- Now, Clear, or the panel
  // being pointed at another record -- and are otherwise left alone.
  //
  // During render rather than in an effect, which is what React asks for when state has to
  // be adjusted as a prop changes: an effect would paint the old boxes first and then
  // correct them.
  //
  // The test is what the boxes currently mean rather than whether the prop changed. A
  // teacher typing the 4 of 9:47 has already made a valid 9:04 and handed it up, and
  // reading it back would rewrite their half-typed minute as "04" and swallow the 7.
  if (value !== compose(hourText, minuteText, meridiem)) {
    const next = splitTime(value)
    setHourText(next.hour)
    setMinuteText(next.minute)
    setMeridiem(next.meridiem)
  }

  const settle = (
    hour: string,
    minute: string,
    half: Meridiem,
    how: 'typed' | 'picked' = 'typed',
  ) => {
    setHourText(hour)
    setMinuteText(minute)
    setMeridiem(half)
    onChange(compose(hour, minute, half), how)
  }

  return (
    <div className="flex items-center gap-1.5">
      <Input
        id={id}
        aria-label={dates.clockField.hour}
        className="w-12 text-center"
        inputMode="numeric"
        autoComplete="off"
        placeholder={hourText === '' ? dates.clockField.hourHint : undefined}
        value={hourText}
        onFocus={selectWhatIsThere}
        onChange={(e) => {
          // A whole time typed or pasted into the first box splits itself across both,
          // so "9:15", "915" and "9:15pm" all land the same way a teacher meant them.
          const whole = readWholeTime(e.target.value)
          if (whole !== undefined) {
            settle(whole.hour, whole.minute, whole.meridiem ?? meridiem)
            minuteRef.current?.focus()
            return
          }
          const digits = onlyDigits(e.target.value).slice(0, 2)
          settle(digits, minuteText, meridiem)
          // 2 through 9 can only be a whole hour, so the caret moves on without waiting
          // for a second character that is never coming. 1 might yet become 12.
          if (digits.length === 2 || (digits.length === 1 && Number(digits) > 1)) {
            minuteRef.current?.focus()
          }
        }}
      />
      <span aria-hidden className="text-muted-foreground">
        :
      </span>
      <Input
        ref={minuteRef}
        aria-label={dates.clockField.minute}
        className="w-12 text-center"
        inputMode="numeric"
        autoComplete="off"
        // What an empty box will be taken to mean, once there is an hour in front of it.
        // See compose: an hour on its own is o'clock, and this is where that is said.
        //
        // Two placeholders rather than one, because the box means two different things
        // either side of the hour being typed. With an hour in front of it an empty box is
        // a stored 00 and shows it; with no hour there is no time at all yet, and the box
        // says what it is waiting for the way the hour box does.
        placeholder={hourText === '' ? dates.clockField.minuteHint : '00'}
        value={minuteText}
        onFocus={selectWhatIsThere}
        onChange={(e) => {
          settle(hourText, onlyDigits(e.target.value).slice(0, 2), meridiem)
        }}
      />
      <div className="flex">
        {(['am', 'pm'] as const).map((half) => (
          <Button
            key={half}
            type="button"
            size="sm"
            variant={meridiem === half ? 'default' : 'outline'}
            className={half === 'am' ? 'rounded-r-none' : '-ml-px rounded-l-none'}
            aria-pressed={meridiem === half}
            onClick={() => {
              settle(hourText, minuteText, half)
            }}
          >
            {half === 'am' ? dates.am : dates.pm}
          </Button>
        ))}
      </div>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        onClick={() => {
          onChange(nowTimeLocal(), 'picked')
        }}
      >
        {dates.clockField.now}
      </Button>
      {/* Always here, and dead while there is nothing to clear.
          It used to appear once a box had something in it, which made the field two widths:
          the row grew by a button on the first keystroke, and anything sized to the field --
          a popover with no fixed width -- jumped as a teacher typed into it. Shown and
          disabled is what the app does everywhere else a control has nothing to act on. */}
      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={hourText === '' && minuteText === ''}
        onClick={() => {
          settle('', '', meridiem, 'picked')
        }}
      >
        {dates.clockField.clear}
      </Button>
    </div>
  )
}

// Landing in a box selects what is in it, so the next keystroke replaces it.
//
// These boxes are almost never empty. A block drawn on the grid arrives holding the span
// that was drawn and one opened from the toolbar holds nine o'clock, so the ordinary act
// here is not typing a time but replacing one -- and a two-character box that puts the
// caret after the 9 turns that into deleting first, twice, before anything can be typed.
// The times were left filled in rather than blanked for the same reason: a teacher who
// dragged out ten fifteen should not have to type it back.
function selectWhatIsThere(e: React.FocusEvent<HTMLInputElement>) {
  e.currentTarget.select()
}

function onlyDigits(text: string): string {
  return text.replace(/\D/g, '')
}

// The stored 24-hour time as the three things the boxes show. An absent time leaves both
// boxes empty and the meridiem on AM, which is a starting point rather than a value: with
// no hour and no minute the field is empty whatever half of the day is lit.
function splitTime(value: TimeOfDay | undefined): {
  hour: string
  minute: string
  meridiem: Meridiem
} {
  if (value === undefined) return { hour: '', minute: '', meridiem: 'am' }
  const [h, m] = value.split(':')
  const hour24 = Number(h)
  return {
    hour: String(hour24 % 12 === 0 ? 12 : hour24 % 12),
    minute: m ?? '',
    meridiem: hour24 < 12 ? 'am' : 'pm',
  }
}

// The three boxes as a stored time, or nothing while they do not yet make one.
//
// Total: it returns undefined rather than throwing for anything the schema will not take,
// and the caller's undefined therefore means one thing only -- no time noted.
// An hour on its own is o'clock. "9am" is how a time is said and written, and requiring the
// two zeroes was asking a teacher to spell out the commonest answer there is -- school
// timetables are mostly on the hour and the half hour.
//
// The hour is what makes a time, so this is deliberately one-sided: a minute box with nothing
// in front of it is not half past anything, and stays nothing.
//
// The minute box shows 00 as a placeholder once the hour reads, so what is stored is on the
// screen. Without it the field would display "9:__" while holding 09:00, which is the very
// thing this component was written to stop <input type="time"> doing -- and a placeholder
// rather than a filled box, so a teacher on their way to 9:45 has nothing to delete first.
export function compose(
  hourText: string,
  minuteText: string,
  meridiem: Meridiem,
): TimeOfDay | undefined {
  if (hourText === '') return undefined
  const hour12 = Number(hourText)
  const minute = minuteText === '' ? 0 : Number(minuteText)
  if (!Number.isInteger(hour12) || !Number.isInteger(minute)) return undefined
  if (hour12 < 1 || hour12 > 12 || minute < 0 || minute > 59) return undefined
  const hour24 = meridiem === 'pm' ? (hour12 % 12) + 12 : hour12 % 12
  const parsed = TimeOfDay.safeParse(
    `${String(hour24).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
  )
  return parsed.success ? parsed.data : undefined
}

// A whole time typed into one box: "9:15", "915", "0915", "9:15pm", "13:30".
//
// Undefined for anything shorter, which is the ordinary case of a teacher part-way
// through the hour, and the caller then treats what was typed as just the hour.
// A 24-hour hour is accepted and carries its own half of the day, because a teacher used
// to writing 13:30 should not have to translate it.
export function readWholeTime(
  text: string,
): { hour: string; minute: string; meridiem?: Meridiem } | undefined {
  const match = /^\s*(\d{1,2})\s*[:.\s]?\s*(\d{2})\s*([ap])?\.?m?\.?\s*$/i.exec(text)
  if (match === null) return undefined
  const [, rawHour, minute, half] = match
  if (rawHour === undefined || minute === undefined) return undefined
  const hour24 = Number(rawHour)
  if (!Number.isInteger(hour24) || hour24 > 23 || Number(minute) > 59) return undefined
  const typedHalf: Meridiem | undefined =
    half === undefined ? undefined : half.toLowerCase() === 'a' ? 'am' : 'pm'
  if (typedHalf === undefined && hour24 > 12) {
    return { hour: String(hour24 - 12), minute, meridiem: 'pm' }
  }
  if (typedHalf === undefined && hour24 === 0) return { hour: '12', minute, meridiem: 'am' }
  return {
    hour: String(hour24 % 12 === 0 ? 12 : hour24 % 12),
    minute,
    ...(typedHalf === undefined ? {} : { meridiem: typedHalf }),
  }
}
