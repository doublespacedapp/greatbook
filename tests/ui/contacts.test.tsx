import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { afterEach, describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { formatFullDate } from '@/domain/format'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { ContactsView } from '@/ui/contacts/contacts-view'
import { ContactsPanel } from '@/ui/setup/contacts-panel'
import { TourProvider } from '@/ui/tour/tour-context'
import { Toaster } from '@/ui/components/ui/sonner'

import { dateShown, typeDate } from './date-boxes'
import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

function setup(what: 'tab' | 'setup') {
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
          {what === 'tab' ? <ContactsView /> : <ContactsPanel />}
          <Toaster />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return { gradebook, prefs }
}

// The plain date behind a day heading, matched back through the same formatter that wrote
// it. Comparing the words would be comparing "Friday 11 September" against "Monday 14
// September", which is alphabetical and is the very ordering being tested against.
function dateSaid(gradebook: ReturnType<typeof setup>['gradebook'], heading: string): string {
  const records = Object.values(gradebook.getState().gradebook?.contactRecords ?? {})
  const found = records.find((r) => formatFullDate(r.date) === heading)
  if (found === undefined) throw new Error(`no record on the day headed ${heading}`)
  return found.date
}

function contactCount(gradebook: ReturnType<typeof setup>['gradebook']): number {
  return Object.keys(gradebook.getState().gradebook?.contactRecords ?? {}).length
}

describe('the contacts grid', () => {
  it('says in words what each cell says in color', () => {
    setup('tab')
    // The sample class has one contact for one child on 16 September.
    expect(
      screen.getByRole('gridcell', { name: /Wednesday 16 September, 1 contact/ }),
    ).toBeInTheDocument()
    // And a day with nothing on it still names itself, so the grid can be read straight
    // through rather than only looked at.
    expect(screen.getAllByRole('gridcell', { name: /no contact/ }).length).toBeGreaterThan(0)
  })

  it('shows who has never been reached, which is the question the tab exists for', () => {
    setup('tab')
    // Most of the sample class has not been contacted, and the column says so in words
    // rather than leaving the cell blank.
    expect(screen.getAllByText('Never').length).toBeGreaterThan(0)
  })

  // A grid that selects one cell at a time still gets its row and its heading marked: the
  // frame takes the ring's cell as the block when the grid gives it none.
  it("marks the ring's row and column heading", async () => {
    const user = userEvent.setup()
    setup('tab')
    const grid = screen.getByRole('grid')
    expect(grid.querySelectorAll('[data-active-row]')).toHaveLength(0)
    expect(grid.querySelectorAll('[data-active-col]')).toHaveLength(0)

    const scroller = document.querySelector('[data-grid-scroller]')
    if (!(scroller instanceof HTMLElement)) throw new Error('the grid has a scroller')
    scroller.focus()
    await user.keyboard('{ArrowDown}')

    expect(grid.querySelectorAll('[data-active-row]')).toHaveLength(1)
    expect(grid.querySelectorAll("[role='columnheader'][data-active-col]")).toHaveLength(1)
  })

  it('opens the day when a cell is clicked', async () => {
    const user = userEvent.setup()
    setup('tab')
    await user.click(screen.getByRole('gridcell', { name: /Wednesday 16 September, 1 contact/ }))
    const panel = await screen.findByRole('dialog')
    expect(within(panel).getByText('Wednesday 16 September')).toBeInTheDocument()
    const day = within(panel).getByRole('list', { name: 'Already recorded' })
    expect(within(day).getAllByText('Phone call').length).toBeGreaterThan(0)
    // The day is read. Nothing on it is a box, and there is nothing to save.
    expect(within(panel).queryByRole('button', { name: 'Save' })).toBeNull()
    expect(within(panel).queryByRole('textbox')).toBeNull()
  })

  // A cell with nothing on it has no day to read, so it goes straight to a new contact for
  // that child on that day.
  it('opens a new contact when an empty cell is clicked', async () => {
    const user = userEvent.setup()
    setup('tab')
    await user.click(
      screen.getByRole('gridcell', { name: 'Kim, Noah, Tuesday 22 September, no contact' }),
    )
    const panel = await screen.findByRole('dialog')
    expect(within(panel).getByRole('heading', { name: 'Record contact' })).toBeInTheDocument()
    expect(within(panel).queryByRole('list', { name: 'Already recorded' })).toBeNull()
    expect(dateShown(panel)).toBe('2026-09-22')
  })
})

// The complaint these answer: a contact saved in the wrong cell of the grid could not be
// moved. The day at the top of the panel chose which day was showing, changing it threw
// the edit away, and the only way out was to remove the contact and write it again.
describe('changing a contact', () => {
  const all = (gradebook: ReturnType<typeof setup>['gradebook']) =>
    Object.values(gradebook.getState().gradebook?.contactRecords ?? {})

  // The one contact on 16 September, opened from its day.
  async function editThe16th(user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> {
    await user.click(screen.getByRole('gridcell', { name: /Wednesday 16 September, 1 contact/ }))
    const panel = await screen.findByRole('dialog')
    await user.click(within(panel).getByRole('button', { name: /^Edit / }))
    expect(within(panel).getByRole('heading', { name: 'Edit contact' })).toBeInTheDocument()
    return panel
  }

  it('moves a contact to another day, with everything else on it', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('tab')
    const before = all(gradebook).length
    const record = all(gradebook).find((r) => r.date === '2026-09-16')
    if (record === undefined) throw new Error('the sample class has a contact on the 16th')

    const panel = await editThe16th(user)
    // The form opens on the contact's own day.
    expect(dateShown(panel)).toBe('2026-09-16')
    await user.type(within(panel).getByLabelText('Note'), ' moved')
    await typeDate(user, panel, '2026-09-17')
    await user.click(within(panel).getByRole('button', { name: 'Save' }))

    expect(all(gradebook)).toHaveLength(before)
    const after = all(gradebook).find((r) => r.id === record.id)
    expect(after?.date).toBe('2026-09-17')
    expect(after?.note).toBe(`${record.note ?? ''} moved`.trim())
    expect(after?.methodId).toBe(record.methodId)
    // And the panel goes to the day the contact is now on, where it can be seen.
    expect(within(panel).getByText('Thursday 17 September')).toBeInTheDocument()
    expect(
      within(within(panel).getByRole('list', { name: 'Already recorded' })).getAllByRole(
        'listitem',
      ),
    ).toHaveLength(1)
  })

  // The other way a cell is the wrong cell: the right day, on the wrong child's row.
  it('moves a contact to another child', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('tab')
    const record = all(gradebook).find((r) => r.date === '2026-09-16')
    if (record === undefined) throw new Error('the sample class has a contact on the 16th')

    const panel = await editThe16th(user)
    await user.click(within(panel).getByRole('combobox', { name: 'Student' }))
    await user.click(await screen.findByRole('option', { name: 'Kim, Noah' }))
    await user.click(within(panel).getByRole('button', { name: 'Save' }))

    const after = all(gradebook).find((r) => r.id === record.id)
    expect(after?.studentId).not.toBe(record.studentId)
    expect(after?.date).toBe('2026-09-16')
    expect(within(panel).getByRole('heading', { name: 'Kim, Noah' })).toBeInTheDocument()
    expect(
      screen.getByRole('gridcell', { name: 'Kim, Noah, Wednesday 16 September, 1 contact' }),
    ).toBeInTheDocument()
  })

  it('goes back to the day on Cancel, with the contact as it was', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('tab')
    const before = JSON.stringify(all(gradebook))

    const panel = await editThe16th(user)
    await typeDate(user, panel, '2026-09-17')
    await user.click(within(panel).getByRole('button', { name: 'Cancel' }))

    expect(JSON.stringify(all(gradebook))).toBe(before)
    expect(within(panel).getByText('Wednesday 16 September')).toBeInTheDocument()
    expect(within(panel).getByRole('list', { name: 'Already recorded' })).toBeInTheDocument()
  })
})

