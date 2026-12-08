import { useState } from 'react'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'

import { common, firstRun, setup } from '@/copy'
import { CalendarDate } from '@/domain/dates'
import type { SubjectId } from '@/domain/ids'
import type { TermDraft } from '@/domain/transfer'

import { AddRow } from '../components/add-row'
import { ACTION_ALIGN } from '../components/list-columns'
import { DateField } from '../components/date-field'
import { EmojiPicker } from '../components/emoji-picker'
import { ProposedDate } from '../components/proposed-date'
import { RemoveAction } from '../components/row-action'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'

// The small pieces the setup steps are built from.
//
// The two lists here are the wizard's subjects and its grading periods, and they are the
// same lists Setup shows once the gradebook is open: the same card, the same tracks, the
// same add row at the bottom, and the same words. They were a flex column of boxes and a
// ghost button that appended an empty row, which is a second way of saying the same
// thing to a teacher who is about to meet the first way.
//
// What they cannot share is the writing. Setup edits a gradebook and commits each field
// as it is left; nothing exists here yet, so these hold drafts and hand them back.

// One definition of a grading period being typed, shared with the reconciliation a
// template goes through, so a row here and a row there cannot come to mean different
// things.
export type { TermDraft }

// A subject row. fromId is the template's subject this row started as, when the wizard
// was opened from a template, so renaming one is a rename rather than a second subject.
// The color is not asked for here; it is chosen when the class is written.
export type SubjectDraft = { fromId?: SubjectId; name: string; symbol: string }

export function ShapeOption({
  selected,
  onSelect,
  title,
  body,
}: {
  selected: boolean
  onSelect: () => void
  title: string
  body: string
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={
        'flex items-start gap-3 rounded-lg border p-3.5 text-left ' +
        (selected ? 'border-primary bg-accent' : 'border-input hover:bg-muted/50')
      }
    >
      <span
        className={
          'mt-0.5 size-4 flex-none rounded-full border ' +
          (selected ? 'border-primary bg-card border-[5px]' : 'border-input bg-card')
        }
      />
      <span>
        <span className="block text-sm font-semibold">{title}</span>
        <span className="text-muted-foreground block text-sm">{body}</span>
      </span>
    </button>
  )
}

// Setup's subject list without the two columns that have nothing to hold yet: a color,
// which is worked out when the class is written, and what the subject is used for, which
// is nothing until there is a class to use it in.
const subjectCols = 'grid-cols-[3rem_minmax(0,1fr)_5rem]'

export function SubjectList({
  subjects,
  onChange,
  canAdd,
}: {
  subjects: SubjectDraft[]
  onChange: (next: SubjectDraft[]) => void
  // A teacher who said they teach one subject to several classes is setting up one
  // subject, so there is no row to add.
  canAdd: boolean
}) {
  const [draft, setDraft] = useState<SubjectDraft>({ name: '', symbol: '' })

  const add = () => {
    if (draft.name.trim() === '') return
    onChange([...subjects, draft])
    setDraft({ name: '', symbol: '' })
  }

  return (
    <div className="bg-card rounded-lg border">
      <div
        className={`grid ${subjectCols} text-muted-foreground items-center gap-2 border-b px-3 py-1.5 text-xs`}
      >
        <span>{common.symbol}</span>
        <span>{common.name}</span>
        <span />
      </div>
      {subjects.map((s, i) => (
        <div
          key={i}
          className={`grid ${subjectCols} items-center gap-2 border-b px-3 py-1 last:border-b-0`}
        >
          <EmojiPicker
            value={s.symbol === '' ? undefined : s.symbol}
            aria-label={common.symbol}
            onChange={(symbol) => {
              onChange(subjects.map((x, j) => (j === i ? { ...x, symbol: symbol ?? '' } : x)))
            }}
          />
          <Input
            value={s.name}
            aria-label={setup.subjects.subjectName}
            onChange={(e) => {
              onChange(subjects.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))
            }}
          />
          <RemoveAction
            className={ACTION_ALIGN}
            label={s.name || firstRun.class.thisSubject}
            disabled={subjects.length <= 1}
            onClick={() => {
              onChange(subjects.filter((_, j) => j !== i))
            }}
          />
        </div>
      ))}
      {canAdd && (
        <AddRow cols={subjectCols}>
          <EmojiPicker
            value={draft.symbol === '' ? undefined : draft.symbol}
            aria-label={common.symbol}
            onChange={(symbol) => {
              setDraft({ ...draft, symbol: symbol ?? '' })
            }}
          />
          <Input
            value={draft.name}
            placeholder={setup.subjects.newPlaceholder}
            aria-label={setup.subjects.subjectName}
            onChange={(e) => {
              setDraft({ ...draft, name: e.target.value })
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') add()
            }}
          />
          <Button
            size="sm"
            className={ACTION_ALIGN}
            disabled={draft.name.trim() === ''}
            onClick={add}
          >
            <Plus />
            {common.add}
          </Button>
        </AddRow>
      )}
    </div>
  )
}

// The tracks Setup's grading periods use, written out again because Tailwind only emits a
// class it can find spelled out. See ../components/list-columns.
const periodCols = 'grid-cols-[minmax(0,1fr)_180px_180px_5rem]'

// A draft's date as a date. TermDraft keeps its dates as text with the empty string for
// "not typed yet", because a wizard row exists before either end of it does.
function asDate(value: string): CalendarDate | undefined {
  const parsed = CalendarDate.safeParse(value)
  return parsed.success ? parsed.data : undefined
}

