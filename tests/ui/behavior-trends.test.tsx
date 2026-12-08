import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import type { Section } from '@/domain/schema'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { BehaviorTrends } from '@/ui/trends/behavior-trends'

import { type TrendScope, unchosen } from '@/ui/trends/scope'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// Who is being read lives on the Trends tab rather than in this source, so that flipping
// between sources keeps it. Rendered here with a holder for that state, which is all the tab
// does with it.
function Scoped({ section }: { section: Section }) {
  const [scope, setScope] = useState<TrendScope>(unchosen)
  return <BehaviorTrends section={section} scope={scope} onScope={setScope} />
}

// The card header's "N records", which is what every filter has to move.
// How many records the charts are drawn from, added up from the day-of-the-week bars. No
// card states the total, so it is read off what the bars say they hold.
function recordCount(): string {
  const days = screen.getAllByRole('img', { name: /day: \d+ records?/ })
  const total = days
    .map((day) => Number(/: (\d+) records?/.exec(day.getAttribute('aria-label') ?? '')?.[1]))
    .reduce((sum, n) => sum + n, 0)
  return `${String(total)} records`
}

describe('behavior trends', () => {
  function trends() {
    const gradebook = createGradebookStore({ repository: createMemoryRepository() })
    gradebook.getState().replace(buildElementaryGradebook())
    const prefs = createUiPrefsStore(`test-${Math.random()}`)
    const stores: AppStores = {
      gradebook,
      destinations: testDestinations(gradebook),
      copies: testCopies(gradebook),
      premium: testPremiumStore(),
      earlierCopies: testEarlierCopiesStore(gradebook),
      prefs,
    }
    const section = Object.values(gradebook.getState().gradebook?.sections ?? {})[0]
    if (section === undefined) throw new Error('the fixture has a class')
    render(
      <StoresContext.Provider value={stores}>
        <TooltipProvider>
          <Scoped section={section} />
        </TooltipProvider>
      </StoresContext.Provider>,
    )
  }

  // Every tab opens on the period today falls in, and says which one in its heading. The
  // sample class runs across the school year, so which quarter that is depends on when the
  // test runs; what matters is that it is one of them and not the whole year, and that the
  // heading names the same period the filter is showing.
  it('opens on the whole class over the period today falls in', () => {
    trends()
    const heading = screen.getByRole('heading', { name: /^Room 14 · / })
    // The trigger reads as its label and then the value -- "DatesQuarter 1" -- so the label
    // comes off the front to leave the period. It used to be read off the trigger's title
    // attribute, which no longer exists: hover text is a card now, and a card that has not
    // been hovered is not in the document to read.
    const period = screen
      .getByRole('button', { name: 'Dates' })
      .textContent.replace('Dates', '')
      .trim()
    expect(period).not.toContain('All dates')
    expect(heading).toHaveAccessibleName(`Room 14 · ${period}`)
    // The card is the chart under its title. It carries no count of records beside it.
    expect(screen.queryByText(/^\d+ records?$/)).not.toBeInTheDocument()
    expect(screen.queryByText(/^Of \d+ named\.$/)).not.toBeInTheDocument()
  })

  it('widens to every grading period when that is chosen', async () => {
    const user = userEvent.setup()
    trends()
    await user.click(screen.getByRole('button', { name: 'Dates' }))
    await user.click(await screen.findByRole('radio', { name: 'All dates' }))
    expect(screen.getByRole('heading', { name: /Room 14 · All dates/ })).toBeInTheDocument()
  })

  it('narrows to one grading period, and never reads more than the year', async () => {
    const user = userEvent.setup()
    trends()
    // The year has to be asked for rather than assumed. The tab opens on the period today
    // falls in, so reading the count before choosing anything would compare one quarter
    // against another and pass or fail depending on the month the test ran in.
    await user.click(screen.getByRole('button', { name: 'Dates' }))
    await user.click(await screen.findByRole('radio', { name: 'All dates' }))
    const wholeYear = Number.parseInt(recordCount(), 10)

    await user.click(screen.getByRole('button', { name: 'Dates' }))
    await user.click(await screen.findByRole('radio', { name: 'Quarter 1' }))

    expect(screen.getByRole('heading', { name: /Room 14 · Quarter 1/ })).toBeInTheDocument()
    expect(Number.parseInt(recordCount(), 10)).toBeLessThanOrEqual(wholeYear)
  })

  it('offers every grading period as a choice, not only one at a time', async () => {
    const user = userEvent.setup()
    trends()
    await user.click(screen.getByRole('button', { name: 'Dates' }))
    expect(await screen.findByRole('radio', { name: 'All dates' })).toBeInTheDocument()
    expect(await screen.findByRole('radio', { name: 'Quarter 1' })).toBeInTheDocument()
  })

  // The chart says it in color and the label says it in words, because a bar means
  // nothing to anyone reading through a screen reader.
  it('names every day in the chart label', () => {
    trends()
    const chart = screen.getByRole('img', { name: /^By day/ })
    expect(chart).toHaveAccessibleName(/interfering/)
    expect(chart).toHaveAccessibleName(/desired/)
  })

  it('ranks the behaviors and the antecedents', () => {
    trends()
    expect(screen.getByRole('heading', { name: 'Behaviors' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Antecedents' })).toBeInTheDocument()
    expect(screen.getAllByText('Calling out').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Transition').length).toBeGreaterThan(0)
  })

  // Was 'shows the same numbers as a table on request', which pressed a toggle that swapped
  // the five charts for five tables written by hand. Those tables are gone: they were the
  // same log grouped five ways, and the Data tab's table does all five groupings from one
  // dataset. The groupings themselves are asserted against behaviorTrends figure for figure
  // in tests/domain/explore/behaviors-agree.test.ts, which is where that claim belongs.
  //
  // What is left here is that this panel no longer offers a toggle of its own, so a re-added
  // one is noticed rather than quietly doubling up on the tab's.
  //
  // It does list what it counted under the charts, at the teacher's request: a record with
  // what came before it and what was done, read across a row. That list follows the count,
  // so it is a list of episodes when the charts count episodes.
  it('lists what the charts counted, and follows the count', async () => {
    const user = userEvent.setup()
    trends()
    expect(screen.queryByRole('button', { name: 'Show the numbers' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Dates' }))
    await user.click(await screen.findByRole('radio', { name: 'All dates' }))

    const records = Number.parseInt(recordCount(), 10)
    const rows = () => within(screen.getByRole('table')).getAllByRole('row').length - 1
    expect(screen.getByRole('heading', { name: 'Records' })).toBeInTheDocument()
    expect(rows()).toBe(records)

    await user.click(screen.getByRole('tab', { name: 'Episodes' }))
    const gap = screen.getByRole('spinbutton')
    await user.clear(gap)
    await user.type(gap, '240')
    expect(screen.getByRole('heading', { name: 'Episodes' })).toBeInTheDocument()
    expect(
      within(screen.getByRole('table')).getByRole('columnheader', { name: 'Records' }),
    ).toBeInTheDocument()
    // The sample class has records close enough together to join at the widest gap.
    expect(rows()).toBeLessThan(records)
  })

  it('asks for the gap only when counting episodes', async () => {
    const user = userEvent.setup()
    trends()
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Episodes' }))
    expect(screen.getByRole('spinbutton')).toHaveValue(30)
    await user.click(screen.getByRole('tab', { name: 'Isolated' }))
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument()
  })

  it('ranks what was done about it beside what came before and what happened', () => {
    trends()
    expect(screen.getByRole('heading', { name: 'Consequences' })).toBeInTheDocument()
  })

  // The line charts draw antecedents and behaviors together to start with, any of the three
  // lists can be added or taken off, and the last one left stays on.
  it('draws several lists at once and keeps the last one on', async () => {
    const user = userEvent.setup()
    trends()
    const day = screen.getByRole('heading', { name: 'Day of the week' }).closest('section')
    if (day === null) throw new Error('the card is a section')
    const toggle = (name: string) => within(day).getByRole('button', { name })
    expect(toggle('Antecedents')).toHaveAttribute('aria-pressed', 'true')
    expect(toggle('Behaviors')).toHaveAttribute('aria-pressed', 'true')
    expect(toggle('Consequences')).toHaveAttribute('aria-pressed', 'false')

    await user.click(toggle('Consequences'))
    expect(toggle('Consequences')).toHaveAttribute('aria-pressed', 'true')
    await user.click(toggle('Antecedents'))
    await user.click(toggle('Consequences'))
    await user.click(toggle('Behaviors'))
    expect(toggle('Behaviors')).toHaveAttribute('aria-pressed', 'true')
    expect(within(day).getAllByText('Total')).toHaveLength(1)
  })

  it('says a point on hover', async () => {
    const user = userEvent.setup()
    trends()
    await user.click(screen.getByRole('button', { name: 'Dates' }))
    await user.click(await screen.findByRole('radio', { name: 'All dates' }))
    const point = document.querySelector('[data-point="Calling out Mon"]')
    if (point === null) throw new Error('Calling out is drawn on Monday')
    fireEvent.pointerMove(point)
    // Found by its line: the Dates button just clicked may still be showing a card of its own.
    expect(await screen.findByText(/^Calling out, Mon: [1-9]\d*$/)).toBeInTheDocument()
  })

  // A day's bar says who made it up, not only how many: the class reads by child.
  it('says who made up a day on hover', async () => {
    const user = userEvent.setup()
    trends()
    await user.click(screen.getByRole('button', { name: 'Dates' }))
    await user.click(await screen.findByRole('radio', { name: 'All dates' }))
    const day = [...document.querySelectorAll('[data-day]')].find(
      (d) => Number(d.getAttribute('data-count')) > 0,
    )
    if (day === undefined) throw new Error('something was recorded')
    fireEvent.pointerMove(day)
    expect(await screen.findByText(/^[A-Z][a-z]+, [A-Z][a-z]+: [1-9]\d*$/)).toBeInTheDocument()
  })

  it('charts the days of the week beside the time of day', () => {
    trends()
    expect(screen.getByRole('heading', { name: 'Day of the week' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Time of day' })).toBeInTheDocument()
  })

  // A bar means nothing to anyone reading through a screen reader, and the kinds behind it
  // live only on the hover, which a screen reader does not reach. So each day says its own
  // numbers out loud.
  //
  // Every assertion here is read over all dates for the reason the period tests give: the
  // tab opens on whichever quarter today falls in, so a count read before choosing would
  // pass or fail depending on the month the test ran in.
  it('says what each day of the week held', async () => {
    const user = userEvent.setup()
    trends()
    await user.click(screen.getByRole('button', { name: 'Dates' }))
    await user.click(await screen.findByRole('radio', { name: 'All dates' }))
    // The sample class logs six Mondays, five of them interfering and one desired.
    expect(
      screen.getByRole('img', { name: 'Monday: 6 records, 5 interfering, 1 desired' }),
    ).toBeInTheDocument()
  })

  // Why the row of days is fixed at Monday to Friday rather than drawn from the days that
  // have something on them: a Friday nobody wrote anything on is the answer, and a Friday
  // missing from the chart is not an answer at all.
  it('keeps a quiet Friday on the chart', async () => {
    const user = userEvent.setup()
    trends()
    await user.click(screen.getByRole('button', { name: 'Dates' }))
    await user.click(await screen.findByRole('radio', { name: 'All dates' }))
    expect(screen.getByRole('img', { name: /^Friday: 0 records/ })).toBeInTheDocument()
  })

  it('names the children behind a day for the whole class', async () => {
    const user = userEvent.setup()
    trends()
    await user.click(screen.getByRole('button', { name: 'Dates' }))
    await user.click(await screen.findByRole('radio', { name: 'All dates' }))
    await user.hover(screen.getByRole('img', { name: /^Monday: / }))
    // Found by its line and not by its role alone: the Dates button just clicked may still
    // be showing a card of its own.
    const hovered = (await screen.findByText('Okafor, Maya: 6')).closest('[role="tooltip"]')
    expect(hovered).toHaveTextContent('5 interfering, 1 desired')
  })

  // The same bar with one child chosen names the behaviors instead, the child being
  // already settled. The child has to be picked rather than left to the default: the
  // student tab opens on the first name on the roster, who has nothing recorded at all and
  // so shows the empty state, and a test that skipped the Select would be reading that.
  it('names the behaviors behind a day when one child is being read', async () => {
    const user = userEvent.setup()
    trends()
    await user.click(screen.getByRole('button', { name: 'Dates' }))
    await user.click(await screen.findByRole('radio', { name: 'All dates' }))
    await user.click(screen.getByRole('tab', { name: 'One student' }))
    await user.click(screen.getByRole('combobox', { name: 'Student' }))
    await user.click(await screen.findByRole('option', { name: 'Okafor, Maya' }))

    await user.hover(screen.getByRole('img', { name: /^Monday: / }))
    const hovered = await screen.findByRole('tooltip')
    expect(hovered).toHaveTextContent('Calling out: 5')
    expect(hovered).toHaveTextContent('Helped a classmate: 1')
    expect(hovered).not.toHaveTextContent('Okafor, Maya')
  })

  // The same three narrowings the behaviors log offers, so the chart can answer the
  // question the list was filtered down to without going back to the list.
  it('offers the same filters the log has, plus the kind', () => {
    trends()
    expect(screen.getByRole('button', { name: 'Behavior' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Antecedent' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Kind' })).toBeInTheDocument()
  })

  it('narrows to one behavior and the count follows', async () => {
    const user = userEvent.setup()
    trends()
    const counted = () => Number(/^(\d+) records?$/.exec(recordCount())?.[1])
    const before = counted()

    await user.click(screen.getByRole('button', { name: 'Behavior' }))
    await user.click(await screen.findByRole('option', { name: 'Calling out' }))
    await user.keyboard('{Escape}')

    const after = counted()
    expect(after).toBeLessThan(before)
    expect(after).toBeGreaterThan(0)
  })

  // Several at once, any of them enough, as the log's pickers read: two behaviors count
  // more than either one.
  it('narrows to several behaviors at once', async () => {
    const user = userEvent.setup()
    trends()
    const counted = () => Number(/^(\d+) records?$/.exec(recordCount())?.[1])
    const before = counted()

    await user.click(screen.getByRole('button', { name: 'Behavior' }))
    await user.click(await screen.findByRole('option', { name: 'Calling out' }))
    await user.keyboard('{Escape}')
    const one = counted()
    await user.click(screen.getByRole('button', { name: 'Behavior' }))
    await user.click(await screen.findByRole('option', { name: 'Out of seat' }))
    await user.keyboard('{Escape}')
    const two = counted()

    expect(one).toBeGreaterThan(0)
    expect(two).toBeGreaterThan(one)
    expect(two).toBeLessThanOrEqual(before)
  })

  it('narrows to one kind', async () => {
    const user = userEvent.setup()
    trends()
    await user.click(screen.getByRole('button', { name: 'Kind' }))
    await user.click(await screen.findByRole('option', { name: 'Desired' }))
    await user.keyboard('{Escape}')
    // Every interfering record is out, so the chart label no longer counts any.
    const chart = screen.getByRole('img', { name: /^By day/ })
    expect(chart.getAttribute('aria-label')).not.toMatch(/[1-9]\d* interfering/)
  })
})

// What interfering behavior costs in teaching is a figure about time, and is drawn on the
// Time source beside what being away from the class costs. See calendar-trends.test.tsx.
describe('what the room misses to behavior', () => {
  it('is not on this source', () => {
    const gradebook = createGradebookStore({ repository: createMemoryRepository() })
    gradebook.getState().replace(buildElementaryGradebook())
    const stores: AppStores = {
      gradebook,
      destinations: testDestinations(gradebook),
      copies: testCopies(gradebook),
      premium: testPremiumStore(),
      earlierCopies: testEarlierCopiesStore(gradebook),
      prefs: createUiPrefsStore(`test-${Math.random()}`),
    }
    const section = Object.values(gradebook.getState().gradebook?.sections ?? {})[0]
    if (section === undefined) throw new Error('the fixture has a class')
    render(
      <StoresContext.Provider value={stores}>
        <TooltipProvider>
          <Scoped section={section} />
        </TooltipProvider>
      </StoresContext.Provider>,
    )
    // The panel is drawn, so the absence below is the card's and not an empty screen's.
    expect(screen.getByRole('heading', { name: /^Room 14 · / })).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', {
        name: /Teaching missed|Time lost to behaviors|Most time missed/,
      }),
    ).not.toBeInTheDocument()
  })
})
