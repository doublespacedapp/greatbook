import { Plus } from 'lucide-react'

import { useState } from 'react'

import { common, setup } from '@/copy'
import type { SubjectId } from '@/domain/ids'
import type { Subject } from '@/domain/schema'
import { actions, selectSubjectsForSection } from '@/store'

import { useCommit, useGradebook } from '../app-context'
import { ColorPicker } from '../components/color-picker'
import { DragHandle } from '../components/reorder'
import { RemoveAction } from '../components/row-action'
import { useHoldWhileBusy } from '../hooks/use-hold-while-busy'
import { useReorder } from '../hooks/use-reorder'
import { EmojiPicker } from '../components/emoji-picker'
import { Button } from '../components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog'
import { Input } from '../components/ui/input'
import { AddRow } from '../components/add-row'
import { ACTION_ALIGN } from '../components/list-columns'
import { useCurrentSection } from '../hooks/use-current-section'
import { useUndoToast } from '../hooks/use-undo-toast'
import { nextSubjectColor } from '../lib/palette'
import { PageHeader } from '../components/frames'

// Fixed tracks and one shared fraction, so the header, the rows and the add row all lay
// out the same. See ../components/list-columns.
const cols = 'grid-cols-[24px_3rem_minmax(0,1fr)_3rem_minmax(0,1fr)_5rem]'

export function SubjectsPanel() {
  const gb = useGradebook()
  const commit = useCommit()
  const undoToast = useUndoToast()
  const section = useCurrentSection()
  const sectionId = section?.id
  const subjects = sectionId === undefined ? [] : selectSubjectsForSection(gb, sectionId)
  const [draft, setDraft] = useState<{
    name: string
    symbol?: string | undefined
    color?: string | undefined
  }>({
    name: '',
  })
  const [removing, setRemoving] = useState<Subject | undefined>()
  // While the new-subject row has a name in it. Conditional rather than for the panel's
  // lifetime, because this is on screen for as long as the teacher is in this part of
  // Setup. The color and the symbol are left out: neither is typed, and neither can be
  // set without a name first.
  useHoldWhileBusy(draft.name !== '')
  const reorder = useReorder(
    subjects.map((s) => s.id),
    (ids) => {
      commit((d, at) => {
        actions.reorderSubjects(d, ids as SubjectId[], at)
      })
    },
  )

  const used = (s: Subject) => {
    const assignments = Object.values(gb.assignments).filter((a) => a.subjectId === s.id).length
    const standards = Object.values(gb.standards).filter((x) => x.subjectId === s.id).length
    return { assignments, standards, total: assignments + standards }
  }
  const usageText = (s: Subject) => {
    const { assignments, standards } = used(s)
    return setup.subjects.usage(assignments, standards)
  }

  const save = (s: Subject, patch: Partial<Subject>) => {
    commit((d, at) => {
      const next = { ...s, ...patch }
      if (patch.symbol === undefined && 'symbol' in patch) delete next.symbol
      actions.upsertSubject(d, next, at)
    })
  }

  // The color a new subject arrives with, worked out from the ones already here so two
  // subjects are never the same color by default. Shown in the add row's box, so what a
  // teacher sees before pressing Add is what they get.
  const nextColor = nextSubjectColor(subjects.map((s) => s.color))

  const add = () => {
    const name = draft.name.trim()
    if (name === '') return
    if (sectionId === undefined) return
    commit((d, at) => {
      actions.upsertSubject(
        d,
        {
          sectionId,
          name,
          color: draft.color ?? nextColor,
          ...(draft.symbol === undefined ? {} : { symbol: draft.symbol }),
        },
        at,
      )
    })
    setDraft({ name: '' })
  }

  return (
    <div>
      <PageHeader title={setup.subjects.title} />
      <div className="bg-card rounded-lg border">
        <div
          className={`grid ${cols} text-muted-foreground items-center gap-2 border-b px-3 py-1.5 text-xs`}
        >
          <span />
          <span>{common.symbol}</span>
          <span>{common.name}</span>
          <span>{common.colorLabel}</span>
          <span>{setup.subjects.usedFor}</span>
          <span />
        </div>
        {subjects.map((s, i) => (
          <div
            key={s.id}
            className={`grid ${cols} data-[over]:bg-accent items-center gap-2 border-b px-3 py-1 last:border-b-0`}
            {...reorder.row(i)}
          >
            <DragHandle {...reorder.handle(i, s.name)} />
            <EmojiPicker
              value={s.symbol}
              aria-label={setup.subjects.symbolFor(s.name)}
              onChange={(symbol) => {
                save(s, { symbol })
              }}
            />
            <Input
              key={`${s.id}-name-${s.name}`}
              defaultValue={s.name}
              aria-label={setup.subjects.subjectName}
              onBlur={(e) => {
                const name = e.target.value.trim()
                if (name !== '' && name !== s.name) save(s, { name })
              }}
            />
            <ColorPicker
              value={s.color}
              label={setup.subjects.colorFor(s.name)}
              onChange={(color) => {
                save(s, { color })
              }}
            />
            <span className="text-muted-foreground text-xs">{usageText(s)}</span>
            <RemoveAction
              className={ACTION_ALIGN}
              label={s.name}
              onClick={() => {
                if (used(s).total > 0) setRemoving(s)
                else {
                  commit((d, at) => {
                    actions.removeSubject(d, s.id, at)
                  })
                  undoToast(setup.subjects.removed(s.name))
                }
              }}
            />
          </div>
        ))}
        {/* The same six tracks, so a new subject is given its symbol and its color in the
            columns those things are already in. The color box shows the one it will get
            if the teacher leaves it alone, rather than nothing. */}
        <AddRow cols={cols}>
          <span />
          <EmojiPicker
            value={draft.symbol}
            aria-label={common.symbol}
            onChange={(symbol) => {
              setDraft({ ...draft, symbol })
            }}
          />
          <Input
            value={draft.name}
            placeholder={setup.subjects.newPlaceholder}
            aria-label={setup.subjects.subjectName}
            onChange={(e) => {
              setDraft({ ...draft, name: e.target.value })
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') add()
            }}
          />
          <ColorPicker
            value={draft.color ?? nextColor}
            label={common.colorLabel}
            onChange={(color) => {
              setDraft({ ...draft, color })
            }}
          />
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
      {removing !== undefined && (
        <Dialog
          open
          onOpenChange={() => {
            setRemoving(undefined)
          }}
        >
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>{setup.subjects.removeTitle(removing.name)}</DialogTitle>
              <DialogDescription>
                {setup.subjects.removeBody(used(removing).standards, used(removing).assignments)}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => {
                  setRemoving(undefined)
                }}
              >
                {common.cancel}
              </Button>
              <Button
                variant="destructive"
                onClick={() => {
                  const name = removing.name
                  commit((d, at) => {
                    actions.removeSubject(d, removing.id, at)
                  })
                  setRemoving(undefined)
                  undoToast(setup.subjects.removedWithWork(name))
                }}
              >
                {setup.subjects.removeConfirm}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}
