import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { Toaster } from '@/ui/components/ui/sonner'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { GradingPanel } from '@/ui/setup/grading-panel'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// The scale editor says what each level covers, the way a benchmark's ranges do. The
// number is read from the level above rather than typed, so what is worth pinning is that
// it agrees with the minimums beside it and moves when one of them does.
//
// Every assertion is scoped to one level's own row. The panel shows two scales at once and
// they genuinely share spans -- the mastery scale's lowest level and an F both read
// "0-59%" -- so a query across the whole panel would match the wrong one.
function setup() {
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
  render(
    <StoresContext.Provider value={stores}>
      <TooltipProvider>
        <GradingPanel />
        <Toaster />
      </TooltipProvider>
    </StoresContext.Provider>,
  )
}

// The row a named level sits on, found through the box its name is typed in.
function rowFor(label: string): HTMLElement {
  const name = screen.getByDisplayValue(label)
  const row = name.closest('div.grid')
  if (row === null) throw new Error(`no row around ${label}`)
  return row as HTMLElement
}

function rangeOn(label: string): string {
  const row = rowFor(label)
  const found = Array.from(row.querySelectorAll('span')).find((s) =>
    /^\d+(-\d+)?%\+?$/.test(s.textContent),
  )
  if (found === undefined) throw new Error(`no range on the ${label} row`)
  return found.textContent
}

describe('the percents a level covers', () => {
  it('spells out every level of the mastery scale', () => {
    setup()
    // The default scale starts its levels at 0, 60, 75 and 90, so each runs to just below
    // the next. The top one has no end: a percent can pass 100 on extra credit.
    expect(rangeOn('Beginning')).toBe('0-59%')
    expect(rangeOn('Developing')).toBe('60-74%')
    expect(rangeOn('Proficient')).toBe('75-89%')
    expect(rangeOn('Advanced')).toBe('90%+')
  })

  it('spells out a letter grade too', () => {
    setup()
    expect(rangeOn('A')).toBe('93%+')
    expect(rangeOn('B-')).toBe('80-82%')
  })

  it('has a heading over the column of each scale', () => {
    setup()
    expect(screen.getAllByText('Range')).toHaveLength(2)
  })

  it('follows a minimum the teacher changes', async () => {
    const user = userEvent.setup()
    setup()

    // Proficient starts at 75, so Developing runs to 74. Move Proficient down to 70 and
    // the level below it has to end at 69 instead.
    const minimum = rowFor('Proficient').querySelector('input[inputmode="decimal"]')
    if (minimum === null) throw new Error('the row has a minimum')
    await user.clear(minimum)
    await user.type(minimum, '70')
    await user.tab()

    expect(rangeOn('Developing')).toBe('60-69%')
    expect(rangeOn('Proficient')).toBe('70-89%')
  })
})

// A band above full marks, which the editor used to refuse silently.
//
// The number was checked against a ceiling of 100 on blur and simply dropped when it went
// over, so a teacher typing an A+ starting at 103 watched the box keep their text and the
// scale not change. Extra credit puts real scores up there, and some districts write the
// band down, so there is no ceiling: the rule that constrains a scale is that its levels
// ascend.
describe('a level above full marks', () => {
  it('takes a minimum over 100 and keeps it', async () => {
    const user = userEvent.setup()
    setup()

    const minimum = rowFor('A').querySelector('input[inputmode="decimal"]')
    if (minimum === null) throw new Error('the row has a minimum')
    await user.clear(minimum)
    await user.type(minimum, '103')
    await user.tab()

    expect(rangeOn('A')).toBe('103%+')
  })
})
