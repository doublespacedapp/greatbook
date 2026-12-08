import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook } from '@/domain/fixtures'
import { createMemoryRepository } from '@/persistence'
import { createBusyStore, createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { BehaviorsView } from '@/ui/behaviors/behaviors-view'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { BehaviorsPanel } from '@/ui/setup/behaviors-panel'
import { TourProvider } from '@/ui/tour/tour-context'
import { Toaster } from '@/ui/components/ui/sonner'

import { dateShown, typeDate } from './date-boxes'
import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

function setup(what: 'tab' | 'setup', layout?: 'grid' | 'list') {
  const gradebook = createGradebookStore({ repository: createMemoryRepository() })
  gradebook.getState().replace(buildElementaryGradebook())
  const prefs = createUiPrefsStore(`test-${Math.random()}`)
  const q1 = Object.values(gradebook.getState().gradebook?.terms ?? {}).find(
    (t) => t.name === 'Quarter 1',
  )
  if (q1 !== undefined)
    prefs.getState().setShared({ range: { start: q1.startDate, end: q1.endDate } })
  if (layout !== undefined) prefs.getState().setBehaviorsLayout(layout)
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
          {what === 'tab' ? <BehaviorsView /> : <BehaviorsPanel />}
          <Toaster />
        </TourProvider>
      </TooltipProvider>
    </StoresContext.Provider>,
  )
  return { gradebook, prefs }
}

describe('the behaviors grid', () => {
  it('says in words what each cell says in color', () => {
    setup('tab')
    // The sample class has two records for one child on 14 September.
    expect(
      screen.getByRole('gridcell', { name: /Monday 14 September, 2 interfering/ }),
    ).toBeInTheDocument()
    // And a day with nothing on it still names itself, so the grid can be read straight
    // through rather than only looked at.
    expect(screen.getAllByRole('gridcell', { name: /, no records$/ }).length).toBeGreaterThan(0)
  })

  // The filter is one stored object shared with the grades grid and the trends charts, and
  // every one of them now reads it the same way: a range of dates. This tab used to have
  // no way to ask for the whole year at all.
  it('offers all dates, and widens to the whole year when chosen', async () => {
    const user = userEvent.setup()
    const { prefs } = setup('tab')

    // How many columns the grid has, rather than how many are drawn. The grid is windowed,
    // so what is in the page is a screenful either way and counting those would report a
    // year and a quarter as the same width. aria-colcount is the number a screen reader is
    // given for exactly this reason, and it is the one the teacher's filter changes.
    const width = () => screen.getByRole('grid').getAttribute('aria-colcount')
    const before = Number(width())
    await user.click(screen.getByRole('button', { name: 'Dates' }))
    await user.click(screen.getByRole('radio', { name: 'All dates' }))

    // A range with neither end set: every date, recorded as a choice rather than as the
    // absence of one. Null still means "nothing chosen", which every tab reads as the
    // period today falls in.
    expect(prefs.getState().shared.range).toEqual({})
    expect(Number(width())).toBeGreaterThan(before)
  })

  // The other half of the same rule: a fresh gradebook has chosen nothing, and that is one
  // period rather than the year.
  it('opens on a single grading period when nothing has been chosen', () => {
    const gradebook = createGradebookStore({ repository: createMemoryRepository() })
    gradebook.getState().replace(buildElementaryGradebook())
    const prefs = createUiPrefsStore(`test-${Math.random()}`)
    expect(prefs.getState().shared.range).toBeNull()
    render(
      <StoresContext.Provider
        value={{
          gradebook,
          destinations: testDestinations(gradebook),
          copies: testCopies(gradebook),
          premium: testPremiumStore(),
          earlierCopies: testEarlierCopiesStore(gradebook),
          prefs,
        }}
      >
        <TooltipProvider>
          <TourProvider>
            <BehaviorsView />
          </TourProvider>
        </TooltipProvider>
      </StoresContext.Provider>,
    )
    // The control names a period rather than every date, which is what "nothing chosen"
    // resolves to on every tab.
    const shown = screen.getByRole('button', { name: 'Dates' }).textContent
    expect(shown).not.toContain('All dates')
    expect(shown).toContain('Quarter')
  })

  it('opens the day when a cell is clicked', async () => {
    const user = userEvent.setup()
    setup('tab')
    await user.click(screen.getByRole('gridcell', { name: /Monday 14 September, 2 interfering/ }))
    const panel = await screen.findByRole('dialog')
    expect(within(panel).getByText('Monday 14 September')).toBeInTheDocument()
    const day = within(panel).getByRole('list', { name: 'Already recorded' })
    expect(within(day).getAllByText('Calling out').length).toBeGreaterThan(0)
    // Each row says what is on the record under the form's own words for it.
    expect(within(day).getAllByText('Time').length).toBeGreaterThan(0)
    expect(within(day).getAllByText('Antecedents').length).toBeGreaterThan(0)
    expect(within(day).queryByText(/Before|After/)).toBeNull()
    // The day is read. Nothing on it is a box, and there is nothing to save.
    expect(within(panel).queryByRole('button', { name: 'Save' })).toBeNull()
    expect(within(panel).queryByRole('textbox')).toBeNull()
  })

  // A cell with nothing on it has no day to read, so it goes straight to a new record for
  // that child on that day.
  it('opens a new record when an empty cell is clicked', async () => {
    const user = userEvent.setup()
    setup('tab')
    const empty = screen.getAllByRole('gridcell', { name: /, no records$/ })[0]
    if (empty === undefined) throw new Error('the grid has an empty cell')
    await user.click(empty)
    const panel = await screen.findByRole('dialog')
    expect(within(panel).getByRole('heading', { name: 'Record behavior' })).toBeInTheDocument()
    expect(within(panel).queryByRole('list', { name: 'Already recorded' })).toBeNull()
  })
})

