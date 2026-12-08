import { ChevronLeft, ChevronRight, Lock, Pencil, Plus, Printer } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'

import { bullets, common, grid, reportCard } from '@/copy'
import { snapshotSubject } from '@/domain/compute'
import { isTabOn } from '@/domain/tabs'
import { todayLocal } from '@/domain/dates'
import type { ReportId, StudentId } from '@/domain/ids'
import { firstLast, lastFirst } from '@/domain/names'
import { actions, selectFinalizedFor, selectReportCard, selectReports, selectRoster } from '@/store'
import { printThisPage } from '@/shell'

import { useCommit, useGradebook, usePrefs } from '../app-context'
import { Toolbar } from '../components/frames'
import { Empty } from '../components/empty'
import { HoverHint } from '../components/hover-hint'
import { Button } from '../components/ui/button'
import { SearchInput } from '../components/search-input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select'
import { useCurrentSection } from '../hooks/use-current-section'
import { useGoToStudents } from '../hooks/use-go-to-students'
import { useHoldWhileBusy } from '../hooks/use-hold-while-busy'
import { type ReportPanelState, ReportPanel } from './report-panel'
import { BehaviorSummary, ContactSummary } from './log-sections'
import { formatDateRange, gradeLevelLabel } from '../lib/format'
import { anchor } from '../tour/anchors'
import { TourHelp } from '../tour/tour-help'
import { SubjectSection } from './subject-section'

