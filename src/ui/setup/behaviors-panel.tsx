import { Plus } from 'lucide-react'

import { useState } from 'react'
import { toast } from 'sonner'

import { behaviors as behaviorWords, common, setup } from '@/copy'
import type { AntecedentId, BehaviorId, ConsequenceId } from '@/domain/ids'
import type { BehaviorKind } from '@/domain/schema'
import { actions, selectAntecedents, selectBehaviors, selectConsequences } from '@/store'

import { useCommit, useGradebook, usePrefs } from '../app-context'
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
import { AddRow } from '../components/add-row'
import { ACTION_ALIGN } from '../components/list-columns'
import { RemoveNameButton, UseCount, nameTaken } from './name-rows'
import { PageHeader } from '../components/frames'

// Fixed tracks and one shared fraction, so the header, the rows and the add row all lay
// out the same. See ../components/list-columns.
// The kind track holds "Interfering" -- the longest word either box shows -- beside the
// chevron and the padding. Fixed rather than max-content because every row is its own
// grid, so a content-sized track would be a different width on every one of them.
const cols = 'grid-cols-[24px_minmax(0,1fr)_172px_110px_5rem]'
// The antecedents and the consequences are the same table twice, so they share its tracks.
const plainCols = 'grid-cols-[24px_minmax(0,1fr)_110px_5rem]'

