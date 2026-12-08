import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { calendarDate } from '@/domain/dates'
import { formatDate } from '@/ui/lib/format'
import { LineChart } from '@/ui/trends/line-chart'

// A benchmark given once is a series that starts and ends on the same day. The chart
// picks its date labels across the span from start to end, and across no span at all
// every pick is that one day.
describe('a line chart of a single day', () => {
  const day = calendarDate('2026-09-16')
  const draw = (start: string, end: string) =>
    render(
      <LineChart
        series={[
          {
            id: 'class',
            label: 'Class average',
            color: '#6b6b6b',
            points: [{ x: day, y: 0.5, title: 'Autumn', value: '28' }],
          },
        ]}
        start={calendarDate(start)}
        end={calendarDate(end)}
        ariaLabel="a chart"
      />,
    )
  const labelled = (container: HTMLElement, text: string) =>
    [...container.querySelectorAll('text')].filter((node) => node.textContent === text)

  it('names the day once', () => {
    const { container } = draw('2026-09-16', '2026-09-16')
    expect(labelled(container, formatDate(day))).toHaveLength(1)
  })

  it('still names several days across a span that has them', () => {
    const { container } = draw('2026-09-16', '2027-01-14')
    const dates = [...container.querySelectorAll('text[text-anchor="middle"]')].map(
      (node) => node.textContent,
    )
    expect(new Set(dates).size).toBeGreaterThan(1)
    expect(new Set(dates).size).toBe(dates.length)
  })
})
