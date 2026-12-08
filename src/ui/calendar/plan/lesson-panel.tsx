import { useState } from 'react'
import { X } from 'lucide-react'

import { calendar, common } from '@/copy'
import { nextMeetingAfter } from '@/domain/compute'
import type { CalendarDate } from '@/domain/dates'
import { termOn } from '@/domain/query'
import type { Section } from '@/domain/schema'
import type { PlannedBlock } from '@/store'

import { useGradebook } from '../../app-context'
import { useHoldWhileBusy } from '../../hooks/use-hold-while-busy'
import { Button } from '../../components/ui/button'
import { formatFullDate, formatTimeOfDay } from '../../lib/format'
import { LessonAttachments, LessonWriting, useLessonEdits } from './lesson-fields'

// What one block is doing on one date, on the rail.
//
// How the week and the month reach a lesson: the week stays in view behind it, so a teacher
// writing Tuesday's Math can see what Monday's was. The day has no panel -- there the boxes
// are the page itself, which is what makes the day a thing of its own rather than a wider
// column of the week.
//
// The two boxes are a draft until Save, which is what the assignment editor beside it does.
// They began writing on blur, the way the day note does, and a note is one line where this
// is two: a teacher who opens a lesson, reads it, changes their mind and closes it should
// not find they have rewritten it by passing through. The day's rows write on blur for the
// opposite reason -- see LessonWriting, which holds the one difference between the two.
//
// The pickers below them are not drafts, on either surface. See LessonAttachments.

export function LessonPanel({
  section,
  planned,
  date,
  onClose,
  onAddWork,
}: {
  section: Section
  planned: PlannedBlock
  date: CalendarDate
  onClose: () => void
  // Opens the assignment editor, filled in from this lesson. Held by the view rather than
  // here, because the editor is a panel of its own and two panels cannot both own the rail.
  onAddWork: () => void
}) {
  const gb = useGradebook()
  const { block, lesson } = planned
  const edits = useLessonEdits(section, block.blockId, date)

  // A lesson being written is the clearest case there is for holding off a copy from
  // another computer: the draft below is held until Save, and a plan is one of the rows
  // the app classes as impossible to reconstruct. Mounted only while open, so the hold
  // lasts exactly as long as the writing does. See useHoldWhileBusy.
  useHoldWhileBusy(true)

  const nextMeeting = nextMeetingAfter(gb, section.id, block.blockId, date)
  const period = termOn(
    Object.values(gb.terms).filter((t) => t.sectionId === section.id),
    date,
  )

  // Held until Save. The panel is keyed on the meeting by the view that draws it, so
  // pointing it at another one starts a fresh draft rather than carrying this one across.
  const [draft, setDraft] = useState({
    objective: lesson?.objective ?? '',
    activities: lesson?.activities ?? '',
  })

  const what = block.title

  return (
    <aside className="bg-card flex w-85 flex-none flex-col border-l" aria-label={what}>
      <div className="flex flex-none items-start justify-between border-b py-2.5 pr-2 pl-4">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            {block.symbol === undefined ? null : <span aria-hidden>{block.symbol}</span>}
            <span className="truncate text-sm font-semibold">{what}</span>
          </div>
          <div className="text-muted-foreground text-xs">
            {formatFullDate(date)} · {formatTimeOfDay(block.start)}–{formatTimeOfDay(block.end)}
          </div>
        </div>
        <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label={common.close}>
          <X />
        </Button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto p-4">
        <LessonWriting
          idPrefix="lesson"
          value={draft}
          onChange={(field, text) => {
            setDraft((d) => ({ ...d, [field]: text }))
          }}
          activityRows={4}
        />
        <LessonAttachments
          section={section}
          planned={planned}
          edits={edits}
          onAddWork={onAddWork}
        />

        {/* What the app knows without being told, under a rule because none of it is typed.
            This is the reason to write a plan here rather than on paper. */}
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 border-t pt-3 text-xs">
          {nextMeeting === undefined ? null : (
            <>
              <dt className="text-muted-foreground">{calendar.plan.nextTime(what)}</dt>
              <dd>{formatFullDate(nextMeeting)}</dd>
            </>
          )}
          {period === undefined ? null : (
            <>
              <dt className="text-muted-foreground">{calendar.plan.gradingPeriod}</dt>
              <dd>{period.name}</dd>
            </>
          )}
        </dl>
      </div>

      {/* The same footer the assignment editor has, down to the padding and the sizes:
          Save, then Cancel, then the destructive action pushed to the far end. Two editors
          on one tab that put their buttons in different places read as two apps.

          There is no Move here. A lesson is moved by dragging it onto the meeting it is
          going to, which says where it is going while it is going there rather than naming
          one possible destination on a button. */}
      <div className="flex flex-none items-center gap-2 border-t p-3">
        <Button
          onClick={() => {
            edits.setWriting(draft)
            onClose()
          }}
        >
          {common.save}
        </Button>
        <Button variant="outline" onClick={onClose}>
          {common.cancel}
        </Button>
        {lesson === undefined ? null : (
          <>
            <div className="flex-1" />
            <Button
              variant="ghost"
              className="text-destructive"
              onClick={() => {
                edits.clear()
                onClose()
              }}
            >
              {common.delete}
            </Button>
          </>
        )}
      </div>
    </aside>
  )
}