describe('logging a contact', () => {
  // The whole point of the two boxes at the top of the form. Opened from the button it
  // starts on the first child and today, which is a starting point rather than a setting:
  // a teacher writing up yesterday's calls in a free period has to be able to say who and
  // when without closing the panel and hunting for a cell.
  it('lets the teacher change the child and the day the form opened on', async () => {
    const user = userEvent.setup()
    setup('tab')
    await user.click(screen.getByRole('button', { name: 'Record contact' }))
    const panel = await screen.findByRole('dialog')

    const before = within(panel).getByRole('combobox', { name: 'Student' })
    // Seeded with the day the panel was opened on rather than left for the teacher to
    // fill in, because most of the time it is already right.
    expect(dateShown(panel)).not.toBe('')

    await user.click(before)
    await user.click(await screen.findByRole('option', { name: 'Kim, Noah' }))
    // Said back in words under the heading, with the day.
    expect(within(panel).getByText(/^Kim, Noah · /)).toBeInTheDocument()
  })

  it('keeps the child and the day for the next one on Save and record another', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('tab')
    const before = contactCount(gradebook)

    await user.click(
      screen.getByRole('gridcell', { name: 'Kim, Noah, Tuesday 22 September, no contact' }),
    )
    const panel = await screen.findByRole('dialog')
    await user.click(within(panel).getByRole('button', { name: /Choose or add a contact method/ }))
    await user.click(await screen.findByRole('option', { name: 'Email' }))
    await user.click(within(panel).getByRole('button', { name: 'Save and record another' }))

    expect(contactCount(gradebook)).toBe(before + 1)
    expect(within(panel).getByText(/^Kim, Noah · /)).toBeInTheDocument()
    expect(dateShown(panel)).toBe('2026-09-22')
    expect(within(panel).getByRole('button', { name: 'Save' })).toBeDisabled()
  })

  it('saves a contact against the child and day on show', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('tab')
    const before = contactCount(gradebook)

    await user.click(
      screen.getByRole('gridcell', { name: 'Kim, Noah, Tuesday 22 September, no contact' }),
    )
    const panel = await screen.findByRole('dialog')

    await user.click(within(panel).getByRole('button', { name: /Choose or add a contact method/ }))
    await user.click(await screen.findByRole('option', { name: 'Email' }))
    await user.type(within(panel).getByLabelText('Contacted'), 'Mum')
    await user.click(within(panel).getByRole('button', { name: 'Save' }))

    expect(contactCount(gradebook)).toBe(before + 1)
    const added = Object.values(gradebook.getState().gradebook?.contactRecords ?? {}).find(
      (r) => r.contacted === 'Mum' && r.date === '2026-09-22',
    )
    expect(added).toBeDefined()
  })

  // A method the class does not have yet is added from the picker, because a teacher meets
  // a new way of reaching a family in the middle of writing one up.
  it('adds a method that is typed rather than chosen', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('tab')

    await user.click(screen.getByRole('button', { name: 'Record contact' }))
    const panel = await screen.findByRole('dialog')
    await user.click(within(panel).getByRole('button', { name: /Choose or add a contact method/ }))
    await user.type(
      await screen.findByPlaceholderText('Choose or add a contact method'),
      'ClassDojo',
    )
    await user.click(await screen.findByRole('option', { name: 'Add' }))

    const names = Object.values(gradebook.getState().gradebook?.contactMethods ?? {}).map(
      (m) => m.name,
    )
    expect(names).toContain('ClassDojo')
  })
})

