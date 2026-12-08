import { X } from 'lucide-react'
import { useState } from 'react'

import { common, reportCard } from '@/copy'
import { type DateRange, todayLocal } from '@/domain/dates'
import { isTabOn } from '@/domain/tabs'
import { defaultReportIncludes } from '@/domain/defaults'
import type { ReportId } from '@/domain/ids'
import type { Report, ReportIncludes, Section } from '@/domain/schema'
import { actions, selectTerms } from '@/store'

import { useCommit, useGradebook } from '../app-context'
import { DateFilter } from '../components/date-filter'
import { currentTermRange } from '../lib/date-range'
import { Field } from '../components/field'
import { Button } from '../components/ui/button'
import { Checkbox } from '../components/ui/checkbox'
import { Input } from '../components/ui/input'
import { useHoldWhileBusy } from '../hooks/use-hold-while-busy'
import { useUndoToast } from '../hooks/use-undo-toast'

export type ReportPanelState = { kind: 'closed' } | { kind: 'new' } | { kind: 'edit'; id: ReportId }

type Props = {
  section: Section
  // The report being edited, or undefined when one is being made.
  report: Report | undefined
  onClose: () => void
  onSaved: (id: ReportId) => void
}

// What a teacher fills in to make a report: a name, the dates it covers, and what goes on
// its cards.
//
// A side panel rather than a dialog, matching the assignment panel, so the cards stay in
// view while a report is set up.
export function ReportPanel({ section, report, onClose, onSaved }: Props) {
  const gb = useGradebook()
  const commit = useCommit()
  // For as long as this is on screen. It is mounted only while open, and everything in
  // it was taken from the gradebook as it was when it opened. On the panel rather than on
  // whichever screen opened it, so a second door cannot open it unheld.
  useHoldWhileBusy(true)
  const undoToast = useUndoToast()
  const terms = selectTerms(gb, section.id)

  const [name, setName] = useState(report?.name ?? '')
  // The dates, chosen with the same control every tab filters by: a grading period by
  // name, or a range typed in. A report needs both ends, so All dates is not offered.
  //
  // A new one opens on the period today falls in, which is the report a teacher is nearly
  // always about to write, and it shows as that period's name rather than as a custom
  // range. Today-to-today was the first version of this and it was wrong twice: a
  // one-day report is nobody's intention, and it read as "custom" before the teacher had
  // chosen anything.
  const [range, setRange] = useState<DateRange>(
    report === undefined
      ? (currentTermRange(terms) ?? { start: todayLocal(), end: todayLocal() })
      : { start: report.startDate, end: report.endDate },
  )
  const [includes, setIncludes] = useState<ReportIncludes>(
    report?.includes ?? defaultReportIncludes(),
  )

  const { start, end } = range
  const valid = name.trim() !== '' && start !== undefined && end !== undefined && start <= end

  const save = () => {
    // Both ends are known to be set past this line: valid says so, and narrowing follows
    // the const rather than needing the same two checks written out again.
    if (!valid) return
    let saved: ReportId | undefined
    commit((d, at) => {
      saved = actions.upsertReport(
        d,
        {
          ...(report === undefined ? {} : { id: report.id }),
          sectionId: section.id,
          name: name.trim(),
          startDate: start,
          endDate: end,
          includes,
        },
        at,
      )
    })
    if (saved !== undefined) onSaved(saved)
    onClose()
  }

  const remove = () => {
    if (report === undefined) return
    const cards = Object.values(gb.reportCards).filter((rc) => rc.reportId === report.id).length
    commit((d, at) => {
      actions.removeReport(d, report.id, at)
    })
    undoToast(
      cards === 0
        ? reportCard.deleted(report.name)
        : reportCard.deletedWithCards(report.name, cards),
    )
    onClose()
  }

  const toggle = (which: keyof ReportIncludes) => (on: boolean) => {
    setIncludes({ ...includes, [which]: on })
  }

  return (
    <aside
      className="bg-card flex w-85 flex-none flex-col border-l print:hidden"
      aria-label={report === undefined ? reportCard.addReport : reportCard.editReport}
    >
      <div className="flex h-12 flex-none items-center justify-between border-b pr-2 pl-4">
        <span className="text-sm font-semibold">
          {report === undefined ? reportCard.addReport : reportCard.editReport}
        </span>
        <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label={common.close}>
          <X />
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto p-4">
        <Field label={reportCard.reportName} htmlFor="report-name">
          <Input
            id="report-name"
            value={name}
            placeholder={reportCard.reportNamePlaceholder}
            autoFocus
            onChange={(e) => {
              setName(e.target.value)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') save()
            }}
          />
        </Field>

        {/* No Field around it: the trigger already says "Dates" and what is chosen. */}
        <span className="flex flex-wrap items-center gap-1.5">
          <DateFilter terms={terms} range={range} offerAllDates={false} onChange={setRange} />
        </span>

        {/* What the cards carry. Per report rather than per class, because a quarterly card
            and a conference summary are not the same document.

            Standards and categories are two switches rather than a choice between them and
            "neither". They are not alternatives -- a card can show both -- and neither is
            not a thing a teacher picks, it is what is left when both are off: the subject
            and its mark, which is what most report cards outside a standards-based school
            are, and the answer for a teacher who tags nothing. */}
        <Field label={reportCard.includes}>
          <div className="flex flex-col gap-2">
            <Include
              label={reportCard.include.grades}
              on={includes.grades}
              onChange={toggle('grades')}
            />
            {/* Categories before standards, which is the order they come in on the card.
                A panel that lists two things one way round and prints them the other makes
                a teacher check which is which.

                Both go dead when Grades is off, because a card with no marks on it draws
                neither: see report-card-view, which renders the subjects only when grades
                are asked for. What is stored is left alone, so turning Grades back on
                brings back the pair the teacher had rather than a default. */}
            <Include
              label={reportCard.include.categories}
              on={includes.categories}
              onChange={toggle('categories')}
              indent
              disabled={!includes.grades}
              note={includes.grades ? undefined : reportCard.include.needsGrades}
            />
            <Include
              label={reportCard.include.standards}
              on={includes.standards}
              onChange={toggle('standards')}
              indent
              disabled={!includes.grades}
              note={includes.grades ? undefined : reportCard.include.needsGrades}
            />
            <Include
              label={reportCard.include.benchmarks}
              on={includes.benchmarks}
              onChange={toggle('benchmarks')}
              // A class that gives no screeners has none to put on a card, whatever the
              // report asks for. Said rather than hidden, so the option is still learnable.
              note={isTabOn(section, 'benchmarks') ? undefined : reportCard.include.tabOff}
            />
            <Include
              label={reportCard.include.behaviors}
              on={includes.behaviors}
              onChange={toggle('behaviors')}
              note={isTabOn(section, 'behaviors') ? undefined : reportCard.include.tabOff}
            />
            <Include
              label={reportCard.include.contacts}
              on={includes.contacts}
              onChange={toggle('contacts')}
              note={isTabOn(section, 'contacts') ? undefined : reportCard.include.tabOff}
            />
          </div>
        </Field>
      </div>
      <div className="flex flex-none items-center justify-between gap-2 border-t p-3">
        {report === undefined ? (
          <span />
        ) : (
          <Button variant="ghost" size="sm" className="text-destructive" onClick={remove}>
            {reportCard.deleteReport}
          </Button>
        )}
        <span className="flex gap-2">
          <Button variant="outline" size="sm" onClick={onClose}>
            {common.cancel}
          </Button>
          <Button size="sm" disabled={!valid} onClick={save}>
            {common.save}
          </Button>
        </span>
      </div>
    </aside>
  )
}

function Include({
  label,
  on,
  onChange,
  note,
  indent,
  disabled = false,
}: {
  label: string
  on: boolean
  onChange: (on: boolean) => void
  note?: string | undefined
  // Set on the two that say what goes underneath a subject's mark, so the list shows at a
  // glance that they belong to the grade rather than sitting beside it.
  indent?: boolean | undefined
  // An option whose answer this report has already settled elsewhere. Dimmed and dead
  // rather than gone: the row still says what the option is and the note beside it says
  // what would bring it back.
  disabled?: boolean | undefined
}) {
  return (
    <label
      className={
        'flex items-baseline gap-2 text-sm' +
        (indent === true ? ' pl-6' : '') +
        (disabled ? ' text-muted-foreground' : '')
      }
    >
      <Checkbox
        checked={on}
        disabled={disabled}
        onCheckedChange={(v) => {
          onChange(v === true)
        }}
      />
      <span>
        {label}
        {note !== undefined && <span className="text-muted-foreground ml-1.5 text-xs">{note}</span>}
      </span>
    </label>
  )
}
