import { useEffect, useState } from 'react'

import { type TimeOfDay, nowTimeLocal } from '@/domain/dates'

// The clock, to the minute, as something a view can re-render on.
//
// Three places draw a mark for now -- the line down the day and the week, the line through
// today's bars on the month, and the Now strip's sentence about the block a teacher is in --
// and every one of them read the clock during render and then sat there. Nothing on the
// schedule tab ticks, so all three were frozen at whatever minute some unrelated re-render
// last happened: a week left open over lunch went on showing the red line at five past nine,
// and the strip went on naming a block that had finished.
//
// A minute is the resolution every one of them prints. Half a minute of drift on a line that
// moves two pixels a minute is not worth a second timer, and a tab that re-rendered every
// second would be a tab that re-rendered every second all day.
//
// Aligned to the start of the next minute rather than a plain interval from mount, so the
// line moves when the clock changes rather than a random number of seconds after it.
export function useNow(): TimeOfDay {
  const [now, setNow] = useState(nowTimeLocal)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const tick = () => {
      setNow(nowTimeLocal())
      timer = setTimeout(tick, msToNextMinute())
    }
    timer = setTimeout(tick, msToNextMinute())
    return () => {
      clearTimeout(timer)
    }
  }, [])
  return now
}

function msToNextMinute(): number {
  const at = new Date()
  return 60_000 - (at.getSeconds() * 1000 + at.getMilliseconds())
}
