import type { Section } from './schema'
import { TAB_STARTS_ON, TabKey } from './schema'
import type { HideableTab, TabBar, TabChoice } from './schema'

// Reading a class's tab bar.
//
// Here rather than beside the view registry in the interface, because the report card
// needs it too, and because the tour must be able to ask which tabs a class has without
// dragging every screen in the app in behind the answer.

// The order a class starts with, and the order every stored bar is reconciled against.
const canonical: readonly TabKey[] = TabKey.options

// A new class's bar: every tab, in the canonical order, with the ones a class starts
// with switched on.
export function defaultTabBar(): TabBar {
  return canonical.map((tab) => (tab === 'setup' ? { tab } : { tab, shown: TAB_STARTS_ON[tab] }))
}

// A class's bar, with any tab it does not mention put back.
//
// Reconciled on read rather than trusted, so that every reader is total. A stored bar is
// short whenever a release adds a tab: the release writes a migration, but a gradebook
// can also arrive from a template file that was never migrated, and a reader that assumed
// nine rows would draw eight.
//
// A missing tab goes back after the tab that precedes it canonically, rather than at the
// end. Appending would put a tab added next year after Reports, which is nowhere anyone
// would have placed it, and a teacher would find their bar rearranged rather than added to.
export function tabBarFor(section: Section | undefined): TabBar {
  if (section === undefined) return defaultTabBar()
  const stored = section.tabs
  const has = new Set(stored.map((c) => c.tab))
  if (canonical.every((tab) => has.has(tab))) return stored

  const out: TabChoice[] = [...stored]
  for (const [index, tab] of canonical.entries()) {
    if (has.has(tab)) continue
    const missing: TabChoice = tab === 'setup' ? { tab } : { tab, shown: TAB_STARTS_ON[tab] }
    // The nearest tab before this one that the stored bar does have decides where it
    // lands; a tab with none before it goes to the front.
    let at = 0
    for (let back = index - 1; back >= 0; back -= 1) {
      const before = canonical[back]
      const found = before === undefined ? -1 : out.findIndex((c) => c.tab === before)
      if (found !== -1) {
        at = found + 1
        break
      }
    }
    out.splice(at, 0, missing)
    has.add(tab)
  }
  return out
}

// Whether a class is showing a tab.
//
// What a reader may do with the answer: hide something. What no reader may do with it:
// remove, clear or stop recording anything. Switching a tab off is a teacher tidying
// their bar, and it has to be as reversible as the switch that did it -- every screener,
// behavior and phone call stays in the gradebook, and switching the tab back on brings
// all of it back untouched.
//
// Three places read it to keep a section off a report card: benchmarks in
// compute/report-card.ts, behaviors and contacts in report-card-view.tsx. Those hide and
// nothing more, which is why they need no confirmation.
export function isTabOn(section: Section | undefined, tab: TabKey): boolean {
  if (tab === 'setup') return true
  const choice = tabBarFor(section).find((c) => c.tab === tab)
  return choice !== undefined && 'shown' in choice && choice.shown
}

// The tabs the bar draws, in the teacher's order. Never empty: Setup cannot be switched
// off, so there is always somewhere to be.
export function shownTabs(section: Section | undefined): TabKey[] {
  return tabBarFor(section)
    .filter((c) => c.tab === 'setup' || c.shown)
    .map((c) => c.tab)
}

// The bar rearranged. Anything the new order does not name keeps its relative position,
// after the tabs that were named -- the contract applyOrder keeps for rows.
export function applyTabOrder(bar: TabBar, order: readonly TabKey[]): TabBar {
  const named = order
    .map((tab) => bar.find((c) => c.tab === tab))
    .filter((c): c is TabChoice => c !== undefined)
  const rest = bar.filter((c) => !order.includes(c.tab))
  return [...named, ...rest]
}

// The bar with one tab switched on or off. Setup is not expressible as the tab, so this
// cannot be the call that locks a teacher out.
export function withTabShown(bar: TabBar, tab: HideableTab, shown: boolean): TabBar {
  return bar.map((c) => (c.tab === tab ? { tab, shown } : c))
}
