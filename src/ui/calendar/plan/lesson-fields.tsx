import { useState } from 'react'
import { X } from 'lucide-react'

import { calendar, common } from '@/copy'
import type { CalendarDate } from '@/domain/dates'
import type { AssignmentId, StandardId, TimeBlockId } from '@/domain/ids'
import type { Lesson, Section } from '@/domain/schema'
import { depthOf } from '@/domain/standards-tree'
import { standardShort } from '@/domain/standard-text'
import type { LessonField } from '@/store/actions/plan'
import {
  type PlannedBlock,
  actions,
  selectStandards,
  selectWorkSetAt,
  selectWorkToChoose,
} from '@/store'

import { useCommit, useGradebook } from '../../app-context'
import { Field } from '../../components/field'
import { Button } from '../../components/ui/button'
import { Textarea } from '../../components/ui/textarea'
import { StandardPicker } from '../../grid/standard-picker'
import { WorkPicker } from './work-picker'

// What a teacher fills in about one meeting, drawn the same way wherever it is asked for.
//
// Two surfaces ask for it: the panel the week and the month open on the rail, and the rows
// of the day, which is the page the writing is done on. Sharing the fields rather than
// writing them twice is what keeps the two from drifting -- the labels, their order, and
// which of them commit as they are pressed are all things three copies would get slightly
// different.
//
// The one thing the two do differently is when the writing lands, and that difference is
// the shape of this file: the boxes are controlled, so each caller decides. The panel holds
// a draft until Save, because a panel can be opened, read and closed by passing through and
// a blur-write would rewrite a lesson a teacher only looked at. The day writes on leaving a
// box, because the boxes are the page -- there is nothing to pass through, and seven Save
// buttons down a day would be seven ways to lose an hour's writing to the next-day arrow.

// Every write a lesson can take, in one place, so the two callers cannot come to disagree
// about what typing in a box does. The only thing here that touches the store.
export function useLessonEdits(section: Section, blockId: TimeBlockId, date: CalendarDate) {
  const commit = useCommit()
  return {
    setText: (field: LessonField, text: string) => {
      commit((d, at) => {
        actions.setLessonText(d, section.id, blockId, date, field, text, at)
      })
    },
    // Both boxes at once, which is what the panel's Save is: one act by the teacher, so
    // one step to undo rather than two.
    setWriting: (text: { objective: string; activities: string }) => {
      commit((d, at) => {
        actions.setLessonText(d, section.id, blockId, date, 'objective', text.objective, at)
        actions.setLessonText(d, section.id, blockId, date, 'activities', text.activities, at)
      })
    },
    setStandards: (ids: readonly StandardId[]) => {
      commit((d, at) => {
        actions.setLessonStandards(d, section.id, blockId, date, ids, at)
      })
    },
    attach: (id: AssignmentId) => {
      commit((d, at) => {
        actions.noteWorkSetHere(d, section.id, blockId, date, id, at)
      })
    },
    forget: (id: AssignmentId) => {
      commit((d, at) => {
        actions.forgetWorkSetHere(d, blockId, date, id, at)
      })
    },
    clear: () => {
      commit((d, at) => {
        actions.clearLesson(d, blockId, date, at)
      })
    },
  }
}

export type LessonEdits = ReturnType<typeof useLessonEdits>

// Typed text that gives way to the document when the document changes underneath it.
//
// What a box on the day needs and a key cannot give it. A key rebuilds a box when its
// identity changes; this meeting's identity does not change when a lesson is dropped onto
// it by a drag, but every word in it does -- and a box holding its own state would go on
// showing what was there before the drop. Derived rather than copied in an effect, which
// the lint forbids and which would land a render late.
export function useTextDraft(current: string) {
  const [typed, setTyped] = useState<{ was: string; text: string } | undefined>(undefined)
  return {
    value: typed?.was === current ? typed.text : current,
    onChange: (text: string) => {
      setTyped({ was: current, text })
    },
  }
}

// The two boxes. Named for what a lesson-plan template asks for, so a teacher copying from
// one finds the same words here.
export function LessonWriting({
  idPrefix,
  value,
  onChange,
  onSettle,
  activityRows,
}: {
  // Unique per instance. The day draws one of these per meeting, and an id said twice
  // points every label at the first box on the page.
  idPrefix: string
  value: { objective: string; activities: string }
  onChange: (field: LessonField, text: string) => void
  // Fired on leaving a box, where leaving a box is what writes. The panel leaves it off
  // and saves from its footer instead; that absence is the whole of the difference, in the
  // way LessonCard reads a missing onDragStart as "not draggable".
  onSettle?: ((field: LessonField, text: string) => void) | undefined
  // How tall Activities starts. Four lines on the rail, two on the day, where a page holds
  // one of these per meeting.
  activityRows: number
}) {
  const box = (field: LessonField, rows: number) => (
    <Field label={calendar.plan[field]} htmlFor={`${idPrefix}-${field}`}>
      <Textarea
        id={`${idPrefix}-${field}`}
        className={rows === 1 ? 'min-h-9' : undefined}
        rows={rows}
        value={value[field]}
        onChange={(e) => {
          onChange(field, e.target.value)
        }}
        onBlur={(e) => {
          onSettle?.(field, e.target.value)
        }}
      />
    </Field>
  )

  return (
    <>
      {box('objective', 1)}
      {box('activities', activityRows)}
    </>
  )
}