// The day with two records on it, and from there the form for a third.
async function newRecordOnThe14th(user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> {
  await user.click(screen.getByRole('gridcell', { name: /Monday 14 September, 2 interfering/ }))
  const panel = await screen.findByRole('dialog')
  await user.click(within(panel).getByRole('button', { name: 'Record another' }))
  return panel
}

describe('removing a name', () => {
  // The button is always there, whether or not the name can go. Showing a word where the
  // control would have been reads as a dead end: nothing to press, and no way to find out
  // what is using it.
  it('explains itself and offers the records when the name is in use', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('setup')
    const before = Object.keys(gradebook.getState().gradebook?.behaviors ?? {}).length

    await user.click(
      screen.getByRole('button', { name: 'Calling out is in use and cannot be removed' }),
    )

    expect(await screen.findByText(/is on 10 records/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show records' })).toBeInTheDocument()
    expect(Object.keys(gradebook.getState().gradebook?.behaviors ?? {})).toHaveLength(before)
  })

  it('removes a name nothing is using', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('setup')

    await user.type(screen.getByRole('textbox', { name: 'New behavior' }), 'Left the room')
    await user.click(screen.getByRole('button', { name: 'Add behavior' }))
    expect(screen.getByRole('button', { name: 'Remove Left the room' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Remove Left the room' }))
    expect(
      Object.values(gradebook.getState().gradebook?.behaviors ?? {}).map((b) => b.name),
    ).not.toContain('Left the room')
  })

  it('reuses a name the class already has rather than adding a second', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('setup')
    const before = Object.keys(gradebook.getState().gradebook?.behaviors ?? {}).length

    await user.type(screen.getByRole('textbox', { name: 'New behavior' }), '  calling OUT ')
    await user.click(screen.getByRole('button', { name: 'Add behavior' }))

    expect(Object.keys(gradebook.getState().gradebook?.behaviors ?? {})).toHaveLength(before)
  })
})

// The first row's edit button. A helper because the day holds several rows and every one
// of them has one.
function firstEditButton(panel: HTMLElement): HTMLElement {
  const button = within(panel).getAllByRole('button', { name: /^Edit / })[0]
  if (button === undefined) throw new Error('the day has a record to edit')
  return button
}

describe('changing a record', () => {
  // Editing happens in the same boxes the record was written in, rather than a second
  // dialog that looks the same, so the panel switches between the two jobs.
  it('loads a record into the form and saves the change back', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('tab')
    const dayOf = () =>
      Object.values(gradebook.getState().gradebook?.behaviorRecords ?? {}).filter(
        (r) => r.date === '2026-09-14',
      )
    const before = dayOf().length

    await user.click(screen.getByRole('gridcell', { name: /Monday 14 September, 2 interfering/ }))
    const panel = await screen.findByRole('dialog')
    await user.click(firstEditButton(panel))

    expect(within(panel).getByRole('heading', { name: 'Edit record' })).toBeInTheDocument()
    const minutes = within(panel).getByRole('spinbutton', { name: 'Lasted (minutes)' })
    await user.clear(minutes)
    await user.type(minutes, '9')
    await user.click(within(panel).getByRole('button', { name: 'Save' }))

    const records = Object.values(gradebook.getState().gradebook?.behaviorRecords ?? {})
    expect(records.filter((r) => r.minutes === 9)).toHaveLength(1)
    // Changed, not added: the day holds exactly what it held before.
    expect(records.filter((r) => r.date === '2026-09-14')).toHaveLength(before)
  })

  it('clears a field the teacher empties', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('tab')

    await user.click(screen.getByRole('gridcell', { name: /Monday 14 September, 2 interfering/ }))
    const panel = await screen.findByRole('dialog')
    await user.click(firstEditButton(panel))
    await user.clear(within(panel).getByRole('spinbutton', { name: 'Lasted (minutes)' }))
    await user.click(within(panel).getByRole('button', { name: 'Save' }))

    const records = Object.values(gradebook.getState().gradebook?.behaviorRecords ?? {})
    const edited = records.find((r) => r.date === '2026-09-14' && r.timeOfDay === '10:15')
    if (edited === undefined) throw new Error('the record is still there')
    // Absent, not present holding undefined, which would not survive a trip to a file.
    expect('minutes' in edited).toBe(false)
  })

  // Pressing Edit in the log used to open the day the record is on with a blank form under
  // it, so a teacher who pressed a row to add an antecedent to it filled the form in and
  // saved a second record beside the one they meant to change. The row is what was pressed,
  // so the row is what the form opens on -- the same handoff the calendar already made.
  it('opens the record that was pressed in the log, not a blank form', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('tab', 'list')
    const before = Object.keys(gradebook.getState().gradebook?.behaviorRecords ?? {}).length

    const rows = screen.getAllByRole('button', { name: /^Edit .+ for .+/ })
    const first = rows[0]
    if (first === undefined) throw new Error('the log has a record to edit')
    await user.click(first)

    const panel = await screen.findByRole('dialog')
    expect(within(panel).getByRole('heading', { name: 'Edit record' })).toBeInTheDocument()

    await user.click(within(panel).getByRole('button', { name: 'Antecedents' }))
    await user.click(await screen.findByRole('option', { name: 'Whole-group lesson' }))
    await user.click(within(panel).getByRole('button', { name: 'Save' }))

    // Changed, not added.
    expect(Object.keys(gradebook.getState().gradebook?.behaviorRecords ?? {})).toHaveLength(before)
    // And the panel is finished with: the log is not a day, so there is no day to go back to.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  // The complaint this answers: a record saved in the wrong cell of the grid could not be
  // moved. The day at the top of the panel chose which day was showing, changing it threw
  // the edit away, and the only way out was to remove the record and write it again.
  it('moves a record to another day, with everything else on it', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('tab')
    const all = () => Object.values(gradebook.getState().gradebook?.behaviorRecords ?? {})
    const before = all().length

    await user.click(screen.getByRole('gridcell', { name: /Monday 14 September, 2 interfering/ }))
    const panel = await screen.findByRole('dialog')
    await user.click(firstEditButton(panel))

    // The form opens on the record's own day.
    expect(dateShown(panel)).toBe('2026-09-14')
    await user.type(within(panel).getByRole('textbox', { name: 'Note' }), ' moved')
    await typeDate(user, panel, '2026-09-15')
    // What was typed before the date was changed is still in its box.
    const noteBox = within(panel).getByRole('textbox', { name: 'Note' })
    expect((noteBox as HTMLTextAreaElement).value).toMatch(/moved$/)
    await user.click(within(panel).getByRole('button', { name: 'Save' }))

    expect(all()).toHaveLength(before)
    const moved = all().find((r) => r.note?.endsWith('moved') === true)
    if (moved === undefined) throw new Error('the note was saved')
    expect(moved.date).toBe('2026-09-15')
    expect(moved.timeOfDay).toBe('10:15')
    // And the panel goes to the day the record is now on, where it can be seen.
    expect(within(panel).getByText('Tuesday 15 September')).toBeInTheDocument()
    expect(
      within(within(panel).getByRole('list', { name: 'Already recorded' })).getAllByRole(
        'listitem',
      ),
    ).toHaveLength(1)
  })

  // The other way a cell is the wrong cell: the right day, on the wrong child's row.
  it('moves a record to another child', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('tab')
    const on14 = () =>
      Object.values(gradebook.getState().gradebook?.behaviorRecords ?? {}).filter(
        (r) => r.date === '2026-09-14',
      )
    const child = on14()[0]?.studentId
    const before = on14().length

    await user.click(screen.getByRole('gridcell', { name: /Monday 14 September, 2 interfering/ }))
    const panel = await screen.findByRole('dialog')
    await user.click(firstEditButton(panel))
    await user.click(within(panel).getByRole('button', { name: 'Student' }))
    await user.click(await screen.findByRole('option', { name: /Tanaka/ }))
    await user.click(within(panel).getByRole('button', { name: 'Save' }))

    expect(on14()).toHaveLength(before)
    expect(on14().filter((r) => r.studentId !== child)).toHaveLength(1)
    expect(within(panel).getByRole('heading', { level: 2 })).toHaveTextContent(/Tanaka/)
  })

  it('goes back to the day on Cancel, with the record as it was', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('tab')
    const before = JSON.stringify(gradebook.getState().gradebook?.behaviorRecords)

    await user.click(screen.getByRole('gridcell', { name: /Monday 14 September, 2 interfering/ }))
    const panel = await screen.findByRole('dialog')
    const child = within(panel).getByRole('heading', { level: 2 }).textContent
    await user.click(firstEditButton(panel))
    await typeDate(user, panel, '2026-09-15')
    await user.click(within(panel).getByRole('button', { name: 'Cancel' }))

    expect(JSON.stringify(gradebook.getState().gradebook?.behaviorRecords)).toBe(before)
    expect(within(panel).getByRole('heading', { level: 2 }).textContent).toBe(child)
    expect(within(panel).getByText('Monday 14 September')).toBeInTheDocument()
    expect(
      within(within(panel).getByRole('list', { name: 'Already recorded' })).getAllByRole(
        'listitem',
      ),
    ).toHaveLength(2)
  })

  // A word tapped from a phone or tablet's suggestion bar arrives with a space after it,
  // and the picker's list is scored against what is in the box. A space after the last
  // word of a name used to score every option at zero, so a teacher who tapped the name
  // they were looking for watched it disappear -- and the add row, which is scored the
  // same way, went with it, leaving a popover with nothing in it at all.
  it('still offers a name when the search ends in a space', async () => {
    const user = userEvent.setup()
    setup('tab')

    const panel = await newRecordOnThe14th(user)
    await user.click(within(panel).getByRole('button', { name: 'Antecedents' }))
    await user.type(await screen.findByRole('combobox'), 'Transition ')

    const options = await screen.findAllByRole('option')
    expect(options.map((o) => o.textContent)).toContain('Transition')
  })

  // The other half of the same rule: a name the class does not have, typed with a space
  // after it, still offers the row that adds it.
  it('still offers to add a new name when the search ends in a space', async () => {
    const user = userEvent.setup()
    setup('tab')

    const panel = await newRecordOnThe14th(user)
    await user.click(within(panel).getByRole('button', { name: 'Antecedents' }))
    await user.type(await screen.findByRole('combobox'), 'Fire drill ')

    expect(await screen.findByRole('option', { name: 'Add' })).toBeInTheDocument()
  })
})

