import { Fragment, useState } from 'react'
import { ChevronDown, ChevronRight, Plus } from 'lucide-react'
import { toast } from 'sonner'

import { useUndoToast } from '../hooks/use-undo-toast'

import { calendar as words, common, setup } from '@/copy'

import type { AdultId, PulloutId, SectionId, StudentId } from '@/domain/ids'
import { lastFirst } from '@/domain/names'
import type { Pullout } from '@/domain/schema'
import { rotationGroup, rotationLike, unavailableSaid } from '@/domain/copies'
import {
  actions,
  selectAdultsWithUse,
  selectPulloutsWithUse,
  selectRoster,
  selectRotation,
  selectSections,
  selectServiceMinutesFor,
  selectStudentsOnActivity,
} from '@/store'

import { useCommit, useGradebook, usePrefs } from '../app-context'
import { AddRow } from '../components/add-row'
import { type ClassOption, ClassPicker } from '../components/class-picker'
import { ColorPicker } from '../components/color-picker'
import { DateField } from '../components/date-field'
import { EmojiPicker } from '../components/emoji-picker'
import { Field } from '../components/field'
import { HoverHint } from '../components/hover-hint'
import { NamePicker } from '../components/name-picker'
import { PageHeader } from '../components/frames'
import { ACTION_ALIGN } from '../components/list-columns'
import { RemoveAction } from '../components/row-action'
import { DragHandle } from '../components/reorder'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select'
import { useCurrentSection } from '../hooks/use-current-section'
import { useHoldWhileBusy } from '../hooks/use-hold-while-busy'
import { useReorder } from '../hooks/use-reorder'
import { RemoveNameButton, UseCount, nameTaken } from './name-rows'

// Fixed tracks and one shared fraction, so the header, the rows and the add row all lay
// out the same. See ../components/list-columns.
const pulloutCols = 'grid-cols-[24px_minmax(0,1fr)_72px_56px_7rem_5.5rem_88px_5rem]'

