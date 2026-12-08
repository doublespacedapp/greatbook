import { produce } from 'immer'
import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'

import { type BroughtTogether, bringTogether } from '@/domain/bring-together'
import { type Instant, instant } from '@/domain/dates'
import { buildSecondaryGradebook } from '@/domain/fixtures'
import type { Gradebook } from '@/domain/schema'
import { createMemoryRepository } from '@/persistence'
import { createPremiumStore } from '@/premium/mode'
import {
  type Disagreement,
  createCopies,
  createDestinationsStore,
  createEarlierCopiesStore,
  createGradebookStore,
  createUiPrefsStore,
  actions,
} from '@/store'
import { type AppStores, StoresContext, useDestinations } from '@/ui/app-context'
import { TwoCopiesBanner } from '@/ui/shell/two-copies'

import '../index.css'

// The notice and the panel a teacher meets when two copies both moved on, one case a page.
//
// Its own page rather than a section of the cases page next door, because a panel is a
// dialog: it covers what is behind it, and several of them on one page would be one on top
// of another. So the case is chosen by ?case=N and the page renders exactly that one, which
// is also what lets a script walk them and take a picture of each.
//
// Every case here is two real gradebooks put through the real merge. Nothing is hand-built:
// what is on screen is what the app would say, or the page is worth nothing.

const laptop = instant('2026-10-01T09:00:00.000Z')
const desktop = instant('2026-10-01T15:00:00.000Z')

const edited = (gb: Gradebook, edit: (draft: Gradebook) => void): Gradebook => produce(gb, edit)

function aClassWithWork(gb: Gradebook) {
  const section = Object.values(gb.sections)[0]
  if (section === undefined) throw new Error('the fixture has no class')
  const assignment = Object.values(gb.assignments).find((a) => a.sectionId === section.id)
  const roster = Object.values(gb.enrollments)
    .filter((e) => e.sectionId === section.id)
    .sort((a, b) => a.sortOrder - b.sortOrder)
  const first = roster[0]
  if (assignment === undefined || first === undefined) throw new Error('the fixture is too thin')
  return { section, assignment, roster, studentId: first.studentId }
}

const marked =
  (studentId: string, assignmentId: string, value: number, at: Instant) => (draft: Gradebook) => {
    actions.applyScoreInput(
      draft,
      studentId as never,
      assignmentId as never,
      { kind: 'set', status: { kind: 'scored', value } },
      at,
    )
  }

type Case = {
  readonly story: string
  readonly documents: () => { base: Gradebook; ours: Gradebook; theirs: Gradebook }
}

const CASES: readonly Case[] = [
  {
    story: 'One mark, given differently on each computer',
    documents: () => {
      const base = buildSecondaryGradebook()
      const { assignment, studentId } = aClassWithWork(base)
      return {
        base,
        ours: edited(base, marked(studentId, assignment.id, 18, laptop)),
        theirs: edited(base, marked(studentId, assignment.id, 20, desktop)),
      }
    },
  },
  {
    story: 'Three differences at once: a mark, the roster order, and the name',
    documents: () => {
      const base = buildSecondaryGradebook()
      const { section, assignment, roster, studentId } = aClassWithWork(base)
      const ids = roster.map((one) => one.studentId)
      return {
        base,
        ours: edited(base, (d) => {
          marked(studentId, assignment.id, 18, laptop)(d)
          actions.reorderRoster(d, section.id, [...ids].reverse(), laptop)
          d.meta.name = 'Room 12'
        }),
        theirs: edited(base, (d) => {
          marked(studentId, assignment.id, 20, desktop)(d)
          const swapped = [ids[1], ids[0], ...ids.slice(2)].filter((id) => id !== undefined)
          actions.reorderRoster(d, section.id, swapped, desktop)
          d.meta.name = 'Grade 8 Math'
        }),
      }
    },
  },
  {
    story: 'A child taken off the roster on one computer, and marked on the other',
    documents: () => {
      const base = buildSecondaryGradebook()
      const { section, assignment, studentId } = aClassWithWork(base)
      return {
        base,
        ours: edited(base, marked(studentId, assignment.id, 9, laptop)),
        theirs: edited(base, (d) => {
          actions.removeStudentFromSection(d, section.id, studentId, desktop)
        }),
      }
    },
  },
  {
    story: 'A marking scale shortened on one computer, with a top mark on the other',
    documents: () => {
      const base = buildSecondaryGradebook()
      const { assignment, studentId } = aClassWithWork(base)
      const scale = Object.values(base.scales).find((s) => s.kind === 'mastery')
      if (scale === undefined) throw new Error('the fixture has no mastery scale')
      const onLevels = edited(base, (d) => {
        actions.updateAssignment(
          d,
          assignment.id,
          { scoreType: { kind: 'masteryLevel', scaleId: scale.id } },
          laptop,
        )
        for (const enrollment of Object.values(d.enrollments))
          actions.applyScoreInput(
            d,
            enrollment.studentId,
            assignment.id,
            { kind: 'set', status: { kind: 'scored', value: 1 } },
            laptop,
          )
      })
      return {
        base: onLevels,
        ours: edited(onLevels, marked(studentId, assignment.id, scale.levels.length - 1, laptop)),
        theirs: edited(onLevels, (d) => {
          const shorter = d.scales[scale.id]
          if (shorter !== undefined) shorter.levels = shorter.levels.slice(0, 2)
        }),
      }
    },
  },
]

