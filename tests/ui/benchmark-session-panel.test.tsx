import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { benchmarks, common } from '@/copy'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { type Layout, createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { BenchmarksView } from '@/ui/benchmarks/benchmarks-view'
import { Toaster } from '@/ui/components/ui/sonner'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

function setup(layout: Layout) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const prefs = createUiPrefsStore(`test-${Math.random()}`)
  prefs.getState().setBenchmarksLayout(layout)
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
          <BenchmarksView />
          <Toaster />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return { gradebook }
}

function names(gb: ReturnType<typeof createGradebookStore>) {
  return Object.values(gb.getState().gradebook?.benchmarks ?? {}).map((b) => b.name)
}

// A session belongs to a test, and the toolbar button that adds one opens on whichever
// test the tab is pointed at. From the list layout that is not something the teacher can
// see, so the panel has to let them change it -- otherwise the button is guessing, and a
// session lands on the wrong test with no way to tell from the editor.
describe('adding a session from the toolbar', () => {
  it('lets the teacher choose which test it belongs to', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('list')
    const all = names(gradebook)
    expect(all.length).toBeGreaterThan(1)

    await user.click(screen.getByRole('button', { name: benchmarks.addSitting }))
    const panel = await screen.findByRole('complementary', { name: benchmarks.newSitting })

    const picker = within(panel).getByRole('combobox', { name: common.benchmark })
    await user.click(picker)
    // Every test in the class is offered, not only the one the tab happened to open on.
    for (const name of all) expect(await screen.findByRole('option', { name })).toBeInTheDocument()
  })

  it('follows the chosen test, so the panel is about the one that was picked', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('list')
    const [first, second] = names(gradebook)
    if (first === undefined || second === undefined) throw new Error('the fixture has two')

    await user.click(screen.getByRole('button', { name: benchmarks.addSitting }))
    let panel = await screen.findByRole('complementary', { name: benchmarks.newSitting })
    // The picker's own value, rather than the name anywhere on the panel: the test is
    // also named under the heading, so a plain text match would pass either way.
    const picker = () => within(panel).getByRole('combobox', { name: common.benchmark })
    expect(picker()).toHaveTextContent(first)

    await user.click(picker())
    await user.click(await screen.findByRole('option', { name: second }))

    // The panel is remounted on the new test, so the name under its heading and the
    // defaults underneath it both follow rather than staying with the old one.
    panel = await screen.findByRole('complementary', { name: benchmarks.newSitting })
    expect(picker()).toHaveTextContent(second)
    expect(picker()).not.toHaveTextContent(first)
  })

  it('writes the session against the test that was chosen', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('list')
    const [, second] = names(gradebook)
    if (second === undefined) throw new Error('the fixture has two')
    const target = Object.values(gradebook.getState().gradebook?.benchmarks ?? {}).find(
      (b) => b.name === second,
    )
    if (target === undefined) throw new Error('no second test')
    const before = Object.values(gradebook.getState().gradebook?.benchmarkWindows ?? {}).filter(
      (w) => w.benchmarkId === target.id,
    ).length

    await user.click(screen.getByRole('button', { name: benchmarks.addSitting }))
    const panel = await screen.findByRole('complementary', { name: benchmarks.newSitting })
    await user.click(within(panel).getByRole('combobox', { name: common.benchmark }))
    await user.click(await screen.findByRole('option', { name: second }))

    const open = await screen.findByRole('complementary', { name: benchmarks.newSitting })
    await user.click(within(open).getByRole('button', { name: benchmarks.addSitting }))

    const after = Object.values(gradebook.getState().gradebook?.benchmarkWindows ?? {}).filter(
      (w) => w.benchmarkId === target.id,
    ).length
    expect(after).toBe(before + 1)
  })
})