// The three lists a class logs with: the behaviors, what led up to them, and what was done
// about them.
//
// The switch that turns the tab on is not here. It sits under Class beside the benchmarks
// one, because what those two decide is which tabs a class has rather than anything about
// behaviors or screeners. What is left here is the vocabulary, which is the part that is
// genuinely about behaviors.
export function BehaviorsPanel() {
  const gb = useGradebook()
  const section = useCurrentSection()
  const commit = useCommit()
  const setView = usePrefs((p) => p.setView)
  const setFilters = usePrefs((p) => p.setBehaviorFilters)
  const setLayout = usePrefs((p) => p.setBehaviorsLayout)
  const [newBehavior, setNewBehavior] = useState('')
  const [newKind, setNewKind] = useState<BehaviorKind>('interfering')
  const [newAntecedent, setNewAntecedent] = useState('')
  const [newConsequence, setNewConsequence] = useState('')
  // While any of the three boxes has words in it. Not for the panel's lifetime: this is
  // on screen for as long as the teacher is in this part of Setup, and holding all that
  // time would stop the app ever taking up what another computer did. The kind is left
  // out on purpose -- it always has a value, so it says nothing about whether the teacher
  // is part way through.
  useHoldWhileBusy(newBehavior !== '' || newAntecedent !== '' || newConsequence !== '')
  // The section can be missing for a moment while a class is being removed, and the three
  // reorder hooks below have to run either way: a hook skipped on one render and taken on
  // the next is the bug this shape exists to avoid.
  const sectionId = section?.id
  const behaviors = sectionId === undefined ? [] : selectBehaviors(gb, sectionId)
  const antecedents = sectionId === undefined ? [] : selectAntecedents(gb, sectionId)
  const consequences = sectionId === undefined ? [] : selectConsequences(gb, sectionId)

  const behaviorOrder = useReorder(
    behaviors.map((b) => b.behavior.id),
    (ids) => {
      commit((d, at) => {
        actions.reorderBehaviors(d, ids as BehaviorId[], at)
      })
    },
  )
  const antecedentOrder = useReorder(
    antecedents.map((a) => a.antecedent.id),
    (ids) => {
      commit((d, at) => {
        actions.reorderAntecedents(d, ids as AntecedentId[], at)
      })
    },
  )

  const consequenceOrder = useReorder(
    consequences.map((c) => c.consequence.id),
    (ids) => {
      commit((d, at) => {
        actions.reorderConsequences(d, ids as ConsequenceId[], at)
      })
    },
  )

  // The count is the way through to the records rather than the end of the road. A teacher
  // told they cannot delete something should be able to go and look at why.
  const showRecords = (patch: {
    behaviorIds?: readonly BehaviorId[]
    antecedentIds?: readonly AntecedentId[]
    consequenceIds?: readonly ConsequenceId[]
  }) => {
    setFilters({
      studentIds: [],
      behaviorIds: [],
      antecedentIds: [],
      consequenceIds: [],
      ...patch,
    })
    setLayout('list')
    setView('behaviors')
  }

  if (section === undefined || sectionId === undefined) return null

  return (
    <div>
      <PageHeader title={common.behaviors} />

      <h3 className="mb-2 text-sm font-semibold">{common.behaviors}</h3>
      <div className="bg-card rounded-lg border">
        <div
          className={`grid ${cols} text-muted-foreground items-center gap-2 border-b px-3 py-1.5 text-xs`}
        >
          <span />
          <span>{common.name}</span>
          <span>{common.kind}</span>
          <span>{common.records}</span>
          <span />
        </div>
        {behaviors.map((b, i) => (
          <div
            key={b.behavior.id}
            className={`grid ${cols} data-[over]:bg-accent items-center gap-2 border-b px-3 py-1 last:border-b-0`}
            {...behaviorOrder.row(i)}
          >
            <DragHandle {...behaviorOrder.handle(i, b.behavior.name)} />
            <Input
              key={`${b.behavior.id}-${b.behavior.name}`}
              defaultValue={b.behavior.name}
              aria-label={setup.behaviors.behaviorName}
              onBlur={(e) => {
                const name = e.target.value.trim()
                if (name === '' || name === b.behavior.name) return
                // Checked here so the teacher gets a sentence rather than a field that
                // quietly springs back. renameBehavior refuses the same collision on its
                // own, and remains the guarantee; this is the message.
                if (
                  nameTaken(
                    behaviors.map((x) => x.behavior),
                    b.behavior.id,
                    name,
                  )
                ) {
                  toast.error(setup.behaviors.behaviorTaken(name))
                  return
                }
                commit((d, at) => {
                  actions.renameBehavior(d, b.behavior.id, name, at)
                })
              }}
            />
            <Select
              value={b.behavior.kind}
              onValueChange={(v) => {
                commit((d, at) => {
                  actions.setBehaviorKind(d, b.behavior.id, v as BehaviorKind, at)
                })
              }}
            >
              {/* w-full, not the component's own w-fit: in a column repeated once per
                  behavior, a trigger sized to its own text made every Interfering box wider
                  than every Desired one. */}
              <SelectTrigger className="w-full" aria-label={common.kind}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="interfering">{behaviorWords.kind.interfering}</SelectItem>
                <SelectItem value="desired">{behaviorWords.kind.desired}</SelectItem>
              </SelectContent>
            </Select>
            <UseCount
              n={b.used}
              onShow={() => {
                showRecords({ behaviorIds: [b.behavior.id] })
              }}
            />
            <RemoveNameButton
              className={ACTION_ALIGN}
              name={b.behavior.name}
              used={b.used}
              onShow={() => {
                showRecords({ behaviorIds: [b.behavior.id] })
              }}
              onRemove={() => {
                commit((d, at) => {
                  actions.removeBehavior(d, b.behavior.id, at)
                })
              }}
            />
          </div>
        ))}
        <AddRow cols={cols}>
          <span />
          <Input
            value={newBehavior}
            placeholder={setup.behaviors.newBehaviorPlaceholder}
            aria-label={setup.behaviors.newBehavior}
            onChange={(e) => {
              setNewBehavior(e.target.value)
            }}
          />
          <Select
            value={newKind}
            onValueChange={(v) => {
              setNewKind(v as BehaviorKind)
            }}
          >
            <SelectTrigger className="w-full" aria-label={setup.behaviors.newBehaviorKind}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="interfering">{behaviorWords.kind.interfering}</SelectItem>
              <SelectItem value="desired">{behaviorWords.kind.desired}</SelectItem>
            </SelectContent>
          </Select>
          <span />
          <Button
            size="sm"
            className={ACTION_ALIGN}
            aria-label={setup.behaviors.addBehavior}
            disabled={newBehavior.trim() === ''}
            onClick={() => {
              commit((d, at) => {
                actions.findOrCreateBehavior(d, sectionId, newBehavior, newKind, at)
              })
              setNewBehavior('')
            }}
          >
            <Plus />
            {common.add}
          </Button>
        </AddRow>
      </div>

      <PlainList
        title={setup.behaviors.antecedents}
        words={{
          name: setup.behaviors.antecedentName,
          newName: setup.behaviors.newAntecedent,
          newPlaceholder: setup.behaviors.newAntecedentPlaceholder,
          add: setup.behaviors.addAntecedent,
          taken: (name) => setup.behaviors.antecedentTaken(name),
        }}
        rows={antecedents.map((a) => ({
          id: a.antecedent.id,
          name: a.antecedent.name,
          used: a.used,
        }))}
        order={antecedentOrder}
        typed={newAntecedent}
        onType={setNewAntecedent}
        onRename={(id, name) => {
          commit((d, at) => {
            actions.renameAntecedent(d, id as AntecedentId, name, at)
          })
        }}
        onRemove={(id) => {
          commit((d, at) => {
            actions.removeAntecedent(d, id as AntecedentId, at)
          })
        }}
        onAdd={(name) => {
          commit((d, at) => {
            actions.findOrCreateAntecedent(d, sectionId, name, at)
          })
        }}
        onShow={(id) => {
          showRecords({ antecedentIds: [id as AntecedentId] })
        }}
      />

      <PlainList
        title={setup.behaviors.consequences}
        words={{
          name: setup.behaviors.consequenceName,
          newName: setup.behaviors.newConsequence,
          newPlaceholder: setup.behaviors.newConsequencePlaceholder,
          add: setup.behaviors.addConsequence,
          taken: (name) => setup.behaviors.consequenceTaken(name),
        }}
        rows={consequences.map((c) => ({
          id: c.consequence.id,
          name: c.consequence.name,
          used: c.used,
        }))}
        order={consequenceOrder}
        typed={newConsequence}
        onType={setNewConsequence}
        onRename={(id, name) => {
          commit((d, at) => {
            actions.renameConsequence(d, id as ConsequenceId, name, at)
          })
        }}
        onRemove={(id) => {
          commit((d, at) => {
            actions.removeConsequence(d, id as ConsequenceId, at)
          })
        }}
        onAdd={(name) => {
          commit((d, at) => {
            actions.findOrCreateConsequence(d, sectionId, name, at)
          })
        }}
        onShow={(id) => {
          showRecords({ consequenceIds: [id as ConsequenceId] })
        }}
      />
    </div>
  )
}

