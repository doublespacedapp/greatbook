import { MessageSquare } from 'lucide-react'
import { useState } from 'react'

import { assignments, grid } from '@/copy'
import { selectGridModel, selectTerms } from '@/store'

import { useGradebook, usePrefs } from '../app-context'
import { Button } from '../components/ui/button'
import { Empty } from '../components/empty'
import { useCurrentSection } from '../hooks/use-current-section'
import { useGoToStudents } from '../hooks/use-go-to-students'
import { useHoldWhileBusy } from '../hooks/use-hold-while-busy'
import { resolveRange } from '../lib/date-range'
import { usePrint } from '../print/use-print'
import { AssignmentPanelHost, type PanelState } from './assignment-panel-host'
import { GridPrintSheet } from './grid-print-sheet'
import { GridToolbar } from './grid-toolbar'
import { ScoreGrid } from './score-grid'

// leading is the tab's grid/list switch, passed down to sit at the start of the toolbar.
export function GridView({ leading }: { leading?: React.ReactNode }) {
  const gb = useGradebook()
  const section = useCurrentSection()
  const filters = usePrefs((p) => p.gradeFilters)
  const rangeChoice = usePrefs((p) => p.shared.range)
  const headerColor = usePrefs((p) => p.headerColor)
  const shadeByPerformance = usePrefs((p) => p.shadeByPerformance)
  const cellHints = usePrefs((p) => p.cellHints)
  const goToStudents = useGoToStudents()
  const [panel, setPanel] = useState<PanelState>({ kind: 'closed' })
  // The toolbar's place for the Comment button, which the score grid fills.
  const [commentSlot, setCommentSlot] = useState<HTMLElement | null>(null)
  // An open panel holds fields the teacher has filled in from the gradebook as it is now.
  // Taking up another computer's copy underneath it would leave those fields describing a
  // document that is gone, and Save would write them back over that computer's work. Above
  // the early return below, because a hook cannot be conditional.
  useHoldWhileBusy(panel.kind !== 'closed')
  // The sheet is the whole model on paper, mounted while the page prints. See usePrint.
  const { printing, print } = usePrint()
  if (section === undefined) return null

  // The stored choice is turned into a range once, here, and everything below is handed
  // the answer rather than the choice. The grids fall back to the period today falls in,
  // because a year of assignment columns is not a shape anyone reads.
  const range = resolveRange(rangeChoice, selectTerms(gb, section.id))
  const resolved = { ...filters, range }
  const model = selectGridModel(gb, section.id, resolved)
  const hasGrid = model.rows.length > 0 && model.columns.length > 0
  const hasAnyAssignments = Object.values(gb.assignments).some((a) => a.sectionId === section.id)

  return (
    // print-flow: see the print block in index.css. Every box between the page and the
    // sheet has to give up its screen-shaped height.
    <div className="print-flow flex min-h-0 min-w-0 flex-1 flex-col">
      <GridToolbar
        section={section}
        leading={leading}
        comment={
          hasGrid ? (
            <span ref={setCommentSlot} className="contents" />
          ) : (
            // No cells to comment on, so the button is drawn switched off in the place the
            // grid would have put it.
            <Button variant="outline" size="sm" disabled>
              <MessageSquare />
              {grid.cellMenu.addComment}
            </Button>
          )
        }
        printing={printing}
        onPrint={print}
        onAddAssignment={() => {
          setPanel({ kind: 'new' })
        }}
      />
      {printing && <GridPrintSheet model={model} section={section} filters={resolved} />}
      <div className="flex min-h-0 min-w-0 flex-1 print:hidden">
        {model.rows.length === 0 ? (
          <Empty
            title={grid.empty.noStudents}
            body={grid.empty.noStudentsBody}
            action={
              <Button size="sm" variant="outline" onClick={goToStudents}>
                {grid.empty.goToSetup}
              </Button>
            }
          />
        ) : model.columns.length === 0 ? (
          hasAnyAssignments ? (
            <Empty title={grid.empty.noMatch} />
          ) : (
            <Empty
              title={grid.empty.noAssignments}
              body={grid.empty.noAssignmentsBody}
              action={
                <Button
                  size="sm"
                  onClick={() => {
                    setPanel({ kind: 'new' })
                  }}
                >
                  {assignments.add}
                </Button>
              }
            />
          )
        ) : (
          <ScoreGrid
            section={section}
            model={model}
            filters={resolved}
            headerColor={headerColor}
            shadeByPerformance={shadeByPerformance}
            cellHints={cellHints}
            commentSlot={commentSlot}
            onEditAssignment={(a) => {
              setPanel({ kind: 'edit', id: a.id })
            }}
          />
        )}
        <AssignmentPanelHost
          panel={panel}
          section={section}
          onClose={() => {
            setPanel({ kind: 'closed' })
          }}
        />
      </div>
    </div>
  )
}
