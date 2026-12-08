import { useState } from 'react'
import { GripVertical } from 'lucide-react'

import { calendar, common } from '@/copy'
import { type CalendarDate, isWeekend, todayLocal } from '@/domain/dates'
import type { TimeBlockId } from '@/domain/ids'
import type { Section } from '@/domain/schema'
import type { PlannedBlock, PlannedDay } from '@/store'

import { useGradebook } from '../../app-context'
import { Button } from '../../components/ui/button'
import { HoverHint } from '../../components/hover-hint'
import { formatTimeShort } from '../../lib/format'
import {
  LessonAttachments,
  LessonSummary,
  LessonWriting,
  useLessonEdits,
  useTextDraft,
} from './lesson-fields'
import { PlanNowStrip } from './plan-now'
import { type Dragging, cardsFor, sameMeeting } from './plan-shared'

// The day, which is the page a teacher writes the plan on.
//
// The week is a table to be scanned and the month is a count to be scanned; this is the one
// span where the writing is the point, so the boxes are on the page rather than behind a
// press. It was a week column drawn wider -- the same cards, opening the same panel on the
// rail -- which made the day a zoom level rather than a thing of its own, and put the panel
// over the very day it was about.
//
// Nothing is a draft here. Leaving a box writes it, which is what the day note does and for
// the same reason: the boxes are the page, so there is nothing to open and close and
// nothing to pass through. A Save button per meeting would be one per block down the page,
// and a teacher who pressed the next-day arrow instead of the nearest of them would lose
// the hour they had just spent.
//
// What the day does not carry is the two facts the panel prints under a rule -- when the
// block next meets, and the grading period. They belong to a surface being read; this one
// is being written on, and a row per block repeating them is furniture between the boxes.

function Row({
  section,
  planned,
  card,
  date,
  open,
  onToggle,
  onAddWork,
  drag,
}: {
  section: Section
  planned: PlannedBlock
  // The work this meeting set and the standards it covers, resolved once per day by the
  // view rather than once per row. See cardsFor, which the week uses for the same reason.
  card: { set: readonly string[]; codes: readonly string[] }
  date: CalendarDate
  open: boolean
  onToggle: () => void
  onAddWork: () => void
  drag: Dragging
}) {
  const { block, lesson } = planned
  const edits = useLessonEdits(section, block.blockId, date)
  const objective = useTextDraft(lesson?.objective ?? '')
  const activities = useTextDraft(lesson?.activities ?? '')
  const written = lesson !== undefined
  const here = { blockId: block.blockId, date }

  return (
    <div
      // The whole row takes the drop, so what a lesson lands on is the meeting rather than
      // a strip of it. Only the grip starts a drag -- see below.
      onDragOver={(e) => {
        // Both, because the browser's default is to refuse a drop and it asks twice.
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        drag.onOver(block.blockId, date)
      }}
      onDrop={(e) => {
        e.preventDefault()
        drag.onDrop(block.blockId, date)
      }}
      // The meeting this row is, for a test or a walk that has to aim a drop at one. The
      // row's own name is the block's, which every date repeats.
      data-meeting={`${block.blockId}:${date}`}
      className={
        'flex flex-none gap-3 border-b px-4 py-3 ' +
        (sameMeeting(drag.over, here) ? 'ring-primary ring-2 ring-inset' : '')
      }
    >
      {/* The block's own colour down the edge, mixed as the Schedule mixes it, so one
          subject is one colour across both readings of the calendar. */}
      <div
        className="w-[3px] flex-none rounded-full"
        style={{ background: block.color ?? 'var(--color-border)' }}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-baseline gap-2">
          {/* Draggable on the grip rather than on the row. A draggable ancestor of a
              textarea stops the text inside it being selected with the pointer, which is
              the one gesture a page of boxes cannot do without. */}
          {written ? (
            <HoverHint hint={calendar.plan.moveThis}>
              <span
                draggable
                aria-label={calendar.plan.moveThis}
                onDragStart={(e) => {
                  // Something has to be set or Firefox refuses the drag. What it is does
                  // not matter: the two meetings are held by the tab, which knows which
                  // row started it.
                  e.dataTransfer.setData('text/plain', block.title)
                  e.dataTransfer.effectAllowed = 'move'
                  drag.onStart(block.blockId, date)
                }}
                className="text-muted-foreground hover:text-foreground -ml-1 flex-none cursor-grab"
              >
                <GripVertical className="size-4" />
              </span>
            </HoverHint>
          ) : null}
          {block.symbol === undefined ? null : (
            <span aria-hidden className="flex-none text-sm">
              {block.symbol}
            </span>
          )}
          <span className="truncate text-sm font-semibold">{block.title}</span>
          <span className="text-muted-foreground flex-none text-xs tabular-nums">
            {formatTimeShort(block.start)}&ndash;{formatTimeShort(block.end)}
          </span>
        </div>

        {open ? (
          <>
            {/* Two columns rather than four stacked rows. A row is the width of the page,
                so stacking put a one-line objective across thirteen hundred pixels and
                then spent the height of the screen on one meeting -- which made a day of
                blocks a thing to scroll rather than a thing to read. */}
            <div className="grid gap-x-6 gap-y-2 md:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-2">
                <LessonWriting
                  // Named by the meeting, because the page holds one of these per block
                  // and an id said twice points every label at the first box on it.
                  idPrefix={`lesson-${block.blockId}`}
                  value={{ objective: objective.value, activities: activities.value }}
                  onChange={(field, text) => {
                    ;(field === 'objective' ? objective : activities).onChange(text)
                  }}
                  onSettle={edits.setText}
                  activityRows={2}
                />
              </div>
              <div className="flex min-w-0 flex-col gap-2">
                <LessonAttachments
                  section={section}
                  planned={planned}
                  edits={edits}
                  onAddWork={onAddWork}
                />
              </div>
            </div>
            {/* The editor's own footer, and the only place either of these appears: a row
                that is merely being read offers nothing to press but itself. It is the
                panel's footer in the panel's order -- the way out first, the destructive
                act pushed to the far end -- so the two editors do not read as two apps.

                Done rather than Save, because there is nothing waiting to be saved: the
                boxes write as they are left. It writes what is in them first all the same,
                so pressing it straight from a box -- the one gesture that skips a blur --
                does not lose the sentence just typed. */}
            <div className="flex items-center gap-2 pt-1">
              <Button
                variant="outline"
                size="xs"
                onClick={() => {
                  edits.setWriting({ objective: objective.value, activities: activities.value })
                  onToggle()
                }}
              >
                {common.done}
              </Button>
              {written ? (
                <>
                  <span className="flex-1" />
                  <Button
                    variant="ghost"
                    size="xs"
                    className="text-destructive"
                    onClick={() => {
                      edits.clear()
                      onToggle()
                    }}
                  >
                    {common.delete}
                  </Button>
                </>
              ) : null}
            </div>
          </>
        ) : (
          // Closed: what the lesson says, and on a block nobody has written in yet that is
          // the sentence saying so. The same reading the week's card gives -- see
          // LessonSummary, which draws both.
          //
          // The whole of it takes the press, so there is no Edit button anywhere: what a
          // teacher wants to change is the writing, and the writing is what they are
          // already pointing at. On an empty row that press lands on "Add a plan", which
          // reads as an instruction and would be a dead end if it did nothing.
          //
          // Closed is the resting state. Every row open at once made a day of blocks a page
          // of empty boxes to scroll past, where what a teacher wants on opening the day is
          // to see the shape of it.
          //
          // An empty row draws that sentence as a button rather than as text, because there
          // is nothing else in the row for a press to land on and a lone grey line does not
          // look like anything to press.
          <button
            type="button"
            onClick={onToggle}
            className="hover:bg-accent/40 -mx-1 flex flex-col items-start gap-0.5 rounded px-1 text-left"
          >
            {written ? (
              <LessonSummary lesson={lesson} set={card.set} codes={card.codes} />
            ) : (
              <span className="border-input rounded-md border px-2 py-1 text-xs">
                {calendar.plan.nothingYet}
              </span>
            )}
          </button>
        )}
      </div>
    </div>
  )
}

