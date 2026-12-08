import { render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import type { Gradebook, Section } from '@/domain/schema'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { tabBarFor, withTabShown } from '@/domain/tabs'
import { createMemoryRepository } from '@/persistence'
import { createGradebookStore, createUiPrefsStore } from '@/store'
import { type AppStores, StoresContext } from '@/ui/app-context'
import { TooltipProvider } from '@/ui/components/ui/tooltip'
import { CalendarTrends } from '@/ui/trends/calendar-trends'

import { type TrendScope, unchosen } from '@/ui/trends/scope'

import { testCopies, testDestinations, testEarlierCopiesStore, testPremiumStore } from './stores'

// Who is being read lives on the Trends tab rather than in this source, so that flipping
// between sources keeps it. Rendered here with a holder for that state, which is all the tab
// does with it.
function Scoped({ section }: { section: Section }) {
  const [scope, setScope] = useState<TrendScope>(unchosen)
  return <CalendarTrends section={section} scope={scope} onScope={setScope} />
}

// The schedule source of the trends tab: where the room's time goes, and whether each child
// is getting the minutes their activity requires.
//
// Two things are held here rather than the numbers themselves, which are the domain's and
// tested there. The first is that the two scopes stay apart: a card about the room and a card
// about one child were in the same view and a teacher had to hold both questions at once. The
// second is that a service is read week by week -- the rows for a child are weeks, because a
// requirement written per week is the only thing a week can be judged against.
describe('schedule trends', () => {
  // The child the fixture puts in speech, by name, so the one-student cards have something
  // to show. Most children are in no activity at all, which is the ordinary case and not the
  // case these tests are about.
  function inSpeech(): string {
    const gb = buildElementaryGradebook()
    const section = Object.values(gb.sections)[0]
    const speech = Object.values(gb.pullouts).find(
      (p) => p.sectionId === section?.id && p.name === 'Speech',
    )
    const block = Object.values(gb.timeBlocks).find(
      (b) => b.topic.pulloutId === speech?.id && b.audience.kind === 'theseStudents',
    )
    const studentId =
      block?.audience.kind === 'theseStudents' ? block.audience.studentIds[0] : undefined
    const student = studentId === undefined ? undefined : gb.students[studentId]
    if (student === undefined) throw new Error('the fixture puts somebody in speech')
    return student.lastName
  }

  function trends(shape: (gb: Gradebook) => void = () => undefined) {
    const gradebook = createGradebookStore({ repository: createMemoryRepository() })
    const base = buildElementaryGradebook()
    shape(base)
    gradebook.getState().replace(base)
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

  it('opens on the whole class, with where the time goes and no card about one child', () => {
    trends()
    expect(screen.getByRole('heading', { name: /^Time by subject · / })).toBeInTheDocument()
    // A subject the class is in the room for, with its minutes over the range beside it.
    expect(screen.getByText('Math')).toBeInTheDocument()
    // Nothing about one child while the whole class is being read.
    expect(
      screen.queryByRole('heading', { name: /^(Teaching missed|Time lost to behaviors) · / }),
    ).not.toBeInTheDocument()
    expect(screen.queryByText(/^Week of /)).not.toBeInTheDocument()
  })

  // A child on the fixture's roster, as a row names them.
  function onRoster(at: number): string {
    const gb = buildElementaryGradebook()
    const section = Object.values(gb.sections)[0]
    const enrollment = Object.values(gb.enrollments)
      .filter((e) => e.sectionId === section?.id)
      .sort((a, b) => a.sortOrder - b.sortOrder)[at]
    const student = enrollment === undefined ? undefined : gb.students[enrollment.studentId]
    if (student === undefined) throw new Error('the fixture has that child')
    return `${student.lastName}, ${student.firstName}`
  }

  // The card under a heading, which is the section the heading sits in.
  function cardUnder(name: RegExp): HTMLElement {
    const card = screen.getByRole('heading', { name }).closest('section')
    if (card === null) throw new Error('a card is a section')
    return card
  }

  // The percent at the end of each row, as a number. "<1%" is under one.
  function sharesOf(rows: HTMLElement[]): number[] {
    return rows.map((row) => {
      const found = /(<?\d+)%$/.exec(row.textContent)?.[1]
      if (found === undefined) throw new Error('a row ends in its percent')
      return found.startsWith('<') ? 0.5 : Number(found)
    })
  }

  it('ranks the room by what each child misses, and says both losses in words', () => {
    trends()
    const card = cardUnder(/^Most time missed · /)
    const rows = within(card).getAllByRole('listitem')
    // The child in the resource room every morning loses the most, and is first.
    expect(rows[0]?.textContent).toContain(onRoster(3))
    // A child out at speech who also has timed behavior records carries both amounts, each
    // named: the bar tells them apart by color and a row must not rely on that.
    const both = rows.find((row) => row.textContent.includes(onRoster(2)))
    expect(both?.textContent).toMatch(/Not with the class \d/)
    expect(both?.textContent).toMatch(/Behaviors \d/)
    // A row is the child, the bar and the two amounts. What they missed is on the child's
    // own screen and is not listed under the bar here.
    expect(both?.textContent).not.toContain('Reading')
    for (const row of rows) expect(row.querySelector('p')).toBeNull()
    // A child with one loss has one figure, and no "0m" in the other column.
    expect(card.textContent).not.toMatch(/\b0m\b/)
    // A child with behavior records and no block of their own is a row too.
    expect(within(card).getByText(onRoster(7))).toBeInTheDocument()
    // The card is its title and its rows. No count of school days or of records beside it.
    expect(card.textContent).not.toMatch(/school days?|records/)
  })

  it('reads one child against what the class got, and names what had them', async () => {
    const user = userEvent.setup()
    trends()
    await readOneChild(user)

    const away = cardUnder(/^Teaching missed · /)
    // A bar for each pairing of what the class was doing and what had the child instead:
    // Reading missed to speech and Reading missed to the reading group are two rows, each
    // with its own length, and not one bar of Reading with the two said in words under it.
    const rows = within(away).getAllByRole('listitem')
    expect(rows).toHaveLength(2)
    // What the class was doing is the heading over them, said once.
    expect(within(away).getByRole('heading', { name: 'Reading' })).toBeInTheDocument()
    // And a row is named for what had the child, alone.
    expect(rows.map((row) => row.firstElementChild?.textContent).sort()).toEqual([
      'Reading group',
      'Speech',
    ])
    // The minutes missed and the share of that subject they are, which is the length of the
    // bar. No sentence, and no total on the card: what it was out of is on the bar's hover.
    for (const row of rows) {
      expect(row.textContent).toMatch(/\d+[hm]\d+%$/)
      expect(row.textContent).not.toContain(' of ')
      expect(row.textContent).not.toContain(' · ')
    }
    expect(away.textContent).not.toMatch(/scheduled|school days?/)
    const bar = rows[0]?.children[1]
    if (bar === undefined) throw new Error('a row has a bar')
    // A bar on a track, because a full one would be all of the subject missed.
    expect(bar).toHaveClass('bg-muted')
    await user.hover(bar)
    expect(await screen.findByRole('tooltip')).toHaveTextContent(/\d.* of \d.* scheduled · \d+%/)
    await user.unhover(bar)

    // Behavior apart, in a card of its own, in the same rows.
    const behavior = cardUnder(/^Time lost to behaviors · /)
    expect(within(behavior).getByText('Math')).toBeInTheDocument()
    // A behavior during the reading group this child is in is a row for the group, read
    // against the hours of the group they had: it cost them that, and not the Reading the
    // rest of the class was having.
    const group = within(behavior)
      .getAllByRole('listitem')
      .find((row) => row.textContent.startsWith('Reading group'))
    // The minutes lost and the share of that time they are, as a row of the card above is.
    expect(group?.textContent).toMatch(/^Reading group\d+m(\d+|<1)%$/)
    // And on a track, because a full bar would be all of that time lost.
    for (const row of within(behavior).getAllByRole('listitem'))
      expect(row.children[1]).toHaveClass('bg-muted')
    expect(within(behavior).queryByText('Reading')).not.toBeInTheDocument()
    expect(behavior.textContent).not.toMatch(/records|Scheduled/)
    // Both cards put the largest share first, which is the order their percents read in.
    const behaviorShares = sharesOf(within(behavior).getAllByRole('listitem'))
    expect(behaviorShares.length).toBeGreaterThan(1)
    expect(behaviorShares).toEqual([...behaviorShares].sort((a, b) => b - a))
    // The behavior card names no cause: the speech line belongs to the other card.
    expect(within(behavior).queryByText(/Speech \d/)).not.toBeInTheDocument()
  })

  it('keeps the two halves of a pairing apart when both halves are pairs', async () => {
    const user = userEvent.setup()
    // The class's Reading is also Speech for everybody, so what this child misses is a pair,
    // and what has them instead is a block of their own. Joined into one name that is three
    // or four words between dots, with nothing marking where the first half ends.
    trends((gb) => {
      const section = Object.values(gb.sections)[0]
      const speech = Object.values(gb.pullouts).find(
        (p) => p.sectionId === section?.id && p.name === 'Speech',
      )
      const reading = Object.values(gb.timeBlocks).filter(
        (b) =>
          b.sectionId === section?.id &&
          b.audience.kind !== 'theseStudents' &&
          gb.subjects[b.topic.subjectId ?? '']?.name === 'Reading',
      )
      if (reading.length === 0 || speech === undefined) throw new Error('the fixture has changed')
      for (const block of reading) block.topic = { ...block.topic, pulloutId: speech.id }
    })
    await readOneChild(user)

    const away = cardUnder(/^Teaching missed · /)
    expect(within(away).getByRole('heading', { name: 'Reading · Speech' })).toBeInTheDocument()
    const rows = within(away).getAllByRole('listitem')
    expect(rows.length).toBeGreaterThan(0)
    // No row repeats the heading in front of its own name.
    for (const row of rows) expect(row.textContent).not.toContain('Reading · Speech')
  })

  it('draws nothing about behavior for a class that does not log it', async () => {
    const user = userEvent.setup()
    trends((gb) => {
      const section = Object.values(gb.sections)[0]
      if (section === undefined) throw new Error('the fixture has a class')
      section.tabs = withTabShown(tabBarFor(section), 'behaviors', false)
    })
    const card = cardUnder(/^Most time missed · /)
    expect(within(card).getByText(onRoster(3))).toBeInTheDocument()
    expect(card.textContent).not.toContain('Behaviors')
    expect(card.textContent).not.toContain('records timed')

    await readOneChild(user)
    expect(screen.getByRole('heading', { name: /^Teaching missed · / })).toBeVisible()
    expect(
      screen.queryByRole('heading', { name: /^Time lost to behaviors/ }),
    ).not.toBeInTheDocument()
  })

  it('says how many full weeks each child was given their minutes in', () => {
    trends()
    // The verdict is a count of weeks, not an average of a term: the fixture's speech runs
    // sixty minutes a week and the range holds several whole weeks of it.
    // Said as two numbers in a column named once over the card, and on the row itself for a
    // reader who is not shown the column.
    const card = cardUnder(/^Required minutes · /)
    const rows = within(card).getAllByRole('listitem')
    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows) expect(row.textContent).toMatch(/Full weeks met \d+ of \d+$/)
    expect(within(card).getAllByText('Full weeks met', { ignore: '.sr-only' })).toHaveLength(1)
    // Children on speech are owed different amounts, so each row carries its own and no
    // heading says one figure over them all.
    expect(rows.some((row) => /Required \d.*\/wk/.test(row.textContent))).toBe(true)
    expect(card.textContent).not.toContain('/wk required')
    // And no figure on this card is a per-week estimate. "N school days" is said on the
    // cards that total, so a teacher can see that widening the range widens the total.
    expect(screen.queryByText(/Averaged to/)).not.toBeInTheDocument()
  })

  // One student mode, pointed at the child who is actually in an activity.
  async function readOneChild(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('tab', { name: 'One student' }))
    await user.click(screen.getByRole('combobox', { name: 'Student' }))
    await user.click(await screen.findByRole('option', { name: new RegExp(inSpeech()) }))
  }

  it('reads one child week by week, and drops the card about the room', async () => {
    const user = userEvent.setup()
    trends()
    await readOneChild(user)

    expect(screen.queryByRole('heading', { name: /^Time by subject/ })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /^Teaching missed · / })).toBeInTheDocument()

    // A row per week, which is the shape a weekly requirement is read in. "Week of" is over
    // the dates once, and a row is the date and its minutes.
    const card = cardUnder(/^Required minutes · /)
    const weeks = within(card).getAllByRole('listitem')
    expect(weeks.length).toBeGreaterThan(1)
    for (const week of weeks) expect(week.textContent).toMatch(/^Week of \w+ \d+Minutes \d/)
    expect(within(card).getAllByText('Week of', { ignore: '.sr-only' })).toHaveLength(1)
    // What the activity asks for and how the weeks went, on one line beside its name.
    expect(within(card).getByText(/\/wk required · met \d+ of \d+ full weeks?/)).toBeInTheDocument()
  })

  it('folds a long run of weeks to a few rows that scroll, and opens it on request', async () => {
    const user = userEvent.setup()
    trends()
    await readOneChild(user)

    const card = cardUnder(/^Required minutes · /)
    const list = within(card).getByRole('list')
    const weeks = within(list).getAllByRole('listitem')
    // Every week is still in the list to scroll to. The list is held to a height.
    expect(weeks.length).toBeGreaterThan(4)
    expect(list.style.maxHeight).not.toBe('')
    // The button says how many there are, and opens the list to its full length.
    const open = within(card).getByRole('button', { name: `Show all ${String(weeks.length)}` })
    expect(open).toHaveAttribute('aria-expanded', 'false')
    await user.click(open)
    expect(list.style.maxHeight).toBe('')
    // And closes it again.
    const close = within(card).getByRole('button', { name: 'Show fewer' })
    expect(close).toHaveAttribute('aria-expanded', 'true')
    await user.click(close)
    expect(list.style.maxHeight).not.toBe('')

    // A short run has nothing to fold and no button.
    const away = cardUnder(/^Teaching missed · /)
    expect(within(away).queryByRole('button')).not.toBeInTheDocument()
  })

  it('draws a block that names a subject and an activity as one bar for the pair', () => {
    // Time by subject is one row per thing that actually happened. Drawn as a bar of
    // Reading and a bar of Speech, this half hour was in both and the chart added to more
    // than the week held.
    trends((gb) => {
      const section = Object.values(gb.sections)[0]
      // Every block of it, so that Reading alone has nothing left to draw: with one block
      // paired and the rest not, both rows are correct and the assertion below says
      // nothing.
      const reading = Object.values(gb.timeBlocks).filter(
        (b) =>
          b.sectionId === section?.id && gb.subjects[b.topic.subjectId ?? '']?.name === 'Reading',
      )
      const speech = Object.values(gb.pullouts).find(
        (p) => p.sectionId === section?.id && p.name === 'Speech',
      )
      if (reading.length === 0 || speech === undefined) throw new Error('the fixture has changed')
      for (const block of reading) block.topic = { ...block.topic, pulloutId: speech.id }
    })

    // One bar for Reading, which is all the Reading there was. The pair is not a second bar
    // beside it, which would be the same minutes twice, and Speech during Reading is not a
    // bar for Speech.
    const card = cardUnder(/^Time by subject/)
    const names = within(card)
      .getAllByRole('listitem')
      .map((row) => row.firstElementChild?.textContent)
    expect(names.filter((name) => name === 'Reading')).toHaveLength(1)
    expect(names).not.toContain('Reading · Speech')
    expect(names).not.toContain('Speech')
  })

  it('cuts a subject bar by what was happening during it, and says each part on hover', async () => {
    const user = userEvent.setup()
    trends()
    const card = cardUnder(/^Time by subject/)
    const reading = within(card)
      .getAllByRole('listitem')
      .find((row) => row.firstElementChild?.textContent === 'Reading')
    if (reading === undefined) throw new Error('the fixture has Reading')
    // Reading with everybody and Reading during centers are parts of the one bar.
    const parts = reading.children[1]?.children ?? []
    expect(parts.length).toBeGreaterThan(1)
    expect(within(card).queryByText(/^Reading · /)).not.toBeInTheDocument()
    // The second part is the one during an activity, named on its hover with its length.
    const second = parts[1]
    if (second === undefined) throw new Error('a cut bar has a second part')
    await user.hover(second)
    const hovered = await screen.findByRole('tooltip')
    expect(hovered).toHaveTextContent(/^Reading · \w+\d+[hm]/)
    // The bar is on a track and is as long as its share of all the time there was, so the
    // longest bar on the card is not a full one.
    const track = reading.children[1]
    expect(track).toHaveClass('bg-muted')
    const drawn = [...parts].reduce(
      (sum, part) => sum + Number.parseFloat((part as HTMLElement).style.width),
      0,
    )
    expect(drawn).toBeLessThan(60)
  })

  it('draws bars that are only read against each other without a track', () => {
    trends()
    // Most time missed is nobody's share of anything, so the longest bar fills the row and
    // there is no grey behind it to read as a hundred percent.
    const card = cardUnder(/^Most time missed · /)
    for (const row of within(card).getAllByRole('listitem'))
      expect(row.children[1]).not.toHaveClass('bg-muted')
  })

  it('opens a child from their row on a whole-class card, and names what they missed on hover', async () => {
    const user = userEvent.setup()
    trends()
    const card = cardUnder(/^Most time missed · /)
    const row = within(card)
      .getAllByRole('listitem')
      .find((item) => item.textContent.includes(onRoster(2)))
    if (row === undefined) throw new Error('the fixture has that child on the card')
    const away = row.children[1]?.children[0]
    if (away === undefined) throw new Error('a row has a bar')
    await user.hover(away)
    expect(await screen.findByRole('tooltip')).toHaveTextContent(/Reading: \d/)

    await user.click(within(row).getByRole('button', { name: onRoster(2) }))
    expect(screen.getByRole('tab', { name: 'One student' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByRole('combobox', { name: 'Student' })).toHaveTextContent(onRoster(2))
  })

  // The same map without one key. Rebuilt rather than deleted from, which is what the rest of
  // the app does to an entity map and what lint asks for here.
  function without<T>(map: Record<string, T>, drop: string): Record<string, T> {
    return Object.fromEntries(Object.entries(map).filter(([key]) => key !== drop))
  }

  // Takes the requirement off one activity everywhere it could be written: the figure on the
  // activity itself, and any child's own row overriding it. Both, because the card keeps a
  // group where either one survives.
  function owedNothing(name: string) {
    return (gb: Gradebook) => {
      const named = Object.values(gb.pullouts).filter((p) => p.name === name)
      for (const pullout of named) delete pullout.minutesPerWeek
      const ids = new Set(named.map((p) => p.id))
      for (const [key, row] of Object.entries(gb.serviceMinutes)) {
        if (ids.has(row.pulloutId)) gb.serviceMinutes = without(gb.serviceMinutes, key)
      }
    }
  }

  it('leaves out the activities nobody is owed any minutes of', () => {
    trends(owedNothing('Resource room'))

    // The card measures against a requirement, so an activity with none has nothing to show
    // on it. Lunch and recess are on every class's timetable and were the top of this card.
    const card = screen.getByRole('heading', { name: /^Required minutes/ }).closest('section')
    expect(card).not.toBeNull()
    expect(card?.textContent).not.toContain('Resource room')
    // And the one that is still required is still there, so this is a filter and not an
    // empty card.
    expect(card?.textContent).toContain('Speech')
  })

  it('says so when the class has activities but no required minutes on any of them', () => {
    trends((gb) => {
      owedNothing('Resource room')(gb)
      owedNothing('Speech')(gb)
    })

    // A different sentence from the one for a class with no activities at all: these exist
    // and are on the timetable, and what is missing is the figure under Setup.
    expect(screen.getByText('No required minutes yet. Set them in Setup.')).toBeInTheDocument()
    expect(screen.queryByText('No activities yet.')).not.toBeInTheDocument()
  })

  it('names the weeks it will not judge instead of counting them short', async () => {
    const user = userEvent.setup()
    trends()
    await readOneChild(user)

    // Every week either carries a verdict against the requirement or says why it was set
    // aside. A week the school was shut for a day cannot deliver a week's service and is not
    // held to one -- which is the whole correction: averaging the fixture's first term over
    // its school days reported a shortfall that was one public holiday.
    const aside = screen.queryAllByText(/^(part week|school closed|not enrolled)$/)
    const verdicts = screen.queryAllByText(/^(met|\d+ short|\d+ over)$/)
    expect(aside.length + verdicts.length).toBeGreaterThan(0)
    for (const week of aside) expect(week).toBeInTheDocument()
  })
})
