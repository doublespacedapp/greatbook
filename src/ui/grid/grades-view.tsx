import { Suspense, lazy } from 'react'

import { grid } from '@/copy'

import { usePrefs } from '../app-context'
import { LayoutSwitch } from '../components/layout-switch'
import { KeptPart } from '../shell/kept-view'
import { GridView } from './grid-view'

// The list arrives when it is first switched to, so opening the app still only pays for
// the spreadsheet.
const AssignmentsView = lazy(() =>
  import('../assignments/assignments-view').then((m) => ({ default: m.AssignmentsView })),
)

// Grades: one tab, two ways of looking at the same work. The spreadsheet is where scores
// go in; the list is where a teacher finds, checks, and fixes what was set. Which one is
// showing is remembered, so the tab opens where it was left.
export function GradesView() {
  const layout = usePrefs((p) => p.gradesLayout)
  const setLayout = usePrefs((p) => p.setGradesLayout)

  // Handed to whichever layout is showing, so it sits at the start of that layout's own
  // toolbar rather than in a row or a strip of its own.
  const switcher = (
    <LayoutSwitch
      value={layout}
      onChange={setLayout}
      label={grid.layoutSwitch}
      tourAnchor="grades-layout-switch"
    />
  )

  // Both kept once seen, so going to the list and back finds the spreadsheet scrolled to
  // where it was and the list with the same rows open. See KeptPart.
  return (
    <>
      <KeptPart name="grid" shown={layout === 'grid'}>
        <GridView leading={switcher} />
      </KeptPart>
      <KeptPart name="list" shown={layout === 'list'}>
        <Suspense
          fallback={<div className="text-muted-foreground p-6 text-sm">{grid.opening}</div>}
        >
          <AssignmentsView leading={switcher} />
        </Suspense>
      </KeptPart>
    </>
  )
}