// A session recorded under the wrong test. The editor offers the same box the new-session
// panel does, and because the scores go with the session to a test that may count in
// something else, it says what the move changes before the save.
//
// The fixture's two tests could not be further apart, which is what makes it a fair case:
// reading fluency in words a minute with no maximum, and math facts out of 40.
describe('moving a session that already exists', () => {
  const reading = 'Oral reading fluency'
  const facts = 'Multiplication fact fluency'

  const windowsOf = (gb: ReturnType<typeof createGradebookStore>, test: string) => {
    const doc = gb.getState().gradebook
    const id = Object.values(doc?.benchmarks ?? {}).find((b) => b.name === test)?.id
    return Object.values(doc?.benchmarkWindows ?? {}).filter((w) => w.benchmarkId === id)
  }

  // Winter is the one session name only one test has, so its edit control cannot be
  // mistaken for another's. It is a reading session, and it has its own ranges.
  async function editWinter(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('button', { name: common.editThing('Winter') }))
    return screen.findByRole('complementary', { name: benchmarks.editSitting })
  }

  async function choose(
    user: ReturnType<typeof userEvent.setup>,
    panel: HTMLElement,
    test: string,
  ) {
    await user.click(within(panel).getByRole('combobox', { name: common.benchmark }))
    await user.click(await screen.findByRole('option', { name: test }))
  }

  it('offers the test, and says nothing until a different one is chosen', async () => {
    const user = userEvent.setup()
    setup('list')
    const panel = await editWinter(user)
    expect(within(panel).getByRole('combobox', { name: common.benchmark })).toHaveTextContent(
      reading,
    )
    expect(within(panel).queryByRole('note')).not.toBeInTheDocument()
  })

  it('says what the move changes before anything is saved', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('list')
    const panel = await editWinter(user)
    await choose(user, panel, facts)

    const note = within(panel).getByRole('note')
    expect(note).toHaveTextContent(
      benchmarks.sitting.move.units(reading, 'wcpm', facts, 'facts in 2 min'),
    )
    // Every child read more than 40 words a minute, so every result is over the maximum.
    const [winter] = windowsOf(gradebook, reading).filter((w) => w.label === 'Winter')
    const results = Object.values(gradebook.getState().gradebook?.benchmarkResults ?? {}).filter(
      (r) => r.windowId === winter?.id,
    ).length
    expect(results).toBeGreaterThan(0)
    expect(note).toHaveTextContent(benchmarks.sitting.move.aboveMax(results, '40'))
    // Nothing has moved yet.
    expect(windowsOf(gradebook, facts).map((w) => w.label)).toEqual(['Autumn'])
  })

  // The session's own ranges go with it, and the document refuses a top range that starts
  // above its test's maximum -- silently, so the panel has to be the one to say so.
  it('will not save ranges that start above the new maximum, and says why', async () => {
    const user = userEvent.setup()
    setup('list')
    const panel = await editWinter(user)
    await choose(user, panel, facts)
    expect(within(panel).getByText(benchmarks.panel.topAboveMax)).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: common.save })).toBeDisabled()
  })

  it('moves the session with its results, and Undo puts it back', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('list')
    const [winter] = windowsOf(gradebook, reading).filter((w) => w.label === 'Winter')
    if (winter === undefined) throw new Error('the fixture has a winter session')
    const before = gradebook.getState().gradebook?.benchmarkResults

    const panel = await editWinter(user)
    await choose(user, panel, facts)
    // Switched off, the session reads against the test's own ranges, which fit under its
    // maximum by construction.
    await user.click(within(panel).getByRole('checkbox'))
    await user.click(within(panel).getByRole('button', { name: common.save }))

    expect(windowsOf(gradebook, facts).map((w) => w.id)).toContain(winter.id)
    expect(windowsOf(gradebook, reading).map((w) => w.id)).not.toContain(winter.id)
    expect(gradebook.getState().gradebook?.benchmarkResults).toBe(before)

    expect(await screen.findByText(benchmarks.sitting.move.moved('Winter', facts))).toBeVisible()
    await user.click(screen.getByRole('button', { name: common.undo }))
    expect(windowsOf(gradebook, reading).map((w) => w.id)).toContain(winter.id)
  })
})
