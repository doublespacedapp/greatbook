import { ChevronDown, ChevronRight, Plus } from 'lucide-react'
import { useState } from 'react'

import { assignments, common, copies } from '@/copy'
import { lateDeduction } from '@/domain/compute'
import { lastFirst } from '@/domain/names'
import type { Assignment, Section } from '@/domain/schema'
import type { AssignmentId } from '@/domain/ids'
import {
  actions,
  selectAssignmentScores,
  selectAssignmentSummary,
  selectAssignments,
  selectCategories,
  selectTaggedStandards,
  selectSubjectsForSection,
  selectTerms,
} from '@/store'

import { useCommit, useGradebook, usePrefs } from '../app-context'
import { Toolbar } from '../components/frames'
import { Empty } from '../components/empty'
import { DateFilter } from '../components/date-filter'
import { HoverHint } from '../components/hover-hint'
import { DragHandle } from '../components/reorder'
import { ScoreRows } from '../components/score-rows'
import { FilterPicker } from '../components/filter-picker'
import { SearchInput } from '../components/search-input'
import { EditAction, RemoveAction } from '../components/row-action'
import { Button } from '../components/ui/button'
import { AssignmentPanelHost, type PanelState } from '../grid/assignment-panel-host'
import { useCurrentSection } from '../hooks/use-current-section'
import { type RowProps, useReorder } from '../hooks/use-reorder'
import { resolveRange } from '../lib/date-range'
import { subjectsChosen } from '../lib/grade-filters'
import { formatDate } from '../lib/format'
import { type Erasure, ConfirmErase } from '../components/confirm-erase'
import { useUndoToast } from '../hooks/use-undo-toast'
import { formatScoreValue, hasScoreHover, pointsLabel, scoreHover } from '../lib/score-format'
import { standardName, standardShort } from '../lib/standard-text'
import { anchor } from '../tour/anchors'
import { TourHelp } from '../tour/tour-help'
import { depthOf } from '@/domain/standards-tree'
import { termOn } from '@/domain/query'
import { matchesText } from '@/domain/search'

// The header and every row are separate grids, so no track may size itself from its
// own content: fixed widths and fractions of the same leftover space line up, an
// auto-sized track does not.
const COLUMNS =
  'grid-cols-[24px_24px_minmax(0,2fr)_96px_minmax(0,0.9fr)_110px_88px_minmax(0,1fr)_86px_76px]'

// Every assignment in the class as a plain list, for the times a teacher wants to look
// over what has been given rather than enter scores. The grid stays the place to grade;
// this is the place to find, check, and fix an assignment. Both are the grades tab, and the
// switch in the bottom corner moves between them.
// leading is the tab's grid/list switch, passed down to sit at the start of the toolbar.
// The guard is out here so the hooks below always run, the shape ListsView uses: the list
// has to know its class before it can work out an order to drag rows around in, and a
// component that returned early from inside would change its own hook count.
export function AssignmentsView({ leading }: { leading?: React.ReactNode }) {
  const section = useCurrentSection()
  if (section === undefined) return null
  return <Assignments section={section} leading={leading} />
}

