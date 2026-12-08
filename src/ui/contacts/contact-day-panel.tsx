import { Plus } from 'lucide-react'

import { common, contacts } from '@/copy'
import type { CalendarDate } from '@/domain/dates'
import type { ContactRecordId } from '@/domain/ids'
import { lastFirst } from '@/domain/names'
import type { Student } from '@/domain/schema'
import { actions, selectContactDay } from '@/store'

import { useCommit, useGradebook } from '../app-context'
import { EditAction, RemoveAction } from '../components/row-action'
import { Button } from '../components/ui/button'
import { SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '../components/ui/sheet'
import { useFocusOnMount } from '../hooks/use-focus-on-mount'
import { useHoldWhileBusy } from '../hooks/use-hold-while-busy'
import { useUndoToast } from '../hooks/use-undo-toast'
import { formatFullDate } from '../lib/format'

type Props = {
  student: Student
  date: CalendarDate
  // A row's pencil: that contact, on the panel's other screen.
  onEdit: (recordId: ContactRecordId) => void
  // A new contact for this child on this day, on the panel's other screen.
  onRecord: () => void
  onClose: () => void
}

// One student, one day: the contacts down for it.
//
// This screen is read. Nothing is typed into it: changing a contact and writing a new one
// both happen on the panel's other screen, ContactPanel, which is about one contact and
// shows no list. It is the same split the behaviors panel makes, for the same reason: on
// one screen, the boxes that chose whose day was showing also decided where a new contact
// went, and a contact's own day could not be changed at all.
//
// Drawn inside a sheet the tab owns, so moving between the two screens changes what the
// panel holds without closing and reopening it.
export function ContactDayPanel({ student, date, onEdit, onRecord, onClose }: Props) {
  const gb = useGradebook()
  const commit = useCommit()
  const undoToast = useUndoToast()

  const entries = selectContactDay(gb, student.id, date)

  // Held for as long as the panel is up, on this screen as on the other. A teacher goes
  // back and forth between the two, and a copy taken up from another computer in between
  // would change the list they are choosing a row from.
  useHoldWhileBusy(true)

  // The keyboard goes to the heading when this screen appears. See the hook.
  const heading = useFocusOnMount<HTMLHeadingElement>()

  return (
    <>
      <SheetHeader>
        <SheetTitle ref={heading} tabIndex={-1} className="outline-none">
          {lastFirst(student)}
        </SheetTitle>
        <SheetDescription>{formatFullDate(date)}</SheetDescription>
      </SheetHeader>

      <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4">
        {entries.length === 0 ? (
          <p className="text-muted-foreground text-sm">{contacts.panel.nothing}</p>
        ) : (
          <ul className="flex flex-col gap-2" aria-label={contacts.panel.recorded}>
            {entries.map((e) => (
              <li
                key={e.record.id}
                className="bg-muted/40 flex items-start gap-2 rounded-lg border p-2 text-sm"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{e.method.name}</div>
                  {/* Everything on the contact, each under the name the form gives it.
                      The screen is only this list, so a row has the room to say all of it
                      rather than squeezing it onto a line. */}
                  <dl className="mt-1.5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
                    {e.record.contacted !== undefined && (
                      <>
                        <dt className="text-muted-foreground">{contacts.panel.contacted}</dt>
                        <dd className="min-w-0">{e.record.contacted}</dd>
                      </>
                    )}
                    {e.record.note !== undefined && (
                      <>
                        <dt className="text-muted-foreground">{contacts.panel.note}</dt>
                        <dd className="min-w-0 whitespace-pre-wrap">{e.record.note}</dd>
                      </>
                    )}
                  </dl>
                </div>
                <EditAction
                  label={e.method.name}
                  onClick={() => {
                    onEdit(e.record.id)
                  }}
                />
                <RemoveAction
                  label={e.method.name}
                  onClick={() => {
                    commit((d, when) => {
                      actions.removeContactRecord(d, e.record.id, when)
                    })
                    undoToast(contacts.removed(e.method.name))
                  }}
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Arranged as the contact screen's foot is: the button that goes on to write
          something on the left, leaving on the right. */}
      <SheetFooter className="flex-row items-center justify-between">
        <Button onClick={onRecord}>
          <Plus />
          {entries.length === 0 ? contacts.panel.addTitle : contacts.panel.another}
        </Button>
        <Button variant="ghost" onClick={onClose}>
          {common.close}
        </Button>
      </SheetFooter>
    </>
  )
}
