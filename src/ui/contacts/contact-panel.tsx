import { useState } from 'react'
import { ClipboardPaste } from 'lucide-react'
import { toast } from 'sonner'

import { common, contacts } from '@/copy'
import type { CalendarDate } from '@/domain/dates'
import type { ContactMethodId, ContactRecordId, SectionId, StudentId } from '@/domain/ids'
import { lastFirst } from '@/domain/names'
import { actions, selectContactMethods, selectRoster } from '@/store'

import { useCommit, useGradebook } from '../app-context'
import { DateField } from '../components/date-field'
import { Field } from '../components/field'
import { NamePicker } from '../components/name-picker'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select'
import { SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '../components/ui/sheet'
import { Textarea } from '../components/ui/textarea'
import { useFocusOnMount } from '../hooks/use-focus-on-mount'
import { useHoldWhileBusy } from '../hooks/use-hold-while-busy'

import { formatFullDate } from '../lib/format'

type Props = {
  sectionId: SectionId
  // Where a new contact starts: the cell that was pressed, or the first student and today
  // when it was opened from the button. A contact that exists starts on its own child and
  // day instead.
  studentId: StudentId
  date: CalendarDate
  // The contact this form is about, or undefined for a new one.
  recordId?: ContactRecordId | undefined
  // The contact landed and the form is finished with. Told where, because that may not be
  // where the form started.
  onSaved: (at: { studentId: StudentId; date: CalendarDate }) => void
  onCancel: () => void
}

// The DOM types promise a clipboard always exists. It does not: a page served without
// https has none, and a browser may refuse the read. Narrowed to what is actually called
// rather than asserted onto the global, the way unsupported-browser.tsx does for writing.
type MaybeClipboard = { clipboard?: { readText?: () => Promise<string> } }

// What is on the clipboard, or undefined if it cannot be had.
//
// A read rather than a paste event, which is the opposite of the choice the score grid
// makes. That grid is handed a real ClipboardEvent because the teacher pressed Ctrl+V into
// it, and an event carries the clipboard with it for free. Here there is no such event: the
// teacher pressed a button, not a paste, so asking for the clipboard outright is the only
// route. The cost is that it is asynchronous and may prompt for permission the first time.
async function readClipboard(): Promise<string | undefined> {
  const clipboard = (navigator as unknown as MaybeClipboard).clipboard
  const read = clipboard?.readText
  if (clipboard === undefined || read === undefined) return undefined
  try {
    return await read.call(clipboard)
  } catch {
    return undefined
  }
}

// One contact: a new one being written, or one that exists being changed.
//
// The other screen of the panel is the day, which lists what is down and writes nothing.
// This one is the form and lists nothing. See ContactDayPanel.
//
// Which child and which day are boxes on the form like any other, and they belong to the
// contact. On a new one they say where it will land, which matters because contact home is
// written up in a free period, for whichever child it was, often for a call made the day
// before. On one that exists, changing either moves it, which is how a contact written in
// the wrong cell of the grid is put right.
//
// Drawn inside a sheet the tab owns, so moving between the two screens changes what the
// panel holds without closing and reopening it.
export function ContactPanel({
  sectionId,
  studentId: startStudentId,
  date: startDate,
  recordId,
  onSaved,
  onCancel,
}: Props) {
  const gb = useGradebook()
  const commit = useCommit()

  const methods = selectContactMethods(gb, sectionId)

  // The contact as it was when the form opened, which is what every box is seeded from.
  //
  // Seeded rather than filled in afterwards by an effect: setting state from one is what
  // the compiler warns about, and the panel is keyed by the contact, so a second contact
  // is a second form.
  //
  // Absent where the contact has gone from the book between the press and the panel
  // opening. The form is then a new one on the child and day it was opened with.
  const [opening] = useState(() =>
    recordId === undefined ? undefined : gb.contactRecords[recordId],
  )
  const editing = opening?.id

  const [studentId, setStudentId] = useState<StudentId>(opening?.studentId ?? startStudentId)
  const [date, setDate] = useState<CalendarDate>(opening?.date ?? startDate)
  const [methodId, setMethodId] = useState<ContactMethodId | undefined>(opening?.methodId)
  const [contacted, setContacted] = useState<string>(opening?.contacted ?? '')
  const [note, setNote] = useState<string>(opening?.note ?? '')

  // For as long as this form is on screen. Everything in it -- who it is about, the words
  // the teacher is writing -- was taken from the gradebook as it was when it opened. See
  // useHoldWhileBusy.
  useHoldWhileBusy(true)

  // The keyboard goes to the heading when this screen appears. See the hook.
  const heading = useFocusOnMount<HTMLHeadingElement>()

  const student = gb.students[studentId]
  // Active students only, matching the grid the panel opens over, and the child the
  // contact is about where they are no longer one of them. Without them the box would open
  // a contact for a child who has left showing nobody.
  const active = selectRoster(gb, sectionId)
    .filter((r) => r.enrollment.status.kind === 'active')
    .map((r) => r.student)
  const students =
    student === undefined || active.some((s) => s.id === student.id) ? active : [...active, student]

  // The form made ready for the next contact. The child and the day stay, because the
  // next one is usually written up in the same sitting.
  const clear = () => {
    setMethodId(undefined)
    setContacted('')
    setNote('')
  }

  // The clipboard onto the end of the note, on its own line where there are already words.
  //
  // Added rather than written over, because the note is the one box on this form a teacher
  // has usually started before they reach for the clipboard: a call gets written up from
  // memory and then the email it was about gets pasted under it. Appending in the updater
  // rather than off `note` keeps that true if a second press lands before React has
  // redrawn.
  const pasteIntoNote = async () => {
    const text = await readClipboard()
    if (text === undefined || text === '') {
      toast.error(contacts.panel.notePasteFailed)
      return
    }
    setNote((current) => (current === '' ? text : `${current}\n${text}`))
  }

  // thenFinish says which of the two endings this is. Saving is the same act either way,
  // so the only difference is what happens after the contact lands: the form is finished
  // with, or it blanks and waits for the next one.
  const save = (thenFinish: boolean) => {
    if (methodId === undefined) return
    const fields = {
      contacted: contacted.trim() === '' ? undefined : contacted.trim(),
      note: note.trim() === '' ? undefined : note.trim(),
    }
    commit((d, when) => {
      if (editing !== undefined) {
        // Every optional field goes across, present or absent, so clearing one in the form
        // clears it on the record. updateContactRecord removes rather than stores an
        // absent field, which is what lets a cleared note survive a trip to a file.
        //
        // The child and the day go across with them. They are what the two boxes at the
        // top of the form hold, and a contact moved there is moved here.
        actions.updateContactRecord(d, editing, { studentId, date, methodId, ...fields }, when)
        return
      }
      actions.addContactRecord(
        d,
        {
          studentId,
          methodId,
          date,
          ...(fields.contacted === undefined ? {} : { contacted: fields.contacted }),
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
          {editing === undefined ? contacts.panel.addTitle : contacts.panel.editTitle}
        </SheetTitle>
        {/* The child and the day in words, following the two boxes below. A date typed as
            three numbers is easy to get a day out; the weekday beside it is what shows. */}
        <SheetDescription>
          {contacts.panel.about(
            student === undefined ? contacts.log.departed : lastFirst(student),
            formatFullDate(date),
          )}
        </SheetDescription>
      </SheetHeader>

      <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4">
        {/* Who and when first, because they say what the rest of the form is about. */}
        <div className="grid grid-cols-2 gap-3">
          <Field label={common.student} htmlFor="contact-student">
            <Select
              value={studentId}
              onValueChange={(v) => {
                setStudentId(v as StudentId)
              }}
            >
              <SelectTrigger id="contact-student" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {students.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {lastFirst(s)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label={contacts.panel.date} htmlFor="contact-date">
            {/* A contact is always on some day, so an emptied field leaves it on the one
                it was on. */}
            <DateField
              id="contact-date"
              value={date}
              onChange={(next) => {
                if (next !== undefined) setDate(next)
              }}
            />
          </Field>
        </div>

        <Field label={common.contactMethod}>
          <NamePicker
            placeholder={contacts.panel.chooseMethod}
            options={methods.map((m) => ({ id: m.method.id, name: m.method.name }))}
            value={methodId}
            onPick={(id) => {
              setMethodId(id as ContactMethodId | undefined)
            }}
            onAdd={(name) => {
              let created: ContactMethodId | undefined
              commit((d, when) => {
                created = actions.findOrCreateContactMethod(d, sectionId, name, when)
              })
              setMethodId(created)
            }}
          />
        </Field>

        <Field label={contacts.panel.contacted} htmlFor="contact-who">
          <Input
            id="contact-who"
            value={contacted}
            onChange={(e) => {
              setContacted(e.target.value)
            }}
          />
        </Field>

        {/* Paste sits at the top right of the note box, opposite its label, rather
                than underneath it. See Field's `action`. */}
        <Field
          label={contacts.panel.note}
          htmlFor="contact-note"
          action={
            <Button
              variant="outline"
              size="xs"
              aria-label={contacts.panel.pasteNoteLabel}
              onClick={() => {
                void pasteIntoNote()
              }}
            >
              <ClipboardPaste />
              {contacts.panel.pasteNote}
            </Button>
          }
        >
          <Textarea
            id="contact-note"
            className="w-full"
            rows={4}
            value={note}
            onChange={(e) => {
              setNote(e.target.value)
            }}
          />
        </Field>
      </div>

      {/* One row across the foot, arranged as the behavior form's is: saving on the left,
            leaving on the right. The two forms are the same shape doing the same job, and a
            teacher who has learned the footer of one should meet it unchanged on the other.
            Only the method blocks saving. Everything else on the form is something a
            teacher fills in when they have it and leaves alone when they do not. */}
      <SheetFooter className="flex-row items-center justify-between">
        <div className="flex min-w-0 items-center gap-2">
          <Button
            onClick={() => {
              save(true)
            }}
            disabled={methodId === undefined}
          >
            {common.save}
          </Button>
          {/* Only while writing a new one. "And record another" means nothing when the
                form is open on a contact that already exists. */}
          {editing === undefined ? (
            <Button
              variant="outline"
              onClick={() => {
                save(false)
              }}
              disabled={methodId === undefined}
            >
              {contacts.panel.addAndContinue}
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