// One student at a time, one grading period, with arrows to walk the class.
export function ReportCardView() {
  const gb = useGradebook()
  const section = useCurrentSection()
  const commit = useCommit()
  const rangeChoice = usePrefs((p) => p.shared.range)
  const setShared = usePrefs((p) => p.setShared)
  const goToStudents = useGoToStudents()
  const reports = section === undefined ? [] : selectReports(gb, section.id)
  const [chosenId, setChosenId] = useState<ReportId | undefined>()
  const [panel, setPanel] = useState<ReportPanelState>({ kind: 'closed' })
  // Fields filled in from the gradebook as it is now. See useHoldWhileBusy.
  useHoldWhileBusy(panel.kind !== 'closed')
  // Which report is being filled in.
  //
  // The one the teacher chose, else the one whose dates match the filter every other tab
  // shares -- so arriving from a tab narrowed to Quarter 2 opens Quarter 2's cards -- else
  // the one today falls in, else the first. A tab set to a custom range names no report,
  // and falling through to today's is a better answer than an empty screen.
  const range = rangeChoice ?? {}
  const report =
    reports.find((r) => r.id === chosenId) ??
    reports.find((r) => r.startDate === range.start && r.endDate === range.end) ??
    reports.find((r) => {
      const today = todayLocal()
      return r.startDate <= today && today <= r.endDate
    }) ??
    reports[0]
  const [search, setSearch] = useState('')
  const [studentId, setStudentId] = useState<StudentId | undefined>()

  const roster = useMemo(
    () =>
      section === undefined
        ? []
        : selectRoster(gb, section.id).filter((r) => r.enrollment.status.kind === 'active'),
    [gb, section],
  )
  const shown = roster.filter(
    (r) =>
      search.trim() === '' ||
      lastFirst(r.student).toLowerCase().includes(search.trim().toLowerCase()),
  )
  const current = roster.find((r) => r.student.id === studentId) ?? roster[0]
  const index =
    current === undefined ? -1 : roster.findIndex((r) => r.student.id === current.student.id)

  const step = (delta: number) => {
    const next = roster[index + delta]
    if (next !== undefined) setStudentId(next.student.id)
  }

  if (section === undefined) return null

  const reportPanel = panel.kind !== 'closed' && (
    <ReportPanel
      // Remounted per report, so a half-filled form does not follow the panel from one
      // report to another where it was not written for.
      key={panel.kind === 'edit' ? panel.id : 'new'}
      section={section}
      report={panel.kind === 'edit' ? reports.find((r) => r.id === panel.id) : undefined}
      onClose={() => {
        setPanel({ kind: 'closed' })
      }}
      onSaved={setChosenId}
    />
  )
  const addReport = (
    <Button
      size="sm"
      onClick={() => {
        setPanel({ kind: 'new' })
      }}
    >
      <Plus />
      {reportCard.addReport}
    </Button>
  )

  // A class with no students, or with no report: a new class has neither. The toolbar and
  // its Add report button are drawn either way, and the area below says which is missing
  // and carries the button that supplies it. Students are asked for first, because a
  // report with nobody in the class has no card to show.
  if (report === undefined || current === undefined) {
    return (
      <div className="flex min-h-0 min-w-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <Toolbar {...anchor('report-card-actions')}>
            <div className="flex-1" />
            {addReport}
            <TourHelp view="reportCards" label={common.whatThisTabIsFor} />
          </Toolbar>
          {current === undefined ? (
            <Empty
              title={common.empty.noStudents}
              body={common.empty.noStudentsBody}
              action={
                <Button size="sm" variant="outline" onClick={goToStudents}>
                  {common.goToSetup}
                </Button>
              }
            />
          ) : (
            <Empty
              title={reportCard.empty.noReports}
              body={reportCard.empty.noReportsBody}
              action={addReport}
            />
          )}
        </div>
        {reportPanel}
      </div>
    )
  }

  const summary = selectReportCard(gb, current.student.id, report.id)
  const card = Object.values(gb.reportCards).find(
    (rc) => rc.studentId === current.student.id && rc.reportId === report.id,
  )
  const finalizedAt = card?.finalizedAt
  const finalized = finalizedAt !== undefined
  // One pass over the cards rather than one per child in the roster and one more per child
  // in the list below. See selectFinalizedFor.
  const finalizedStudents = selectFinalizedFor(gb, report.id)
  const finalizedCount = roster.filter((r) => finalizedStudents.has(r.student.id)).length

  const finalize = () => {
    const snapshots = summary.subjects.map((s) => ({
      subjectId: s.subject.id,
      computed: snapshotSubject(s),
    }))
    commit((d, at) => {
      actions.finalizeReportCard(d, current.student.id, report.id, snapshots, at)
    })
    toast(reportCard.finalizedToast(firstLast(current.student), report.name))
  }
  const reopen = () => {
    commit((d, at) => {
      actions.reopenReportCard(d, current.student.id, report.id, at)
    })
    toast(reportCard.reopenedToast(firstLast(current.student), report.name))
  }

  return (
    <div
      className="print-flow flex min-h-0 min-w-0 flex-1"
      onKeyDown={(e) => {
        const target = e.target as HTMLElement
        if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
          return
        if (e.key === 'ArrowRight') step(1)
        if (e.key === 'ArrowLeft') step(-1)
      }}
    >
      <aside className="bg-card flex w-56 flex-none flex-col border-r print:hidden">
        <div className="flex flex-col gap-2 border-b p-3" {...anchor('report-card-report')}>
          {/* Which report, and the way to change this one. Editing sits against the picker
              because it acts on whatever the picker is showing; making a new one is an
              action on the tab and lives in the toolbar with the others, on the side the
              panel opens from. */}
          <div className="flex gap-1.5">
            <Select
              value={report.id}
              onValueChange={(v) => {
                const picked = reports.find((r) => r.id === v)
                if (picked === undefined) return
                setChosenId(picked.id)
                // Narrows every other tab to what this report covers, the way choosing a
                // period on any tab narrows the rest. A teacher who opens Behaviors after
                // writing a card is asking about the same weeks.
                setShared({ range: { start: picked.startDate, end: picked.endDate } })
              }}
            >
              <SelectTrigger className="min-w-0 flex-1" aria-label={reportCard.report}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {reports.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <HoverHint hint={common.editThing(report.name)}>
              <Button
                variant="outline"
                size="icon"
                className="flex-none"
                aria-label={common.editThing(report.name)}
                onClick={() => {
                  setPanel({ kind: 'edit', id: report.id })
                }}
              >
                <Pencil />
              </Button>
            </HoverHint>
          </div>
          <SearchInput value={search} onChange={setSearch} fill />
        </div>
        <div className="text-muted-foreground flex justify-between px-3 pt-2 pb-1 text-xs">
          {/* The same sentence the grid says under its Student heading, said once. */}
          <span>{grid.header.studentCount(roster.length)}</span>
          <span>{reportCard.finalizedCount(finalizedCount)}</span>
        </div>
        <ul
          className="min-h-0 flex-1 overflow-y-auto"
          aria-label={common.students}
          {...anchor('report-card-students')}
        >
          {shown.map((r) => {
            const done = finalizedStudents.has(r.student.id)
            const on = r.student.id === current.student.id
            return (
              <li key={r.student.id}>
                <button
                  type="button"
                  aria-current={on ? 'true' : undefined}
                  className={
                    'flex h-[30px] w-full items-center justify-between px-3 text-left text-sm ' +
                    (on
                      ? 'bg-accent font-medium shadow-[inset_2px_0_0_var(--primary)]'
                      : 'hover:bg-muted')
                  }
                  onClick={() => {
                    setStudentId(r.student.id)
                  }}
                >
                  <span className="truncate">{lastFirst(r.student)}</span>
                  {done && (
                    <Lock
                      className="text-muted-foreground size-3"
                      aria-label={reportCard.status.finalized}
                    />
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      </aside>

      <div className="print-flow flex min-w-0 flex-1 flex-col">
        <Toolbar className="print:hidden" {...anchor('report-card-actions')}>
          <div className="flex">
            <HoverHint hint={reportCard.previousStudent} wrapper>
              <Button
                variant="outline"
                size="icon-sm"
                className="rounded-r-none"
                aria-label={reportCard.previousStudent}
                disabled={index <= 0}
                onClick={() => {
                  step(-1)
                }}
              >
                <ChevronLeft />
              </Button>
            </HoverHint>
            <HoverHint hint={reportCard.nextStudent} wrapper>
              <Button
                variant="outline"
                size="icon-sm"
                className="-ml-px rounded-l-none"
                aria-label={reportCard.nextStudent}
                disabled={index >= roster.length - 1}
                onClick={() => {
                  step(1)
                }}
              >
                <ChevronRight />
              </Button>
            </HoverHint>
          </div>
          <span className="text-muted-foreground text-xs">
            {common.ofTotal(String(index + 1), String(roster.length))}
          </span>
          <div className="flex-1" />
          {/* The symbol and the word, as on every other tab that prints. */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void printThisPage()
            }}
          >
            <Printer />
            {common.print}
          </Button>
          {finalized ? (
            <Button variant="outline" size="sm" onClick={reopen}>
              {reportCard.reopen}
            </Button>
          ) : (
            <Button size="sm" onClick={finalize}>
              {reportCard.finalize}
            </Button>
          )}
          {/* On this side because this is the side the panel opens from, and beside the
              other things a teacher does on this tab -- which is where every other tab puts
              its Add button. */}
          {addReport}
          <TourHelp view="reportCards" label={common.whatThisTabIsFor} />
        </Toolbar>

        <div className="print-flow min-h-0 flex-1 overflow-y-auto p-5 print:overflow-visible print:p-0">
          <article
            {...anchor('report-card-body')}
            className="print-document bg-card mx-auto max-w-4xl rounded-lg border px-7 py-5 print:max-w-none print:rounded-none print:border-0 print:px-0"
            aria-label={reportCard.cardLabel(firstLast(current.student))}
          >
            {finalizedAt !== undefined && (
              <div className="bg-muted mb-3 flex items-center gap-2 rounded-lg px-3 py-2 text-sm print:hidden">
                <Lock className="text-muted-foreground size-4" />
                {reportCard.finalizedOn(
                  new Date(finalizedAt).toLocaleDateString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  }),
                )}
              </div>
            )}
            {/* On screen this is one line, because the screen is wide and the card is
                being worked on. On paper it is the title block of a document: the name
                large, and under it the three facts that say which document this is, each
                on its own line where a parent will actually read them. */}
            <header className="border-input flex items-end justify-between border-b pb-2.5 print:block print:pb-3">
              <h2 className="text-xl font-semibold print:text-2xl">{firstLast(current.student)}</h2>
              <div className="text-muted-foreground flex gap-4 text-sm print:mt-1 print:flex-col print:gap-0">
                <span>
                  {bullets(
                    section.gradeLevel === undefined
                      ? [section.name]
                      : [section.name, gradeLevelLabel(section.gradeLevel)],
                  )}
                </span>
                <span>
                  {bullets([report.name, formatDateRange(report.startDate, report.endDate)])}
                </span>
                <span>{finalized ? reportCard.status.finalized : reportCard.status.draft}</span>
              </div>
            </header>

            {report.includes.grades && summary.subjects.length === 0 && (
              <Empty compact title={reportCard.noGradedWork(report.name)} />
            )}
            {report.includes.grades &&
              summary.subjects.map((s) => (
                <SubjectSection
                  key={`${s.subject.id}-${current.student.id}-${report.id}-${String(finalized)}`}
                  summary={s}
                  entry={card?.subjects.find((x) => x.subjectId === s.subject.id)}
                  policy={section.gradingPolicy}
                  showStandards={report.includes.standards}
                  showCategories={report.includes.categories}
                  showBenchmarks={report.includes.benchmarks}
                  finalized={finalized}
                  onChange={(patch) => {
                    commit((d, at) => {
                      actions.setReportCardSubject(
                        d,
                        current.student.id,
                        report.id,
                        s.subject.id,
                        patch,
                        at,
                      )
                    })
                  }}
                />
              ))}

            {/* What happened and who was reached, when the report asks for them. Neither
                is a grade and neither has ever been on a card: see behavior.ts on why a
                behavior enters no mark. A teacher writing a conference summary wants them,
                and a teacher printing a quarterly card usually does not, which is why the
                choice belongs to the report rather than to the class. */}
            {report.includes.behaviors && isTabOn(section, 'behaviors') && (
              <BehaviorSummary
                sectionId={section.id}
                studentId={current.student.id}
                range={{ start: report.startDate, end: report.endDate }}
              />
            )}
            {report.includes.contacts && isTabOn(section, 'contacts') && (
              <ContactSummary
                sectionId={section.id}
                studentId={current.student.id}
                range={{ start: report.startDate, end: report.endDate }}
              />
            )}

            {/* A card that goes home comes back signed, so the paper leaves room for it.
                Nothing on screen: there is nothing to sign there. */}
            <div className="print-keep-together hidden pt-10 print:flex print:gap-10">
              <span className="border-input flex-1 border-t pt-1 text-xs">
                {reportCard.sign.signature}
              </span>
              <span className="border-input w-40 border-t pt-1 text-xs">
                {reportCard.sign.date}
              </span>
            </div>
          </article>
        </div>
      </div>

      {reportPanel}
    </div>
  )
}