// Which button ends the job. The panel used to save and stay open whichever way it was
// finished, with a separate Done beside the save, so a teacher writing one behavior pressed
// two buttons and nothing said which one was the end.
describe('the two ways of finishing a record', () => {
  const chooseBehavior = async (user: ReturnType<typeof userEvent.setup>, panel: HTMLElement) => {
    await user.click(within(panel).getByRole('button', { name: 'Behaviors' }))
    await user.click(await screen.findByRole('option', { name: /Calling out/ }))
  }

  it('closes the panel on Save, where the form was opened from the button', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('tab')
    const before = Object.keys(gradebook.getState().gradebook?.behaviorRecords ?? {}).length

    await user.click(screen.getByRole('button', { name: 'Record behavior' }))
    const panel = await screen.findByRole('dialog')
    await chooseBehavior(user, panel)
    await user.click(within(panel).getByRole('button', { name: 'Save' }))

    expect(Object.keys(gradebook.getState().gradebook?.behaviorRecords ?? {})).toHaveLength(
      before + 1,
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  // Reached from a day, the form goes back to it, and the record just written is on it.
  it('goes back to the day on Save, where the form was opened from one', async () => {
    const user = userEvent.setup()
    setup('tab')

    const panel = await newRecordOnThe14th(user)
    await chooseBehavior(user, panel)
    await user.click(within(panel).getByRole('button', { name: 'Save' }))

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(
      within(within(panel).getByRole('list', { name: 'Already recorded' })).getAllByRole(
        'listitem',
      ),
    ).toHaveLength(3)
  })

  it('keeps the panel open on Save and record another, ready for the next one', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('tab')
    const before = Object.keys(gradebook.getState().gradebook?.behaviorRecords ?? {}).length

    const panel = await newRecordOnThe14th(user)
    const child = within(panel).getByRole('button', { name: 'Student' }).textContent
    await chooseBehavior(user, panel)
    await user.click(within(panel).getByRole('button', { name: 'Save and record another' }))

    expect(Object.keys(gradebook.getState().gradebook?.behaviorRecords ?? {})).toHaveLength(
      before + 1,
    )
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    // The child and the day stay; the behavior does not, because the next record is a
    // different one. An empty form is what says the last one landed.
    expect(within(panel).getByRole('button', { name: 'Student' }).textContent).toBe(child)
    expect(dateShown(panel)).toBe('2026-09-14')
    expect(within(panel).getByRole('button', { name: 'Save' })).toBeDisabled()
  })
})

// The complaint this answers: a teacher filled the time box in, saw a time on the screen,
// and the record came out with no time on it. The native time input reads back the empty
// string while any of its segments is unfilled -- and in a 12-hour locale the AM/PM half
// is a segment -- so what it showed and what it handed over were different things, and the
// panel dropped the difference without a word.
describe('the time on a record', () => {
  const typeTime = async (
    user: ReturnType<typeof userEvent.setup>,
    panel: HTMLElement,
    hour: string,
    minute: string,
    half: 'AM' | 'PM',
  ) => {
    await user.clear(within(panel).getByRole('textbox', { name: 'Hour' }))
    await user.type(within(panel).getByRole('textbox', { name: 'Hour' }), hour)
    await user.clear(within(panel).getByRole('textbox', { name: 'Minute' }))
    await user.type(within(panel).getByRole('textbox', { name: 'Minute' }), minute)
    await user.click(within(panel).getByRole('button', { name: half }))
  }

  it('saves the time that is on the screen, to the minute', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('tab')

    const panel = await newRecordOnThe14th(user)
    await user.click(within(panel).getByRole('button', { name: 'Behaviors' }))
    await user.click(await screen.findByRole('option', { name: /Calling out/ }))
    // 9:47 rather than a round number: a list of five-minute steps could not say it.
    await typeTime(user, panel, '9', '47', 'AM')
    await user.click(within(panel).getByRole('button', { name: 'Save' }))

    const records = Object.values(gradebook.getState().gradebook?.behaviorRecords ?? {})
    expect(records.filter((r) => r.timeOfDay === '09:47')).toHaveLength(1)
  })

  it('says the afternoon in the afternoon', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('tab')

    const panel = await newRecordOnThe14th(user)
    await user.click(within(panel).getByRole('button', { name: 'Behaviors' }))
    await user.click(await screen.findByRole('option', { name: /Calling out/ }))
    await typeTime(user, panel, '1', '37', 'PM')
    await user.click(within(panel).getByRole('button', { name: 'Save' }))

    const records = Object.values(gradebook.getState().gradebook?.behaviorRecords ?? {})
    expect(records.filter((r) => r.timeOfDay === '13:37')).toHaveLength(1)
  })

  // The worse half of the same bug. Re-saving a record sent undefined for the time, and
  // updateBehaviorRecord treats an absent time as authoritative -- so editing the note on
  // a record silently took its time off.
  it('leaves the time alone when something else on the record is changed', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('tab')

    await user.click(screen.getByRole('gridcell', { name: /Monday 14 September, 2 interfering/ }))
    const panel = await screen.findByRole('dialog')
    await user.click(firstEditButton(panel))
    await user.type(within(panel).getByRole('textbox', { name: 'Note' }), ' and again')
    await user.click(within(panel).getByRole('button', { name: 'Save' }))

    const records = Object.values(gradebook.getState().gradebook?.behaviorRecords ?? {})
    const edited = records.find((r) => r.note?.endsWith('and again') === true)
    if (edited === undefined) throw new Error('the note was saved')
    expect(edited.timeOfDay).toBe('10:15')
  })

  it('saves several behaviors as one record, not as several', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('tab')
    const before = Object.keys(gradebook.getState().gradebook?.behaviorRecords ?? {}).length

    const panel = await newRecordOnThe14th(user)
    await user.click(within(panel).getByRole('button', { name: 'Behaviors' }))
    await user.click(await screen.findByRole('option', { name: /Calling out/ }))
    await user.click(within(panel).getByRole('button', { name: 'Behaviors' }))
    await user.click(await screen.findByRole('option', { name: /Out of seat/ }))
    await typeTime(user, panel, '11', '05', 'AM')
    await user.click(within(panel).getByRole('button', { name: 'Save' }))

    const records = Object.values(gradebook.getState().gradebook?.behaviorRecords ?? {})
    // One thing happened, and it was two behaviors. Two records would say the child did
    // them at two separate moments.
    expect(records).toHaveLength(before + 1)
    const saved = records.find((r) => r.timeOfDay === '11:05')
    if (saved === undefined) throw new Error('the record was saved')
    expect(saved.behaviorIds).toHaveLength(2)
  })

  it('reads a stored time back into the boxes it was typed in', async () => {
    const user = userEvent.setup()
    setup('tab')

    await user.click(screen.getByRole('gridcell', { name: /Monday 14 September, 2 interfering/ }))
    const panel = await screen.findByRole('dialog')
    await user.click(firstEditButton(panel))

    // The record is stored as 10:15, and the teacher meets it as 10, 15, AM.
    expect(within(panel).getByRole('textbox', { name: 'Hour' })).toHaveValue('10')
    expect(within(panel).getByRole('textbox', { name: 'Minute' })).toHaveValue('15')
    expect(within(panel).getByRole('button', { name: 'AM' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })
})

// The complaint this answers: pressing Record opened a panel fixed to the first child on
// the roster and to today, with no way to say it was about somebody else on some other
// day short of closing it and finding the right cell.
describe('recording from the button', () => {
  // Typed into, box by box, the way a teacher sets it. The native date input this
  // replaced took no typing under jsdom at all: it had to be handed a whole value in one
  // change event, which is not a thing anybody does to a date field.
  const setDay = async (user: ReturnType<typeof userEvent.setup>, value: string) => {
    await typeDate(user, () => screen.getByRole('dialog'), value)
  }

  it('points the panel at another child and another day', async () => {
    const user = userEvent.setup()
    setup('tab')

    await user.click(screen.getByRole('button', { name: 'Record behavior' }))
    await screen.findByRole('dialog')

    await user.click(screen.getByRole('button', { name: 'Student' }))
    await user.click(await screen.findByRole('option', { name: /Tanaka/ }))
    await setDay(user, '2026-09-14')

    const panel = await screen.findByRole('dialog')
    expect(within(panel).getByRole('button', { name: 'Student' })).toHaveTextContent(/Tanaka/)
    expect(dateShown(panel)).toBe('2026-09-14')
  })

  it('saves against the child and day chosen in the panel', async () => {
    const user = userEvent.setup()
    const { gradebook } = setup('tab')

    await user.click(screen.getByRole('button', { name: 'Record behavior' }))
    await screen.findByRole('dialog')
    await setDay(user, '2026-10-19')

    const panel = await screen.findByRole('dialog')
    await user.click(within(panel).getByRole('button', { name: 'Behaviors' }))
    await user.click(await screen.findByRole('option', { name: /Calling out/ }))

    // Two consequences on one record, which is the other half of what this panel gained.
    await user.click(within(panel).getByRole('button', { name: 'Consequences' }))
    await user.click(await screen.findByRole('option', { name: /Reminder/ }))
    await user.click(within(panel).getByRole('button', { name: 'Consequences' }))
    await user.click(await screen.findByRole('option', { name: /Call home/ }))

    await user.click(within(panel).getByRole('button', { name: 'Save' }))

    const saved = Object.values(gradebook.getState().gradebook?.behaviorRecords ?? {}).find(
      (r) => r.date === '2026-10-19',
    )
    if (saved === undefined) throw new Error('the record was saved on the chosen day')
    expect(saved.consequenceIds).toHaveLength(2)
  })
})

// The app goes and looks at the copies it keeps every minute or so and takes up work
// another computer did. Two screens in this app are half-filled work it has not been given
// yet -- the contact panel and this one -- and only the contact panel was saying so.
//
// It matters here for a reason it does not there: this panel's three pickers are lists of
// names read from the gradebook. A copy taken up underneath it re-reads them from a
// document written somewhere else, so a name the teacher added a minute ago on this
// computer is missing from the record they opened next while still sitting in Setup.
describe('while a record is being written', () => {
  it('holds off a copy arriving from another computer', async () => {
    const user = userEvent.setup()
    const gradebook = createGradebookStore({ repository: createMemoryRepository() })
    gradebook.getState().replace(buildElementaryGradebook())
    const prefs = createUiPrefsStore(`test-${Math.random()}`)
    const busy = createBusyStore()
    const stores: AppStores = {
      gradebook,
      destinations: testDestinations(gradebook),
      copies: testCopies(gradebook),
      premium: testPremiumStore(),
      earlierCopies: testEarlierCopiesStore(gradebook),
      prefs,
      busy,
    }
    render(
      <StoresContext.Provider value={stores}>
        <TooltipProvider>
          <TourProvider>
            <BehaviorsView />
          </TourProvider>
        </TooltipProvider>
      </StoresContext.Provider>,
    )

    expect(busy.getState().busy()).toBe(false)

    await user.click(screen.getByRole('gridcell', { name: /Monday 14 September, 2 interfering/ }))
    await screen.findByRole('dialog')
    expect(busy.getState().busy()).toBe(true)

    // Still held on the panel's other screen, which is the one with the half-filled form.
    await user.click(screen.getByRole('button', { name: 'Record another' }))
    expect(busy.getState().busy()).toBe(true)

    // And the moment the panel goes, the app is free to take work up again. The corner X
    // and nothing else is called Close on the form.
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(busy.getState().busy()).toBe(false)
  })
})
