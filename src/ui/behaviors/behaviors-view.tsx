import { useState } from 'react'
import { Plus } from 'lucide-react'

import { behaviors, common } from '@/copy'
import { type CalendarDate, todayLocal } from '@/domain/dates'
import type { BehaviorRecordId, StudentId } from '@/domain/ids'
import { selectBehaviorDay, selectBehaviorGridModel, selectRoster, selectTerms } from '@/store'

import { useGradebook, usePrefs } from '../app-context'
import { Toolbar } from '../components/frames'
import { Empty } from '../components/empty'
import { DateFilter } from '../components/date-filter'
import { LayoutSwitch } from '../components/layout-switch'
import { KeptPart } from '../shell/kept-view'
import { Button } from '../components/ui/button'
import { Sheet, SheetContent } from '../components/ui/sheet'
import { useCurrentSection } from '../hooks/use-current-section'
import { useGoToStudents } from '../hooks/use-go-to-students'
import { resolveRange } from '../lib/date-range'
import { anchor } from '../tour/anchors'
import { TourHelp } from '../tour/tour-help'
import { BehaviorGrid } from './behavior-grid'
import { BehaviorList } from './behavior-list'
import { DayPanel } from './day-panel'
import { KindDot } from './kind-dot'
import { RecordPanel } from './record-panel'

// A child and a day: a cell of the grid, and where a record is.
type Place = { studentId: StudentId; date: CalendarDate }

// What the panel is showing. It is one of two screens at a time, and they do different
// jobs: the day is read, and a record is written.
type PanelState =
  | { kind: 'closed' }
  // A child's day: the records on it. Opened by pressing a cell that has some.
  | ({ kind: 'day' } & Place)
  // One record, new or existing. The place is where a new one starts; a record that
  // exists starts on its own. Opened by the Record button, an empty cell, the log's pencil,
  // the handoff from the calendar -- see behaviorsOpenAt -- and from the day screen.
  | ({
      kind: 'record'
      // The record being changed, or absent for a new one.
      recordId?: BehaviorRecordId | undefined
      // Opened from the Record button, so the time it offers is the time it is.
      now: boolean
      // The day this form was reached from, where it was reached from one. Leaving the
      // form goes back there; without it, leaving the form closes the panel.
      back?: Place | undefined
    } & Place)