type PlainRow = { id: string; name: string; used: number }

// A list of names with nothing but a name on each: the antecedents, and the consequences
// beside them. One component for both, because the two are the same table twice and a
// third copy of it would be where they start to drift apart.
//
// Not the behaviors table as well. That one carries a kind on every row, and folding a
// column that only one of the three has into this would make the shared thing harder to
// read than the copy it saved.
function PlainList({
  title,
  words,
  rows,
  order,
  typed,
  onType,
  onRename,
  onRemove,
  onAdd,
  onShow,
}: {
  title: string
  words: {
    name: string
    newName: string
    newPlaceholder: string
    add: string
    taken: (name: string) => string
  }
  rows: PlainRow[]
  order: ReturnType<typeof useReorder>
  typed: string
  onType: (value: string) => void
  onRename: (id: string, name: string) => void
  onRemove: (id: string) => void
  onAdd: (name: string) => void
  onShow: (id: string) => void
}) {
  return (
    <>
      <h3 className="mt-6 mb-2 text-sm font-semibold">{title}</h3>
      <div className="bg-card rounded-lg border">
        <div
          className={`grid ${plainCols} text-muted-foreground items-center gap-2 border-b px-3 py-1.5 text-xs`}
        >
          <span />
          <span>{common.name}</span>
          <span>{common.records}</span>
          <span />
        </div>
        {rows.map((row, i) => (
          <div
            key={row.id}
            className={`grid ${plainCols} data-[over]:bg-accent items-center gap-2 border-b px-3 py-1 last:border-b-0`}
            {...order.row(i)}
          >
            <DragHandle {...order.handle(i, row.name)} />
            <Input
              key={`${row.id}-${row.name}`}
              defaultValue={row.name}
              aria-label={words.name}
              onBlur={(e) => {
                const name = e.target.value.trim()
                if (name === '' || name === row.name) return
                if (nameTaken(rows, row.id, name)) {
                  toast.error(words.taken(name))
                  return
                }
                onRename(row.id, name)
              }}
            />
            <UseCount
              n={row.used}
              onShow={() => {
                onShow(row.id)
              }}
            />
            <RemoveNameButton
              className={ACTION_ALIGN}
              name={row.name}
              used={row.used}
              onShow={() => {
                onShow(row.id)
              }}
              onRemove={() => {
                onRemove(row.id)
              }}
            />
          </div>
        ))}
        <AddRow cols={plainCols}>
          <span />
          <Input
            value={typed}
            placeholder={words.newPlaceholder}
            aria-label={words.newName}
            onChange={(e) => {
              onType(e.target.value)
            }}
          />
          <span />
          <Button
            size="sm"
            className={ACTION_ALIGN}
            aria-label={words.add}
            disabled={typed.trim() === ''}
            onClick={() => {
              onAdd(typed)
              onType('')
            }}
          >
            <Plus />
            {common.add}
          </Button>
        </AddRow>
      </div>
    </>
  )
}
