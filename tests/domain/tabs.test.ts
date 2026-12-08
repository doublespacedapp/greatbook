import { describe, expect, it } from 'vitest'

import { GradebookBuilder } from '@/domain/fixtures'
import type { Section, TabBar } from '@/domain/schema'
import { TabKey } from '@/domain/schema'
import {
  applyTabOrder,
  defaultTabBar,
  isTabOn,
  shownTabs,
  tabBarFor,
  withTabShown,
} from '@/domain/tabs'

// A class's tab bar: which tabs it has, and the order it draws them in. Read defensively,
// because a stored bar can be short -- a template file is never migrated, and a release
// that adds a tab reaches every gradebook before it reaches every template.

function aSection(tabs: TabBar): Section {
  const b = new GradebookBuilder('t', '2026-27', 'oneClassManySubjects')
  const section = b.section('Room 1', 2)
  return { ...section, tabs }
}

describe('the bar a class starts with', () => {
  it('has every tab in it, switched off or on', () => {
    expect(defaultTabBar().map((c) => c.tab)).toEqual([...TabKey.options])
  })

  it('opens on Setup, Grades, Trends and Reports', () => {
    expect(shownTabs(aSection(defaultTabBar()))).toEqual(['setup', 'grid', 'trends', 'reportCards'])
  })
})

describe('reading a bar that is short a tab', () => {
  it('puts the missing one back where it belongs, not at the end', () => {
    const short = defaultTabBar().filter((c) => c.tab !== 'contacts')
    expect(tabBarFor(aSection(short)).map((c) => c.tab)).toEqual([...TabKey.options])
  })

  // The point of splicing rather than appending: a tab put back after Reports would be
  // nowhere anyone placed it, and a teacher would find their bar rearranged rather than
  // added to.
  it('keeps the order the teacher chose for the tabs it does have', () => {
    const rearranged = applyTabOrder(defaultTabBar(), ['reportCards', 'trends', 'setup'])
    const short = rearranged.filter((c) => c.tab !== 'behaviors')
    const back = tabBarFor(aSection(short)).map((c) => c.tab)
    expect(back.slice(0, 3)).toEqual(['reportCards', 'trends', 'setup'])
    // Behaviors lands after Benchmarks, the nearest tab before it canonically that the
    // stored bar still has -- which puts it back immediately ahead of Contacts.
    expect(back.indexOf('behaviors')).toBe(back.indexOf('benchmarks') + 1)
    expect(back.indexOf('behaviors')).toBe(back.indexOf('contacts') - 1)
  })

  it('puts back a tab with nothing before it at the front', () => {
    const short = defaultTabBar().filter((c) => c.tab !== 'setup')
    expect(tabBarFor(aSection(short))[0]?.tab).toBe('setup')
  })

  it('gives a class with no bar at all the one a new class gets', () => {
    expect(tabBarFor(aSection([]))).toEqual(defaultTabBar())
    expect(tabBarFor(undefined)).toEqual(defaultTabBar())
  })
})

describe('Setup', () => {
  it('is on for every class, including one whose bar has lost it', () => {
    expect(isTabOn(aSection(defaultTabBar()), 'setup')).toBe(true)
    expect(isTabOn(aSection([]), 'setup')).toBe(true)
    expect(isTabOn(aSection(defaultTabBar().filter((c) => c.tab !== 'setup')), 'setup')).toBe(true)
  })

  it('is what is left when every other tab is switched off', () => {
    let bar = defaultTabBar()
    for (const tab of TabKey.options) if (tab !== 'setup') bar = withTabShown(bar, tab, false)
    expect(shownTabs(aSection(bar))).toEqual(['setup'])
  })
})

describe('rearranging', () => {
  it('keeps a tab the new order does not name, after the ones it does', () => {
    const order = applyTabOrder(defaultTabBar(), ['trends', 'grid']).map((c) => c.tab)
    expect(order.slice(0, 2)).toEqual(['trends', 'grid'])
    expect(order).toHaveLength(TabKey.options.length)
    // The rest keep the order they were in relative to each other.
    expect(order.slice(2)).toEqual([
      'setup',
      'benchmarks',
      'behaviors',
      'contacts',
      'calendar',
      'lists',
      'reportCards',
    ])
  })

  it('moves a switched-off tab, and the move shows when it is switched back on', () => {
    const bar = applyTabOrder(defaultTabBar(), ['setup', 'lists', 'grid'])
    expect(shownTabs(aSection(bar))).toEqual(['setup', 'grid', 'trends', 'reportCards'])
    expect(shownTabs(aSection(withTabShown(bar, 'lists', true)))).toEqual([
      'setup',
      'lists',
      'grid',
      'trends',
      'reportCards',
    ])
  })
})