// A lesson read rather than written: what it is for, what the class will do, the work it
// set and the standards it covers.
//
// One component for the week's cards and for the day's closed rows, because they are the
// same four facts at two sizes. The day's rows had only the objective for a while, so
// pressing Done on a lesson with activities, a quiz and two standards on it appeared to
// throw three of the four away.
export function LessonSummary({
  lesson,
  set,
  codes,
  // The week clamps, because a column of cards has to stay scannable; the day does not,
  // because there is the width and the teacher is reading one date.
  clamp,
}: {
  lesson: Lesson | undefined
  set: readonly string[]
  codes: readonly string[]
  clamp?: boolean
}) {
  const clamped = clamp === true ? 'line-clamp-2' : ''
  return (
    <>
      {lesson === undefined ? (
        <span className="text-muted-foreground text-xs">{calendar.plan.nothingYet}</span>
      ) : (
        <>
          {lesson.objective === undefined ? null : (
            <span className={`text-xs font-medium ${clamped}`}>{lesson.objective}</span>
          )}
          {lesson.activities === undefined ? null : (
            <span className={`text-muted-foreground text-xs ${clamped}`}>{lesson.activities}</span>
          )}
        </>
      )}
      {/* The work, then the codes, each on its own line and neither labelled. They were one
          run of words with "Set" in front of every assignment, which made a card read as a
          sentence about setting things rather than as a lesson. Two lines tell them apart
          without a word, because a title is prose and a code is a code. */}
      {set.length === 0 ? null : (
        <span className="text-muted-foreground truncate pt-0.5 text-xs">{set.join(', ')}</span>
      )}
      {codes.length === 0 ? null : (
        <span className="text-muted-foreground truncate text-xs tabular-nums">
          {codes.join('  ')}
        </span>
      )}
    </>
  )
}

// A chip with a cross on it: one standard, or one piece of work.
function Chip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className="bg-background flex h-6 max-w-full items-center gap-1 rounded-lg border pr-1 pl-2 text-xs">
      <span className="truncate">{label}</span>
      <button
        type="button"
        className="text-muted-foreground hover:bg-muted hover:text-foreground rounded-lg p-0.5"
        aria-label={common.remove}
        onClick={onRemove}
      >
        <X className="size-3" />
      </button>
    </span>
  )
}

// What this meeting covers, and the work that came out of it.
//
// Not drafts, unlike the boxes above. Attaching work and tagging a standard are single acts
// with nothing to weigh up, and making an assignment writes an assignment whatever the
// surface around it then does -- so these commit as they are pressed, on the rail and on
// the day alike.
export function LessonAttachments({
  section,
  planned,
  edits,
  onAddWork,
}: {
  section: Section
  planned: PlannedBlock
  edits: LessonEdits
  // Opens the assignment editor, filled in from this lesson. Held by the view rather than
  // here, because the editor is a panel of its own and two panels cannot both own the rail.
  onAddWork: () => void
}) {
  const gb = useGradebook()
  const { lesson } = planned
  const subjectId = planned.block.topic.subjectId
  const chosen = lesson?.standardIds ?? []
  // The class's standards, narrowed to the subject this block is, which is the same
  // narrowing an assignment's picker does. A block that is an activity with no subject
  // offers none: there is nothing to read a list off, and every standard in the class would
  // be the wrong answer rather than a generous one.
  const standards = selectStandards(gb, section.id).filter(
    (s) => subjectId !== undefined && s.subjectId === subjectId,
  )
  const setHere = selectWorkSetAt(gb, lesson?.assignmentIds ?? [])
  const canChoose = selectWorkToChoose(gb, section.id, lesson?.assignmentIds ?? [])

  // Stacked, on both surfaces. The panel is a narrow rail and has no other choice; the day
  // puts this whole group beside the boxes rather than under them, so the two lists stack
  // there too and the row stays two columns rather than becoming four.
  return (
    <>
      <Field label={calendar.plan.standards}>
        <div className="flex flex-wrap items-center gap-1.5">
          {chosen.map((id) => {
            const standard = gb.standards[id]
            if (standard === undefined) return null
            return (
              <Chip
                key={id}
                label={standardShort(standard)}
                onRemove={() => {
                  edits.setStandards(chosen.filter((x) => x !== id))
                }}
              />
            )
          })}
          <StandardPicker
            options={standards
              .filter((s) => !chosen.includes(s.id))
              .map((s) => ({
                id: s.id,
                code: s.code,
                label: s.label,
                indent: depthOf(gb.standards, s.id),
              }))}
            onPick={(id) => {
              edits.setStandards([...chosen, id])
            }}
            disabled={subjectId === undefined}
          />
        </div>
      </Field>

      {/* The work set at this meeting, and the two ways to fill the list. Choose comes
          first and Add second, because a year in, most of what a teacher wants to record
          here already exists: the quiz was entered on the Grades tab weeks ago, and making
          a second copy of it would split its marks in two. */}
      <Field label={calendar.plan.workSetHere}>
        <div className="flex flex-col items-start gap-1.5">
          {setHere.length === 0 ? (
            <span className="text-muted-foreground text-xs">{calendar.plan.noWorkSetHere}</span>
          ) : (
            setHere.map((a) => (
              <Chip
                key={a.id}
                label={a.title}
                onRemove={() => {
                  edits.forget(a.id)
                }}
              />
            ))
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            <WorkPicker options={canChoose} onPick={edits.attach} />
            <Button variant="outline" size="xs" onClick={onAddWork}>
              {calendar.plan.addWork}
            </Button>
          </div>
        </div>
      </Field>
    </>
  )
}