function Assignments({ section, leading }: { section: Section; leading?: React.ReactNode }) {
  const gb = useGradebook()
  const commit = useCommit()
  // The same filters the spreadsheet beside this reads, out of the store rather than out
  // of component state. They used to be local, so narrowing to one subject here and then
  // switching to the grid lost it, and the two sides of one tab disagreed about what the
  // teacher had asked for.
  const filters = usePrefs((p) => p.gradeFilters)
  const setFilters = usePrefs((p) => p.setGradeFilters)
  const rangeChoice = usePrefs((p) => p.shared.range)
  const setShared = usePrefs((p) => p.setShared)
  const [panel, setPanel] = useState<PanelState>({ kind: 'closed' })

  const terms = selectTerms(gb, section.id)
  const subjects = selectSubjectsForSection(gb, section.id)
  const range = resolveRange(rangeChoice, terms)
  const total = Object.values(gb.assignments).filter((a) => a.sectionId === section.id).length
  const categories = selectCategories(gb, section.id)
  const standards = selectTaggedStandards(gb, section.id).filter(
    (x) => filters.subjectIds.length === 0 || filters.subjectIds.includes(x.subjectId),
  )
  // Which grading period a row falls in, worked out from its due date. Asked for by the
  // column and by the search, so it is one lookup rather than two.
  const periodOf = (a: Assignment) => termOn(terms, a.dueDate)
  const rows = selectAssignments(gb, section.id, {
    range,
    subjectIds: filters.subjectIds,
    categoryIds: filters.categoryIds,
    standardIds: filters.standardIds,
  })
    // Everything on the row, not only the title: the subject and category a teacher
    // remembers are as good a way back to an assignment as its name.
    .filter((a) =>
      matchesText(filters.search, [
        a.title,
        a.description,
        gb.subjects[a.subjectId]?.name,
        gb.categories[a.categoryId]?.name,
        periodOf(a)?.name,
        a.dueDate,
        formatDate(a.dueDate, true),
        ...a.standardIds.map((id) => gb.standards[id]?.code),
        ...a.standardIds.map((id) => gb.standards[id]?.label),
      ]),
    )
    // The teacher's own order, which is the one the grid draws its columns in. There was a
    // control here offering four ways to sort and it is gone: the list and the grid are two
    // views of one set of work, and a list that could be put in an order the grid would not
    // keep meant arranging the work twice. What it cost is the sorts themselves, which is
    // the trade -- the column headings still say what each row is, and the search above
    // still finds one by name, subject, category or date.
    .sort((a, b) => a.sortOrder - b.sortOrder)

  // Dragged here and dragged on the grid write the same order, so the two views of one
  // class's work cannot come to disagree about it.
  //
  // Only the rows the search and the filters left on screen are named, and applyOrder
  // renumbers exactly the rows it is given, so work filtered out keeps the place it had.
  const order = useReorder(
    rows.map((a) => a.id),
    (ids) => {
      commit((d, at) => {
        actions.reorderAssignments(d, section.id, ids as AssignmentId[], at)
      })
    },
  )

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <Toolbar>
        {leading}
        <SearchInput
          value={filters.search}
          tourAnchor="assignment-search"
          onChange={(search) => {
            setFilters({ search })
          }}
        />
        <DateFilter
          terms={terms}
          range={range}
          onChange={(next) => {
            setShared({ range: next })
          }}
        />
        {subjects.length > 1 && (
          <FilterPicker
            label={common.subject}
            forms={common.counted.subjects}
            chosen={filters.subjectIds}
            onChange={(next) => {
              setFilters(subjectsChosen(gb.standards, next, filters.standardIds))
            }}
            options={subjects.map((x) => ({ value: x.id, label: x.name }))}
          />
        )}
        <FilterPicker
          label={common.category}
          forms={common.counted.categories}
          chosen={filters.categoryIds}
          onChange={(next) => {
            setFilters({ categoryIds: next })
          }}
          options={categories.map((c) => ({ value: c.id, label: c.name }))}
        />
        <FilterPicker
          label={common.standard}
          forms={common.counted.standards}
          chosen={filters.standardIds}
          onChange={(next) => {
            setFilters({ standardIds: next })
          }}
          options={standards.map((x) => ({
            value: x.id,
            label: standardName(x),
            short: standardShort(x),
            indent: depthOf(gb.standards, x.id),
          }))}
        />
        <div className="flex-1" />
        <Button
          size="sm"
          {...anchor('grid-add-assignment')}
          onClick={() => {
            setPanel({ kind: 'new' })
          }}
        >
          <Plus />
          {assignments.add}
        </Button>
        {/* The list is one of the two ways of looking at Grades, so the question mark
            belongs here as much as on the spreadsheet: a teacher who left the tab on
            this side should not have to find the other one to ask what the tab is for. */}
        <TourHelp view="grid" label={common.whatThisTabIsFor} />
      </Toolbar>

      <div className="flex min-h-0 min-w-0 flex-1">
        <div className="min-h-0 flex-1 overflow-auto p-4" {...anchor('assignment-rows')}>
          {rows.length === 0 ? (
            <Empty compact title={total > 0 ? assignments.empty.noMatch : assignments.empty.none} />
          ) : (
            <div className="bg-card rounded-lg border">
              <div
                className={`grid ${COLUMNS} text-muted-foreground items-center gap-3 border-b px-3 py-1.5 text-xs`}
              >
                <span />
                <span />
                <span>{common.assignment}</span>
                <span>{assignments.column.due}</span>
                <span>{common.gradingPeriod}</span>
                <span>{common.category}</span>
                <span>{assignments.column.outOf}</span>
                <span>{common.standards}</span>
                <span className="text-right">{assignments.column.scoresIn}</span>
                <span />
              </div>
              {rows.map((a, i) => (
                <Row
                  key={a.id}
                  assignment={a}
                  showSubject={subjects.length > 1}
                  periodName={periodOf(a)?.name ?? ''}
                  grip={<DragHandle {...order.handle(i, a.title)} />}
                  dropProps={order.row(i)}
                  onOpen={() => {
                    setPanel({ kind: 'edit', id: a.id })
                  }}
                />
              ))}
            </div>
          )}
        </div>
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

function Row({
  assignment,
  showSubject,
  periodName,
  grip,
  dropProps,
  onOpen,
}: {
  assignment: Assignment
  showSubject: boolean
  // Worked out by the view from the due date, rather than looked up again per row.
  periodName: string
  // The handle that moves this row, and the row as a place another can land. Both made by
  // the view, which owns the order.
  grip: React.ReactNode
  dropProps: Partial<RowProps>
  onOpen: () => void
}) {
  const gb = useGradebook()
  const commit = useCommit()
  const undoToast = useUndoToast()
  const [pending, setPending] = useState<Erasure | undefined>(undefined)
  const [open, setOpen] = useState(false)
  const summary = selectAssignmentSummary(gb, assignment.id)
  const subject = gb.subjects[assignment.subjectId]
  const standards = assignment.standardIds
    .map((id) => gb.standards[id])
    .filter((s) => s !== undefined)
  const entered = summary === undefined ? 0 : summary.scored + summary.missing + summary.excused

  return (
    <div className="border-b last:border-b-0">
      <div
        className={`group grid ${COLUMNS} hover:bg-muted data-[over]:bg-accent items-center gap-3 px-3 py-1.5 text-sm`}
        {...dropProps}
      >
        {/* First on the row, ahead of the arrow that opens the scores: the grip is where
            the row begins, the way it is on every reorderable list in Setup. */}
        {grip}
        {/* The hover says the short form and the label the long one, because the label has
            to name which assignment and a card sitting beside the row does not. */}
        <HoverHint hint={open ? assignments.hideScores : assignments.showScores}>
          <button
            type="button"
            aria-expanded={open}
            aria-label={
              open
                ? assignments.hideScoresFor(assignment.title)
                : assignments.showScoresFor(assignment.title)
            }
            className="text-muted-foreground hover:text-foreground flex size-6 items-center justify-center"
            onClick={() => {
              setOpen(!open)
            }}
          >
            {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
          </button>
        </HoverHint>
        <div className="flex min-w-0 items-center gap-2">
          {showSubject && subject?.symbol !== undefined && (
            <span aria-hidden="true">{subject.symbol}</span>
          )}
          {/* The row cuts a long title short, so the whole of it is one rest away. */}
          <HoverHint hint={assignment.title}>
            <button
              type="button"
              className="truncate text-left font-medium hover:underline"
              onClick={onOpen}
            >
              {assignment.title}
            </button>
          </HoverHint>
          {assignment.extraCredit && (
            <span className="text-muted-foreground flex-none text-xs">
              {assignments.extraCredit}
            </span>
          )}
        </div>
        <span className="text-muted-foreground tabular-nums">{formatDate(assignment.dueDate)}</span>
        <span className="text-muted-foreground truncate">{periodName}</span>
        <span className="text-muted-foreground truncate">
          {gb.categories[assignment.categoryId]?.name ?? ''}
        </span>
        <span className="text-muted-foreground tabular-nums">
          {pointsLabel(assignment, gb.scales)}
        </span>
        {/* The row shows the codes; the card spells each standard out, one per line. This
            was a single string with newlines in it, which only a native tooltip broke. */}
        <HoverHint hint={standards.map((s) => standardName(s))}>
          <span className="text-muted-foreground truncate">
            {standards.map(standardShort).join(', ')}
          </span>
        </HoverHint>
        <span className="text-muted-foreground text-right whitespace-nowrap tabular-nums">
          {summary === undefined ? '' : `${String(entered)} of ${String(summary.enrolled)}`}
        </span>
        <span className="flex items-center justify-end gap-1">
          <EditAction label={assignment.title} onClick={onOpen} />
          <RemoveAction
            label={assignment.title}
            onClick={() => {
              // Counted before the commit, because afterwards there is nothing to count.
              const scored = Object.values(gb.scores).filter(
                (x) => x.assignmentId === assignment.id,
              ).length
              const erase = () => {
                commit((d, at) => {
                  actions.removeAssignment(d, assignment.id, at)
                })
                undoToast(
                  scored === 0
                    ? assignments.deleted(assignment.title)
                    : assignments.deletedWithScores(assignment.title, scored),
                )
              }
              // The same question the assignment panel asks, and only when there are
              // scores to lose.
              if (scored === 0) erase()
              else
                setPending({
                  title: copies.deleteTitle(assignment.title),
                  body: copies.deleteBody(gb.sections[assignment.sectionId]?.name ?? '', scored),
                  confirm: common.delete,
                  act: erase,
                })
            }}
          />
        </span>
      </div>
      <ConfirmErase
        pending={pending}
        onCancel={() => {
          setPending(undefined)
        }}
      />
      {open && <Scores assignment={assignment} />}
    </div>
  )
}

// Who got what, under the assignment it belongs to.
//
// The grid answers "how is the class doing across everything"; this answers "how did the
// class do on this one thing", which used to mean leaving the list for the grid and
// finding the column again. The comments are the reason it is worth opening rather than
// switching: the grid can only show a comment one cell at a time on hover.
function Scores({ assignment }: { assignment: Assignment }) {
  const gb = useGradebook()
  const rows = selectAssignmentScores(gb, assignment.id)
  const gradingPolicy = gb.sections[assignment.sectionId]?.gradingPolicy
  const penalty = gradingPolicy?.latePenalty ?? { kind: 'none' }
  // The class's own rounding, so a percent on this list and the same percent in the grid
  // are the same number of decimals.
  const rounding = gradingPolicy?.rounding ?? { decimals: 1 }

  if (rows.length === 0) {
    return (
      <p className="text-muted-foreground px-3 pb-2 pl-9 text-xs">{assignments.nobodyEnrolled}</p>
    )
  }

  return (
    <div className="bg-muted/40 border-t px-3 py-2 pl-9">
      <div className="text-muted-foreground grid grid-cols-[minmax(0,1fr)_72px_2.5rem_minmax(0,2fr)] items-center gap-3 pb-1 text-xs">
        <span>{common.student}</span>
        <span className="text-right">{common.score}</span>
        <span />
        <span>{common.comment}</span>
      </div>
      {rows.map(({ student, score }) => {
        const deduction = lateDeduction(score, assignment, penalty)
        const hover = scoreHover(score, assignment, gb.scales, rounding, deduction)
        return (
          <div
            key={student.id}
            className="grid grid-cols-[minmax(0,1fr)_72px_2.5rem_minmax(0,2fr)] items-baseline gap-3 py-0.5 text-sm"
          >
            <span className="truncate">{lastFirst(student)}</span>
            {/* The score and the late label are separate columns on purpose. Appended to
                the number, the word pushed it left, so a late row's digits sat off the edge
                every other row lined up on, and tabular-nums cannot help when it is the
                trailing text that breaks the column. */}
            <HoverHint
              hint={undefined}
              {...(hasScoreHover(hover) ? { body: <ScoreRows hover={hover} /> } : {})}
            >
              <span
                className={
                  'text-right tabular-nums' + (deduction === undefined ? '' : ' text-late')
                }
              >
                {score === undefined ? (
                  <span className="text-muted-foreground">–</span>
                ) : (
                  formatScoreValue(score, assignment, deduction)
                )}
              </span>
            </HoverHint>
            {/* The column that said "late" says what late cost once there is a number to
                say. Both come from the same place the hover's own late row does, so the
                column and the card can never disagree about what a paper lost. */}
            <span
              className={
                'text-xs ' + (deduction === undefined ? 'text-muted-foreground' : 'text-late')
              }
            >
              {hover.late ?? ''}
            </span>
            <HoverHint hint={score?.comment}>
              <span className="text-muted-foreground truncate">{score?.comment ?? ''}</span>
            </HoverHint>
          </div>
        )
      })}
    </div>
  )
}