// What happened, in one tab and two ways of looking at it.
//
// The grid is a term at a glance: one row a child, one column a day, so the shape of a
// term is visible before any of it is read. The list is the same records as a document,
// newest first, which is what gets read out at a meeting.
//
// The grading period narrows the grid and deliberately not the list. Those are the two
// questions a teacher has -- how is this term going, and what happened with this child --
// and only the first one is about a term.
export function BehaviorsView() {
  const gb = useGradebook()
  const section = useCurrentSection()
  const layout = usePrefs((p) => p.behaviorsLayout)
  const setLayout = usePrefs((p) => p.setBehaviorsLayout)
  const rangeChoice = usePrefs((p) => p.shared.range)
  const setShared = usePrefs((p) => p.setShared)
  const goToStudents = useGoToStudents()
  const [panel, setPanel] = useState<PanelState>({ kind: 'closed' })
  const [opened, setOpened] = useState(0)

  // The calendar sending a teacher here to edit one record.
  //
  // Read during render and allowed to win over the panel's own state, rather than copied
  // into it by an effect. An effect would have to set state from inside itself, which is
  // what the compiler warns about and what the cascading render it warns of actually looked
  // like here. Read this way there is no copy to get out of step: while the handoff is set,
  // it *is* the panel, and clearing it is what closes that panel.
  //
  // Cleared by anything that ends or moves the panel -- see close and show below -- so a
  // teacher who shuts it and comes back to this tab gets the tab rather than the same record
  // again. Deliberately not persisted, for the same reason. See behaviorsOpenAt.
  const openAt = usePrefs((p) => p.behaviorsOpenAt)
  const setOpenAt = usePrefs((p) => p.setBehaviorsOpenAt)

  if (section === undefined) return null

  const terms = selectTerms(gb, section.id)
  const roster = selectRoster(gb, section.id).filter((r) => r.enrollment.status.kind === 'active')
  // The same date range every other tab reads, resolved the same way: the period today
  // falls in unless the teacher chose otherwise. See src/ui/lib/date-range.ts.
  const range = resolveRange(rangeChoice, terms)
  const model = selectBehaviorGridModel(gb, section.id, range)

  // The panel that is actually up. The handoff wins while it is set, which is what makes it
  // the panel rather than a message about one. What it hands over is a record, so it opens
  // the form.
  const shown: PanelState =
    openAt === null
      ? panel
      : {
          kind: 'record',
          studentId: openAt.studentId,
          date: openAt.date,
          recordId: openAt.recordId,
          now: false,
        }

  const close = () => {
    setPanel({ kind: 'closed' })
    setOpenAt(null)
  }
  // Putting something else in the panel. Whatever the calendar handed over is finished
  // with at that point, so the handoff is dropped and the panel is this tab's own again.
  const show = (next: PanelState) => {
    setPanel(next)
    setOpenAt(null)
  }
  // Opening the panel from outside it: a cell, the Record button, a row of the log. Counted,
  // and the count is the sheet's key, so each of these builds the sheet again and it
  // chooses its side again -- the one away from what was just pressed. Moving between the
  // panel's own two screens goes through show and keeps the sheet where it is.
  const openFresh = (next: PanelState) => {
    show(next)
    setOpened((n) => n + 1)
  }
  // A cell of the grid. One with records on it opens the day, to read them and pick one;
  // an empty one has nothing to read, so it goes straight to a new record there.
  const openCell = (studentId: StudentId, date: CalendarDate) => {
    openFresh(
      selectBehaviorDay(gb, studentId, date).length > 0
        ? { kind: 'day', studentId, date }
        : { kind: 'record', studentId, date, now: false },
    )
  }

  // A day whose child has gone from the book has nothing to show, and is not shown.
  const dayStudent = shown.kind === 'day' ? gb.students[shown.studentId] : undefined

  // Handed to whichever layout is showing, so it sits at the start of that layout's own
  // toolbar rather than in a strip of its own.
  const switcher = (
    <LayoutSwitch
      value={layout}
      onChange={setLayout}
      label={behaviors.showAs}
      tourAnchor="behaviors-layout-switch"
    />
  )

  // Opens a new record on the first child and today, which is a starting point rather than
  // a decision: both are boxes on the form, so a teacher recording something about
  // somebody else changes it there instead of closing this and hunting for the right cell.
  const record = () => {
    const first = roster[0]
    if (first === undefined) return
    openFresh({ kind: 'record', studentId: first.student.id, date: todayLocal(), now: true })
  }

  // One button, handed to whichever layout is showing. It used to be written out twice,
  // once per layout, which is how the tabs came to disagree about these buttons at all.
  const recordButton = (
    <Button
      size="sm"
      onClick={record}
      disabled={roster.length === 0}
      {...anchor('behaviors-record')}
    >
      <Plus />
      {behaviors.record}
    </Button>
  )

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Both kept once seen: see KeptPart. */}
        <KeptPart name="list" shown={layout === 'list'}>
          <BehaviorList
            sectionId={section.id}
            leading={switcher}
            // The same button the grid has. Recording is not something a teacher should
            // have to switch layouts to reach, and the form it opens chooses its own
            // child and day, so it means the same thing from either side.
            trailing={recordButton}
            // A row in the log is a record and not a day, so its pencil opens the form.
            onEdit={(studentId, date, recordId) => {
              openFresh({ kind: 'record', studentId, date, recordId, now: false })
            }}
          />
        </KeptPart>
        <KeptPart name="grid" shown={layout === 'grid'}>
          <Toolbar>
            {switcher}
            <DateFilter
              terms={terms}
              range={range}
              onChange={(next) => {
                setShared({ range: next })
              }}
            />
            <span {...anchor('behaviors-key')}>
              <KindKey />
            </span>
            <div className="flex-1" />
            {recordButton}
            <TourHelp view="behaviors" label={common.whatThisTabIsFor} />
          </Toolbar>

          {roster.length === 0 ? (
            <Empty
              title={behaviors.empty.noStudents.title}
              body={behaviors.empty.noStudents.body}
              action={
                <Button size="sm" variant="outline" onClick={goToStudents}>
                  {common.goToSetup}
                </Button>
              }
            />
          ) : (
            /* No "this class has no grading periods" screen any more. The filter above
                 is dates rather than periods, so a class that has not set any up still has
                 a grid to look at: the columns come from the days it has records on. Setup
                 is still where the app asks for periods, because grades need them. */
            <BehaviorGrid model={model} onOpenDay={openCell} />
          )}
        </KeptPart>
      </div>

      {(shown.kind === 'record' || dayStudent !== undefined) && (
        // One sheet for both screens, so going from the day to a record and back changes
        // what the panel holds rather than sliding one panel out and another in.
        <Sheet
          key={opened}
          open
          onOpenChange={(open) => {
            if (!open) close()
          }}
        >
          <SheetContent
            className="flex w-120 flex-col gap-0 sm:max-w-120"
            // Each screen puts the keyboard on its own heading. Left to itself the sheet
            // would put it on the first button inside, which on a day is a row's pencil,
            // and its tooltip would come up every time the panel opened.
            onOpenAutoFocus={(e) => {
              e.preventDefault()
            }}
          >
            {shown.kind === 'day' && dayStudent !== undefined && (
              <DayPanel
                key={`day-${shown.studentId}-${shown.date}`}
                student={dayStudent}
                date={shown.date}
                onEdit={(recordId) => {
                  const back = { studentId: shown.studentId, date: shown.date }
                  show({ kind: 'record', ...back, recordId, now: false, back })
                }}
                onRecord={() => {
                  const back = { studentId: shown.studentId, date: shown.date }
                  show({ kind: 'record', ...back, now: false, back })
                }}
                onClose={close}
              />
            )}
            {shown.kind === 'record' && (
              // Keyed by the record as well as the place, because the form is seeded at
              // mount: a second record is a second form, and a half-filled one does not
              // follow the panel to another.
              <RecordPanel
                key={`record-${shown.recordId ?? 'new'}-${shown.studentId}-${shown.date}`}
                sectionId={section.id}
                roster={roster.map((r) => r.student)}
                studentId={shown.studentId}
                date={shown.date}
                recordId={shown.recordId}
                now={shown.now}
                // Reached from a day, saving goes to the day the record is now on, which
                // is where it can be seen to have landed. Reached any other way there is
                // no day to go back to, and the panel is finished with.
                onSaved={(at) => {
                  if (shown.back === undefined) close()
                  else show({ kind: 'day', ...at })
                }}
                onCancel={() => {
                  if (shown.back === undefined) close()
                  else show({ kind: 'day', ...shown.back })
                }}
              />
            )}
          </SheetContent>
        </Sheet>
      )}
    </div>
  )
}

// Two dots and two words. The color alone says nothing to anyone who cannot see it, and
// nothing to anyone meeting the tab for the first time.
function KindKey() {
  return (
    <span className="text-muted-foreground flex items-center gap-3 text-xs">
      <span className="flex items-center gap-1.5">
        <KindDot kind="interfering" />
        {behaviors.kind.interfering}
      </span>
      <span className="flex items-center gap-1.5">
        <KindDot kind="desired" />
        {behaviors.kind.desired}
      </span>
    </span>
  )
}
