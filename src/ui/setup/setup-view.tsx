import { common, setup } from '@/copy'
import type { TabKey } from '@/domain/schema'
import { shownTabs } from '@/domain/tabs'

import { useCurrentSection } from '../hooks/use-current-section'
import { type Anchor, anchor } from '../tour/anchors'
import { TourHelp } from '../tour/tour-help'
import { CategoriesPanel } from './categories-panel'
import { ClassBar } from './class-bar'
import { ClassPanel } from './class-panel'
import { Page } from '../components/frames'
import { UnfinishedMark, usePartUnfinished } from '../components/unfinished-mark'
import { KeptPart } from '../shell/kept-view'
import { BehaviorsPanel } from './behaviors-panel'
import { ContactsPanel } from './contacts-panel'
import { CalendarPanel } from './calendar-panel'
import { ListsPanel } from './lists-panel'
import { GradingPanel } from './grading-panel'
import { StandardsPanel } from './standards-panel'
import { StudentsPanel } from './students-panel'
import { SubjectsPanel } from './subjects-panel'
import type { SetupPanel } from '@/store'

import { usePrefs } from '../app-context'

// No panel here turns a tab on. The list of tabs is under Class, because which tabs a
// class has is a fact about the class rather than a thing to set up.
//
// Benchmarks has no panel at all: a test carries its own ranges, so it is set up where
// it is used. Behaviors and Contacts each have one, because the names a class logs with
// have to live somewhere and nowhere else would have them.
//
// Those two carry the tab they belong to, so a class that has not turned a tab on is not
// offered the setting up of it. The rail is what a teacher scans to find anything in
// Setup, and a row leading to the vocabulary of a tab they do not have is a row in the way
// of the ones they do.
// One name per row of the rail, so a stop can point at the row it is about. Exhaustive
// over SetupPanel, so a panel added later has to say which name is its.
const railAnchors: Record<SetupPanel, Anchor> = {
  class: 'setup-class',
  students: 'setup-students',
  subjects: 'setup-subjects',
  grading: 'setup-grading',
  categories: 'setup-categories',
  standards: 'setup-standards',
  behaviors: 'setup-behaviors',
  contacts: 'setup-contacts',
  calendar: 'setup-calendar',
  lists: 'setup-lists',
}

// The parts of a class itself, nested under Class. A fixed order and a fixed set: none of
// these is a tab, so nothing a teacher does to the bar moves them.
//
// In the order the questions come up: who is in the class, then what it teaches, then how
// it is graded, then the two vocabularies. Grading leads the last three because it is the
// one that decides whether the other two matter -- categories are weighted only under
// weighted categories, and standards are graded only in standards mode.
const classRows: { key: SetupPanel; label: string }[] = [
  { key: 'students', label: setup.rail.students },
  { key: 'subjects', label: setup.rail.subjects },
  { key: 'grading', label: setup.rail.grading },
  { key: 'categories', label: setup.rail.categories },
  { key: 'standards', label: setup.rail.standards },
]

// The rows below the group: one per tab whose vocabulary has to be set up somewhere.
//
// Each names its tab, and that one fact decides both whether the row is drawn and where
// it sits. The rail used to ask the second question of a separate list written in its own
// order, which meant a teacher who put Lists before Contacts in the bar found them the
// other way round in Setup -- two orders to hold in your head for one class.
const tabRows: { key: SetupPanel; label: string; tab: TabKey }[] = [
  { key: 'behaviors', label: setup.rail.behaviors, tab: 'behaviors' },
  { key: 'contacts', label: setup.rail.contacts, tab: 'contacts' },
  { key: 'calendar', label: setup.rail.calendar, tab: 'calendar' },
  { key: 'lists', label: setup.rail.lists, tab: 'lists' },
]

// What each row of the rail opens. Exhaustive over SetupPanel for the reason the anchors
// are.
const panels: Record<SetupPanel, () => React.ReactNode> = {
  class: ClassPanel,
  students: StudentsPanel,
  subjects: SubjectsPanel,
  grading: GradingPanel,
  categories: CategoriesPanel,
  standards: StandardsPanel,
  behaviors: BehaviorsPanel,
  contacts: ContactsPanel,
  calendar: CalendarPanel,
  lists: ListsPanel,
}

