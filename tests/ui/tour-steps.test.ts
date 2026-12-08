import { describe, expect, it } from 'vitest'

import { tour as tourCopy } from '@/copy'
import type { Gradebook } from '@/domain/schema'
import { TabKey } from '@/domain/schema'
import { withTabShown } from '@/domain/tabs'
import { selectSections } from '@/store'
import type { View } from '@/store'
import {
  type StopContext,
  type Tour,
  chooseSource,
  hasBehaviors,
  hasBenchmarks,
  hasScoreGrid,
  isPaid,
  introFor,
  satisfiableStops,
  tourSection,
  unseenStops,
  walkingStops,
  withTabIntros,
} from '@/ui/tour/steps'
import { tabAnchors } from '@/ui/tour/anchors'
import { tabsTour } from '@/ui/tour/tours'

import { aLicense } from '../premium/fixtures'
import { buildWizardGradebook, buildWorkingGradebook } from './wizard-gradebook'

function contextFor(gb: Gradebook, paid = false): StopContext {
  return {
    gb,
    sectionId: tourSection(gb, null),
    premium: paid ? { kind: 'licensed', entitlement: aLicense() } : { kind: 'free' },
  }
}

describe('the step list itself', () => {
  // A reused id silences a new stop for every teacher who has seen the old one, and a
  // renamed one replays it, so this is the one thing about the list that has to hold.
  it('gives every stop an id of its own', () => {
    const ids = tabsTour.stops.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('points every stop at a tab that exists, or at none', () => {
    // Read from the tab list itself rather than a copy kept here, so a stop pointing at a
    // view that was renamed or removed fails instead of a copy of the list going quietly
    // stale. The two that are not tabs are named, because they are not in it.
    const keys: View[] = [...TabKey.options, 'settings', 'newClass']
    for (const stop of tabsTour.stops) {
      if (stop.view !== null) expect(keys).toContain(stop.view)
    }
  })
})

describe('which stops have something to point at', () => {
  it('shows all of them on a class with a term of work in it', () => {
    const gb = buildWorkingGradebook()
    expect(satisfiableStops(tabsTour, contextFor(gb))).toHaveLength(tabsTour.stops.length)
  })

  it('drops the ones about the spreadsheet on a class the wizard has just made', () => {
    const ctx = contextFor(buildWizardGradebook())
    const shown = satisfiableStops(tabsTour, ctx).map((s) => s.id)
    expect(shown).not.toContain('entering-scores')
    expect(shown).not.toContain('score-codes')
    // The rest still hold up: the toolbar renders outside every empty state, and the
    // Setup rail has no data behind it at all.
    expect(shown).toContain('grid-filters')
    expect(shown).toContain('setup')
  })

  it('drops the one about benchmarks for a class that gives none', () => {
    const gb = buildWorkingGradebook()
    const withBenchmarks = contextFor(gb)
    expect(hasBenchmarks(withBenchmarks)).toBe(true)
    expect(satisfiableStops(tabsTour, withBenchmarks).map((s) => s.id)).toContain('benchmarks')

    // The mode on but nothing set up is not enough: there is no key and no picker in the
    // toolbar then, only the offer to add the first one.
    const modeOnly = contextFor(buildWizardGradebook({ benchmarksMode: true }))
    expect(hasBenchmarks(modeOnly)).toBe(false)
    expect(satisfiableStops(tabsTour, modeOnly).map((s) => s.id)).not.toContain('benchmarks')
  })

  // The behaviors stop needs a roster and nothing else. Unlike benchmarks, an empty name
  // list is fine: the grid is on screen and the stop is about what the grid is for.
  it('drops the one about behaviors for a class that logs none', () => {
    expect(hasBehaviors(contextFor(buildWorkingGradebook()))).toBe(true)

    const off = contextFor(buildWizardGradebook())
    expect(hasBehaviors(off)).toBe(false)
    expect(satisfiableStops(tabsTour, off).map((s) => s.id)).not.toContain('behaviors')

    const onWithNoRoster = contextFor(
      buildWizardGradebook({ behaviorsMode: true, students: false }),
    )
    expect(hasBehaviors(onWithNoRoster)).toBe(false)

    const onWithRoster = contextFor(buildWizardGradebook({ behaviorsMode: true }))
    expect(satisfiableStops(tabsTour, onWithRoster).map((s) => s.id)).toContain('behaviors')
  })
  it('drops the ones about report cards for a class with no students', () => {
    const ctx = contextFor(buildWizardGradebook({ students: false }))
    const shown = satisfiableStops(tabsTour, ctx).map((s) => s.id)
    expect(shown).not.toContain('report-cards')
    expect(shown).not.toContain('finalize')
  })
})

describe('a stop about something that has been paid for', () => {
  // Nothing in the tour is behind the paid features yet. What is checked here is the
  // mechanism, since it is the one that has to work on the day one is.
  const paidTour: Tour = {
    id: 'paid',
    name: 'A paid thing',
    stops: [
      { id: 'free-stop', view: null, anchor: null, title: 'Everyone', body: '.' },
      { id: 'paid-stop', view: null, anchor: null, title: 'Payers', body: '.', when: isPaid },
    ],
  }

  it('waits while the app is free', () => {
    const ctx = contextFor(buildWorkingGradebook())
    expect(isPaid(ctx)).toBe(false)
    expect(satisfiableStops(paidTour, ctx).map((s) => s.id)).toEqual(['free-stop'])
  })

  it('is offered on its own the moment it is turned on', () => {
    const gb = buildWorkingGradebook()
    // The teacher has read the free stop and waved away whatever else was on offer,
    // which at the time was nothing.
    const free = contextFor(gb)
    const declined = unseenStops(paidTour, free, ['free-stop'], []).map((s) => s.id)
    expect(declined).toEqual([])

    const paid = contextFor(gb, true)
    expect(unseenStops(paidTour, paid, ['free-stop'], []).map((s) => s.id)).toEqual(['paid-stop'])
  })
})

describe('what is still worth offering', () => {
  const gb = buildWorkingGradebook()

  // The whole walk, which is every stop but the details each tab keeps behind its own
  // question mark. Those are never offered: a teacher is not told there is something new
  // because a control they have not asked about exists.
  it('is the whole walk, the first time', () => {
    expect(unseenStops(tabsTour, contextFor(gb), [], [])).toEqual(
      walkingStops(tabsTour, contextFor(gb)),
    )
    expect(unseenStops(tabsTour, contextFor(gb), [], [])).not.toHaveLength(0)
  })

  it('never counts a stop only the question mark on a tab shows', () => {
    const offered = unseenStops(tabsTour, contextFor(gb), [], [])
    expect(offered.filter((s) => s.detail === true)).toEqual([])
    // And there are some, so the check above is not passing on an empty tour.
    expect(tabsTour.stops.filter((s) => s.detail === true).length).toBeGreaterThan(0)
  })

  it('is nothing once the tour has been read', () => {
    const all = tabsTour.stops.map((s) => s.id)
    expect(unseenStops(tabsTour, contextFor(gb), all, [])).toEqual([])
  })

  it('is nothing once it has been waved away', () => {
    const all = tabsTour.stops.map((s) => s.id)
    expect(unseenStops(tabsTour, contextFor(gb), [], all)).toEqual([])
  })

  // The point of recording stops rather than tours: a release that adds one can offer
  // just that one, to a teacher who has already been through the rest.
  it('is the new stop alone, when a later release adds one', () => {
    const later: Tour = {
      ...tabsTour,
      stops: [
        ...tabsTour.stops,
        { id: 'something-new', view: null, anchor: null, title: 'New', body: '.' },
      ],
    }
    const alreadyRead = tabsTour.stops.map((s) => s.id)
    expect(unseenStops(later, contextFor(gb), alreadyRead, []).map((s) => s.id)).toEqual([
      'something-new',
    ])
  })

  // Otherwise waving the offer away would spend a stop that could not be shown yet, and
  // those are exactly the ones a later release needs to be able to raise.
  it('leaves a stop that cannot be shown yet out of the count, so it does not nag', () => {
    const ctx = contextFor(buildWizardGradebook())
    const waiting = unseenStops(tabsTour, ctx, [], []).map((s) => s.id)
    expect(waiting).not.toContain('entering-scores')

    // Having waved away what was on offer, the stop about the spreadsheet is still
    // waiting, and turns up once there is a spreadsheet to point at.
    const withWork = contextFor(buildWorkingGradebook())
    expect(unseenStops(tabsTour, withWork, [], waiting).map((s) => s.id)).toContain(
      'entering-scores',
    )
  })
})

// A teacher can switch any tab but Setup out of their bar. The runner sets the view a
// stop names and then hunts its anchor; with the tab not drawn it would find nothing,
// warn, and show a card claiming to point at a button that is not on the screen. Dropped
// centrally rather than by a predicate per stop, so a stop added later is covered without
// anyone remembering.
describe('a stop on a tab the class has switched off', () => {
  const withoutTrends = (gb: Gradebook): Gradebook => {
    const sections = Object.fromEntries(
      Object.entries(gb.sections).map(([id, section]) => [
        id,
        { ...section, tabs: withTabShown(section.tabs, 'trends', false) },
      ]),
    )
    return { ...gb, sections }
  }

  it('is dropped, and its tab’s intro with it', () => {
    const gb = buildWorkingGradebook()
    const before = satisfiableStops(tabsTour, contextFor(gb)).filter((s) => s.view === 'trends')
    // The check below is worth nothing unless the tour has stops on Trends at all.
    expect(before.length).toBeGreaterThan(1)
    expect(before.some((s) => s.intro === true)).toBe(true)

    const after = satisfiableStops(tabsTour, contextFor(withoutTrends(gb)))
    expect(after.filter((s) => s.view === 'trends')).toEqual([])
    // And the rest of the tour is untouched.
    expect(after.some((s) => s.view === 'grid')).toBe(true)
  })

  it('is not offered either, so a hidden tab cannot raise a banner', () => {
    const gb = withoutTrends(buildWorkingGradebook())
    const offered = unseenStops(tabsTour, contextFor(gb), [], [])
    expect(offered.filter((s) => s.view === 'trends')).toEqual([])
  })

  // withTabIntros pulls a tab's intro in front of a stop offered on its own. It reads the
  // unfiltered list to find the intro, so this is the check that it cannot put back an
  // intro for a tab that is not drawn.
  it('cannot be let back in by the intro a lone stop is shown behind', () => {
    const gb = withoutTrends(buildWorkingGradebook())
    const ctx = contextFor(gb)
    const waiting = unseenStops(tabsTour, ctx, [], [])
    expect(withTabIntros(tabsTour, waiting).filter((s) => s.view === 'trends')).toEqual([])
  })

  // Settings and adding a class are reached from their own buttons rather than from the
  // bar, so they are not tabs and nothing a teacher does to the bar can hide them.
  it('leaves the stops that name no tab, and the ones about Settings, alone', () => {
    let gb = buildWorkingGradebook()
    for (const tab of TabKey.options) {
      if (tab === 'setup') continue
      gb = {
        ...gb,
        sections: Object.fromEntries(
          Object.entries(gb.sections).map(([id, section]) => [
            id,
            { ...section, tabs: withTabShown(section.tabs, tab, false) },
          ]),
        ),
      }
    }
    const shown = satisfiableStops(tabsTour, contextFor(gb))
    expect(shown.some((s) => s.view === null)).toBe(true)
    expect(shown.some((s) => s.view === 'settings')).toBe(true)
    expect(shown.some((s) => s.view === 'grid')).toBe(false)
  })
})

describe('which gradebook a tour runs on', () => {
  it('is their own class once there is work in it', () => {
    const ctx = contextFor(buildWorkingGradebook())
    expect(hasScoreGrid(ctx)).toBe(true)
    expect(chooseSource(ctx)).toBe('ownGradebook')
  })

  it('is the sample class for a gradebook the wizard has just made', () => {
    expect(chooseSource(contextFor(buildWizardGradebook()))).toBe('sampleClass')
  })

  // Both halves of the spreadsheet are needed. A roster with no assignments and
  // assignments with no roster are two different empty states, and neither is a grid.
  it('is the sample class for a roster with no work', () => {
    expect(chooseSource(contextFor(buildWizardGradebook({ students: true })))).toBe('sampleClass')
  })
})

describe('which class a tour is about', () => {
  it('is the one the teacher has chosen', () => {
    const gb = buildWorkingGradebook()
    const sections = selectSections(gb)
    const chosen = sections[0]?.id
    expect(chosen).toBeDefined()
    expect(tourSection(gb, chosen ?? null)).toBe(chosen)
  })

  // Matching what the top bar itself falls back to for a remembered class that has gone.
  it('falls back to the first when none is chosen', () => {
    const gb = buildWorkingGradebook()
    expect(tourSection(gb, null)).toBe(selectSections(gb)[0]?.id)
  })
})

// The tour is a group per tab, and three things have to stay true of that shape for the
// question mark on a tab and the offer's "something new" to keep working. None of them is
// visible from reading one stop.

describe('the group each tab has', () => {
  const tabbed = [...new Set(tabsTour.stops.map((s) => s.view))].filter(
    (v): v is Exclude<typeof v, null> => v !== null,
  )

  it('opens with exactly one stop, on every tab that has any', () => {
    for (const view of tabbed) {
      const intros = tabsTour.stops.filter((s) => s.view === view && s.intro === true)
      expect(intros, `the ${view} tab`).toHaveLength(1)
    }
  })

  // The question mark on a tab runs that tab's stops in order, so its opening stop has to
  // be the first of them and not somewhere in the middle.
  it('opens with the first of them', () => {
    for (const view of tabbed) {
      const own = tabsTour.stops.filter((s) => s.view === view)
      expect(own[0]?.intro, `the ${view} tab`).toBe(true)
    }
  })

  // Otherwise a tab is introduced and then found to have nothing to show: the opening
  // stop survives the filter and every stop it was introducing is dropped.
  it('is never introduced on a class that cannot show it', () => {
    const wizard = contextFor(buildWizardGradebook())
    const working = contextFor(buildWorkingGradebook())
    for (const ctx of [wizard, working]) {
      const shown = satisfiableStops(tabsTour, ctx)
      for (const stop of shown) {
        if (stop.intro !== true) continue
        expect(
          shown.filter((s) => s.view === stop.view).length,
          `"${stop.id}" opens a tab with nothing under it`,
        ).toBeGreaterThan(1)
      }
    }
  })

  it("points at that tab's own button", () => {
    for (const stop of tabsTour.stops) {
      if (stop.intro !== true || stop.view === null) continue
      expect(stop.anchor, `"${stop.id}"`).toBe(tabAnchors[stop.view])
    }
  })
})

describe('a stop shown on its own', () => {
  // What the offer does with a single new stop: the tab it is on is named first.
  it('comes behind the stop that opens its tab', () => {
    const contacts = tabsTour.stops.filter((s) => s.id === 'contacts')
    expect(contacts).toHaveLength(1)
    expect(withTabIntros(tabsTour, contacts).map((s) => s.id)).toEqual(['contacts-tab', 'contacts'])
  })

  // The opening and closing cards belong to no tab, so there is nothing to put in front
  // of them and nothing is.
  it('is left alone when it belongs to no tab', () => {
    const welcome = tabsTour.stops.filter((s) => s.id === 'welcome')
    expect(withTabIntros(tabsTour, welcome).map((s) => s.id)).toEqual(['welcome'])
    expect(introFor(tabsTour, null)).toBeUndefined()
  })

  // In the tour's own order, however the stops handed in were ordered.
  it('keeps the order the tour is written in', () => {
    const backwards = [...tabsTour.stops].reverse().filter((s) => s.view === 'setup')
    expect(withTabIntros(tabsTour, backwards).map((s) => s.id)).toEqual(
      tabsTour.stops.filter((s) => s.view === 'setup').map((s) => s.id),
    )
  })
})

describe('the words a stop is read in', () => {
  // Keyed by id rather than listed in order, so a stop added without its words is a
  // card with nothing on it rather than a compile error.
  it('exist for every stop, and no two stops share a card', () => {
    const titles = new Set<string>()
    for (const stop of tabsTour.stops) {
      const words = (tourCopy.tabs as Record<string, { title?: string; body?: string }>)[stop.id]
      expect(words, `no words for the stop "${stop.id}"`).toBeDefined()
      expect(stop.title, `"${stop.id}"`).toBe(words?.title)
      expect(stop.body, `"${stop.id}"`).toBe(words?.body)
      expect(stop.body, `"${stop.id}"`).not.toBe('')
      titles.add(`${stop.title}|${stop.body}`)
    }
    expect(titles.size).toBe(tabsTour.stops.length)
  })
})

// Settings is about this teacher's own gradebook: where it is kept, what backs it up and
// what it is called. The sample class is held in memory, kept nowhere and backed up
// never, so on it those stops ring an empty list and switches that are off because there
// is nothing to switch on.
describe('the Settings stops', () => {
  const settingsStops = tabsTour.stops.filter((s) => s.view === 'settings')

  const ctx = (source: 'ownGradebook' | 'sampleClass') => ({
    gb: buildWorkingGradebook(),
    sectionId: undefined,
    premium: { kind: 'free' } as const,
    source,
  })

  it('are there at all', () => {
    expect(settingsStops.length).toBeGreaterThan(1)
  })

  // Every one that points into the page itself. The stop that opens the tab points at the
  // Settings button in the top bar, which is there whichever gradebook is underneath.
  it('are all held back from the sample class', () => {
    const inThePage = settingsStops.filter((s) => s.intro !== true)

    expect(inThePage.length).toBeGreaterThan(0)
    for (const stop of inThePage) {
      expect(stop.when?.(ctx('sampleClass'))).toBe(false)
      expect(stop.when?.(ctx('ownGradebook'))).toBe(true)
    }
  })
})
