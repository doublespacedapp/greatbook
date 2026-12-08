import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { TourProvider } from '@/ui/tour/tour-context'
import { TrendsView } from '@/ui/trends/trends-view'

function setup() {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const prefs = createUiPrefsStore(`test-${Math.random()}`)
  const q1 = Object.values(gradebook.getState().gradebook?.terms ?? {}).find(
    (t) => t.name === 'Quarter 1',
  )
  if (q1 !== undefined)
    prefs.getState().setShared({ range: { start: q1.startDate, end: q1.endDate } })
  const stores: AppStores = {
    gradebook,
    destinations: testDestinations(gradebook),
    copies: testCopies(gradebook),
    premium: testPremiumStore(),
    earlierCopies: testEarlierCopiesStore(gradebook),
    prefs,
  }
  render(
    <StoresContext.Provider value={stores}>
      <TooltipProvider>
        <TourProvider>
          <TrendsView />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
}

describe('trends', () => {
  it('charts the first student in the first subject with a class comparison', () => {
    setup()
    expect(
      screen.getByRole('heading', { name: 'Avery Chen · Math · Quarter 1' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /level over time/ })).toBeInTheDocument()
    expect(screen.getByText('Class average', { selector: 'span' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /Score distribution/ })).toBeInTheDocument()
  })

  // Several assignments pool their scores into one histogram, named for all of them.
  it('pools the scores of several assignments', async () => {
    const user = userEvent.setup()
    setup()
    const papers = () =>
      [...screen.getByRole('img', { name: /Score distribution/ }).querySelectorAll('g > text')]
        .filter((t) => /^\d+$/.test(t.textContent))
        .reduce((sum, t) => sum + Number(t.textContent), 0)
    const toggle = async (nth: number) => {
      await user.click(screen.getByRole('button', { name: 'Assignment' }))
      const options = (await screen.findAllByRole('option')).filter(
        (o) => o.getAttribute('data-value') !== '__every',
      )
      const option = options[nth]
      if (option === undefined) throw new Error('the fixture has two assignments')
      await user.click(option)
      await user.keyboard('{Escape}')
    }

    await toggle(0)
    const first = papers()
    await toggle(1)
    const both = papers()
    const label = screen.getByRole('img', { name: /Score distribution/ }).getAttribute('aria-label')
    await toggle(0)
    const second = papers()

    expect(label).toMatch(/, /)
    expect(first).toBeGreaterThan(0)
    expect(second).toBeGreaterThan(0)
    expect(both).toBe(first + second)
  })

  // Who is being read is the tab's, not each source's. A teacher who picks a child on Grades
  // and switches to Time is still asking about that child -- the same assumption the shared
  // date range makes about the fortnight they narrowed to.
  it('keeps the child and the scope when the source changes', async () => {
    const user = userEvent.setup()
    setup()

    // Somebody other than the first on the roster, so the name carrying over is the choice
    // and not the default.
    await user.click(screen.getByRole('combobox', { name: 'Student' }))
    const chosen = (await screen.findAllByRole('option')).slice(-1)[0]
    if (chosen === undefined) throw new Error('the fixture has a roster')
    const name = chosen.textContent
    await user.click(chosen)

    await user.click(screen.getByRole('tab', { name: 'Time' }))
    expect(screen.getByRole('tab', { name: 'One student', selected: true })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Student' })).toHaveTextContent(name)

    // And the flip back the other way: the whole class chosen on one source is the whole
    // class on the next.
    await user.click(screen.getByRole('tab', { name: 'Whole class' }))
    await user.click(screen.getByRole('tab', { name: 'Grades' }))
    expect(screen.getByRole('tab', { name: 'Whole class', selected: true })).toBeInTheDocument()
  })

  // Was 'switches to the whole class and shows the table', which pressed a link under the
  // chart. There were seven of those, one per card; they are one table now, reached from the
  // switch at the head of the toolbar.
  it('switches to the whole class and shows the figures behind the chart', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(screen.getByRole('tab', { name: 'Whole class' }))
    expect(screen.getByRole('heading', { name: 'Room 14 · Math · Quarter 1' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Table' }))
    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.getAllByRole('row').length).toBeGreaterThan(2)
  })

  // The switch is a way of looking at the tab rather than a place, so it goes back.
  it('goes back to the charts', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(screen.getByRole('button', { name: 'Table' }))
    expect(screen.getByRole('table')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Charts' }))
    expect(screen.getByRole('img', { name: /level over time/ })).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })
})
