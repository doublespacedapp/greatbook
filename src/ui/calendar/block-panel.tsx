import { useCallback, useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { toast } from 'sonner'

import { calendar, common, copies, dates } from '@/copy'
import { titleOf, weekOfMonth } from '@/domain/compute'
import { blockGroup, blockTopicFor, unavailableSaid } from '@/domain/copies'
import type { BlockRepeat, BlockTopic, BlockWhen } from '@/domain/schema'
import {
  type CalendarDate,
  type TimeOfDay,
  isWeekend,
  minutesOf,
  timeOfDayFromMinutes,
  todayLocal,
  weekdayOf,
} from '@/domain/dates'
import type { AdultId, PulloutId, SectionId, StudentId, SubjectId, TimeBlockId } from '@/domain/ids'
import type { Section, TimeBlock } from '@/domain/schema'
import {
  actions,
  selectRoster,
  selectPullouts,
  selectAdults,
  selectRotation,
  selectSections,
  selectSubjectsForSection,
} from '@/store'

import { useCommit, useGradebook } from '../app-context'
import { type ClassOption, ClassPicker } from '../components/class-picker'
import { DateField } from '../components/date-field'
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover'
import { Field } from '../components/field'
import { NameChips } from '../components/name-chips'
import { NamePicker } from '../components/name-picker'
import { TimeField } from '../components/time-field'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs'
import { formatDate } from '../lib/format'
import { PickDays } from './pick-days'
import { type Side, PANEL_W } from './calendar-geometry'
import { useUndoToast } from '../hooks/use-undo-toast'
import { useHoldWhileBusy } from '../hooks/use-hold-while-busy'

// Which block the panel is about: one being drawn, or one already on the week.
export type PanelState =
  | { kind: 'closed' }
  // What the column drawn on repeats as, handed over by the resolver rather than worked
  // out here: a drag on a Tuesday means Tuesdays in a class on an ordinary week and day C
  // in one on a rotation. Undefined for a column no block can be drawn on.
  | {
      kind: 'new'
      drawsAs: readonly (BlockRepeat | undefined)[]
      from: number
      to: number
      // Which columns of the week on screen the drag crossed.
      //
      // Only the tab draws with these, and only for the frame between a drag finishing and
      // this panel reporting what it made of it. See Preview.
      crossed: readonly number[]
      // Which of the day's two tracks the drag was made in: in this room, or away from
      // it. The editor opens with Where set to it, so a block drawn in the away half is
      // not one the teacher has to correct before saving.
      place?: 'here' | 'away' | undefined
      // The date the drag began on, which is what the block starts from.
      //
      // It used to be today, whatever day had been drawn on. For a repeating block that is
      // nearly harmless -- it only says which week the count of "every other" starts from --
      // and for one that does not repeat it is the whole answer: a one-off drawn on Thursday
      // was saved on today and drawn nowhere near where the teacher had put it.
      on: CalendarDate
    }
  | { kind: 'block'; blockId: TimeBlockId; date: CalendarDate }

// The row in the student picker that means the class rather than a child in it.
//
// A StudentId is a ulid, so nothing on a roster can collide with this. It never reaches the
// document: picking it empties the list, and an empty list is what a whole-class block is.
const EVERYONE = 'everyone'

// And the row that means no children at all: a prep period, a staff meeting, PD. A
// StudentId is a ulid, so nothing on a roster can collide with either of these, and
// neither ever reaches the document -- see the audience the save builds.
const NOBODY = 'nobody'

// What the week draws behind the panel while a block is being set up: the times the draft
// holds, and the days it would land on.
//
// The drag used to vanish the moment it opened the editor, so a teacher ticking Wednesday
// and Friday was typing into a form with no idea what it would produce until they saved it.
// Reported out as the draft changes, drawn by the week.
export type Preview = {
  // Which drag this is the panel's answer about. See drawnKey.
  //
  // The panel hears about a drag a render after the tab does, so for one frame the tab holds
  // a report about the drag before last -- and drawing that is the previous selection
  // flashing up in the middle of making a new one. The key is what lets the tab tell that
  // the report is stale and draw the drag itself until the panel catches up.
  readonly key: string
  readonly from: number
  readonly to: number
  readonly days: readonly number[]
  readonly slots: readonly number[]
  // The one date a block that does not repeat lands on, and nothing where it does. A
  // one-off has no day of the week to match a column by -- it names its day by the date it
  // starts on -- so without this the preview vanished the moment a teacher pressed Does not
  // repeat, which is the shape most of these blocks are drawn in.
  readonly on: CalendarDate | undefined
  // Which of a day's two tracks it would land in, so the week draws it in the half it is
  // going to be saved into. Drawn in the other one, a block dragged out in the away half
  // sat among the lessons until it was saved and then jumped across the column.
  readonly place: 'here' | 'away'
  // Take the block off one day, which is what pressing it on the week does.
  //
  // Handed up with the rest rather than reached for through a prop, because it is the draft's
  // own answer: only the panel knows which days are ticked, and only it can tell that the day
  // being pressed was the last of them.
  readonly drop: (off: DayDrop) => void
}

// One day a block is on, as the week knows it: a weekday, a place in the cycle, or both
// where a column answers to both.
export type DayDrop = {
  readonly day?: number | undefined
  readonly slot?: number | undefined
}

type Props = {
  section: Section
  state: Exclude<PanelState, { kind: 'closed' }>
  // Which edge it has opened against, which is the edge its border goes on. Chosen by the
  // view from the day being edited -- see sideFor in calendar-view.
  side?: Side | undefined
  // Only for a block being drawn. An existing block is already on the week.
  onPreview?: ((preview: Preview | undefined) => void) | undefined
  onClose: () => void
}

// What a block is, typed.
//
// Not a fallback for the drag: this is the keyboard and screen-reader path and it reaches
// everything the drag reaches, including the days. The drag settles the times and opens
// this with them filled in, so the two are one action in two halves rather than two ways
// of doing the same thing.
//
// A side panel rather than a dialog, so the week stays in view while a block is set up --
// which is what the grid's assignment panel does and for the same reason.
export function BlockPanel({ section, state, side = 'right', onPreview, onClose }: Props) {
  // Half-filled work the app has not been given yet, and mounted only while open. See
  // useHoldWhileBusy: a copy taken up from another computer underneath this panel would
  // save fields read from a document that is no longer there.
  useHoldWhileBusy(true)

  const gb = useGradebook()
  const commit = useCommit()
  const undoToast = useUndoToast()
  const subjects = selectSubjectsForSection(gb, section.id)
  const pullouts = selectPullouts(gb, section.id)
  const adults = selectAdults(gb, section.id)
  const roster = selectRoster(gb, section.id).filter((r) => r.enrollment.status.kind === 'active')
  const rotation = selectRotation(gb, section.id)

  const existing = state.kind === 'block' ? gb.timeBlocks[state.blockId] : undefined

  // The whole form as one draft, committed in one press.
  //
  // Both times in one commit is not a preference: the schema refuses a block whose end
  // precedes its start, so a teacher retyping a start time must never pass through a saved
  // document where only one of the two has moved. Holding a draft is what makes that
  // impossible rather than unlikely.
  const [draft, setDraft] = useState(() => fromState(state, existing, todayLocal()))

  // Which classes keep this block: lunch, homeroom, a duty, a period whose bell times every
  // class shares. Off the block's own copy group, so opening a shared block shows the
  // classes it is shared with.
  //
  // Only for a whole-class block. A block for some students names children on one class's
  // roster, and there is no answer to what those names would mean in another class -- so
  // the picker is absent rather than there and refusing.
  const [classIds, setClassIds] = useState<SectionId[]>(() =>
    existing === undefined ? [section.id] : blockGroup(gb, existing).map((b) => b.sectionId),
  )

  // What the panel is about, and what to do when that changes under it.
  //
  // The draft is seeded once, by the initializer above, and the panel is not unmounted
  // between one block and the next: it stays open and is handed a different `state`. So
  // without this the draft was whatever the *previous* block had put in it. Pressing Math and
  // then pressing Pack up relabelled the panel "Edit block", moved the ring to Pack up, and
  // left Math's subject and times in the boxes -- and Save wrote Math over Pack up. It was a
  // way to lose a block by pressing two of them.
  //
  // There are two kinds of change and they want opposite things:
  //
  //   a different block         start again from that block
  //   a second drag of the one  keep what has been typed, take the times and days from it
  //     being drawn
  //
  // which is why the previous kind is remembered along with the key. A drag is the only thing
  // that may write into a draft a teacher is part way through filling in, and only because
  // what it writes is the one thing it is for.
  //
  // Settled while rendering rather than in an effect. It is state derived from a prop, which
  // is the one case React sanctions this for: an effect would render once with the stale
  // draft before correcting it, and a teacher would see the old block's name in the boxes.
  const about = drawnKey(state)
  const [seen, setSeen] = useState({ key: about, kind: state.kind })
  if (about !== seen.key) {
    const afterADrag = seen.kind === 'new' && state.kind === 'new'
    setSeen({ key: about, kind: state.kind })
    if (state.kind === 'new' && afterADrag) {
      // The days are added to rather than replaced, which is the difference between the two
      // things a second drag can mean. Dragging on Monday again to fix the time must not take
      // Wednesday off; dragging on Thursday must put Thursday on. Adding does both, and a day
      // taken on by mistake comes off by pressing the box or the block itself.
      const crossed = repeatOf(state.drawsAs)
      setDraft((d) => ({
        ...d,
        start: timeOfDayFromMinutes(state.from),
        end: timeOfDayFromMinutes(state.to),
        days: alsoOn(d.days, crossed.days),
        slots: alsoOn(d.slots, crossed.slots),
        // A block that does not repeat is on the day it was drawn on, so a second drag on
        // another day moves it there. One that repeats keeps the date it started from: that
        // date is which week a fortnightly block counts from, not which day it happens on,
        // and dragging Wednesday to add Wednesday must not skip the Monday before it.
        ...(d.repeating ? {} : { from: state.on }),
        // And Where follows the last drag, unlike the days, which are added to.
        //
        // The days are a list and a second drag is adding to it; the track is one answer for
        // the whole block and a second drag is a teacher saying which one they mean. Left
        // out, the first drag decided it for good: a teacher who drew Monday's lesson in the
        // room and then dragged Wednesday out in the away half got a block in the room on
        // both days, having just said otherwise.
        ...(state.place === undefined ? {} : { place: state.place }),
      }))
    } else {
      setDraft(fromState(state, existing, todayLocal()))
      // The classes too. They are held apart from the draft and were seeded once the same
      // way, so a block opened over another one inherited the other one's classes -- and
      // saving would have moved it into them.
      setClassIds(
        existing === undefined ? [section.id] : blockGroup(gb, existing).map((b) => b.sectionId),
      )
    }
  }

  // Whether the block is the class's rather than particular children's, which is a reading of
  // the list rather than a setting beside it.
  //
  // There was a switch, and a switch means a third state the list and the switch can disagree
  // in: "some students" with nobody named, which is a block for no one that the editor then
  // had to refuse at the point of saving. Naming nobody is the class, so the question always
  // has an answer and there is nothing to refuse.
  const wholeClass = draft.students.kind === 'all'

  // What the week draws behind the panel, kept in step with the draft.
  //
  // Only for a block being drawn: one that already exists is on the week already, and a
  // second copy of it under the editor would read as a second block.
  const start = draft.start
  const end = draft.end
  const days = draft.days
  const slots = draft.slots
  const repeating = draft.repeating
  const startsOn = draft.from

  // Taking the block off one day, from a press on it on the week.
  //
  // The inverse of what a second drag does, and the reason a drag only ever adds: one gesture
  // puts the block on a day and the same gesture on the block takes it off again, so a
  // teacher who drags across one day too many does not have to find the boxes to correct it.
  //
  // Both days are filtered where a column answers to both -- see DayDrop -- because "take it
  // off Monday" means off Monday, whatever put it there.
  //
  // Whether there was anything left to take off is not decided here. The tab is handed the
  // ticked days along with this, so it can tell that the day pressed was the last one and put
  // the whole block away instead; leaving the judgement there is what keeps this a plain
  // setter, with nothing in it that goes stale between renders.
  const drop = useCallback(
    ({ day, slot }: DayDrop) => {
      setDraft((d) => ({
        ...d,
        days: d.days.filter((x) => x !== day),
        slots: d.slots.filter((x) => x !== slot),
      }))
    },
    // The setter, which React keeps stable for the life of the component, and nothing else:
    // everything this reads it reads from the updater. Named rather than left out because the
    // compiler checks a manual dependency list against the one it infers, and a list that
    // disagrees makes it give up on the whole component.
    [setDraft],
  )

  useEffect(() => {
    if (onPreview === undefined) return
    if (existing !== undefined || start === undefined || end === undefined || start >= end) {
      onPreview(undefined)
      return
    }
    onPreview({
      key: seen.key,
      from: minutesOf(start),
      to: minutesOf(end),
      days: repeating ? days : [],
      slots: repeating ? slots : [],
      on: repeating ? undefined : startsOn,
      place: draft.place,
      drop,
    })
  }, [
    onPreview,
    existing,
    start,
    end,
    days,
    slots,
    repeating,
    startsOn,
    draft.place,
    seen.key,
    drop,
  ])

  // And nothing once it is gone, however it went: saved, cancelled, or closed with the X.
  useEffect(
    () => () => {
      onPreview?.(undefined)
    },
    [onPreview],
  )
  const classOptions: ClassOption[] = selectSections(gb).map((other) => {
    if (other.id === section.id) return { section: other }
    const topic = topicOf(draft)
    const can = topic === undefined ? undefined : blockTopicFor(gb, other.id, topic)
    return {
      section: other,
      ...(can === undefined || can.ok ? {} : { unavailable: unavailableSaid(can.because) }),
    }
  })

  const save = (how: actions.WhichOnes = 'everyOne') => {
    // Pulled out of the draft into locals so the two times narrow, which is also what
    // makes it impossible to commit one of them without the other: they leave here
    // together or not at all. See the note on the draft above.
    const { start, end } = draft
    if (start === undefined || end === undefined || start >= end) return
    const topic = topicOf(draft)
    if (topic === undefined) return
    // Off the draft's own three cases rather than through the derived wholeClass, so the
    // compiler checks that each of them is answered.
    const audience =
      draft.students.kind === 'all'
        ? ({ kind: 'wholeClass' } as const)
        : draft.students.kind === 'none'
          ? ({ kind: 'nobody' } as const)
          : ({ kind: 'theseStudents', studentIds: draft.students.ids } as const)
    const patch = {
      start,
      end,
      topic,
      audience,
      place: draft.place,
      teacher: draft.teacher,
      planner: draft.planner,
      adultIds: draft.adultIds,
      note: draft.note,
    }

    // An edit to some of a repeating block's occurrences rather than all of them.
    //
    // The rhythm is unchanged -- that is what scoped checks -- so the block's own dates
    // still mean what they meant when the panel opened, and the split writes the edit onto
    // a row of its own. The classes are left alone: a Tuesday that goes its own way is this
    // class's Tuesday, which is the call the copy group already makes about an audience.
    if (existing !== undefined && how !== 'everyOne' && state.kind === 'block') {
      commit((d, at) => {
        actions.editOccurrence(d, existing.id, state.date, how, patch, at)
      })
      onClose()
      return
    }

    if (existing !== undefined) {
      commit((d, at) => {
        // The first pattern is this block; any beyond it are rows this block cannot hold.
        //
        // A row states one recurrence, so a teacher who opens a Monday block and also ticks
        // day C has described two things. The block becomes the first and the rest are added
        // beside it, in the same commit, so one press of undo takes the whole edit back.
        // Opening either of them afterwards shows that row's own days, which is what they
        // are: the cycle's days have always been a block each.
        const [first, ...also] = whenOf(draft, existing.when.except)
        if (first !== undefined) {
          actions.updateBlock(d, existing.id, { ...patch, when: first }, at)
        }
        // After the edit rather than before it, so a class joining the block gets the block
        // as it now is rather than as it was when the panel opened.
        if (wholeClass) actions.setBlockClasses(d, existing.id, classIds, at)
        for (const when of also) {
          actions.addBlockToClasses(
            d,
            { sectionId: section.id, when, ...patch },
            wholeClass ? classIds : [section.id],
            at,
          )
        }
      })
    } else {
      // One block, or one per cycle day where a drag crossed several: a rotation's days
      // are not one pattern the way Monday, Wednesday and Friday are. One commit either
      // way, so one press of undo takes the whole gesture back.
      commit((d, at) => {
        for (const when of whenOf(draft)) {
          actions.addBlockToClasses(
            d,
            { sectionId: section.id, when, ...patch },
            wholeClass ? classIds : [section.id],
            at,
          )
        }
      })
    }
    onClose()
  }

  // A reason a student is out, added from here and taken by every class.
  //
  // The name comes from the picker's add row rather than from a box of its own, so adding one
  // is the same gesture as choosing one and the newly added reason is chosen by the act of
  // adding it.
  const addReason = (typed: string) => {
    const name = typed.trim()
    if (name === '') return
    const everyClass = selectSections(gb).map((one) => one.id)
    let made: PulloutId | undefined
    commit((d, at) => {
      made = actions.addPulloutToClasses(
        d,
        [section.id, ...everyClass.filter((id) => id !== section.id)],
        name,
        at,
      )
    })
    if (made !== undefined) setDraft((d) => ({ ...d, pulloutId: made }))
    if (everyClass.length > 1) toast(copies.added(name, everyClass.length))
  }

  // An adult added from the block in front of the teacher, the way an activity is.
  //
  // This class only, where an activity is added to every class at once. An activity is a
  // thing that happens and speech is speech in whichever room it is; an adult is a person,
  // and the art specialist a fourth-grade teacher works with is not automatically in their
  // colleague's room. A teacher who does share one says so in Setup, where the row can be
  // kept in several classes.
  //
  // The id goes back to NameChips, which is what puts the new adult on this block.
  const addAnAdult = (typed: string): AdultId | undefined => {
    const name = typed.trim()
    if (name === '') return undefined
    let made: AdultId | undefined
    commit((d, at) => {
      made = actions.addAdult(d, section.id, name, at)
    })
    return made
  }

  const remove = () => {
    if (existing === undefined) return
    commit((d, at) => {
      actions.removeBlock(d, existing.id, at)
    })
    undoToast(calendar.removed(titleOf(gb, existing.topic)))
    onClose()
  }

  // Whether saving asks which occurrences it means.
  //
  // Three things have to hold. There has to be a block already -- a new one has no
  // occurrences to choose between. It has to repeat, for the same reason. And the boxes
  // have to still describe the rhythm it has: once a teacher has changed the days, "just
  // this Tuesday" is an answer to a question that no longer exists. See sameRhythm.
  const whens = existing === undefined ? [] : whenOf(draft, existing.when.except)
  const scoped =
    existing !== undefined &&
    state.kind === 'block' &&
    repeatsMoreThanOnce(existing) &&
    whens.length === 1 &&
    whens[0] !== undefined &&
    sameRhythm(whens[0], existing.when)

  // One date out of a repeating block, one of three ways. The date is the one the teacher
  // opened the block from, which is why the panel carries it: "this Wednesday" only means
  // something against the day that was clicked.
  const dropOne = (how: actions.OneOccurrence) => () => {
    if (existing === undefined || state.kind !== 'block') return
    commit((d, at) => {
      actions.dropOccurrence(d, existing.id, state.date, how, at)
    })
    undoToast(calendar.dropped[how](titleOf(gb, existing.topic)))
    onClose()
  }

  // Wider than the two other side panels, which are w-85, and for a reason rather than by
  // drift: a TimeField's open row is two number boxes plus AM, PM, Now and Clear, and at
  // 340px the number boxes were squeezed until the digits in them could not be read. This
  // panel holds two of those rows where the others hold none.
  return (
    <div
      className={
        'bg-card border-border flex flex-none flex-col shadow-lg ' +
        (side === 'left' ? 'border-r' : 'border-l')
      }
      // The number the week leaves blank at the edge this covers. One constant rather than
      // a Tailwind width here and a pixel count there, which are two numbers that have to
      // agree and no way to notice when they stop.
      style={{ width: PANEL_W }}
    >
      <div className="border-border flex h-12 flex-none items-center justify-between border-b pr-2 pl-4">
        <span className="text-sm font-semibold">
          {existing === undefined ? calendar.panel.newBlock : calendar.panel.editBlock}
        </span>
        <Button variant="ghost" size="icon-sm" aria-label={common.close} onClick={onClose}>
          <X />
        </Button>
      </div>

      <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4">
        {/* Which classes keep this block, under the title, which is where the assignment
            panel puts the same control and for the reason written there: what a thing is and
            who gets it is one thought, and it is the first one. It was in the middle of this
            panel, below the days and the times, where a teacher had passed it before they
            knew it was a question. */}
        {wholeClass ? (
          <ClassPicker options={classOptions} chosen={classIds} onChange={setClassIds} />
        ) : null}

        {/* Two pickers, either of which may be left empty, and a box for the thing that is
            neither.

            It was three modes behind a switch -- subject, or time out of class, or something
            else -- which made a teacher classify their block before they could say what it
            was, and made the two commonest pairs unsayable: Maya leaving Math for Speech, and
            the assembly that ate Reading. Both of those are a subject *and* an activity. Now
            they are two questions with two answers, and either answer on its own is a
            complete one.

            Neither of them is where the out-of-class-ness lives. That is the toggle under
            Who, and it has to be separate: a therapist coming into the room and a child going
            out to one are the same activity with opposite answers. */}
        <Group title={calendar.panel.whatItIs}>
          <Field label={common.subject}>
            {/* No way to add from here: a subject is what the class teaches and is set up
                under Setup, where it carries a color, a code and a place in the report
                card. The activity picker below does offer one, because its list is a list of
                names and nothing else. */}
            <NamePicker
              clearable
              options={subjects.map((s) => ({ id: s.id, name: s.name }))}
              value={draft.subjectId}
              placeholder={calendar.panel.noSubject}
              label={common.subject}
              onPick={(subjectId) => {
                setDraft((d) => ({ ...d, subjectId: subjectId as SubjectId | undefined }))
              }}
            />
          </Field>

          <Field label={calendar.panel.anActivity}>
            {/* Choosing and adding in one control, which is what the contacts panel does with
                contact methods.
                It was a dropdown with a text box and an Add button under it -- three controls
                for one decision, and the box sat there on every block whether or not anything
                was being added. A teacher building a week meets the gap in their list while
                they are building it: the block in front of them is a child leaving for
                something that is not on it yet, and the picker offers to add exactly what they
                have typed, once what they have typed matches nothing.

                Added to every class at once, because the list is per class and a child in
                speech is in speech whichever room they are in. The rows are joined, so a
                rename later reaches all of them -- and the toast says how many classes took
                it, because a control that quietly writes into another class is a control a
                teacher cannot trust. */}
            <NamePicker
              clearable
              options={pullouts.map((p) => ({ id: p.id, name: p.name }))}
              value={draft.pulloutId}
              placeholder={calendar.panel.noActivity}
              label={calendar.panel.anActivity}
              onPick={(pulloutId) => {
                setDraft((d) => ({ ...d, pulloutId: pulloutId as PulloutId | undefined }))
              }}
              onAdd={(name) => {
                addReason(name)
              }}
            />
          </Field>
        </Group>

        <Group title={calendar.panel.whoItIsFor}>
          <Field label={calendar.panel.students}>
            {/* One control, and the whole class is a row in it.
                It was two: a dropdown choosing between the class and some children, and then
                the whole roster as a scrolling column of checkboxes under it. Both went. The
                dropdown was a question a teacher had to answer before they could name anyone,
                and the checkbox list meant reading twenty-eight names to choose three, with
                what had been chosen legible only by scrolling back through them.

                Naming nobody is the whole class, so the answer is never missing and there is
                no state in which the block is for no one. Picking The whole class is how a
                teacher gets back there having named someone. */}
            <NameChips
              options={[
                // The same word the class picker's own row uses and the same word the
                // toolbar's student filter opens on, because they are the same idea and a
                // teacher should not have to learn that "The whole class" here is "All"
                // eighteen pixels away.
                { id: EVERYONE, name: common.all },
                // And the opposite answer, next to it rather than at the foot of the roster:
                // the two ends of the question belong together, and a teacher writing down a
                // prep period should not have to read twenty-four names to find None.
                { id: NOBODY, name: common.none },
                ...roster.map((r) => ({
                  id: r.student.id,
                  name: `${r.student.firstName} ${r.student.lastName}`.trim(),
                })),
              ]}
              values={
                // Chips for the children and for nothing else. All and None are answers
                // about the whole roster rather than people on a list, so each of them is
                // said once, by the box itself -- a chip reading "None" beside a box
                // reading "None" is the same word twice, and a chip with a cross on it
                // offers to remove a thing that is not there.
                draft.students.kind === 'these' ? draft.students.ids : []
              }
              placeholder={
                draft.students.kind === 'all'
                  ? common.all
                  : draft.students.kind === 'none'
                    ? common.none
                    : calendar.panel.findStudent
              }
              label={calendar.panel.students}
              onChange={(picked) => {
                // Whichever was just chosen wins outright, rather than joining what was
                // there. All, None and a named child are three answers to one question, so
                // a list that let two of them stand would show a block that is for nobody
                // and for Maya at once -- and picking a child with None already on would
                // otherwise leave None winning, because it is still in the list.
                setDraft((d) => {
                  // What the picker was showing, which has to be the same list it was
                  // given above or the difference below is taken against the wrong thing:
                  // counting None as already picked would make choosing it a second time
                  // look like nothing new was added, and drop the block back to the
                  // whole class.
                  const before: readonly string[] =
                    d.students.kind === 'these' ? d.students.ids : []
                  const added = picked.filter((id) => !before.includes(id))
                  // And the teacher row goes back to its default on the way in, because
                  // it is about to be hidden: a block left saying the teacher was elsewhere
                  // while the panel stopped showing the row is a fact nothing on screen
                  // can put right.
                  if (added.includes(NOBODY))
                    return { ...d, students: { kind: 'none' }, teacher: 'withThem' }
                  if (added.includes(EVERYONE)) return { ...d, students: { kind: 'all' } }
                  const named = picked.filter((id) => id !== NOBODY && id !== EVERYONE)
                  return {
                    ...d,
                    students:
                      named.length === 0
                        ? { kind: 'all' }
                        : { kind: 'these', ids: named as StudentId[] },
                  }
                })
              }}
            />
          </Field>

          {/* Whether those people are in the room. Two words rather than a switch, because
              "away" is not the absence of "here" to a teacher reading it: the class walking
              to Art and a student pulled to speech are both away, and both are things that
              happened rather than settings left off. */}
          <Field label={calendar.panel.where}>
            <Tabs
              value={draft.place}
              onValueChange={(place) => {
                setDraft((d) => ({ ...d, place: place as Draft['place'] }))
              }}
            >
              <TabsList className="w-full">
                <TabsTrigger value="here">{calendar.panel.inTheRoom}</TabsTrigger>
                <TabsTrigger value="away">{calendar.panel.away}</TabsTrigger>
              </TabsList>
            </Tabs>
          </Field>

          {/* And where the teacher is, which the row above does not answer and which the
              week could not say at all before.
              Recess and a specialist period are both the class away, and the difference
              between them is the whole of what this row is for: one is a duty and the other
              is forty minutes back. An aide covering the room while the teacher is at a
              meeting is the case that could not be written down in any shape -- the class
              was here, so the block said the teacher was.

              Not asked at all where the block has no children on it. "With class" has no
              class: a prep period is the teacher's own time by definition, and a row whose
              two answers are the same answer is a row in the way. The draft is put back to
              with-them when None is chosen, so nothing is left saved that the panel is no
              longer showing. */}
          {draft.students.kind === 'none' ? null : (
            <Field label={calendar.panel.you}>
              <Tabs
                value={draft.teacher}
                onValueChange={(teacher) => {
                  setDraft((d) => ({ ...d, teacher: teacher as Draft['teacher'] }))
                }}
              >
                <TabsList className="w-full">
                  <TabsTrigger value="withThem">{calendar.panel.withThem}</TabsTrigger>
                  <TabsTrigger value="notWithThem">{calendar.panel.notWithThem}</TabsTrigger>
                </TabsList>
              </Tabs>
            </Field>
          )}

          {/* Whether Plan draws it. Asked for every block, a prep period included: some
              teachers want a line about one and some do not. Leaving a block out keeps
              anything already written for it, and putting it back shows that again. */}
          <Field label={calendar.panel.addToPlanner}>
            <Tabs
              value={draft.planner}
              onValueChange={(planner) => {
                setDraft((d) => ({ ...d, planner: planner as Draft['planner'] }))
              }}
            >
              <TabsList className="w-full">
                <TabsTrigger value="include">{calendar.panel.plannerYes}</TabsTrigger>
                <TabsTrigger value="leaveOut">{calendar.panel.plannerNo}</TabsTrigger>
              </TabsList>
            </Tabs>
          </Field>

          {/* Who else is there, from the class's own list -- which is what the note was
              being used for and could not be counted or renamed. Added from here as an
              activity is, so the gap in the list is filled where a teacher meets it. */}
          <Field label={calendar.panel.otherAdults}>
            <NameChips
              options={adults.map((a) => ({ id: a.id, name: a.name }))}
              values={draft.adultIds}
              placeholder={
                draft.adultIds.length === 0 ? calendar.panel.noAdults : calendar.panel.findAdult
              }
              label={calendar.panel.otherAdults}
              onChange={(picked) => {
                setDraft((d) => ({ ...d, adultIds: picked as AdultId[] }))
              }}
              onAdd={(name) => addAnAdult(name)}
            />
          </Field>
        </Group>

        {/* How often it comes round, which is the block's own answer now rather than a
            property of a schedule it belonged to.
            Shown for a block that already exists as well as a new one, and that is the
            difference recurrence made: changing "Mondays and Wednesdays" to "every day"
            used to mean deleting rows and drawing new ones, and is now one edit here. */}
        <Group title={calendar.panel.whenItHappens}>
          <Field label={calendar.panel.repeats}>
            {/* Two buttons, and the days underneath.
                This was a list of three -- on these days, on a day of the cycle, just once --
                which asked a teacher to classify their block before they could say anything
                about it, and made the two kinds of day a choice between. They are not: a
                class can meet on Mondays and on every C day, and saying so used to mean
                entering the block twice. */}
            <Tabs
              value={draft.repeating ? 'yes' : 'no'}
              onValueChange={(v) => {
                setDraft((d) => ({ ...d, repeating: v === 'yes' }))
              }}
            >
              <TabsList className="w-full">
                <TabsTrigger value="yes">{calendar.panel.doesRepeat}</TabsTrigger>
                <TabsTrigger value="no">{calendar.panel.justOnce}</TabsTrigger>
              </TabsList>
            </Tabs>
          </Field>

          {draft.repeating ? (
            <>
              <Field label={calendar.panel.days}>
                <PickDays
                  fill
                  choices={[1, 2, 3, 4, 5].map((day) => ({
                    value: day,
                    short: dates.weekdayShort(day),
                    full: dates.weekday(day),
                  }))}
                  values={draft.days}
                  onChange={(days) => {
                    setDraft((d) => ({ ...d, days }))
                  }}
                />
              </Field>

              {/* Shown only where the class runs a rotation, so a teacher on an ordinary
                  week never meets the idea. */}
              {rotation === undefined ? null : (
                <Field label={calendar.panel.cycleDay}>
                  <PickDays
                    choices={Array.from({ length: rotation.dayCount }, (_, slot) => {
                      const name = rotation.dayNames[slot] ?? String(slot + 1)
                      return { value: slot, short: name, full: name }
                    })}
                    values={draft.slots}
                    onChange={(slots) => {
                      setDraft((d) => ({ ...d, slots }))
                    }}
                  />
                </Field>
              )}

              {draft.days.length === 0 && draft.slots.length === 0 ? (
                <p className="text-muted-foreground text-sm">{calendar.panel.pickADay}</p>
              ) : null}

              {/* Every so many weeks, or every so many months. A number and a unit
                    rather than a list of every combination, which is both shorter to read
                    and the only way "every three months" is reachable at all.
                    Counted from when the block starts -- from the week for weeks, and
                    from its place in the month for months -- which is why the start date
                    below is not optional.

                    It measures the weekdays only. A day of a cycle comes round when the
                    cycle brings it round, which is what a cycle is for. */}
              {draft.days.length === 0 ? null : (
                <Field label={calendar.panel.howOften}>
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground text-sm">
                      {calendar.panel.everyWord}
                    </span>
                    <Select
                      value={String(draft.every)}
                      onValueChange={(n) => {
                        setDraft((d) => ({ ...d, every: Number(n) }))
                      }}
                    >
                      <SelectTrigger className="w-18">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {[1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12].map((n) => (
                          <SelectItem key={n} value={String(n)}>
                            {String(n)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Select
                      value={draft.unit}
                      onValueChange={(unit) => {
                        setDraft((d) => ({ ...d, unit: unit as Draft['unit'] }))
                      }}
                    >
                      <SelectTrigger className="flex-1">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="weeks">{calendar.panel.weeks(draft.every)}</SelectItem>
                        <SelectItem value="months">{calendar.panel.months(draft.every)}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </Field>
              )}
              {/* Which place in the month it keeps, said rather than left to be worked
                    out: a teacher who picks months needs to know the app means "the second
                    Monday" and not "the 14th". */}
              {draft.unit === 'months' && draft.days.length > 0 ? (
                <p className="text-muted-foreground text-sm">
                  {calendar.panel.sameWeekOfMonth(weekOfMonth(draft.from))}
                </p>
              ) : null}
            </>
          ) : null}

          {/* The stretch of calendar it runs over. This is the semester change: a block
                that stops in January and another that starts after it, said here rather
                than by making a second calendar. */}
          <div className="flex items-end gap-2">
            <Field label={calendar.panel.starts}>
              <DateField
                value={draft.from}
                onChange={(from) => {
                  if (from === undefined) return
                  setDraft((d) => ({ ...d, from }))
                }}
              />
            </Field>
            {!draft.repeating ? null : (
              <Field label={calendar.panel.stops}>
                <DateField
                  value={draft.until}
                  onChange={(until) => {
                    setDraft((d) => ({ ...d, until }))
                  }}
                />
              </Field>
            )}
          </div>
          {draft.until !== undefined && draft.until < draft.from ? (
            <p className="text-destructive text-sm">{calendar.blockBackwardsDates}</p>
          ) : null}
          {!draft.repeating && isWeekend(draft.from) ? (
            <p className="text-destructive text-sm">{calendar.panel.notASchoolDay}</p>
          ) : null}

          {/* One above the other rather than side by side. A TimeField opens into a row of
              its own -- the two boxes, AM, PM, Now, Clear -- and two of those beside each
              other are wider than the panel: the second one's last controls were drawn off
              the edge of the window, where a teacher could neither read nor reach them. */}
          <div className="flex min-w-0 flex-col gap-3">
            <Field label={calendar.panel.from}>
              <TimeField
                value={draft.start}
                onChange={(start) => {
                  setDraft((d) => ({ ...d, start }))
                }}
              />
            </Field>
            <Field label={calendar.panel.to}>
              <TimeField
                value={draft.end}
                onChange={(end) => {
                  setDraft((d) => ({ ...d, end }))
                }}
              />
            </Field>
          </div>
        </Group>

        {/* The two free-text boxes, under a rule below the three questions rather than
            under a fourth heading: they are what a teacher writes rather than what the app
            counts, and neither is required.

            The label used to sit third in "Block", under the subject and the activity
            and above everything else, called "Name". Two things were wrong with that. It
            read as the block's identity -- the first thing a teacher met after the pickers,
            so it got the lesson's name typed into it while the subject picker sat empty
            beside it -- and "Name" says nothing about what it does to the ones above. It
            is an override of what the block is called and nothing else, which is a thing a
            teacher reaches for last, so it is down here with the note and says so. */}
        <div className="border-border flex flex-col gap-3 border-t pt-3">
          <Field label={calendar.panel.label} htmlFor="block-label">
            <Input
              id="block-label"
              value={draft.label}
              placeholder={calendar.panel.nameOptional}
              onChange={(e) => {
                setDraft((d) => ({ ...d, label: e.target.value }))
              }}
            />
            {/* Always, where it used to appear only once a subject or activity was also
                chosen. The hint is what the box is for -- a field named Label with nothing
                under it is the same puzzle "Name" was -- and a teacher reading it before
                typing is the point of moving the box down here. */}
            <p className="text-muted-foreground mt-1 text-sm">{calendar.panel.labelWins}</p>
          </Field>
          {/* A period number, a room, who else is in there. */}
          <Field label={calendar.panel.note} htmlFor="block-note">
            <Input
              id="block-note"
              value={draft.note}
              onChange={(e) => {
                setDraft((d) => ({ ...d, note: e.target.value }))
              }}
            />
          </Field>
        </div>
      </div>

      <div className="border-border flex flex-none items-center gap-2 border-t p-3">
        {/* Saving a repeating block asks which of its occurrences the edit is for, the way
            taking one off already does.
            The question is the same question and so are the four answers: a teacher who has
            learned that removing a Tuesday asks which Tuesdays should not find that changing
            one does not ask at all. It is what lets a roster differ by date without the
            document holding a roster per date -- Maya joins this Tuesday's speech group, or
            joins it from now on, and either way the Tuesdays already past keep the roster
            they had.

            Only where the boxes still describe the rhythm the block has. A teacher who has
            just changed the days or the dates is editing the series itself, and there is no
            longer a series in which "just this Tuesday" means what it meant when the panel
            opened. See sameRhythm. */}
        {!scoped ? (
          <Button
            onClick={() => {
              save()
            }}
            disabled={!canSave(draft)}
          >
            {existing === undefined ? calendar.add : common.save}
          </Button>
        ) : (
          <Popover>
            <PopoverTrigger asChild>
              <Button disabled={!canSave(draft)}>{common.save}</Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="flex w-72 flex-col items-stretch gap-1 p-2">
              {/* The date the block was opened from. `scoped` is only ever true for a block
                  already on the week, so there is one to name. */}
              <p className="text-muted-foreground px-1 pb-1 text-xs">
                {calendar.panel.changeWhich(formatDate(state.date))}
              </p>
              {(
                [
                  ['justThisOne', calendar.panel.justThisOne],
                  // Only for a block with more than one weekday to tell apart. See
                  // canSplitWeekday.
                  ...(actions.canSplitWeekday(existing)
                    ? ([
                        [
                          'thisWeekdayOnward',
                          calendar.panel.thisWeekdayOnward(dates.weekday(weekdayOf(state.date))),
                        ],
                        [
                          'thisWeekday',
                          calendar.panel.thisWeekday(dates.weekday(weekdayOf(state.date))),
                        ],
                      ] as const)
                    : []),
                  ['thisAndTheRest', calendar.panel.thisAndTheRest],
                  ['everyOne', calendar.panel.everyOne],
                ] as const
              ).map(([how, said]) => (
                <Button
                  key={how}
                  variant="ghost"
                  size="sm"
                  className="justify-start"
                  onClick={() => {
                    save(how)
                  }}
                >
                  {said}
                </Button>
              ))}
            </PopoverContent>
          </Popover>
        )}
        <Button variant="outline" onClick={onClose}>
          {common.cancel}
        </Button>
        <div className="flex-1" />
        {existing === undefined ? null : repeatsMoreThanOnce(existing) ? (
          // Three answers rather than one, because "remove this" means three different
          // things to a teacher looking at one Wednesday of a biweekly lesson, and a
          // wrong guess costs a term of them in the wrong week. This is the choice every
          // calendar app puts to its user, and the app must not make it for them.
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="ghost" className="text-destructive">
                {common.delete}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="flex w-72 flex-col items-stretch gap-1 p-2">
              <p className="text-muted-foreground px-1 pb-1 text-xs">
                {calendar.panel.removeWhich(
                  formatDate(state.kind === 'block' ? state.date : draft.from),
                )}
              </p>
              <Button
                variant="ghost"
                size="sm"
                className="justify-start"
                onClick={dropOne('skipIt')}
              >
                {calendar.panel.justThisOne}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="justify-start"
                onClick={dropOne('moveTheRest')}
              >
                {calendar.panel.moveTheRest}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="justify-start"
                onClick={dropOne('endItHere')}
              >
                {calendar.panel.endItHere}
              </Button>
              <Button variant="ghost" size="sm" className="justify-start" onClick={remove}>
                {calendar.panel.allOfIt}
              </Button>
            </PopoverContent>
          </Popover>
        ) : (
          <Button variant="ghost" className="text-destructive" onClick={remove}>
            {common.delete}
          </Button>
        )}
      </div>
    </div>
  )
}

// One question of the three, with its name over it.
//
// The panel was a single column of a dozen fields with nothing between them, so a teacher
// scrolling it could not tell where the times ended and the audience began -- and the class
// picker sat in the middle of that run, between the note and the days, where it read as one
// more detail rather than the first decision.
//
// A rule and a heading, which is what the assignment panel divides its own fields with.
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-border flex flex-col gap-4 border-t pt-3 first:border-t-0 first:pt-0">
      <h3 className="text-muted-foreground text-xs font-semibold">{title}</h3>
      {children}
    </section>
  )
}

type Draft = {
  start: TimeOfDay | undefined
  end: TimeOfDay | undefined
  // Either, neither, or both. See topicOf and BlockTopic: the block says what it is with
  // these, and the name is only read when the other two are empty.
  subjectId: SubjectId | undefined
  pulloutId: PulloutId | undefined
  label: string
  // Which children the block is for, as the three answers the schema has rather than as a
  // list with two of them folded into its length.
  //
  // It was a list where empty meant the whole class, which worked while there were only
  // two answers to give. There are three now -- the class, some of them, and none at all --
  // and a third could not be folded into the same list: "no children" and "the whole class"
  // would both be an empty array. Written out, the state the editor is in is the state the
  // block will be saved in, and neither can be reached by accident.
  students: { kind: 'all' } | { kind: 'none' } | { kind: 'these'; ids: StudentId[] }
  place: 'here' | 'away'
  // Where the teacher is, which the line above does not answer: the class is at Art
  // whether or not you went with them.
  teacher: 'withThem' | 'notWithThem'
  // Whether Plan draws it. A third question: recess is a block the teacher is at and plans
  // nothing for.
  planner: 'include' | 'leaveOut'
  adultIds: AdultId[]
  note: string
  // How often it comes round, and over what stretch of the calendar. All of it in the
  // draft rather than committed field by field, because `until` before `from` is a block
  // the schema refuses and a teacher editing one of the two dates must not pass through
  // that -- the same reason the two times are here.
  // Whether it comes round at all, and then which days it comes round on. Two questions
  // rather than one three-way choice: a block is on Mondays, or on day C, or on both, and a
  // list that made those exclusive could not say the third. See whenOf.
  repeating: boolean
  days: number[]
  every: number
  unit: 'weeks' | 'months'
  slots: number[]
  from: CalendarDate
  until: CalendarDate | undefined
}

// What a set of drawn-on columns says about when a block repeats.
function repeatOf(rs: readonly (BlockRepeat | undefined)[]) {
  const drawn = rs.filter((r) => r !== undefined)
  const first = drawn[0]
  return {
    repeating: first === undefined ? true : first.kind !== 'once',
    // Every column the drag crossed, gathered: five weekdays are one pattern one row
    // can state, and several cycle days are a row each. See whenOf.
    days: drawn.flatMap((r) => (r.kind === 'weekdays' ? r.days : [])).sort((a, b) => a - b),
    every: first?.kind === 'weekdays' ? first.every : 1,
    unit: first?.kind === 'weekdays' ? first.unit : ('weeks' as const),
    slots: drawn.flatMap((r) => (r.kind === 'cycleDay' ? [r.slot] : [])).sort((a, b) => a - b),
  }
}

// What is already ticked, plus what a drag has just crossed.
const alsoOn = (had: readonly number[], crossed: readonly number[]): number[] =>
  [...new Set([...had, ...crossed])].sort((a, b) => a - b)

// One drag, as a value that changes when the drag does.
//
// A string rather than the object, because the panel is handed a fresh object on every
// render of the tab and comparing those would report a new drag every time. What identifies
// a drag is its two times and the columns it crossed.
export function drawnKey(state: Exclude<PanelState, { kind: 'closed' }>): string {
  if (state.kind !== 'new') return state.blockId
  const where = state.drawsAs
    .map((r) =>
      r === undefined
        ? ''
        : r.kind === 'weekdays'
          ? `w${r.days.join('.')}`
          : r.kind === 'cycleDay'
            ? `c${String(r.slot)}`
            : 'o',
    )
    .join('|')
  // The track counts as part of what the drag said, so that redrawing the same hours in the
  // other half of a column reads as a new drag rather than as the same one. Without it the
  // one way to change a drawn block's Where by drawing it again -- draw it over there
  // instead -- was the one drag the panel could not tell apart from the last.
  return `${String(state.from)}-${String(state.to)}-${where}-${state.place ?? ''}`
}

function fromState(
  state: Exclude<PanelState, { kind: 'closed' }>,
  block: TimeBlock | undefined,
  today: CalendarDate,
): Draft {
  if (block !== undefined) {
    const when = block.when
    return {
      start: block.start,
      end: block.end,
      subjectId: block.topic.subjectId,
      pulloutId: block.topic.pulloutId,
      label: block.topic.label ?? '',
      students:
        block.audience.kind === 'theseStudents'
          ? { kind: 'these', ids: [...block.audience.studentIds] }
          : block.audience.kind === 'nobody'
            ? { kind: 'none' }
            : { kind: 'all' },
      place: block.place,
      teacher: block.teacher,
      planner: block.planner ?? 'include',
      adultIds: [...block.adultIds],
      note: block.note ?? '',
      ...repeatOf([when.repeats]),
      from: when.from,
      until: when.until,
    }
  }

  const drawn = state.kind === 'new' ? state : { drawsAs: [], from: 9 * 60, to: 10 * 60, on: today }
  return {
    start: timeOfDayFromMinutes(drawn.from),
    end: timeOfDayFromMinutes(drawn.to),
    // Nothing chosen, in any of the three boxes.
    //
    // It opened on the class's first subject, on the reasoning that a lesson is what a
    // teacher draws nine times in ten and one already chosen is one less press. The press
    // it saved was not the press being made: the first subject is whichever one happens to
    // sort first, so nine blocks in ten opened saying Art and had to be corrected -- and a
    // teacher drawing Recess or Lunch got a box that quietly claimed a subject they never
    // chose, which is the one thing a prefilled field must not do. Three empty boxes and a
    // Save that waits for one of them to be filled says what the block needs and guesses at
    // none of it.
    subjectId: undefined,
    pulloutId: undefined,
    label: '',
    students: { kind: 'all' },
    // Where the drag was made, and in the room for a block opened from the toolbar, which
    // is drawn nowhere and so has no half of a column to be read off.
    place: state.kind === 'new' ? (state.place ?? 'here') : 'here',
    // With the class, which is what an ordinary lesson is and what nine blocks in ten are. The
    // subject is not guessed at above and this is, because unlike a subject it has only two
    // answers and one of them is almost always right -- a block with no answer at all would
    // be a third state nothing on the week could draw.
    teacher: 'withThem',
    // In, which is what every block was before a block could be left out.
    planner: 'include',
    adultIds: [],
    note: '',
    // What the column that was drawn on repeats as, worked out by the resolver: Tuesdays
    // in a class on an ordinary week, day C in one on a rotation. See drawnHere.
    ...repeatOf(drawn.drawsAs),
    // The day that was drawn on, not today. See `on` on the panel's state.
    from: drawn.on,
    until: undefined,
  }
}

// What the two pickers and the box add up to, or undefined where they add up to nothing.
//
// All three, whatever the others say. The name is an override of what the block is called
// rather than a fallback for having named nothing -- see titleOf -- so a teacher who chooses
// Reading, chooses Assembly and types "Fall assembly" gets all three, and the block is called
// the last of them.
function topicOf(draft: Draft): BlockTopic | undefined {
  const label = draft.label.trim()
  const topic = {
    ...(draft.subjectId === undefined ? {} : { subjectId: draft.subjectId }),
    ...(draft.pulloutId === undefined ? {} : { pulloutId: draft.pulloutId }),
    ...(label === '' ? {} : { label }),
  }
  return Object.keys(topic).length === 0 ? undefined : topic
}

// The recurrence the draft describes: the weekdays as one entry, and each day of the cycle
// as one of its own.
//
// A rotation's days are separate blocks and a week's are one, because Monday, Wednesday
// and Friday are one pattern a single row can state and days C, E and A are three
// positions in a cycle that only a row each can.
//
// Both together where a teacher has ticked both, which is what lets the panel ask the two
// questions side by side rather than making them a choice. It costs nothing in the document:
// a block that is on Mondays and on every C day is the two rows it always would have been,
// entered once instead of twice.
// What the panel's "when" boxes add up to: one recurrence, or several where a teacher has
// described more than one.
//
// `kept` is the dates the block being edited does not happen on, and it belongs to the
// first pattern only -- that pattern is the block itself, and the others are new rows that
// have never been cancelled on any date.
//
// Passing them at all is a fix rather than a nicety. This built every window with an empty
// except list, so saving any edit to a block wiped every date a teacher had taken it off:
// open a block to correct its end time, press Save, and the speech session called off in
// October was quietly back on. It is the list "just this one" writes to, so without this
// the first edit afterwards would undo it and leave the one-off standing beside the
// occurrence it replaced.
function whenOf(draft: Draft, kept: readonly CalendarDate[] = []): BlockWhen[] {
  const window = {
    from: draft.from,
    ...(draft.until === undefined ? {} : { until: draft.until }),
  }
  const first = { ...window, except: [...kept] }
  const rest = { ...window, except: [] as CalendarDate[] }
  if (!draft.repeating) return [{ repeats: { kind: 'once' }, ...first }]
  const whens: BlockWhen[] = []
  if (draft.days.length > 0) {
    whens.push({
      repeats: { kind: 'weekdays', days: draft.days, every: draft.every, unit: draft.unit },
      ...first,
    })
  }
  for (const slot of draft.slots) {
    whens.push({
      repeats: { kind: 'cycleDay', slot },
      ...(whens.length === 0 ? first : rest),
    })
  }
  return whens
}

// Whether the boxes still describe the rhythm the block already has.
//
// What it leaves out is the except list, which is not part of the rhythm: a block with a
// date taken off it repeats on exactly the days it did before.
//
// This is what decides whether saving asks which occurrences it means. A teacher who has
// just changed the days or the dates is editing the series itself, and "just this Tuesday"
// is not an answer to that -- there is no longer a series in which this Tuesday means what
// it meant when the panel opened.
function sameRhythm(a: BlockWhen, b: BlockWhen): boolean {
  if (a.from !== b.from || a.until !== b.until) return false
  const one = a.repeats
  const two = b.repeats
  if (one.kind !== two.kind) return false
  if (one.kind === 'weekdays' && two.kind === 'weekdays') {
    return (
      one.every === two.every &&
      one.unit === two.unit &&
      one.days.length === two.days.length &&
      one.days.every((day, i) => day === two.days[i])
    )
  }
  if (one.kind === 'cycleDay' && two.kind === 'cycleDay') return one.slot === two.slot
  return true
}

function canSave(draft: Draft): boolean {
  if (draft.start === undefined || draft.end === undefined) return false
  if (draft.start >= draft.end) return false
  // A block that happens on no day is one the resolver would draw nowhere, so it is
  // refused here rather than saved and lost. A block that does not repeat names its day by
  // its start date and so has nothing to tick.
  if (draft.repeating && draft.days.length === 0 && draft.slots.length === 0) return false
  // And one that happens once has to happen on a school day: every view of the schedule is a
  // school week, so a Saturday block is drawn nowhere. See notASchoolDay.
  //
  // Only for a one-off. A repeating block's start date is an anchor rather than a day it
  // happens on -- it says which week "every other" counts from -- so a Saturday there is
  // harmless and refusing it would be refusing something true.
  if (!draft.repeating && isWeekend(draft.from)) return false
  if (draft.until !== undefined && draft.until < draft.from) return false
  if (topicOf(draft) === undefined) return false
  // Nothing to check about who it is for: naming nobody is the whole class, so there is no
  // way to describe a block for no one. See wholeClass in the panel.
  return true
}

// Whether a block comes round more than once, which is what earns a teacher the choice of
// which occurrence they are taking off.
//
// A one-off has nothing to choose between, so it keeps the plain Remove: offering "just
// this one" for a block that only ever happens once is three questions about a decision
// with one answer.
function repeatsMoreThanOnce(block: TimeBlock): boolean {
  return block.when.repeats.kind !== 'once'
}
