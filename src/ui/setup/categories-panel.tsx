import { Plus } from 'lucide-react'

import { useState } from 'react'

import { common, setup } from '@/copy'
import { categoryCounts, unweightedShare } from '@/domain/compute'
import type { CategoryId } from '@/domain/ids'
import type { Category } from '@/domain/schema'
import { actions, selectCategories } from '@/store'

import { useCommit, useGradebook } from '../app-context'
import { DragHandle } from '../components/reorder'
import { RemoveAction } from '../components/row-action'
import { useHoldWhileBusy } from '../hooks/use-hold-while-busy'
import { useReorder } from '../hooks/use-reorder'
import { Button } from '../components/ui/button'
import { Checkbox } from '../components/ui/checkbox'
import { Input } from '../components/ui/input'
import { useCurrentSection } from '../hooks/use-current-section'
import { useUndoToast } from '../hooks/use-undo-toast'
import { PageHeader } from '../components/frames'
import { AddRow } from '../components/add-row'
import { ACTION_ALIGN } from '../components/list-columns'

export function CategoriesPanel() {
  const gb = useGradebook()
  const section = useCurrentSection()
  const commit = useCommit()
  const undoToast = useUndoToast()
  const [draft, setDraft] = useState({ name: '', weight: '', drop: '' })
  // While the new-category row has anything in it. Conditional rather than for the
  // panel's lifetime, because this is on screen for as long as the teacher is in this
  // part of Setup and holding all that time would stop the app taking up anything.
  useHoldWhileBusy(draft.name !== '' || draft.weight !== '' || draft.drop !== '')
  const sectionId = section?.id
  const categories = sectionId === undefined ? [] : selectCategories(gb, sectionId)
  const standardsMode = section?.gradingPolicy.standardsMode === true
  const weighted = !standardsMode && section?.gradingPolicy.mode.kind === 'weightedCategories'
  // What a blank weight counts as, which is what the grade uses for it. The total includes
  // it, so the figure on screen is the one the shares are actually out of -- it used to
  // count a blank as nothing here while the grade counted it as one.
  //
  // Over the categories that count. One set aside from the grade has no share of it.
  const counting = categories.filter((c) => categoryCounts(c))
  const share = unweightedShare(categories)
  const tidy = (n: number) => Math.round(n * 10) / 10
  const totalWeight = tidy(counting.reduce((s, c) => s + (c.weight ?? share), 0))
  const mixed =
    counting.some((c) => c.weight === undefined) && counting.some((c) => c.weight !== undefined)
  // Fixed tracks and one shared fraction, so the header lays out the same as the rows.
  // The add row lays out on them too, and its Add button shares the actions track with
  // the rows remove icons. See ../components/list-columns.
  const cols = standardsMode
    ? 'grid-cols-[24px_minmax(0,1fr)_9rem_5rem_5rem]'
    : 'grid-cols-[24px_minmax(0,1fr)_9rem_120px_120px_5rem_5rem]'

  const reorder = useReorder(
    categories.map((c) => c.id),
    (ids) => {
      commit((d, at) => {
        actions.reorderCategories(d, ids as CategoryId[], at)
      })
    },
  )

  const usage = (c: Category) =>
    Object.values(gb.assignments).filter((a) => a.categoryId === c.id).length

  const save = (c: Category, patch: Partial<Category>) => {
    commit((d, at) => {
      actions.upsertCategory(d, { ...c, ...patch }, at)
    })
  }

  const numberOrUndefined = (text: string): number | undefined => {
    const n = Number(text)
    return text.trim() === '' || !Number.isFinite(n) || n < 0 ? undefined : n
  }

  const add = () => {
    const name = draft.name.trim()
    if (name === '' || sectionId === undefined) return
    const weight = numberOrUndefined(draft.weight)
    const dropped = numberOrUndefined(draft.drop)
    const dropLowestN = dropped === undefined || dropped === 0 ? undefined : Math.floor(dropped)
    commit((d, at) => {
      actions.upsertCategory(
        d,
        {
          sectionId,
          name,
          ...(weight === undefined ? {} : { weight }),
          ...(dropLowestN === undefined ? {} : { dropLowestN }),
        },
        at,
      )
    })
    setDraft({ name: '', weight: '', drop: '' })
  }

  const description = standardsMode
    ? setup.categories.standardsModeDescription
    : weighted
      ? setup.categories.weightedDescription(totalWeight, mixed ? tidy(share) : undefined)
      : setup.categories.description

  return (
    <div>
      <PageHeader title={setup.categories.title} description={description} />
      <div className="bg-card rounded-lg border">
        <div
          className={`grid ${cols} text-muted-foreground items-center gap-2 border-b px-3 py-1.5 text-xs`}
        >
          <span />
          <span>{common.name}</span>
          <span>{setup.categories.counts}</span>
          {!standardsMode && <span>{setup.categories.weight}</span>}
          {!standardsMode && <span>{setup.categories.dropLowest}</span>}
          <span>{setup.categories.assignments}</span>
          <span />
        </div>
        {categories.map((c, i) => (
          <div
            key={c.id}
            className={`grid ${cols} data-[over]:bg-accent items-center gap-2 border-b px-3 py-1 last:border-b-0`}
            {...reorder.row(i)}
          >
            <DragHandle {...reorder.handle(i, c.name)} />
            <Input
              key={`${c.id}-${c.name}`}
              defaultValue={c.name}
              aria-label={setup.categories.categoryName}
              onBlur={(e) => {
                const name = e.target.value.trim()
                if (name !== '' && name !== c.name) save(c, { name })
              }}
            />
            {/* Whether work filed here counts at all, which is asked of every class. Shown
                in every mode for that reason: a class graded on total points, and one read
                by standards, can set "Practice" aside as well. Unticking writes the answer;
                ticking takes it away again, so a category that counts looks exactly as it
                did before there was a box. */}
            <Checkbox
              aria-label={setup.categories.countsFor(c.name)}
              checked={categoryCounts(c)}
              onCheckedChange={(on) => {
                commit((d, at) => {
                  actions.setCategoryCounts(d, c.id, on === true, at)
                })
              }}
            />
            {!standardsMode && (
              <Input
                key={`${c.id}-w-${c.weight ?? ''}`}
                defaultValue={c.weight ?? ''}
                aria-label={setup.categories.weight}
                // A weight is a share of the grade, and a category set aside has none.
                disabled={!categoryCounts(c)}
                inputMode="decimal"
                placeholder={setup.categories.noWeight}
                onBlur={(e) => {
                  const weight = numberOrUndefined(e.target.value)
                  if (weight !== c.weight)
                    commit((d, at) => {
                      actions.upsertCategory(d, { ...c, weight }, at)
                    })
                }}
              />
            )}
            {!standardsMode && (
              <Input
                key={`${c.id}-d-${c.dropLowestN ?? ''}`}
                defaultValue={c.dropLowestN ?? ''}
                aria-label={setup.categories.dropLowest}
                inputMode="numeric"
                placeholder={setup.categories.noDrop}
                onBlur={(e) => {
                  const n = numberOrUndefined(e.target.value)
                  const dropLowestN = n === undefined || n === 0 ? undefined : Math.floor(n)
                  if (dropLowestN !== c.dropLowestN)
                    commit((d, at) => {
                      actions.upsertCategory(d, { ...c, dropLowestN }, at)
                    })
                }}
              />
            )}
            <span className="text-muted-foreground text-sm">{usage(c)}</span>
            <RemoveAction
              className={ACTION_ALIGN}
              label={c.name}
              disabled={categories.length <= 1}
              onClick={() => {
                const replacement = categories.find((x) => x.id !== c.id)
                if (replacement === undefined) return
                const moved = usage(c)
                commit((d, at) => {
                  actions.removeCategory(d, c.id, replacement.id, at)
                })
                undoToast(
                  moved > 0
                    ? setup.categories.removedMoved(c.name, moved, replacement.name)
                    : setup.categories.removed(c.name),
                )
              }}
            />
          </div>
        ))}
        {/* On the same tracks as the rows, so a new category is given its weight and its
            drop in the columns those numbers are already in -- rather than being added
            bare and then edited on the row it turned into. */}
        <AddRow cols={cols}>
          <span />
          <Input
            value={draft.name}
            placeholder={setup.categories.newPlaceholder}
            aria-label={setup.categories.categoryName}
            onChange={(e) => {
              setDraft({ ...draft, name: e.target.value })
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') add()
            }}
          />
          {/* A new category counts. Setting it aside is a tick on the row it becomes. */}
          <span />
          {!standardsMode && (
            <Input
              value={draft.weight}
              aria-label={setup.categories.weight}
              inputMode="decimal"
              placeholder={setup.categories.noWeight}
              onChange={(e) => {
                setDraft({ ...draft, weight: e.target.value })
              }}
            />
          )}
          {!standardsMode && (
            <Input
              value={draft.drop}
              aria-label={setup.categories.dropLowest}
              inputMode="numeric"
              placeholder={setup.categories.noDrop}
              onChange={(e) => {
                setDraft({ ...draft, drop: e.target.value })
              }}
            />
          )}
          <span />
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
      </div>
    </div>
  )
}
