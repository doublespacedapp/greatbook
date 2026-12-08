import { useState } from 'react'

import { behaviors, common } from '@/copy'
import { type CalendarDate, type TimeOfDay, nowTimeLocal } from '@/domain/dates'
import type {
  AntecedentId,
  BehaviorId,
  BehaviorRecordId,
  ConsequenceId,
  SectionId,
  StudentId,
} from '@/domain/ids'
import { lastFirst } from '@/domain/names'
import type { BehaviorKind, Student } from '@/domain/schema'
import { actions, selectAntecedents, selectBehaviors, selectConsequences } from '@/store'

import { useCommit, useGradebook } from '../app-context'
import { DateField } from '../components/date-field'
import { Field } from '../components/field'
import { NameChips } from '../components/name-chips'
import { NamePicker } from '../components/name-picker'
import { TimeField } from '../components/time-field'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '../components/ui/sheet'
import { Textarea } from '../components/ui/textarea'
import { useFocusOnMount } from '../hooks/use-focus-on-mount'
import { useHoldWhileBusy } from '../hooks/use-hold-while-busy'
import { formatFullDate } from '../lib/format'

import { KindDot } from './kind-dot'

type Props = {
  sectionId: SectionId
  // Who it could be about: the class, to choose from.
  roster: Student[]
  // Where a new record starts: the cell that was pressed, or the first child and today.
  // A record that exists starts on its own child and day instead.
  studentId: StudentId
  date: CalendarDate
  // The record this form is about, or undefined for a new one.
  recordId?: BehaviorRecordId | undefined
  // True when the panel was opened from the Record button rather than from a cell, which
  // is the only difference between the two: one is happening now, the other is being
  // written up.
  now: boolean
  // The record landed and the form is finished with. Told where, because that may not be
  // where the form started.
  onSaved: (at: { studentId: StudentId; date: CalendarDate }) => void
  onCancel: () => void
}