// The stores the notice reads. Real ones, with nothing behind them: no file is kept, so
// pressing a button records the answer and finds nothing to write it to, which is exactly
// what is wanted from a page that is for looking at.
function storesShowing(gradebook: Gradebook): AppStores {
  const store = createGradebookStore({ repository: createMemoryRepository() })
  store.getState().replace(gradebook)
  const copies = createCopies({ gradebook: store })
  return {
    gradebook: store,
    copies,
    destinations: createDestinationsStore({
      gradebook: store,
      shadow: createMemoryRepository(),
      copies,
      places: [],
      paidOnly: [],
    }),
    premium: createPremiumStore({ storageName: 'dev-differences' }),
    earlierCopies: createEarlierCopiesStore({ gradebook: store }),
    prefs: createUiPrefsStore('dev-differences'),
  }
}

function differenceFrom(outcome: BroughtTogether, there: Gradebook): Disagreement {
  return {
    where: 'drive',
    location: { kind: 'nameOnly', name: 'Gradebook 2026-27.greatbook.json' },
    differentGradebooks: false,
    differences:
      outcome.kind === 'needsTheTeacher'
        ? { questions: outcome.questions, asItIsThere: there }
        : undefined,
    answered: new Map(),
  }
}

function Page() {
  const which = Number(new URLSearchParams(window.location.search).get('case') ?? '0')
  const one = CASES[which] ?? CASES[0]
  const [stores] = useState(() => {
    if (one === undefined) return undefined
    const { base, ours, theirs } = one.documents()
    const built = storesShowing(ours)
    built.destinations.setState({
      disagreement: differenceFrom(bringTogether(base, ours, theirs), theirs),
    })
    return built
  })
  if (one === undefined || stores === undefined) return <p>No cases.</p>
  const left = stores.destinations.getState().disagreement?.differences?.questions.length ?? 0

  return (
    <StoresContext.Provider value={stores}>
      <div className="mx-auto max-w-3xl p-6">
        <h1 className="text-xl font-semibold">{one.story}</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          {`${String(left)} left for the teacher`}
        </p>
        <nav className="text-muted-foreground mt-3 flex flex-wrap gap-3 text-xs">
          {CASES.map((other, i) => (
            <a key={other.story} className="underline" href={`?case=${String(i)}`}>
              {String(i)}
            </a>
          ))}
        </nav>
        <TheNotice />
      </div>
    </StoresContext.Provider>
  )
}

// Read from the store rather than held here, which is how the shell does it -- and the
// reason it matters is the thing a picture of this page is for: an answer is recorded in
// the store, so a page holding its own copy of the difference showed a teacher pressing a
// button and nothing happening.
function TheNotice() {
  const disagreement = useDestinations((s) => s.disagreement)
  if (disagreement === undefined) return null
  return <TwoCopiesBanner disagreement={disagreement} />
}

const root = document.getElementById('root')
if (root !== null) {
  createRoot(root).render(
    <StrictMode>
      <Page />
    </StrictMode>,
  )
}
