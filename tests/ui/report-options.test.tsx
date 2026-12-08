import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { actions, createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { ReportCardView } from '@/ui/report-card/report-card-view'
import { TourProvider } from '@/ui/tour/tour-context'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// What a report puts on its cards. All of it is a setting on the report rather than on the
// class, because one class issues a standards-based quarterly card and a one-mark-per-
// subject progress note.
function setup(
  patch: {
    standards?: boolean
    categories?: boolean
    behaviors?: boolean
    contacts?: boolean
  } = {},
) {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const prefs = createUiPrefsStore(`test-${Math.random()}`)

  const report = Object.values(gradebook.getState().gradebook?.reports ?? {}).find(
    (r) => r.name === 'Quarter 1',
  )
  if (report === undefined) throw new Error('the fixture gives every period a report')
  gradebook.getState().commit((d, at) => {
    actions.upsertReport(
      d,
      {
        ...report,
        includes: {
          ...report.includes,
          standards: patch.standards ?? report.includes.standards,
          categories: patch.categories ?? report.includes.categories,
          behaviors: patch.behaviors ?? report.includes.behaviors,
          contacts: patch.contacts ?? report.includes.contacts,
        },
      },
      at,
    )
  })
  prefs.getState().setShared({ range: { start: report.startDate, end: report.endDate } })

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
          <ReportCardView />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return stores
}

const card = () => screen.getByRole('article', { name: /Report card for/ })

describe('what a report shows under each subject', () => {
  it('lists standards under each subject when the report asks for them', () => {
    setup({ standards: true })
    // The sample class tags its work, so there are codes under the subjects.
    expect(within(card()).getAllByText(/^\d+\.[A-Z]/).length).toBeGreaterThan(0)
  })

  // The case this exists for: a teacher who tags nothing used to get "No standards on
  // this work." under every subject, and in standards mode a card with nothing on it at all.
  // Neither switch is not a thing to choose, it is what is left when both are off.
  it('puts nothing under a subject when neither switch is on', () => {
    setup({ standards: false, categories: false })
    expect(within(card()).queryByText(/No standards on this work/)).not.toBeInTheDocument()
    expect(within(card()).queryByText('Weight')).not.toBeInTheDocument()
    // The subject and its mark are still there; only what sat under them is gone.
    expect(screen.getByRole('heading', { name: /Math/ })).toBeInTheDocument()
  })

  it('lists the categories behind the mark when the report asks for them', () => {
    setup({ standards: false, categories: true })
    // The sample class marks Classwork, Homework and Tests.
    expect(within(card()).getAllByText(/Homework|Classwork|Tests/).length).toBeGreaterThan(0)
  })

  // Both at once, because they are switches rather than alternatives.
  it('shows standards and categories together when both are on', () => {
    setup({ standards: true, categories: true })
    expect(within(card()).getAllByText(/Homework|Classwork|Tests/).length).toBeGreaterThan(0)
    expect(within(card()).getAllByText(/^\d+\.[A-Z]/).length).toBeGreaterThan(0)
  })

  // A percent with no working shown is a number a parent cannot question, which is why a
  // standard's level opens. A category is the same question asked of a different total.
  it('opens a category on the work behind its number', async () => {
    const user = userEvent.setup()
    setup({ categories: true })
    const opener = within(card()).getAllByRole('button', { name: /^Show the work in / })[0]
    if (opener === undefined) throw new Error('the sample class marks categories')
    await user.click(opener)

    // The name and then the work, which is all a standard's popover shows too.
    const panel = await screen.findByRole('dialog')
    expect(within(panel).getAllByRole('listitem').length).toBeGreaterThan(0)
  })

  // The standards rows say the score and the level as two columns. The level used to carry
  // the percent beside it in one cell, which left the score with nowhere of its own.
  it('heads the standards with score and level', () => {
    setup({ standards: true, categories: false })
    expect(within(card()).getAllByText('Score').length).toBeGreaterThan(0)
    expect(within(card()).getAllByText('Level').length).toBeGreaterThan(0)
  })

  // The standard's own name is the handle, as a category's is. It was the level that
  // opened, which put the control on one of the numbers being explained.
  it('opens a standard on the scores behind its level', async () => {
    const user = userEvent.setup()
    setup({ standards: true })
    const opener = within(card()).getAllByRole('button', { name: /^Explain the level for / })[0]
    if (opener === undefined) throw new Error('the sample class tags standards')
    await user.click(opener)

    // The name and then the list, which is what a category shows too. Nothing repeating
    // the score or the level: both are columns on the row this opened from.
    const panel = await screen.findByRole('dialog')
    expect(within(panel).getAllByRole('listitem').length).toBeGreaterThan(0)
    expect(within(panel).queryByText(/average of this work/)).not.toBeInTheDocument()
    expect(within(panel).queryByText(/Level after the last score/)).not.toBeInTheDocument()
  })

  // The sample class marks on total points, where a weight plays no part in the
  // arithmetic and every category carries the same default. A column of identical "100%"
  // would read as each category being the whole grade.
  it('leaves the weight column out where weights are not in use', () => {
    setup({ categories: true })
    expect(within(card()).queryByText('Weight')).not.toBeInTheDocument()
    // The columns that do say something are still there.
    expect(within(card()).getAllByText('Score').length).toBeGreaterThan(0)
    expect(within(card()).getAllByText('Points').length).toBeGreaterThan(0)
  })

  // A weight is a share and not a percent. Printed as a percent of itself, a weight of 20
  // read "2000%"; printed as its part of the weights in play, it reads as what it counts
  // for, and no category can count for more than all of it.
  it('prints a weight as its share of the grade', async () => {
    const { gradebook } = setup({ categories: true })
    gradebook.getState().commit((d) => {
      const weights = [20, 30, 50]
      for (const section of Object.values(d.sections))
        section.gradingPolicy.mode = { kind: 'weightedCategories' }
      Object.values(d.categories).forEach((category, at) => {
        category.weight = weights[at % weights.length] ?? 20
      })
    })
    expect((await within(card()).findAllByText('Weight')).length).toBeGreaterThan(0)
    const over = within(card())
      .queryAllByText(/^\d+(\.\d+)?%$/)
      .filter((cell) => Number.parseFloat(cell.textContent) > 100)
    expect(over).toEqual([])
  })

  // Same rule for the drop: a class that drops nothing has a column of dashes to show.
  it('leaves the dropped column out where nothing is dropped', () => {
    setup({ categories: true })
    expect(within(card()).queryByText('Dropped')).not.toBeInTheDocument()
  })
})

describe('what a report includes on its cards', () => {
  it('leaves behaviors and contacts off until the report asks for them', () => {
    setup()
    expect(within(card()).queryByRole('heading', { name: 'Behaviors' })).not.toBeInTheDocument()
    expect(within(card()).queryByRole('heading', { name: 'Contacts' })).not.toBeInTheDocument()
  })

  it('fills the behaviors section in when the report asks for it', () => {
    setup({ behaviors: true })
    const section = within(card()).getByRole('heading', { name: 'Behaviors' })
    expect(section).toBeInTheDocument()
  })

  it('fills the contacts section in when the report asks for it', () => {
    setup({ contacts: true })
    expect(within(card()).getByRole('heading', { name: 'Contacts' })).toBeInTheDocument()
  })

  // A section that vanished when a child had a quiet two weeks made switching the option
  // on look like it had done nothing, and gave a teacher no way to tell "this report does
  // not show behaviors" from "there were none".
  it('says so rather than vanishing when a section has nothing in it', async () => {
    const user = userEvent.setup()
    setup({ behaviors: true, contacts: true })
    // Walk to a child the sample class has recorded nothing about, if there is one; the
    // assertion is about the shape of the section either way.
    for (let i = 0; i < 3; i += 1)
      await user.click(screen.getByRole('button', { name: 'Next student' }))
    expect(within(card()).getByRole('heading', { name: 'Behaviors' })).toBeInTheDocument()
    expect(within(card()).getByRole('heading', { name: 'Contacts' })).toBeInTheDocument()
  })
})