// Whether these dates would put a period over the top of another one.
//
// The same rule Setup refuses on, for the same reason: the dates are what decide which
// period work counts toward now, so a day two periods share is work counted in both
// periods' grades and on both report cards. Checked here as well because a calendar typed
// in the wizard is the one every class after it inherits.
function overlapping(terms: TermDraft[], skip: number, next: TermDraft): TermDraft | undefined {
  if (next.startDate === '' || next.endDate === '') return undefined
  return terms.find(
    (t, j) =>
      j !== skip &&
      t.startDate !== '' &&
      t.endDate !== '' &&
      next.startDate <= t.endDate &&
      t.startDate <= next.endDate,
  )
}

export function PeriodList({
  terms,
  onChange,
}: {
  terms: TermDraft[]
  onChange: (next: TermDraft[]) => void
}) {
  // A row is left as typed until the box is left, the way Setup's rows are, so half a
  // date on the way to a whole one is not refused as a period that ends before it starts.
  const change = (i: number, patch: Partial<TermDraft>): boolean => {
    const term = terms[i]
    if (term === undefined) return false
    const next = { ...term, ...patch }
    if (next.startDate !== '' && next.endDate !== '' && next.startDate > next.endDate) {
      toast.error(setup.gradingPeriods.backwards)
      return false
    }
    const clash = overlapping(terms, i, next)
    if (clash !== undefined) {
      toast.error(setup.gradingPeriods.overlaps(clash.name || common.gradingPeriod))
      return false
    }
    onChange(terms.map((x, j) => (j === i ? next : x)))
    return true
  }

  return (
    <div className="bg-card rounded-lg border">
      <div
        className={`text-muted-foreground grid ${periodCols} items-center gap-2 border-b px-3 py-1.5 text-xs`}
      >
        <span>{common.name}</span>
        <span>{setup.gradingPeriods.starts}</span>
        <span>{setup.gradingPeriods.ends}</span>
        <span />
      </div>

      {terms.map((t, i) => (
        <div
          key={i}
          className={`grid ${periodCols} items-center gap-2 border-b px-3 py-1 last:border-b-0`}
        >
          <Input
            value={t.name}
            aria-label={setup.gradingPeriods.periodName}
            onChange={(e) => {
              onChange(terms.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))
            }}
          />
          {/* A wizard row may be left half-filled -- a teacher adding four quarters types
              eight dates, and the rows exist before any of them -- so an emptied field is
              taken as the empty date it is, rather than refused. */}
          <ProposedDate
            value={asDate(t.startDate)}
            label={setup.gradingPeriods.startsFor(t.name || common.gradingPeriod)}
            onPropose={(startDate) => change(i, { startDate: startDate ?? '' })}
          />
          <ProposedDate
            value={asDate(t.endDate)}
            label={setup.gradingPeriods.endsFor(t.name || common.gradingPeriod)}
            onPropose={(endDate) => change(i, { endDate: endDate ?? '' })}
          />
          {/* Any period may go, including the last one, the way Setup lets it: a class
              that marks by dates rather than by quarters is a real way to teach. */}
          <RemoveAction
            className={ACTION_ALIGN}
            label={t.name || common.gradingPeriod}
            onClick={() => {
              onChange(terms.filter((_, j) => j !== i))
            }}
          />
        </div>
      ))}

      {terms.length === 0 && (
        <p className="text-muted-foreground px-3 py-3 text-sm">{setup.gradingPeriods.none}</p>
      )}

      <NewPeriod
        onAdd={(draft) => {
          const clash = overlapping(terms, -1, draft)
          if (clash !== undefined) {
            toast.error(setup.gradingPeriods.overlaps(clash.name || common.gradingPeriod))
            return false
          }
          if (draft.startDate > draft.endDate) {
            toast.error(setup.gradingPeriods.backwards)
            return false
          }
          onChange([...terms, draft])
          return true
        }}
      />
    </div>
  )
}

// The last row of the list, where a period is typed rather than appended empty: a period
// with no dates cannot be saved, so nothing is added until both dates are there and Add is
// pressed. Setup's own new-period row, with the writing taken out.
function NewPeriod({ onAdd }: { onAdd: (draft: TermDraft) => boolean }) {
  const [draft, setDraft] = useState<TermDraft>({ name: '', startDate: '', endDate: '' })
  const ready = draft.startDate !== '' && draft.endDate !== ''

  return (
    <AddRow cols={periodCols}>
      <Input
        value={draft.name}
        placeholder={setup.gradingPeriods.newPlaceholder}
        aria-label={setup.gradingPeriods.newName}
        onChange={(e) => {
          setDraft({ ...draft, name: e.target.value })
        }}
      />
      <DateField
        value={asDate(draft.startDate)}
        label={setup.gradingPeriods.newStarts}
        onChange={(next) => {
          setDraft({ ...draft, startDate: next ?? '' })
        }}
      />
      <DateField
        value={asDate(draft.endDate)}
        label={setup.gradingPeriods.newEnds}
        onChange={(next) => {
          setDraft({ ...draft, endDate: next ?? '' })
        }}
      />
      <Button
        size="sm"
        className={ACTION_ALIGN}
        disabled={!ready}
        onClick={() => {
          if (onAdd(draft)) setDraft({ name: '', startDate: '', endDate: '' })
        }}
      >
        <Plus />
        {common.add}
      </Button>
    </AddRow>
  )
}

export function Footer({ left, right }: { left: React.ReactNode; right: React.ReactNode }) {
  return (
    <div className="mt-6 flex items-center justify-between border-t pt-4">
      {left}
      {right}
    </div>
  )
}
