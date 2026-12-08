import { useState } from 'react'

import { calendar } from '@/copy'
import { dayPlanGroup } from '@/domain/copies'
import type { CalendarDate } from '@/domain/dates'
import { type SectionId, dayPlanKey } from '@/domain/ids'
import { actions, selectSections } from '@/store'

import { useCommit, useGradebook } from '../app-context'
import { ClassPicker } from '../components/class-picker'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover'
import { useHoldWhileBusy } from '../hooks/use-hold-while-busy'
import { anchor } from '../tour/anchors'

// What is different about one day: whether it happens, and what it is called.
//
// One set of controls, used by all three views. It began inside the Day view, which was
// the only place a day could be marked -- so a teacher looking at the week they had just
// built had to leave it, open a day, type "Assembly", and come back, five times for a
// week of a testing two weeks. Lifted out rather than written again in each view, because
// three copies of two buttons and a note box are three chances for them to drift apart,
// and the shapes are a closed set the resolver reads: see setDayShape.
//
// The day and the month open them from a button in the toolbar, and the week from each day's
// own heading. See MarkDayButton.
type Props = {
  sectionId: SectionId
  // The dates being marked. One in the day and the week, and as many as were dragged
  // across in the month -- which is what makes winter break one gesture.
  dates: readonly CalendarDate[]
  // The shape they already have, where they agree on one. Undefined over a mixed run,
  // where no button can be shown as the one that is on.
  shape: 'asUsual' | 'closed' | undefined
  // The note they already carry, for the same reason.
  note: string
  // Run after a mark is written, so the month can drop its selection.
  onMarked?: (() => void) | undefined
  // Run when the teacher has said they are finished, which is Enter in the note box and
  // nothing else. Separate from onMarked, which fires on every write and must not close
  // anything: a teacher who has just pressed No school is often about to type a note under
  // it, and a panel that shut on the press would take the box away with it.
  onClose?: (() => void) | undefined
}