// Putting words a teacher already has into the note, which is what the button is for: a
// call gets written up from the email it was about, and retyping it is the thing being
// saved here.
describe('pasting into the note', () => {
  // Sonner keeps its toasts outside React, so one left standing at the end of a test is
  // still in that store when the next one mounts a fresh Toaster -- and the next toast
  // then never appears. Cleared between tests, or the second of two tests that expect the
  // same sentence fails on a queue rather than on anything the app did.
  afterEach(() => {
    toast.dismiss()
  })

  // Replaced rather than assigned onto navigator.clipboard, which jsdom does not provide
  // at all, and restored afterwards so one test's clipboard is not another's.
  function withClipboard(read: () => Promise<string>) {
    const before = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { readText: read },
    })
    return () => {
      if (before === undefined) delete (navigator as { clipboard?: unknown }).clipboard
      else Object.defineProperty(navigator, 'clipboard', before)
    }
  }

  async function openPanel(user: ReturnType<typeof userEvent.setup>) {
    setup('tab')
    await user.click(screen.getByRole('button', { name: 'Record contact' }))
    return await screen.findByRole('dialog')
  }

  it('fills an empty note from the clipboard', async () => {
    const user = userEvent.setup()
    const restore = withClipboard(() => Promise.resolve('Left a message with reception.'))
    try {
      const panel = await openPanel(user)
      const note = within(panel).getByLabelText('Note')
      expect(note).toHaveValue('')

      await user.click(within(panel).getByRole('button', { name: 'Paste into the note' }))
      expect(note).toHaveValue('Left a message with reception.')
    } finally {
      restore()
    }
  })

  // The half of the decision that matters. A teacher has usually started the note before
  // they reach for the clipboard, so what was typed has to survive -- on its own line, so
  // the two do not run together into one sentence.
  it('adds to what is already in the note rather than replacing it', async () => {
    const user = userEvent.setup()
    const restore = withClipboard(() => Promise.resolve('Emailed instead.'))
    try {
      const panel = await openPanel(user)
      const note = within(panel).getByLabelText('Note')
      await user.type(note, 'Called mum, no answer')

      await user.click(within(panel).getByRole('button', { name: 'Paste into the note' }))
      expect(note).toHaveValue('Called mum, no answer\nEmailed instead.')
    } finally {
      restore()
    }
  })

  // A refused read is the ordinary case the first time, and a clipboard that is not there
  // at all is the case a page served without https gives. Both say so rather than leaving
  // a button that looks broken.
  it('says so when the clipboard cannot be read, and leaves the note alone', async () => {
    const user = userEvent.setup()
    const restore = withClipboard(() => Promise.reject(new Error('denied')))
    try {
      const panel = await openPanel(user)
      const note = within(panel).getByLabelText('Note')
      await user.type(note, 'Called mum')

      await user.click(within(panel).getByRole('button', { name: 'Paste into the note' }))
      expect(await screen.findByText('No text on the clipboard.')).toBeVisible()
      expect(note).toHaveValue('Called mum')
    } finally {
      restore()
    }
  })

  it('says so when the clipboard is empty', async () => {
    const user = userEvent.setup()
    const restore = withClipboard(() => Promise.resolve(''))
    try {
      const panel = await openPanel(user)
      await user.click(within(panel).getByRole('button', { name: 'Paste into the note' }))
      expect(await screen.findByText('No text on the clipboard.')).toBeVisible()
      expect(within(panel).getByLabelText('Note')).toHaveValue('')
    } finally {
      restore()
    }
  })
})

