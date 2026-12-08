import { useState } from 'react'
import { toast } from 'sonner'

import { common, lists as words } from '@/copy'
import type { ListOptionId } from '@/domain/ids'
import type { List } from '@/domain/schema'
import { actions, selectListOptions, selectOptionUseCount } from '@/store'

import { useCommit, useGradebook } from '../app-context'
import { AddRow } from '../components/add-row'
import { ColorPicker } from '../components/color-picker'
import { ACTION_ALIGN } from '../components/list-columns'
import { DragHandle } from '../components/reorder'
import { RemoveAction } from '../components/row-action'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { useReorder } from '../hooks/use-reorder'
import { nextSubjectColor } from '../lib/palette'

// The choices a column offers, and the row that adds one more.
//
// Four tracks: the grip, the name, the color, and the remove. It was six, with an empty
// color swatch and an empty emoji box beside each other, and in a panel this narrow that
// read as two unlabeled grey boxes per row rather than as anything a teacher could act on.
//
// Two things fixed it. The emoji is gone from the row: a choice already carries a color, and
// this app puts emoji on the things that turn up all over it -- a subject, an activity --
// rather than on one entry in a dropdown. The schema still holds `symbol`, so nothing is
// lost and a screen with room can offer it later. And a color is chosen when the choice is
// added rather than left blank, so the swatch shows something from the first keystroke and
// the groups read apart at a glance without the teacher doing anything at all.
//
// That swatch sits on the add row too, showing the color the next choice would take before
// it is taken. It was only on the rows above, which meant a teacher who wanted "Group 3"
// green had to add it, find the row it landed on, and recolor it -- three steps to answer a
// question they had already made up their mind about. Nothing changes for a teacher who
// types four names and presses Enter four times: the swatch still starts on the next unused
// color and still moves on after each add.
//
// Presentation only, with the data handed in, because the choices have two owners: a column
// that exists keeps them as rows and every edit is an action, and one still being made keeps
// them in the panel until it is saved. One set of markup either way -- two editors side by
// side would be two things to keep looking alike.
export type ChoiceRow = {
  key: string
  label: string
  color: string
  // Why this one will not go, where a student is holding it.
  blocked?: string | undefined
}

// Fixed tracks and one shared fraction. The actions track is 4rem because the add row sits
// in this grid and says "Add"; see ../components/list-columns.
const choiceCols = 'grid-cols-[24px_minmax(0,1fr)_3rem_4rem]'

function ChoiceRows({
  rows,
  onRename,
  onColor,
  onRemove,
  onReorder,
  onAdd,
}: {
  rows: readonly ChoiceRow[]
  onRename: (key: string, label: string) => void
  onColor: (key: string, color: string) => void
  onRemove: (key: string) => void
  onReorder: (keys: string[]) => void
  onAdd: (label: string, color: string) => void
}) {
  const [typed, setTyped] = useState('')
  // Only what the teacher chose for themselves, never the suggestion. Holding the seed
  // would mean keeping it right as rows are added, removed, recolored or reordered --
  // and by an undo or by the other editor, not only by this one. Derived, there is
  // nothing to keep right: every render works it out again from the rows in front of it.
  const [picked, setPicked] = useState<string | undefined>(undefined)
  const order = useReorder(
    rows.map((r) => r.key),
    onReorder,
  )

  // The next color the set has not used, so a teacher who types four groups gets four
  // colors they can tell apart without opening a picker. The same helper the subjects
  // panel uses, and the same eight colors, checked as a set for colorblind readers.
  const suggested = nextSubjectColor(rows.map((r) => r.color).filter((c) => c !== ''))
  const addColor = picked ?? suggested

  const add = () => {
    const label = typed.trim()
    if (label === '') return
    onAdd(label, addColor)
    setTyped('')
    // Back to the suggestion. A teacher who picked green for "Group 3" is not saying the
    // next one is green too, and the swatch moving on to an unused color is what keeps
    // four quick additions four different colors.
    setPicked(undefined)
  }

  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{words.panel.choices}</h3>
      <div className="bg-card rounded-lg border">
        {rows.map((row, i) => (
          <div
            key={row.key}
            className={`grid items-center gap-2 border-b px-3 py-1.5 last:border-b-0 ${choiceCols}`}
            {...order.row(i)}
          >
            <DragHandle {...order.handle(i, row.label)} />
            <Input
              key={`${row.key}-${row.label}`}
              size="sm"
              defaultValue={row.label}
              aria-label={words.panel.choiceNameFor(row.label)}
              onBlur={(e) => {
                onRename(row.key, e.target.value)
              }}
            />
            <ColorPicker
              value={row.color}
              label={words.panel.colorFor(row.label)}
              onChange={(color) => {
                onColor(row.key, color)
              }}
            />
            <span className={ACTION_ALIGN}>
              <RemoveAction
                label={row.label}
                {...(row.blocked === undefined ? {} : { blocked: row.blocked })}
                onClick={() => {
                  onRemove(row.key)
                }}
              />
            </span>
          </div>
        ))}
        <AddRow cols={choiceCols}>
          <span />
          <Input
            size="sm"
            value={typed}
            aria-label={words.panel.addChoice}
            placeholder={words.panel.addChoice}
            onChange={(e) => {
              setTyped(e.target.value)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                add()
              }
            }}
          />
          <ColorPicker
            value={addColor}
            label={words.panel.colorForNewChoice}
            onChange={setPicked}
          />
          <span className={ACTION_ALIGN}>
            <Button variant="outline" size="xs" onClick={add} disabled={typed.trim() === ''}>
              {common.add}
            </Button>
          </span>
        </AddRow>
      </div>
    </div>
  )
}