// The lists a class's week is written in.
//
// What is here is the vocabulary and the calendar: the reasons a student can be out of
// class, and which weeks are in force over which dates. The week itself is arranged on
// the Schedule tab, because a block is a thing a teacher draws rather than a row they
// fill in.
export function CalendarPanel() {
  const gb = useGradebook()
  const section = useCurrentSection()
  const commit = useCommit()
  const setView = usePrefs((p) => p.setView)
  const setFilters = usePrefs((p) => p.setCalendarFilters)
  const [newPullout, setNewPullout] = useState('')
  // While there is a name in the box. See the note in the contacts panel: this is on
  // screen for as long as the teacher is in this part of Setup, so what is held is the
  // half-typed name rather than the panel.
  useHoldWhileBusy(newPullout !== '')
  // Which activity's per-student figures are open. One at a time, because two open lists
  // push the rest of the table off the screen and the question is about one activity.
  const [open, setOpen] = useState<PulloutId | null>(null)

  // The section can be missing for a moment while a class is being removed, and the
  // reorder hook below has to run either way: a hook skipped on one render and taken on
  // the next is the bug this shape exists to avoid.
  const sectionId = section?.id
  const pullouts = sectionId === undefined ? [] : selectPulloutsWithUse(gb, sectionId)

  const order = useReorder(
    pullouts.map((s) => s.pullout.id),
    (ids) => {
      commit((d, at) => {
        actions.reorderPullouts(d, ids as PulloutId[], at)
      })
    },
  )

  // How many children the activity concerns, for the row's own button. Everybody the
  // timetable names on it, not only those given a figure of their own -- see
  // selectStudentsOnActivity.
  const onActivity = (pulloutId: PulloutId) => selectStudentsOnActivity(gb, pulloutId).size

  // The count is the way through to the week rather than the end of the road. A teacher
  // told they cannot remove a pullout should be able to go and see what is using it.
  const showWeek = () => {
    setFilters({ on: null, studentId: null })
    setView('calendar')
  }

  if (section === undefined || sectionId === undefined) return null

  const add = () => {
    const name = newPullout.trim()
    if (name === '') return
    if (
      nameTaken(
        pullouts.map((s) => s.pullout),
        '',
        name,
      )
    ) {
      toast.error(words.setup.activityTaken(name))
      return
    }
    commit((d, at) => {
      actions.addPullout(d, sectionId, name, at)
    })
    setNewPullout('')
  }

  return (
    <div>
      <PageHeader title={common.calendar} />

      <h3 className="mb-2 text-sm font-semibold">{words.setup.pullouts}</h3>
      <div className="bg-card rounded-lg border">
        <div
          className={`grid ${pulloutCols} text-muted-foreground items-center gap-2 border-b px-3 py-1.5 text-xs`}
        >
          <span />
          <span>{common.name}</span>
          <span />
          <span />
          {/* The hint is on the heading rather than under it, because there is one row of
              headings and as many rows of pullouts as the class has: a bare "Minutes a
              week" over a column of blanks reads as missing data rather than as nothing
              required. */}
          <HoverHint hint={words.setup.minutesPerWeekHint}>
            <span>{words.setup.minutesPerWeek}</span>
          </HoverHint>
          {/* The figure above is the class's; this is where a child owed a different amount
              gets their own, which on a caseload is most of them. */}
          <HoverHint hint={words.setup.perStudentHint}>
            <span>{words.setup.perStudent}</span>
          </HoverHint>
          <span>{words.setup.blocks}</span>
          <span />
        </div>
        {pullouts.map((row, i) => (
          <Fragment key={row.pullout.id}>
            <div
              className={`grid ${pulloutCols} data-[over]:bg-accent items-center gap-2 border-b px-3 py-1 last:border-b-0`}
              {...order.row(i)}
            >
              <DragHandle {...order.handle(i, row.pullout.name)} />
              <Input
                key={`${row.pullout.id}-${row.pullout.name}`}
                defaultValue={row.pullout.name}
                size="sm"
                aria-label={words.setup.pulloutName}
                onBlur={(e) => {
                  const name = e.target.value.trim()
                  if (name === '' || name === row.pullout.name) return
                  if (
                    nameTaken(
                      pullouts.map((s) => s.pullout),
                      row.pullout.id,
                      name,
                    )
                  ) {
                    toast.error(words.setup.activityTaken(name))
                    return
                  }
                  commit((d, at) => {
                    actions.updatePullout(d, row.pullout.id, { name }, at)
                  })
                }}
              />
              <EmojiPicker
                value={row.pullout.symbol}
                aria-label={setup.subjects.symbolFor(row.pullout.name)}
                onChange={(symbol) => {
                  commit((d, at) => {
                    actions.updatePullout(d, row.pullout.id, { symbol }, at)
                  })
                }}
              />
              {/* A color is optional on a pullout and required on a subject, so the picker
                is given the muted ground to sit on until one is chosen: it writes a color
                and cannot write none, which is right -- a teacher who set one meant to. */}
              <ColorPicker
                value={row.pullout.color ?? '#8a8a8a'}
                onChange={(color) => {
                  commit((d, at) => {
                    actions.updatePullout(d, row.pullout.id, { color }, at)
                  })
                }}
              />
              {/* Blank where nothing is required, which is most pullouts. A zero would read
                as a requirement of none rather than as no requirement. */}
              <Input
                key={`${row.pullout.id}-minutes`}
                defaultValue={
                  row.pullout.minutesPerWeek === undefined ? '' : String(row.pullout.minutesPerWeek)
                }
                size="sm"
                inputMode="numeric"
                className="tabular-nums"
                aria-label={words.setup.minutesPerWeek}
                onBlur={(e) => {
                  const text = e.target.value.trim()
                  const minutes = text === '' ? undefined : Number(text)
                  if (minutes !== undefined && (!Number.isInteger(minutes) || minutes <= 0)) return
                  commit((d, at) => {
                    actions.updatePullout(
                      d,
                      row.pullout.id,
                      { ...(minutes === undefined ? {} : { minutesPerWeek: minutes }) },
                      at,
                    )
                  })
                }}
              />
              {/* Opens the list under the row rather than a dialog: a teacher setting a
                caseload is going down several activities in one sitting, and a box that has
                to be dismissed between each one is a box in the way.
                A chevron and not a bare count, because the count alone read as a label
                rather than as something to press -- the same control the assignments list
                and the benchmarks list open their rows with. */}
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground hover:text-foreground gap-1 justify-self-start px-1.5 text-xs"
                aria-expanded={open === row.pullout.id}
                aria-label={`${words.setup.perStudent} · ${row.pullout.name}`}
                onClick={() => {
                  setOpen(open === row.pullout.id ? null : row.pullout.id)
                }}
              >
                {open === row.pullout.id ? (
                  <ChevronDown className="size-3.5" />
                ) : (
                  <ChevronRight className="size-3.5" />
                )}
                {words.setup.perStudentSet(onActivity(row.pullout.id))}
              </Button>
              <UseCount n={row.used} onShow={showWeek} countedIn="blocks" />
              <RemoveNameButton
                name={row.pullout.name}
                used={row.used}
                className={ACTION_ALIGN}
                countedIn="blocks"
                onRemove={() => {
                  commit((d, at) => {
                    actions.removePullout(d, row.pullout.id, at)
                  })
                }}
                onShow={showWeek}
              />
            </div>
            {open === row.pullout.id && (
              <PerStudentMinutes
                sectionId={sectionId}
                pullout={row.pullout}
                onShowWeek={showWeek}
              />
            )}
          </Fragment>
        ))}
        <AddRow cols={pulloutCols}>
          <span />
          <Input
            value={newPullout}
            aria-label={words.setup.addPullout}
            onChange={(e) => {
              setNewPullout(e.target.value)
            }}
          />
          <span />
          <span />
          <span />
          <span />
          <span />
          <Button
            size="sm"
            className={ACTION_ALIGN}
            aria-label={words.setup.addPullout}
            disabled={newPullout.trim() === ''}
            onClick={add}
          >
            <Plus />
            {common.add}
          </Button>
        </AddRow>
      </div>

      {/* The people, under the things and above the rotation. Both lists are the vocabulary
          a week is written in and belong together; the rotation is one box about the shape
          of the year and reads last. */}
      <h3 className="mt-8 mb-2 text-sm font-semibold">{words.setup.adults}</h3>
      <AdultsBox sectionId={sectionId} onShowWeek={showWeek} />

      <h3 className="mt-8 mb-1 text-sm font-semibold">{words.setup.rotation}</h3>
      <p className="text-muted-foreground mb-2 text-sm">{words.setup.rotationHint}</p>
      <RotationBox sectionId={sectionId} />
    </div>
  )
}