export function PlanDay({
  section,
  day,
  focus,
  onAddWork,
  drag,
}: {
  section: Section
  day: PlannedDay
  // A meeting to arrive open, which is how the month's dots land here: pressing one names
  // the meeting it was about, and that row should be the one ready to be written in.
  focus: TimeBlockId | undefined
  onAddWork: (blockId: TimeBlockId, date: CalendarDate) => void
  drag: Dragging
}) {
  // Which rows the teacher has opened or closed by hand, over the top of what the document
  // says. A row with writing in it opens by default and an empty one does not, so this
  // holds only the answers that differ from that -- which is why it is an override rather
  // than the state itself, and why nothing has to keep it in step as writing appears.
  const gb = useGradebook()
  const [toggled, setToggled] = useState<ReadonlyMap<TimeBlockId, boolean>>(new Map())

  return (
    <div className="bg-card flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
      {day.date === todayLocal() ? <PlanNowStrip blocks={day.blocks} /> : null}
      {day.note === undefined ? null : (
        // The Calendar's own note for the date, shown because it is a fact about the day
        // being planned and the toolbar's mark button does not say it.
        <p className="bg-accent/40 border-b px-4 py-1.5 text-xs">{day.note}</p>
      )}
      {day.source.kind === 'closed' ? (
        <p className="text-muted-foreground px-4 py-3 text-sm">{calendar.nothing.closed}</p>
      ) : day.blocks.length === 0 ? (
        // Three different facts, told apart as the week tells them apart: the school is
        // shut, it is not a school day, or the class has nothing arranged. One sentence for
        // all three would say the timetable was missing on a Saturday.
        <p className="text-muted-foreground px-4 py-3 text-sm">
          {isWeekend(day.date) ? calendar.nothing.weekend : calendar.nothing.nothingSetUp}
        </p>
      ) : (
        cardsFor(gb, day).map((card) => {
          const { planned } = card
          const id = planned.block.blockId
          const open = toggled.get(id) ?? (id === focus || planned.lesson !== undefined)
          return (
            <Row
              key={id}
              section={section}
              planned={planned}
              card={card}
              date={day.date}
              open={open}
              onToggle={() => {
                setToggled((was) => new Map(was).set(id, !open))
              }}
              onAddWork={() => {
                onAddWork(id, day.date)
              }}
              drag={drag}
            />
          )
        })
      )}
    </div>
  )
}