// The choices of a column that exists: every edit is an action, and a remove gives way while
// a student holds the choice.
export function SavedChoices({ list }: { list: List }) {
  const gb = useGradebook()
  const commit = useCommit()
  const options = selectListOptions(gb, list.id)

  const rows: ChoiceRow[] = options.map((option) => {
    const held = selectOptionUseCount(gb, option.id)
    return {
      key: option.id,
      label: option.label,
      color: option.color ?? '',
      ...(held > 0 ? { blocked: words.choiceInUse(held) } : {}),
    }
  })

  return (
    <ChoiceRows
      rows={rows}
      onRename={(key, label) => {
        let took: boolean | undefined
        commit((d, at) => {
          took = actions.renameListOption(d, key as ListOptionId, label, at)
        })
        // The action refuses the clash on its own; the toast only says so, which is why the
        // two are separate rather than the message being the check.
        const was = options.find((o) => o.id === key)?.label
        if (took === false && label.trim() !== was) toast.error(words.choiceTaken(label))
      }}
      onColor={(key, color) => {
        commit((d, at) => {
          actions.updateListOption(d, key as ListOptionId, { color }, at)
        })
      }}
      onRemove={(key) => {
        commit((d, at) => {
          actions.removeListOption(d, key as ListOptionId, at)
        })
      }}
      onReorder={(keys) => {
        commit((d, at) => {
          actions.reorderListOptions(d, list.id, keys as ListOptionId[], at)
        })
      }}
      onAdd={(label, color) => {
        let took: ListOptionId | undefined
        commit((d, at) => {
          took = actions.addListOption(d, list.id, label, at, { color })
        })
        if (took === undefined) toast.error(words.choiceTaken(label))
      }}
    />
  )
}

// The choices of a column that does not exist yet, kept in the panel until it is saved.
//
// Here because a teacher setting up "Table group" is deciding the name and the groups in one
// go. Making them save an empty column and come back to type the groups was the first
// version of this, and it was wrong: the column it saved could not be answered at all until
// they returned to it.
export type DraftChoice = { key: string; label: string; color: string }

export function DraftChoices({
  drafts,
  onChange,
}: {
  drafts: readonly DraftChoice[]
  onChange: (next: DraftChoice[]) => void
}) {
  return (
    <ChoiceRows
      rows={drafts}
      onRename={(key, label) => {
        onChange(drafts.map((d) => (d.key === key ? { ...d, label } : d)))
      }}
      onColor={(key, color) => {
        onChange(drafts.map((d) => (d.key === key ? { ...d, color } : d)))
      }}
      onRemove={(key) => {
        onChange(drafts.filter((d) => d.key !== key))
      }}
      onReorder={(keys) => {
        onChange(
          keys
            .map((key) => drafts.find((d) => d.key === key))
            .filter((d): d is DraftChoice => d !== undefined),
        )
      }}
      onAdd={(label, color) => {
        // Refused here rather than by the action, because there is no row yet for the action
        // to refuse against -- the same rule, kept in the one place that can see the drafts.
        if (drafts.some((d) => d.label.toLocaleLowerCase() === label.toLocaleLowerCase())) {
          toast.error(words.choiceTaken(label))
          return
        }
        onChange([...drafts, { key: `draft-${String(drafts.length)}-${label}`, label, color }])
      }}
    />
  )
}
