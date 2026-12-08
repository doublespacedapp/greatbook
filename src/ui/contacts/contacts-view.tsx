import { useState } from 'react'
import { Plus } from 'lucide-react'

import { common, contacts } from '@/copy'
import { type CalendarDate, todayLocal } from '@/domain/dates'
import type { ContactRecordId, StudentId } from '@/domain/ids'
import { selectContactDay, selectContactGridModel, selectRoster, selectTerms } from '@/store'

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
import { ContactDayPanel } from './contact-day-panel'
import { ContactGrid } from './contact-grid'
import { ContactList } from './contact-list'
import { ContactPanel } from './contact-panel'

// A child and a day: a cell of the grid, and where a contact is.
type Place = { studentId: StudentId; date: CalendarDate }

// What the panel is showing. It is one of two screens at a time, and they do different
// jobs: the day is read, and a contact is written.
type PanelState =
  | { kind: 'closed' }
  // A child's day: the contacts on it. Opened by pressing a cell that has some.
  | ({ kind: 'day' } & Place)
  // One contact, new or existing. The place is where a new one starts; a contact that
  // exists starts on its own. Opened by the Record button, an empty cell, the log's pencil,
  // and from the day screen.
  | ({
      kind: 'record'
      // The contact being changed, or absent for a new one.
      recordId?: ContactRecordId | undefined
      // The day this form was reached from, where it was reached from one. Leaving the
      // form goes back there; without it, leaving the form closes the panel.
      back?: Place | undefined
    } & Place)

// Who has been contacted, in one tab and two ways of looking at it.
//
// The grid is a term at a glance, with every child's last contact beside their name, which
// is the one question a log like this exists to answer: who have I not reached. The list is
// the same records as a document, newest first, which is what gets read out at a meeting.
//
// The grading period narrows the grid and deliberately not the list, as on the behaviors
// tab. Those are the two questions a teacher has -- how is this term going, and what
// happened with this child -- and only the first one is about a term.
export function ContactsView() {
  const gb = useGradebook()
  const section = useCurrentSection()
  const layout = usePrefs((p) => p.contactsLayout)
  const setLayout = usePrefs((p) => p.setContactsLayout)
  const rangeChoice = usePrefs((p) => p.shared.range)
  const setShared = usePrefs((p) => p.setShared)
  const goToStudents = useGoToStudents()
  const [panel, setPanel] = useState<PanelState>({ kind: 'closed' })
  const [opened, setOpened] = useState(0)
  if (section === undefined) return null

  const terms = selectTerms(gb, section.id)
  const roster = selectRoster(gb, section.id).filter((r) => r.enrollment.status.kind === 'active')
  // The same date range every other tab reads, resolved the same way: the period today
  // falls in unless the teacher chose otherwise. See src/ui/lib/date-range.ts.
  const range = resolveRange(rangeChoice, terms)
  const model = selectContactGridModel(gb, section.id, range)

  const close = () => {
    setPanel({ kind: 'closed' })
  }
  // Opening the panel from outside it: a cell, the Record button, a row of the log. Counted,
  // and the count is the sheet's key, so each of these builds the sheet again and it
  // chooses its side again -- the one away from what was just pressed. Moving between the
  // panel's own two screens sets the panel alone and keeps the sheet where it is.
  const openFresh = (next: PanelState) => {
    setPanel(next)
    setOpened((n) => n + 1)
  }
  // A cell of the grid. One with contacts on it opens the day, to read them and pick one;
  // an empty one has nothing to read, so it goes straight to a new contact there.
  const openCell = (studentId: StudentId, date: CalendarDate) => {
    openFresh(
      selectContactDay(gb, studentId, date).length > 0
        ? { kind: 'day', studentId, date }
        : { kind: 'record', studentId, date },
    )
  }

  // A day whose child has gone from the book has nothing to show, and is not shown.
  const dayStudent = panel.kind === 'day' ? gb.students[panel.studentId] : undefined

  // Handed to whichever layout is showing, so it sits at the start of that layout's own
  // toolbar rather than in a strip of its own.
  const switcher = (
    <LayoutSwitch
      value={layout}
      onChange={setLayout}
      label={contacts.showAs}
      tourAnchor="contacts-layout-switch"
    />
  )

  const record = () => {
    const first = roster[0]
    if (first === undefined) return
    openFresh({ kind: 'record', studentId: first.student.id, date: todayLocal() })
  }

  // One button, handed to whichever layout is showing, so the two layouts cannot drift
  // apart the way they had: the list had no way to record a contact at all.
  const recordButton = (
    <Button
      size="sm"
      onClick={record}
      disabled={roster.length === 0}
      {...anchor('contacts-record')}
    >
      <Plus />
      {contacts.record}
    </Button>
  )

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Both kept once seen: see KeptPart. */}
        <KeptPart name="list" shown={layout === 'list'}>
          <ContactList
            sectionId={section.id}
            leading={switcher}
            trailing={recordButton}
            // A row in the log is a contact and not a day, so its pencil opens the form.
            onEdit={(studentId, date, recordId) => {
              openFresh({ kind: 'record', studentId, date, recordId })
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
            <div className="flex-1" />
            {recordButton}
            <TourHelp view="contacts" label={common.whatThisTabIsFor} />
          </Toolbar>

          {roster.length === 0 ? (
            <Empty
              title={contacts.empty.noStudents.title}
              body={contacts.empty.noStudents.body}
              action={
                <Button size="sm" variant="outline" onClick={goToStudents}>
                  {common.goToSetup}
                </Button>
              }
            />
          ) : (
            /* No "this class has no grading periods" screen any more, for the reason the
                 behaviors tab no longer has one: the filter above is dates rather than
                 periods, so a class that has not set any up still has a grid to look at. */
            <ContactGrid model={model} onOpenDay={openCell} />
          )}
        </KeptPart>
      </div>

      {(panel.kind === 'record' || dayStudent !== undefined) && (
        // One sheet for both screens, so going from the day to a contact and back changes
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
            {panel.kind === 'day' && dayStudent !== undefined && (
              <ContactDayPanel
                key={`day-${panel.studentId}-${panel.date}`}
                student={dayStudent}
                date={panel.date}
                onEdit={(recordId) => {
                  const back = { studentId: panel.studentId, date: panel.date }
                  setPanel({ kind: 'record', ...back, recordId, back })
                }}
                onRecord={() => {
                  const back = { studentId: panel.studentId, date: panel.date }
                  setPanel({ kind: 'record', ...back, back })
                }}
                onClose={close}
              />
            )}
            {panel.kind === 'record' && (
              // Keyed on where it was opened rather than on what it is showing, because
              // the form takes the child and the day from there and then owns both. The
              // contact is part of the key too, because the form is seeded at mount: a
              // second contact is a second form.
              <ContactPanel
                key={`record-${panel.recordId ?? 'new'}-${panel.studentId}-${panel.date}`}
                sectionId={section.id}
                studentId={panel.studentId}
                date={panel.date}
                recordId={panel.recordId}
                // Reached from a day, saving goes to the day the contact is now on, which
                // is where it can be seen to have landed. Reached any other way there is
                // no day to go back to, and the panel is finished with.
                onSaved={(at) => {
                  if (panel.back === undefined) close()
                  else setPanel({ kind: 'day', ...at })
                }}
                onCancel={() => {
                  if (panel.back === undefined) close()
                  else setPanel({ kind: 'day', ...panel.back })
                }}
              />
            )}
          </SheetContent>
        </Sheet>
      )}
    </div>
  )
}
