import type { ReactNode } from 'react'
import { Plus } from 'lucide-react'

import { behaviors, common, list } from '@/copy'
import type { CalendarDate } from '@/domain/dates'
import type { BehaviorRecordId } from '@/domain/ids'
import { lastFirst } from '@/domain/names'
import type { Student } from '@/domain/schema'
import { actions, selectBehaviorDay } from '@/store'

import { useCommit, useGradebook } from '../app-context'
import { EditAction, RemoveAction } from '../components/row-action'
import { Button } from '../components/ui/button'
import { SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '../components/ui/sheet'
import { useFocusOnMount } from '../hooks/use-focus-on-mount'
import { useHoldWhileBusy } from '../hooks/use-hold-while-busy'
import { useUndoToast } from '../hooks/use-undo-toast'
import { formatDuration, formatFullDate, formatTimeOfDay } from '../lib/format'

import { KindDot } from './kind-dot'

// One labelled line of a row: what it is on the left, what the record says on the right.
function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </>
  )
}

type Props = {
  student: Student
  date: CalendarDate
  // A row's pencil: that record, on the panel's other screen.
  onEdit: (recordId: BehaviorRecordId) => void
  // A new record for this child on this day, on the panel's other screen.
  onRecord: () => void
  onClose: () => void
}

// One student, one day: what is down for it.
//
// The day is the unit because that is how a teacher remembers. Nobody recalls a Tuesday in
// March; they recall that this was a bad morning, and the day is the smallest thing they
// can be asked about and answer honestly.
//
// This screen is read. Nothing is typed into it: changing a record and writing a new one
// both happen on the panel's other screen, RecordPanel, which is about one record and
// shows no list. The two used to be one screen, with the boxes that chose whose day was
// showing also deciding where a new record went, and a record's own day could not be
// changed from it at all.
//
// Drawn inside a sheet the tab owns, so moving between the two screens changes what the
// panel holds without closing and reopening it.
export function DayPanel({ student, date, onEdit, onRecord, onClose }: Props) {
  const gb = useGradebook()
  const commit = useCommit()
  const undoToast = useUndoToast()

  const entries = selectBehaviorDay(gb, student.id, date)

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
          <p className="text-muted-foreground text-sm">{behaviors.panel.nothing}</p>
        ) : (
          <ul className="flex flex-col gap-2" aria-label={behaviors.panel.recorded}>
            {entries.map((e) => (
              <li
                key={e.record.id}
                className="bg-muted/40 flex items-start gap-2 rounded-lg border p-2 text-sm"
              >
                <div className="min-w-0 flex-1">
                  {/* A dot beside each name rather than one at the head of the row: a
                      record can name a desired behavior and an interfering one, and a
                      single dot would have to pick one of them to be the truth. */}
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                    {e.behaviors.map((b) => (
                      <span key={b.id} className="flex items-center gap-1.5 font-medium">
                        <KindDot kind={b.kind} />
                        {b.name}
                      </span>
                    ))}
                  </div>
                  {/* Everything on the record, each under the name the form gives it. The
                      screen is only this list, so a row has the room to say all of it
                      rather than squeezing it onto a line. */}
                  <dl className="mt-1.5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
                    {e.record.timeOfDay !== undefined && (
                      <Detail label={behaviors.panel.time}>
                        <span className="tabular-nums">{formatTimeOfDay(e.record.timeOfDay)}</span>
                      </Detail>
                    )}
                    {e.record.minutes !== undefined && (
                      <Detail label={behaviors.panel.lasted}>
                        {formatDuration(e.record.minutes)}
                      </Detail>
                    )}
                    {e.antecedents.length > 0 && (
                      <Detail label={common.antecedents}>
                        {list(e.antecedents.map((a) => a.name))}
                      </Detail>
                    )}
                    {e.consequences.length > 0 && (
                      <Detail label={common.consequences}>
                        {list(e.consequences.map((c) => c.name))}
                      </Detail>
                    )}
                    {e.record.note !== undefined && (
                      <Detail label={behaviors.panel.note}>
                        <span className="whitespace-pre-wrap">{e.record.note}</span>
                      </Detail>
                    )}
                  </dl>
                </div>
                <EditAction
                  label={list(e.behaviors.map((b) => b.name))}
                  onClick={() => {
                    onEdit(e.record.id)
                  }}
                />
                <RemoveAction
                  label={list(e.behaviors.map((b) => b.name))}
                  onClick={() => {
                    commit((d, when) => {
                      actions.removeBehaviorRecord(d, e.record.id, when)
                    })
                    undoToast(behaviors.removed(list(e.behaviors.map((b) => b.name))))
                  }}
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Arranged as the record screen's foot is: the button that goes on to write
          something on the left, leaving on the right. */}
      <SheetFooter className="flex-row items-center justify-between">
        <Button onClick={onRecord}>
          <Plus />
          {entries.length === 0 ? behaviors.panel.addTitle : behaviors.panel.another}
        </Button>
        <Button variant="ghost" onClick={onClose}>
          {common.close}
        </Button>
      </SheetFooter>
    </>
  )
}
