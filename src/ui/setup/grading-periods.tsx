import { useState } from 'react'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'

import { common, setup } from '@/copy'
import { type CalendarDate, calendarDate } from '@/domain/dates'
import type { SectionId, TermId } from '@/domain/ids'
import type { Section } from '@/domain/schema'
import { actions, selectTerms } from '@/store'

import { useCommit, useGradebook, useStores } from '../app-context'
import { DateField } from '../components/date-field'
import { ProposedDate } from '../components/proposed-date'
import { RemoveAction } from '../components/row-action'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { AddRow } from '../components/add-row'
import { ACTION_ALIGN } from '../components/list-columns'

// Add sits in the actions track with the rows' remove buttons, so every row -- the header,
// each period, and the new one at the bottom -- lays out on the same tracks. See ../components/list-columns.
const cols = 'grid-cols-[minmax(0,1fr)_180px_180px_5rem]'

// The quarters, trimesters or semesters this class is marked in.
//
// Here rather than in a panel of its own, because a class's grading periods are a fact
// about the class in the way its name and its grade level are. They were set once at first
// run and then unreachable, which is the gap this fills: a school that moves a quarter
// boundary in November had no way to say so.
//
// One class at a time, because they belong to one. Changing Period 3's leaves Period 5's
// where they are, which is the whole point of them being per class.
export function GradingPeriods({ section }: { section: Section }) {
  const gb = useGradebook()
  const commit = useCommit()
  const { gradebook } = useStores()
  const terms = selectTerms(gb, section.id)

  const save = (
    sectionId: SectionId,
    id: TermId | undefined,
    patch: { name?: string; startDate?: string; endDate?: string },
    current: { name: string; startDate: string; endDate: string },
  ) => {
    const next = { ...current, ...patch }
    // A period that ends before it starts is refused by the schema, and the app writes
    // before it validates, so it has to be caught here or the gradebook stops opening.
    if (next.startDate > next.endDate) {
      toast.error(setup.gradingPeriods.backwards)
      return false
    }
    // Two periods may not cover the same day.
    //
    // Refused here rather than checked on the gradebook, which is where it was first put
    // and where it was wrong twice over. A gradebook-level invariant would refuse to open
    // a file that already had overlapping periods, which is a teacher's year held hostage
    // to a rule that did not exist when they set it up. And because these boxes save a
    // field at a time, shifting a whole calendar later means passing through a state where
    // one period has moved and the next has not -- so an invariant on the document would
    // block the very edit it was meant to guide.
    //
    // It matters at all because the dates decide which period work counts toward now: a
    // day in two periods is work counted in two periods, in both grades and on both cards.
    const clash = terms.find(
      (t) => t.id !== id && next.startDate <= t.endDate && t.startDate <= next.endDate,
    )
    if (clash !== undefined) {
      toast.error(setup.gradingPeriods.overlaps(clash.name))
      return false
    }
    commit((d, at) => {
      actions.upsertTerm(
        d,
        {
          ...(id === undefined ? {} : { id }),
          sectionId,
          name: next.name.trim() === '' ? common.gradingPeriod : next.name.trim(),
          startDate: calendarDate(next.startDate),
          endDate: calendarDate(next.endDate),
        },
        at,
      )
    })
    return true
  }

  return (
    <div className="mt-8 border-t pt-4">
      <h3 className="text-sm font-semibold">{setup.gradingPeriods.title}</h3>

      <div className="bg-card rounded-lg border">
        <div
          className={`text-muted-foreground grid ${cols} items-center gap-2 border-b px-3 py-1.5 text-xs`}
        >
          <span>{common.name}</span>
          <span>{setup.gradingPeriods.starts}</span>
          <span>{setup.gradingPeriods.ends}</span>
          <span />
        </div>

        {terms.map((t) => {
          const used = actions.termUseCount(gb, t.id)
          const current = { name: t.name, startDate: t.startDate, endDate: t.endDate }
          return (
            <div
              key={t.id}
              className={`grid ${cols} items-center gap-2 border-b px-3 py-1 last:border-b-0`}
            >
              <Input
                key={`${t.id}-${t.name}`}
                defaultValue={t.name}
                aria-label={setup.gradingPeriods.periodName}
                onBlur={(e) => {
                  const name = e.target.value.trim()
                  if (name === '' || name === t.name) return
                  save(section.id, t.id, { name }, current)
                }}
              />
              {/* A period always has both ends, so an emptied field is refused like any
                  other change the rules will not take, and goes back to the stored date. */}
              <ProposedDate
                value={t.startDate}
                label={setup.gradingPeriods.startsFor(t.name)}
                onPropose={(startDate) =>
                  startDate !== undefined && save(section.id, t.id, { startDate }, current)
                }
              />
              <ProposedDate
                value={t.endDate}
                label={setup.gradingPeriods.endsFor(t.name)}
                onPropose={(endDate) =>
                  endDate !== undefined && save(section.id, t.id, { endDate }, current)
                }
              />
              {/* Any period may go, including the last one: nothing points at a period by
                  id, so work stays where it is and is simply outside every period until
                  one covers its dates again. A period that held work says how much on the
                  way out, since that is the part a teacher cannot see from here. */}
              <RemoveAction
                className={ACTION_ALIGN}
                label={t.name}
                onClick={() => {
                  commit((d, at) => {
                    actions.removeTerm(d, t.id, at)
                  })
                  // Undo on the way out either way, and how much work the period held
                  // when it held any.
                  toast(
                    used > 0
                      ? setup.gradingPeriods.holds(t.name, used)
                      : setup.gradingPeriods.removed(t.name),
                    {
                      description: used > 0 ? setup.gradingPeriods.holdsFix : undefined,
                      action: {
                        label: common.undo,
                        onClick: () => {
                          gradebook.getState().undo()
                        },
                      },
                    },
                  )
                }}
              />
            </div>
          )
        })}

        {terms.length === 0 && (
          <p className="text-muted-foreground px-3 py-3 text-sm">{setup.gradingPeriods.none}</p>
        )}

        <NewPeriod
          onAdd={(draft) =>
            save(section.id, undefined, {}, { ...draft, name: draft.name || common.gradingPeriod })
          }
        />
      </div>
    </div>
  )
}