function rowClass(open: boolean, indented: boolean): string {
  return (
    'flex h-9 items-center rounded-lg px-2.5 text-left text-sm ' +
    (indented ? 'pl-6 ' : '') +
    (open ? 'bg-accent text-primary font-semibold' : 'text-foreground hover:bg-muted')
  )
}

export function SetupView() {
  const section = useCurrentSection()
  const panel = usePrefs((p) => p.setupPanel)
  const setPanel = usePrefs((p) => p.setSetupPanel)

  const bar = shownTabs(section)
  const below = tabRows
    .filter((row) => bar.includes(row.tab))
    .sort((a, b) => bar.indexOf(a.tab) - bar.indexOf(b.tab))

  const drawn: SetupPanel[] = ['class', ...classRows.map((r) => r.key), ...below.map((r) => r.key)]
  // Switching a tab off while its panel is open, or moving to a class without it, would
  // otherwise leave the rail with nothing selected and the page blank. Worked out here
  // rather than written back, so returning to the class that has the tab returns to the
  // panel the teacher left open.
  const active: SetupPanel = drawn.includes(panel) ? panel : 'class'
  // A row whose panel was left with something open on it says so. See KeptPart.
  const leftOpen = usePartUnfinished()

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <nav
        className="bg-card flex w-52 flex-none flex-col gap-px border-r p-2"
        {...anchor('setup-rail')}
      >
        {/* The group never closes. The indent is what says these five belong to the
            class, and a rail of ten rows is short enough to read whole -- so a chevron
            would be a control whose only job is to hide six of them, and a teacher who
            pressed it once would spend the year wondering where Standards went. */}
        <button
          type="button"
          {...anchor('setup-class')}
          onClick={() => {
            setPanel('class')
          }}
          className={rowClass(active === 'class', false)}
        >
          {setup.rail.class}
          {active !== 'class' && leftOpen('class') && <UnfinishedMark on={setup.rail.class} />}
        </button>
        {classRows.map((row) => (
          <button
            key={row.key}
            type="button"
            {...anchor(railAnchors[row.key])}
            onClick={() => {
              setPanel(row.key)
            }}
            className={rowClass(active === row.key, true)}
          >
            {row.label}
            {active !== row.key && leftOpen(row.key) && <UnfinishedMark on={row.label} />}
          </button>
        ))}
        {below.map((row) => (
          <button
            key={row.key}
            type="button"
            {...anchor(railAnchors[row.key])}
            onClick={() => {
              setPanel(row.key)
            }}
            className={rowClass(active === row.key, false)}
          >
            {row.label}
            {active !== row.key && leftOpen(row.key) && <UnfinishedMark on={row.label} />}
          </button>
        ))}
        <div className="flex-1" />
        <div className="flex justify-end">
          <TourHelp view="setup" label={common.whatThisTabIsFor} />
        </div>
      </nav>
      {/* The panel in a column beside the rail, with the bar on the Class tab and only
          there.

          It used to stand over every panel, on the argument that a teacher deep in the
          standards tree should not have to go back to Class to duplicate one. What that
          actually bought was four buttons about the whole class sitting above a panel about
          its categories, on every panel, and the commonest of them -- Add class -- is the
          one a teacher is least likely to want while editing one. They are things done to a
          class, and Class is where a class is edited. */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Above the Page rather than inside it, because a Toolbar runs the full width and
            a Page is a padded column down the middle of it. */}
        {active === 'class' && <ClassBar />}
        {/* Each row's panel is kept once seen, on a Page of its own so each keeps how far
            it was scrolled: a teacher halfway down the standards who goes to check a
            category comes back halfway down the standards. See KeptPart. Only the rows
            this class draws, so a panel does not outlive its tab being switched off. */}
        {drawn.map((key) => {
          const Panel = panels[key]
          return (
            <KeptPart key={key} name={key} shown={active === key}>
              <Page>
                <Panel />
              </Page>
            </KeptPart>
          )
        })}
      </div>
    </div>
  )
}