export function DayMarks({ sectionId, dates, shape, note, onMarked, onClose }: Props) {
  const commit = useCommit()
  const gb = useGradebook()
  // Which classes the mark reaches, read back off the day itself so that a holiday already
  // shared across five classes opens with those five ticked.
  //
  // A holiday is a fact about a school rather than about one class, and a teacher with five
  // classes should not enter winter break five times. The picker is the one the assignment
  // panel uses, so "kept in several classes" looks and works the same wherever it appears.
  //
  // Off the document unless the teacher has said otherwise for these very dates, which is
  // what the choice is remembered against. A day with no mark on it yet has no group to
  // read, so ticking a second class before pressing No school has to be remembered
  // somewhere -- and remembering it against the dates means moving to another day forgets
  // it rather than carrying one day's answer onto the next.
  //
  // The class in view is always first: the action takes that one as the one being edited.
  const first = dates[0]
  const shared =
    first === undefined
      ? []
      : dayPlanGroup(gb, gb.dayPlans[dayPlanKey(sectionId, first)] ?? blank(sectionId, first)).map(
          (plan) => plan.sectionId,
        )
  const [picked, setPicked] = useState<{ for: string; ids: readonly SectionId[] } | undefined>(
    undefined,
  )
  // Whether the note box holds words the gradebook has not been given. The box is
  // uncontrolled -- it writes on blur and on Enter, which is what every other note in the
  // app does -- so the half-typed note lives in the element rather than in any state, and
  // this is the only thing that knows it is there. Without it a copy landing mid-sentence
  // rebuilds the box from the document and the sentence goes.
  const [noteTyped, setNoteTyped] = useState(false)
  useHoldWhileBusy(noteTyped)
  const key = dates.join()
  const classes =
    picked?.for === key
      ? [sectionId, ...picked.ids.filter((id) => id !== sectionId)]
      : [sectionId, ...shared.filter((id) => id !== sectionId)]
  const everyClass = selectSections(gb)

  if (dates.length === 0) return null

  // The note, written to every ticked class. Called from the two ways a teacher finishes
  // with the box -- leaving it, and pressing Enter in it -- rather than written out twice,
  // so the two cannot come to disagree about what saving a note does.
  const commitNote = (next: string) => {
    setNoteTyped(false)
    if (next === note) return
    commit((d, at) => {
      for (const on of dates) actions.setDayNote(d, classes, on, next, at)
    })
    onMarked?.()
  }

  const setShape = (kind: 'asUsual' | 'closed') => {
    commit((d, at) => {
      for (const on of dates) actions.setDayShape(d, classes, on, kind, at)
    })
    onMarked?.()
  }

  return (
    // Three rows, in the order they are meant to be read in: which classes, then what to say
    // about them, then the note. Its own column rather than a row its callers wrap, because
    // the three are one control and every caller wanted the same three lines.
    <div className="flex flex-col gap-2">
      {/* Above the two switches rather than beside or below them, and read before either of
          them is pressed.
          There is no Apply button and none is wanted: pressing a switch writes the mark to
          every ticked class, and ticking a class on a day already marked re-writes it at
          once, so the switch is the apply. What was wrong was the order. The picker sat last
          and was called "Classes", so nothing on the screen said the press was about to
          reach five classes until after it had. Named for what ticking one does, and put
          where it is read on the way to the switch. */}
      <ClassPicker
        label={calendar.nothing.inClasses}
        options={everyClass.map((section) => ({ section }))}
        chosen={classes}
        onChange={(ids) => {
          setPicked({ for: key, ids })
          // A day that is already marked is re-marked at once, so that ticking a class
          // during winter break puts winter break in it. A day with no mark yet has nothing
          // to write: the choice waits for the press that gives it something to say.
          if (shape === undefined || shape === 'asUsual') return
          commit((d, at) => {
            for (const on of dates) {
              actions.setDayShape(
                d,
                [sectionId, ...ids.filter((id) => id !== sectionId)],
                on,
                shape,
                at,
              )
            }
          })
        }}
      />
      {/* The one thing a date can be that its blocks cannot say: the school was shut.
          It had a partner, "Class not meeting", and the pair took half the row each. That
          one is gone: a class that is not meeting on a day the school ran has no blocks on
          it, which the blocks themselves say, and a second control that emptied the day
          from here was a second way to record one fact. What a teacher writes in the note
          under this -- "Field trip", "PD" -- is what the day was.
          Full width, now that it is alone. Half a row with a gap beside it reads as one of
          a pair whose other half failed to draw. */}
      <Button
        className="w-full"
        size="sm"
        variant={shape === 'closed' ? 'default' : 'outline'}
        aria-pressed={shape === 'closed'}
        onClick={() => {
          setShape(shape === 'closed' ? 'asUsual' : 'closed')
        }}
      >
        {calendar.nothing.closed}
      </Button>
      <Input
        // Keyed on the dates, so that pointing the box at other ones rebuilds it.
        //
        // A guard rather than a fix for anything observed: a defaultValue is read once at
        // mount, so a box that outlived a change of date would go on showing the note of
        // the day before. Taking the key out does not currently produce that -- each of
        // the three views happens to rebuild this on its own, the week because a popover
        // discards its contents every close -- but all three of those are incidental, and
        // the failure it would leave is a teacher typing a note onto the wrong day.
        key={`${dates.join()}-note`}
        size="sm"
        // A line of its own, at the full width of whatever holds it. A note about a day is
        // the one thing here whose length a teacher decides.
        className="w-full"
        defaultValue={note}
        placeholder={calendar.dayNote}
        aria-label={calendar.dayNote}
        // Not what is written -- that still happens on blur -- only that something is
        // waiting to be. See noteTyped.
        onChange={() => {
          setNoteTyped(true)
        }}
        // On blur rather than on every keystroke, which is what every other note in the
        // app does, and the reason a day plan may hold a note and nothing else.
        onBlur={(e) => {
          commitNote(e.target.value)
        }}
        // Enter writes the note and closes the panel, which is what a teacher means by it.
        //
        // It did nothing at all before, and that is worse here than it would be in a form:
        // the box is the last thing in a popover, there is no Save button to reach for, and
        // a teacher who typed "Assembly" and pressed Enter was left looking at the same
        // open panel with no sign their note had been taken -- because it had not. The
        // note is written first and the panel shut after, so the two happen in the order
        // they are meant rather than racing the blur that closing would cause.
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return
          e.preventDefault()
          commitNote(e.currentTarget.value)
          onClose?.()
        }}
      />
    </div>
  )
}

// The way to the marks from a toolbar: one button that opens them.
//
// The day and the month each used to carry a second control bar under the toolbar holding
// these four things -- the day permanently, the month over a dragged run of dates. Two bars
// is one too many, and the lower one put a class picker a few inches from the toolbar's
// Other classes button, which is a different question entirely. One button in the one
// toolbar, in the shape the week already uses behind each day's heading.
export function MarkDayButton({
  // What the button says: the date in the day, the count of a run in the month. Passed in
  // rather than worked out here, because only the caller knows which of the two it is.
  label,
  ...marks
}: Props & { label: string }) {
  // Held here rather than left to the popover, because Enter in the note box has to be able
  // to close it. See DayMarks's onClose.
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" {...anchor('calendar-mark-day')}>
          {label}
        </Button>
      </PopoverTrigger>
      {/* Against the end, under the button, and wide enough for the note box to have a line
          of its own. The three rows are DayMarks's own. */}
      <PopoverContent align="end" className="w-72">
        <DayMarks
          {...marks}
          onClose={() => {
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}

// A day plan that is not in the document yet, so that the group of a date nobody has marked
// is the class in view and nothing else.
function blank(sectionId: SectionId, date: CalendarDate) {
  return { key: dayPlanKey(sectionId, date), sectionId, date, shape: { kind: 'asUsual' } as const }
}