type Draft = {
  name: string
  startDate: CalendarDate | undefined
  endDate: CalendarDate | undefined
}

// A draft with both its dates, which is the only shape that can become a period.
type Whole = { name: string; startDate: CalendarDate; endDate: CalendarDate }

const blank: Draft = { name: '', startDate: undefined, endDate: undefined }

// The last row of the list, where a period is typed rather than appended empty: a period
// with no dates cannot be saved and would stop the gradebook opening if it were, so
// nothing is written until both dates are there and Add is pressed.
//
// Always on screen, like the add row of every other list in Setup. It used to be a button
// that revealed this row, which is one press more than the lists beside it ask for.
function NewPeriod({ onAdd }: { onAdd: (draft: Whole) => boolean }) {
  const [draft, setDraft] = useState<Draft>(blank)
  const { startDate, endDate } = draft
  const ready = startDate !== undefined && endDate !== undefined

  return (
    <AddRow cols={cols}>
      <Input
        value={draft.name}
        placeholder={setup.gradingPeriods.newPlaceholder}
        aria-label={setup.gradingPeriods.newName}
        onChange={(e) => {
          setDraft({ ...draft, name: e.target.value })
        }}
      />
      <DateField
        value={startDate}
        label={setup.gradingPeriods.newStarts}
        onChange={(next) => {
          setDraft({ ...draft, startDate: next })
        }}
      />
      <DateField
        value={endDate}
        label={setup.gradingPeriods.newEnds}
        onChange={(next) => {
          setDraft({ ...draft, endDate: next })
        }}
      />
      <Button
        size="sm"
        className={ACTION_ALIGN}
        disabled={!ready}
        onClick={() => {
          if (startDate === undefined || endDate === undefined) return
          if (onAdd({ ...draft, startDate, endDate })) setDraft(blank)
        }}
      >
        <Plus />
        {common.add}
      </Button>
    </AddRow>
  )
}