// One record: a new one being written, or one that exists being changed.
//
// The other screen of the panel is the day, which lists what is down and writes nothing.
// This one is the form and lists nothing. See DayPanel.
//
// Which child and which day are boxes on the form like any other, and they belong to the
// record: on a new one they say where it will land, and on one that exists changing either
// moves it. That is how a record written in the wrong cell of the grid is put right.
//
// Drawn inside a sheet the tab owns, so moving between the two screens changes what the
// panel holds without closing and reopening it.
export function RecordPanel({
  sectionId,
  roster,
  studentId: startStudentId,
  date: startDate,
  recordId,
  now,
  onSaved,
  onCancel,
}: Props) {
  const gb = useGradebook()
  const commit = useCommit()

  const behaviorOptions = selectBehaviors(gb, sectionId)
  const antecedents = selectAntecedents(gb, sectionId)
  const consequences = selectConsequences(gb, sectionId)

  // The record as it was when the form opened, which is what every box is seeded from.
  //
  // Seeded rather than filled in afterwards by an effect: setting state from one is what
  // the compiler warns about, and the panel is keyed by the record, so a second record is
  // a second form.
  //
  // Absent where the record has gone from the book between the press and the panel opening.
  // The form is then a new one on the child and day it was opened with.
  const [opening] = useState(() =>
    recordId === undefined ? undefined : gb.behaviorRecords[recordId],
  )
  const editing = opening?.id

  const [studentId, setStudentId] = useState<StudentId>(opening?.studentId ?? startStudentId)
  const [date, setDate] = useState<CalendarDate>(opening?.date ?? startDate)
  const [behaviorIds, setBehaviorIds] = useState<BehaviorId[]>(() => [
    ...(opening?.behaviorIds ?? []),
  ])
  const [antecedentIds, setAntecedentIds] = useState<AntecedentId[]>(() => [
    ...(opening?.antecedentIds ?? []),
  ])
  const [consequenceIds, setConsequenceIds] = useState<ConsequenceId[]>(() => [
    ...(opening?.consequenceIds ?? []),
  ])
  // Opened from the Record button, the time is now, because that is when it happened.
  // Opened from a cell in October, there is no honest time to offer. Opened on a record, its
  // own time, which may be none.
  //
  // A TimeOfDay rather than the text of a box: the field below holds its own half-typed
  // characters and hands up either a time or nothing, so undefined here means one thing
  // only, which is that no time was noted.
  const [time, setTime] = useState<TimeOfDay | undefined>(
    opening === undefined ? (now ? nowTimeLocal() : undefined) : opening.timeOfDay,
  )
  const [minutes, setMinutes] = useState<string>(
    opening?.minutes === undefined ? '' : String(opening.minutes),
  )
  const [note, setNote] = useState<string>(opening?.note ?? '')

  // For as long as this form is on screen.
  //
  // The app goes and looks at the copies it keeps every minute or so and takes up work
  // another computer did. This form is half-filled work the app has not been given yet,
  // and everything in it was read from the gradebook as it was when it opened: the names
  // in the three pickers included. A copy taken up underneath it re-reads those lists from
  // a document that was written somewhere else, so a name the teacher added a minute ago
  // on this computer is simply not in them.
  useHoldWhileBusy(true)

  // The keyboard goes to the heading when this screen appears. See the hook.
  const heading = useFocusOnMount<HTMLHeadingElement>()

  const student = gb.students[studentId]
  // The class, and the child the record is about where they are no longer in it. Without
  // them the picker would open a record for a child who has left showing nobody.
  const students =
    student === undefined || roster.some((s) => s.id === student.id) ? roster : [...roster, student]

  // The form made ready for the next record. The child and the day stay, because the next
  // one is usually about the same morning.
  const clear = () => {
    setBehaviorIds([])
    setAntecedentIds([])
    setConsequenceIds([])
    setTime(now ? nowTimeLocal() : undefined)
    setMinutes('')
    setNote('')
  }

  // thenFinish says which of the two endings this is. Saving is the same act either way,
  // so the only difference is what happens after the record lands: the form is finished
  // with, or it blanks and waits for the next one.
  const save = (thenFinish: boolean) => {
    if (behaviorIds.length === 0) return
    const parsedMinutes = Number(minutes)
    const keepMinutes = minutes.trim() !== '' && Number.isFinite(parsedMinutes) && parsedMinutes > 0
    const fields = {
      timeOfDay: time,
      minutes: keepMinutes ? Math.round(parsedMinutes) : undefined,
      antecedentIds: nonEmpty(antecedentIds),
      consequenceIds: nonEmpty(consequenceIds),
      note: note.trim() === '' ? undefined : note.trim(),
    }
    commit((d, when) => {
      if (editing !== undefined) {
        // Every optional field goes across, present or absent, so clearing one in the form
        // clears it on the record. updateBehaviorRecord removes rather than stores an
        // absent field, which is what lets a cleared duration survive a trip to a file.
        //
        // The child and the day go across with them. They are what the two boxes at the
        // top of the form hold, and a record moved there is moved here.
        actions.updateBehaviorRecord(d, editing, { studentId, date, behaviorIds, ...fields }, when)
        return
      }
      actions.addBehaviorRecord(
        d,
        {
          studentId,
          behaviorIds,
          date,
          ...(fields.timeOfDay === undefined ? {} : { timeOfDay: fields.timeOfDay }),
          ...(fields.minutes === undefined ? {} : { minutes: fields.minutes }),
          ...(fields.antecedentIds === undefined ? {} : { antecedentIds: fields.antecedentIds }),
          ...(fields.consequenceIds === undefined ? {} : { consequenceIds: fields.consequenceIds }),
          ...(fields.note === undefined ? {} : { note: fields.note }),
        },
        when,
      )
    })
    if (thenFinish) {
      onSaved({ studentId, date })
      return
    }
    clear()
  }

  return (
    <>
      <SheetHeader>
        <SheetTitle ref={heading} tabIndex={-1} className="outline-none">
          {editing === undefined ? behaviors.panel.addTitle : behaviors.panel.editTitle}
        </SheetTitle>
        {/* The child and the day in words, following the two boxes below. A date typed as
            three numbers is easy to get a day out; the weekday beside it is what shows. */}
        <SheetDescription>
          {behaviors.panel.about(
            student === undefined ? behaviors.log.departed : lastFirst(student),
            formatFullDate(date),
          )}
        </SheetDescription>
      </SheetHeader>

      <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4">
        {/* Who and when first, because they say what the rest of the form is about. */}
        <div className="grid grid-cols-2 gap-3">
          <Field label={common.student}>
            <NamePicker
              placeholder={behaviors.panel.chooseStudent}
              label={common.student}
              options={students.map((s) => ({ id: s.id, name: lastFirst(s) }))}
              value={studentId}
              onPick={(id) => {
                if (id !== undefined) setStudentId(id as StudentId)
              }}
            />
          </Field>
          <Field label={behaviors.panel.date} htmlFor="behavior-date">
            {/* A record is always on some day, so an emptied field leaves it on the one it
                was on. */}
            <DateField
              id="behavior-date"
              value={date}
              onChange={(next) => {
                if (next !== undefined) setDate(next)
              }}
            />
          </Field>
        </div>

        {/* As many behaviors as the moment had, like the two fields under it. A child
            who called out, left their seat and refused the work did all three at once,
            and three records would say it happened three times. */}
        <Field label={common.behaviors}>
          <NameChips
            placeholder={behaviors.panel.chooseBehavior}
            label={common.behaviors}
            options={behaviorOptions.map((b) => ({
              id: b.behavior.id,
              name: b.behavior.name,
              icon: <KindDot kind={b.behavior.kind} />,
            }))}
            values={behaviorIds}
            onChange={(ids) => {
              setBehaviorIds(ids as BehaviorId[])
            }}
            // A behavior cannot exist without a kind, so the one add row becomes two
            // and the teacher settles what the new name means as they add it.
            addChoices={(['interfering', 'desired'] as const).map((kind) => ({
              key: kind,
              label: behaviors.picker.asKind(kind),
              icon: <KindDot kind={kind} />,
            }))}
            onAdd={(name, choice) => {
              let created: BehaviorId | undefined
              commit((d, when) => {
                created = actions.findOrCreateBehavior(
                  d,
                  sectionId,
                  name,
                  choice as BehaviorKind,
                  when,
                )
              })
              return created
            }}
          />
        </Field>

        <Field label={common.antecedents}>
          <NameChips
            placeholder={behaviors.panel.chooseAntecedent}
            label={common.antecedents}
            options={antecedents.map((a) => ({ id: a.antecedent.id, name: a.antecedent.name }))}
            values={antecedentIds}
            onChange={(ids) => {
              setAntecedentIds(ids as AntecedentId[])
            }}
            onAdd={(name) => {
              let created: AntecedentId | undefined
              commit((d, when) => {
                created = actions.findOrCreateAntecedent(d, sectionId, name, when)
              })
              return created
            }}
          />
        </Field>

        <Field label={common.consequences}>
          <NameChips
            placeholder={behaviors.panel.chooseConsequence}
            label={common.consequences}
            options={consequences.map((c) => ({
              id: c.consequence.id,
              name: c.consequence.name,
            }))}
            values={consequenceIds}
            onChange={(ids) => {
              setConsequenceIds(ids as ConsequenceId[])
            }}
            onAdd={(name: string) => {
              let created: ConsequenceId | undefined
              commit((d, when) => {
                created = actions.findOrCreateConsequence(d, sectionId, name, when)
              })
              return created
            }}
          />
        </Field>

        {/* The time takes the whole row. It is five controls rather than one box, and
            squeezed into half a sheet the AM/PM pair is the part that wraps -- which
            is the same segment the native control used to hide. */}
        <Field label={behaviors.panel.time} htmlFor="behavior-time">
          <TimeField id="behavior-time" value={time} onChange={setTime} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={behaviors.panel.minutes} htmlFor="behavior-minutes">
            <Input
              id="behavior-minutes"
              type="number"
              min={1}
              inputMode="numeric"
              value={minutes}
              onChange={(e) => {
                setMinutes(e.target.value)
              }}
            />
          </Field>
        </div>

        <Field label={behaviors.panel.note} htmlFor="behavior-note">
          <Textarea
            id="behavior-note"
            rows={3}
            value={note}
            onChange={(e) => {
              setNote(e.target.value)
            }}
          />
        </Field>
      </div>

      {/* One row across the foot: what saving does on the left, leaving on the right.
          Side by side they read as what they are -- the endings that write something, and
          the one that does not. Only the behavior blocks saving. Everything else on the
          form is something a teacher fills in when they have it and leaves alone when they
          do not. */}
      <SheetFooter className="flex-row items-center justify-between">
        <div className="flex min-w-0 items-center gap-2">
          <Button
            onClick={() => {
              save(true)
            }}
            disabled={behaviorIds.length === 0}
          >
            {common.save}
          </Button>
          {/* Only while writing a new one. "And record another" means nothing when the
              form is open on a record that already exists. */}
          {editing === undefined ? (
            <Button
              variant="outline"
              onClick={() => {
                save(false)
              }}
              disabled={behaviorIds.length === 0}
            >
              {behaviors.panel.addAndContinue}
            </Button>
          ) : null}
        </div>
        {/* Always there, and always leaving the form without writing: back to the day it
            was reached from, or out of the panel where it was not reached from one. */}
        <Button variant="ghost" onClick={onCancel}>
          {common.cancel}
        </Button>
      </SheetFooter>
    </>
  )
}

// The schema keeps a list of names only when there is one, so an empty one is absent
// rather than stored: "nothing was recorded before it" and "an empty list was recorded
// before it" are the same fact and should be the same record.
function nonEmpty<T>(values: T[]): T[] | undefined {
  return values.length === 0 ? undefined : values
}