// The other adults the class sees: the specialist, the aide, the therapist who pushes in.
//
// The activities table's own controls, because the two lists are the same kind of thing and
// a teacher should not have to learn a second arrangement eight inches down the page. What
// differs is the last column: removing an adult is never refused.
const adultCols = 'grid-cols-[24px_minmax(0,1fr)_72px_56px_minmax(0,1fr)_88px_5rem]'

function AdultsBox({ sectionId, onShowWeek }: { sectionId: SectionId; onShowWeek: () => void }) {
  const gb = useGradebook()
  const commit = useCommit()
  const [newAdult, setNewAdult] = useState('')
  useHoldWhileBusy(newAdult !== '')
  const adults = selectAdultsWithUse(gb, sectionId)
  const order = useReorder(
    adults.map((a) => a.adult.id),
    (ids) => {
      commit((d, at) => {
        actions.reorderAdults(d, ids as AdultId[], at)
      })
    },
  )

  const add = () => {
    const name = newAdult.trim()
    if (name === '') return
    if (
      nameTaken(
        adults.map((a) => a.adult),
        '',
        name,
      )
    ) {
      toast.error(words.setup.adultTaken(name))
      return
    }
    commit((d, at) => {
      actions.addAdult(d, sectionId, name, at)
    })
    setNewAdult('')
  }

  return (
    <div className="bg-card rounded-lg border">
      <div
        className={`grid ${adultCols} text-muted-foreground items-center gap-2 border-b px-3 py-1.5 text-xs`}
      >
        <span />
        <span>{common.name}</span>
        <span />
        <span />
        <HoverHint hint={words.setup.adultRoleHint}>
          <span>{words.setup.adultRole}</span>
        </HoverHint>
        <span>{words.setup.blocks}</span>
        <span />
      </div>
      {adults.map((row, i) => (
        <div
          key={row.adult.id}
          className={`grid ${adultCols} data-[over]:bg-accent items-center gap-2 border-b px-3 py-1 last:border-b-0`}
          {...order.row(i)}
        >
          <DragHandle {...order.handle(i, row.adult.name)} />
          <Input
            key={`${row.adult.id}-${row.adult.name}`}
            defaultValue={row.adult.name}
            size="sm"
            aria-label={words.setup.adultName}
            onBlur={(e) => {
              const name = e.target.value.trim()
              if (name === '' || name === row.adult.name) return
              if (
                nameTaken(
                  adults.map((a) => a.adult),
                  row.adult.id,
                  name,
                )
              ) {
                toast.error(words.setup.adultTaken(name))
                return
              }
              commit((d, at) => {
                actions.updateAdult(d, row.adult.id, { name }, at)
              })
            }}
          />
          <EmojiPicker
            value={row.adult.symbol}
            aria-label={setup.subjects.symbolFor(row.adult.name)}
            onChange={(symbol) => {
              commit((d, at) => {
                actions.updateAdult(d, row.adult.id, { symbol }, at)
              })
            }}
          />
          <ColorPicker
            value={row.adult.color ?? '#8a8a8a'}
            onChange={(color) => {
              commit((d, at) => {
                actions.updateAdult(d, row.adult.id, { color }, at)
              })
            }}
          />
          {/* Blank for most of them, which is why the hint on the heading says so. */}
          <Input
            key={`${row.adult.id}-role`}
            defaultValue={row.adult.role ?? ''}
            size="sm"
            aria-label={words.setup.adultRole}
            onBlur={(e) => {
              const role = e.target.value.trim()
              if (role === (row.adult.role ?? '')) return
              commit((d, at) => {
                // The key is passed holding undefined rather than left out, which is what
                // tells updateAdult the box was emptied: a patch without the key says
                // nothing about the role, and an emptied box has to mean no role rather
                // than no change. See updateAdult.
                actions.updateAdult(d, row.adult.id, { role: role === '' ? undefined : role }, at)
              })
            }}
          />
          <UseCount n={row.used} onShow={onShowWeek} countedIn="blocks" />
          {/* Never refused, unlike the activity above, and the difference is what the block
              would be left with: one whose activity has gone has no name to draw, and one
              whose aide has left is the same lesson with one fewer name on it. The count is
              still shown, so a teacher can see how much of their week says the name before
              they take it off. */}
          <RemoveNameButton
            name={row.adult.name}
            used={0}
            className={ACTION_ALIGN}
            countedIn="blocks"
            onRemove={() => {
              commit((d, at) => {
                actions.removeAdult(d, row.adult.id, at)
              })
              toast(words.setup.adultRemoved(row.adult.name, row.used))
            }}
            onShow={onShowWeek}
          />
        </div>
      ))}
      <AddRow cols={adultCols}>
        <span />
        <Input
          value={newAdult}
          aria-label={words.setup.addAdult}
          onChange={(e) => {
            setNewAdult(e.target.value)
          }}
        />
        <span />
        <span />
        <span />
        <span />
        <Button
          size="sm"
          className={ACTION_ALIGN}
          aria-label={words.setup.addAdult}
          disabled={newAdult.trim() === ''}
          onClick={add}
        >
          <Plus />
          {common.add}
        </Button>
      </AddRow>
    </div>
  )
}