describe('the contact log', () => {
  it('reads the same records the grid counts, newest day first', async () => {
    const user = userEvent.setup()
    setup('tab')
    await user.click(screen.getByRole('button', { name: 'List' }))
    const log = await screen.findByRole('list', { name: 'Contacts' })
    expect(within(log).getAllByText('Phone call').length).toBeGreaterThan(0)
  })

  it('offers no order to choose, and is newest first whatever was last chosen', async () => {
    const user = userEvent.setup()
    const { gradebook, prefs } = setup('tab')
    // Left on "By student" from before the control went. A stored order with no control to
    // change it would strand a teacher in an order they cannot get out of, so the log names
    // its own.
    prefs.getState().setContactFilters({ sort: 'student' })
    await user.click(screen.getByRole('button', { name: 'List' }))

    expect(screen.queryByRole('combobox', { name: 'Sort by' })).toBeNull()

    // The day headings run newest first. Read as the dates they stand for rather than as
    // words, because the words are "Monday 14 September" and the point is the order.
    const log = await screen.findByRole('list', { name: 'Contacts' })
    const headings = within(log)
      .getAllByRole('heading')
      .map((h) => h.textContent)
    expect(headings.length).toBeGreaterThan(1)
    const shown = headings.map((h) => dateSaid(gradebook, h))
    expect(shown).toEqual([...shown].sort().reverse())
  })

  it('removes a contact, and says which one went', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('tab')
    const before = contactCount(gradebook)

    await user.click(screen.getByRole('button', { name: 'List' }))
    const log = await screen.findByRole('list', { name: 'Contacts' })
    const remove = within(log).getAllByRole('button', { name: /^Remove/ })[0]
    if (remove === undefined) throw new Error('no contact to remove')
    await user.click(remove)

    expect(contactCount(gradebook)).toBe(before - 1)
  })

  // A row in the log is a contact, not a day, so the pencil opens that contact. It used to
  // open the day with a blank form under it, and a teacher adding the note they had meant
  // to add saved a second contact beside the one they pressed.
  it('opens the contact that was pressed, not a blank form', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('tab')
    const before = contactCount(gradebook)

    await user.click(screen.getByRole('button', { name: 'List' }))
    const log = await screen.findByRole('list', { name: 'Contacts' })
    const edit = within(log).getAllByRole('button', { name: /^Edit/ })[0]
    if (edit === undefined) throw new Error('no contact to edit')
    await user.click(edit)

    const panel = await screen.findByRole('dialog')
    expect(within(panel).getByRole('heading', { name: 'Edit contact' })).toBeInTheDocument()

    await user.click(within(panel).getByRole('button', { name: 'Save' }))
    expect(contactCount(gradebook)).toBe(before)
    // And the panel is finished with: the log is not a day, so there is no day to go back to.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('the setup panel', () => {
  // The same rule the behavior names keep, so a teacher learns it once: a name in use will
  // not delete, and says what is in the way rather than showing nothing to press.
  it('will not remove a method a contact still holds, and offers the way to those', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('setup')
    const before = Object.keys(gradebook.getState().gradebook?.contactMethods ?? {}).length

    // The control is always there, and says what is in the way rather than disappearing.
    await user.click(
      screen.getByRole('button', { name: 'Phone call is in use and cannot be removed' }),
    )

    expect(Object.keys(gradebook.getState().gradebook?.contactMethods ?? {})).toHaveLength(before)
    expect(await screen.findByText(/is on \d+ records?\./)).toBeInTheDocument()
    // And offers the way to them, rather than being a dead end.
    expect(screen.getByRole('button', { name: 'Show records' })).toBeInTheDocument()
  })

  it('adds a method, and removes it again while nothing is using it', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('setup')
    const before = Object.keys(gradebook.getState().gradebook?.contactMethods ?? {}).length

    // Every method in the sample class has been used, which is the realistic case and the
    // wrong one for this: the name has to be one nothing holds.
    await user.type(screen.getByRole('textbox', { name: 'New method' }), 'Postcard')
    await user.click(screen.getByRole('button', { name: 'Add method' }))
    expect(Object.keys(gradebook.getState().gradebook?.contactMethods ?? {})).toHaveLength(
      before + 1,
    )

    await user.click(await screen.findByRole('button', { name: 'Remove Postcard' }))
    expect(Object.keys(gradebook.getState().gradebook?.contactMethods ?? {})).toHaveLength(before)
  })
})