// Whether the class runs a rotation, and if it does, the three things one needs: how long
// it is, what its days are called, and where it is pinned.
//
// One box rather than a list, because there is one. A class's week used to be a row in a
// list of schedules with dates on it; those dates are on the blocks now, so what is left
// here is only the rotation -- and a class on an ordinary week sees a single switch.
function RotationBox({ sectionId }: { sectionId: SectionId }) {
  const gb = useGradebook()
  const commit = useCommit()
  const undoToast = useUndoToast()
  const rotation = selectRotation(gb, sectionId)

  if (rotation === undefined)
    return (
      <div className="bg-card rounded-lg border p-3">
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            commit((d, at) => {
              actions.rotationFor(d, sectionId, words.setup.rotationName, at)
            })
          }}
        >
          {words.setup.onACycle}
        </Button>
      </div>
    )

  // The classes this cycle runs in, read off its own copy group so the picker opens on
  // what the document says.
  const runningIt = rotationGroup(gb, rotation).map((row) => row.sectionId)
  // A class can be ticked only where it already runs a cycle of the same length. The rest
  // say why: the app does not write a cycle into a class whose teacher never said it runs
  // one, and a six-day cycle is a different rhythm from a seven-day one whatever the days
  // are called.
  const classes: ClassOption[] = selectSections(gb).map((section) => {
    if (section.id === sectionId) return { section }
    const can = rotationLike(gb, section.id, rotation)
    return { section, ...(can.ok ? {} : { unavailable: unavailableSaid(can.because) }) }
  })

  const patch = (next: Parameters<typeof actions.updateRotation>[2]) => {
    commit((d, at) => {
      actions.updateRotation(d, rotation.id, next, at)
    })
  }

  return (
    <div className="bg-card rounded-lg border p-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-48 flex-1">
          <Field label={words.setup.rotationNameLabel}>
            <Input
              key={`${rotation.id}-${rotation.name}`}
              defaultValue={rotation.name}
              size="sm"
              aria-label={words.setup.rotationNameLabel}
              onBlur={(e) => {
                const name = e.target.value.trim()
                if (name === '' || name === rotation.name) return
                patch({ name })
              }}
            />
          </Field>
        </div>
        <Field label={words.setup.cycleDays}>
          <Input
            key={`${rotation.id}-days`}
            defaultValue={String(rotation.dayCount)}
            size="sm"
            inputMode="numeric"
            className="w-16 tabular-nums"
            aria-label={words.setup.cycleDays}
            onBlur={(e) => {
              const dayCount = Number(e.target.value.trim())
              if (!Number.isInteger(dayCount) || dayCount < 2 || dayCount > 10) return
              // The names come with it, cut to the new length, so shortening a seven-day
              // rotation to five does not leave F and G in the document to reappear if it
              // is lengthened again -- and so the picker below never offers a day the
              // rotation no longer has.
              patch({
                dayCount,
                dayNames: rotation.dayNames.slice(0, dayCount),
                anchorDay: Math.min(rotation.anchorDay, dayCount - 1),
              })
            }}
          />
        </Field>
        <RemoveAction
          label={rotation.name}
          className={ACTION_ALIGN}
          onClick={() => {
            commit((d, at) => {
              actions.removeRotation(d, rotation.id, at)
            })
            undoToast(words.setup.removedRotation(rotation.name))
          }}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-end gap-3 border-t pt-3">
        <div>
          <p className="text-muted-foreground mb-1 text-xs">{words.setup.dayNames}</p>
          <div className="flex flex-wrap gap-1">
            {Array.from({ length: rotation.dayCount }, (_, i) => (
              <Input
                key={`${rotation.id}-name-${String(i)}`}
                defaultValue={rotation.dayNames[i] ?? ''}
                size="sm"
                maxLength={8}
                className="w-12 text-center"
                placeholder={String(i + 1)}
                aria-label={words.setup.dayName(i + 1)}
                onBlur={(e) => {
                  const name = e.target.value.trim()
                  if (name === (rotation.dayNames[i] ?? '')) return
                  // The whole list every time, padded out to the day being named, so
                  // naming only the fourth day does not write a sparse array the schema
                  // would refuse.
                  const names = Array.from(
                    { length: rotation.dayCount },
                    (_, at) => rotation.dayNames[at] ?? '',
                  )
                  names[i] = name
                  // Trailing blanks dropped, so a rotation nobody named keeps an empty
                  // list and the resolver goes on numbering the days.
                  while (names.length > 0 && names[names.length - 1] === '') names.pop()
                  patch({ dayNames: names })
                }}
              />
            ))}
          </div>
          <p className="text-muted-foreground mt-1 text-xs">{words.setup.dayNamesHint}</p>
        </div>
        <Field label={words.setup.cycleStartsOn}>
          <DateField
            value={rotation.anchorDate}
            onChange={(anchorDate) => {
              // A rotation with nowhere to start from is one no day resolves against, so
              // an emptied box keeps the date it had.
              if (anchorDate === undefined) return
              patch({ anchorDate })
            }}
          />
        </Field>
        <Field label={words.setup.cycleStartsAs}>
          <Select
            value={String(rotation.anchorDay)}
            onValueChange={(value) => {
              patch({ anchorDay: Number(value) })
            }}
          >
            <SelectTrigger size="sm" className="w-24">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Array.from({ length: rotation.dayCount }, (_, i) => (
                <SelectItem key={i} value={String(i)}>
                  {rotation.dayNames[i] ?? String(i + 1)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>
      {/* Which of the teacher's classes run this cycle.
          A rotation is the school's rather than the class's -- the same A-to-G runs in
          every room -- so the picker is here for the reason it is on a day off: entering it
          five times, and correcting it five times, is the work this saves. Ticking a class
          gives it a rotation of its own, joined to this one; unticking one puts that class
          back on an ordinary week. */}
      <div className="mt-3 max-w-64">
        <ClassPicker
          options={classes}
          chosen={runningIt}
          onChange={(ids) => {
            commit((d, at) => {
              actions.setRotationClasses(d, rotation.id, ids, at)
            })
          }}
        />
      </div>
    </div>
  )
}

// What each child is owed of one activity each week.
//
// Under the activity's row rather than on a screen of its own, because the figure a child
// is owed only means anything beside the activity it is owed of -- and because the
// class-wide number directly above it is what a child without a row here falls back to.
//
// Who is listed: every child already given a figure, and every child the timetable has on
// this activity. The picker adds anybody else, which is the case that matters most -- a
// child owed a service and on no block is exactly the shortfall nothing could show before,
// and it cannot be entered by editing a timetable that has nothing on it.
function PerStudentMinutes({
  sectionId,
  pullout,
  onShowWeek,
}: {
  sectionId: SectionId
  pullout: Pullout
  onShowWeek: () => void
}) {
  const gb = useGradebook()
  const commit = useCommit()
  const own = selectServiceMinutesFor(gb, pullout.id)
  const roster = selectRoster(gb, sectionId)
  // The add row's two fields, held until Add is pressed.
  const [picked, setPicked] = useState<StudentId | undefined>()
  const [draft, setDraft] = useState('')
  // While a child is chosen or a figure is typed. This one writes a service requirement,
  // which is keyed by its content and is one of the rows a removal note can speak for, so
  // an add half made here is worth holding for.
  useHoldWhileBusy(picked !== undefined || draft !== '')

  // The same set the closed row counts, so what it says and what opens under it are one
  // answer: everybody the timetable names on this activity, and everybody given a figure of
  // their own. See selectStudentsOnActivity.
  const on = selectStudentsOnActivity(gb, pullout.id)

  const listed = roster.filter((r) => on.has(r.student.id))
  const rest = roster.filter((r) => !on.has(r.student.id))

  const set = (studentId: StudentId, minutes: number | undefined) => {
    commit((d, at) => {
      actions.setServiceMinutes(d, pullout.id, studentId, minutes, at)
    })
  }

  // The child is added when Add is pressed rather than when they are picked, which is how
  // every other add row in Setup works: a teacher chooses the name, types the figure beside
  // it, and presses the button. Adding on the pick wrote a row before there was anywhere to
  // put the number, so the figure had to be typed a second time into the row it had made.
  //
  // Left blank the figure is the class's, which is the commonest case and is what the box's
  // placeholder is showing. Thirty is the fallback where the class has no figure either --
  // some number has to be written down for the row to mean anything, and it is the one the
  // teacher is most likely to be editing anyway.
  const addStudent = () => {
    if (picked === undefined) return
    const text = draft.trim()
    const minutes = text === '' ? (pullout.minutesPerWeek ?? 30) : Number(text)
    if (!Number.isInteger(minutes) || minutes <= 0) return
    set(picked, minutes)
    setPicked(undefined)
    setDraft('')
  }

  return (
    // On the activity's own tracks, so a child's name sits under the activity's name, their
    // minutes under its minutes and their remove under its remove. It read as a separate
    // form pasted underneath when it laid itself out, which is exactly what it is not: it is
    // the same column of minutes, one row down and one child at a time.
    <div className="bg-muted/40 border-b last:border-b-0">
      {/* Said once here rather than on every blank box: without a class-wide figure there is
          nothing for "same as class" to mean, and a teacher who has not set one should
          be told that rather than left to work it out from an empty column. */}
      {pullout.minutesPerWeek === undefined && (
        <p className="text-muted-foreground px-3 pt-1.5 text-xs">{words.setup.noClassFigure}</p>
      )}

      {listed.length === 0 ? (
        <p className="text-muted-foreground px-3 py-1.5 text-xs">{words.setup.nothingScheduled}</p>
      ) : (
        <ul>
          {listed.map((r) => (
            <li
              key={r.student.id}
              className={`grid ${pulloutCols} items-center gap-2 px-3 py-1 text-sm`}
            >
              <span />
              <span className="truncate">{lastFirst(r.student)}</span>
              <span />
              <span />
              <Input
                key={`${pullout.id}-${r.student.id}-${String(own.get(r.student.id) ?? '')}`}
                defaultValue={own.has(r.student.id) ? String(own.get(r.student.id)) : ''}
                size="sm"
                inputMode="numeric"
                className="tabular-nums"
                placeholder={
                  pullout.minutesPerWeek === undefined ? '' : String(pullout.minutesPerWeek)
                }
                aria-label={`${words.setup.minutesPerWeek} · ${lastFirst(r.student)}`}
                onBlur={(e) => {
                  const text = e.target.value.trim()
                  const minutes = text === '' ? undefined : Number(text)
                  if (minutes !== undefined && (!Number.isInteger(minutes) || minutes <= 0)) return
                  if (minutes === own.get(r.student.id)) return
                  set(r.student.id, minutes)
                }}
              />
              {/* Across the two narrow tracks the activity uses for its expander and its
                  block count, because neither sentence fits in either one. */}
              <span className="text-muted-foreground col-span-2 truncate text-xs">
                {own.has(r.student.id)
                  ? on.get(r.student.id) === true
                    ? ''
                    : words.setup.nothingScheduled
                  : words.setup.sameAsClass}
              </span>
              {/* On every row, whether or not it has a figure to take away.
                  A child with one loses it and falls back to the class's. A child who is
                  here because the timetable put them on the activity has nothing to remove,
                  so the control says what is in the way and offers the way to it, which is
                  what the name lists do for a name still in use -- a column with a gap in it
                  read as the delete having gone missing. */}
              <RemoveAction
                className={ACTION_ALIGN}
                label={words.setup.clearStudentMinutes(lastFirst(r.student))}
                {...(own.has(r.student.id)
                  ? {}
                  : { blocked: words.setup.onABlock(lastFirst(r.student)) })}
                onClick={() => {
                  if (own.has(r.student.id)) {
                    set(r.student.id, undefined)
                    return
                  }
                  toast(words.setup.onABlock(lastFirst(r.student)), {
                    description: words.setup.onABlockFix,
                    action: { label: words.setup.showTheWeek, onClick: onShowWeek },
                  })
                }}
              />
            </li>
          ))}
        </ul>
      )}

      {/* The last row of this list, on the same tracks and under the same top border as the
          row that adds an activity -- so adding a child reads as one more row of what is
          above it rather than as a control that happens to be nearby.

          Nobody can be invented from here: the roster is set up on its own panel, so the
          picker offers the children the class already has and shows no add row. */}
      {rest.length > 0 && (
        <AddRow cols={pulloutCols}>
          <span />
          <NamePicker
            options={rest.map((r) => ({ id: r.student.id, name: lastFirst(r.student) }))}
            value={picked}
            placeholder={words.setup.addStudentMinutes}
            label={words.setup.addStudentMinutes}
            onPick={(id) => {
              setPicked(id as StudentId | undefined)
            }}
          />
          <span />
          <span />
          {/* Filled in on the way in rather than after, so adding a child is one row of the
              form and one press -- and left blank it takes the class's figure, which is what
              the placeholder shows. */}
          <Input
            value={draft}
            size="sm"
            inputMode="numeric"
            className="tabular-nums"
            placeholder={pullout.minutesPerWeek === undefined ? '' : String(pullout.minutesPerWeek)}
            aria-label={`${words.setup.minutesPerWeek} · ${words.setup.addStudentMinutes}`}
            onChange={(e) => {
              setDraft(e.target.value)
            }}
          />
          <span />
          <span />
          {/* No aria-label: the picker beside it is already called "Add student", and a
              button carrying the same name would be a second control with the same name in
              one row. Its own word is enough, because the row it is in says what is added. */}
          <Button
            size="sm"
            className={ACTION_ALIGN}
            disabled={picked === undefined}
            onClick={addStudent}
          >
            <Plus />
            {common.add}
          </Button>
        </AddRow>
      )}
    </div>
  )
}
