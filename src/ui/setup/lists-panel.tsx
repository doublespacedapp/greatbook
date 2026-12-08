import { useState } from 'react'
import { toast } from 'sonner'

import { common, lists as words, setup } from '@/copy'
import type { ListCategoryId, ListId } from '@/domain/ids'
import type { List, Section } from '@/domain/schema'
import {
  actions,
  selectListAnswerCount,
  selectListOptions,
  selectListCategories,
  selectLists,
  selectListsModel,
} from '@/store'

import { useCommit, useGradebook } from '../app-context'
import { AddRow } from '../components/add-row'
import { PageHeader } from '../components/frames'
import { ACTION_ALIGN } from '../components/list-columns'
import { DragHandle } from '../components/reorder'
import { EditAction, RemoveAction } from '../components/row-action'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { useCurrentSection } from '../hooks/use-current-section'
import { useHoldWhileBusy } from '../hooks/use-hold-while-busy'
import { useReorder } from '../hooks/use-reorder'
import { useUndoToast } from '../hooks/use-undo-toast'
import { anchor } from '../tour/anchors'
import { ListSheet } from '../lists/list-panel'

// Fixed tracks and one shared fraction, so the header, the rows and the add row lay out
// the same. See ../components/list-columns.
const listCols = 'grid-cols-[24px_minmax(0,1fr)_8rem_7rem_7rem_4rem]'

// The band above, which is a plain list of names: the grip, the name, how many columns are
// filed under it, and the remove. Deliberately the contact methods' tracks, because it is
// deliberately the same kind of list.
const catCols = 'grid-cols-[24px_minmax(0,1fr)_110px_5rem]'

// The columns a class keeps for itself, set up.
//
// Only the definitions live here. Filling them in is the Lists tab, because an answer is
// something a teacher writes about a child rather than a thing they arrange -- the same
// line the Schedule panel draws, where the week is arranged on the tab and only the
// vocabulary it is written in is here.
//
// The editor itself is the tab's, opened here as a side sheet the way every Setup row
// editor is. Two doors onto one form rather than two editors: a teacher who adds a column
// here and one who adds it from the tab are filling in the same fields.
//
// The guard is out here so the hooks below always run, the shape ListsView uses.
export function ListsPanel() {
  const section = useCurrentSection()
  if (section === undefined) return null
  return <Lists section={section} />
}

function Lists({ section }: { section: Section }) {
  const gb = useGradebook()
  const commit = useCommit()
  const undoToast = useUndoToast()
  const [editing, setEditing] = useState<List | undefined>(undefined)

  const lists = selectLists(gb, section.id)
  const roster = selectListsModel(gb, section.id).rows.length

  const order = useReorder(
    lists.map((l) => l.id),
    (ordered) => {
      commit((d, at) => {
        actions.reorderLists(d, section.id, ordered as ListId[], at)
      })
    },
  )

  return (
    <div className="min-w-0 flex-1">
      <div>
        <PageHeader title={common.lists} />

        <Categories section={section} />

        {/* The columns' own heading, which the tab did without while this was the only
            list on it. With the band above, two cards under one title read as one list
            with a gap in the middle of it. */}
        <h3 className="mt-6 mb-2 text-sm font-semibold">{setup.lists.lists}</h3>
        <div className="bg-card rounded-lg border" {...anchor('setup-lists')}>
          <div
            className={`text-muted-foreground grid items-center gap-2 border-b px-3 py-1.5 text-xs ${listCols}`}
          >
            <span />
            <span>{common.name}</span>
            <span>{words.panel.takes}</span>
            <span>{setup.lists.category}</span>
            <span>{words.answeredColumn}</span>
            <span />
          </div>

          {lists.map((list, i) => {
            const answers = selectListAnswerCount(gb, list.id)
            const choices = selectListOptions(gb, list.id).length
            return (
              <div
                key={list.id}
                className={`grid items-center gap-2 border-b px-3 py-1.5 text-sm last:border-b-0 ${listCols}`}
                {...order.row(i)}
              >
                <DragHandle {...order.handle(i, list.name)} />
                <span className="truncate">
                  {list.symbol === undefined ? list.name : `${list.symbol} ${list.name}`}
                </span>
                <span className="text-muted-foreground text-xs">
                  {words.kind[kindWord(list)]}
                  {/* The number of choices beside the kind, because a set with none is a
                      column a teacher cannot answer yet, and that is worth seeing from the
                      list rather than after opening it. */}
                  {list.input.kind === 'choose' && ` (${String(choices)})`}
                </span>
                {/* Read here and changed in the editor, the way the name and the kind are:
                    a second control on the row would make it two editors. Blank rather
                    than a word for nothing, because a column filed under nothing is the
                    ordinary state and a column of "None" is a column of noise. */}
                <span className="text-muted-foreground truncate text-xs">
                  {list.categoryId === undefined
                    ? ''
                    : (gb.listCategories[list.categoryId]?.name ?? '')}
                </span>
                <span className="text-muted-foreground text-xs tabular-nums">
                  {words.answered(answers, roster)}
                </span>
                <span className={`flex gap-1 ${ACTION_ALIGN}`}>
                  <EditAction
                    label={list.name}
                    onClick={() => {
                      setEditing(list)
                    }}
                  />
                  {/* Undoable with a toast rather than confirmed up front, which is what
                      every destructive action in this app does -- and the name is in the
                      toast because a teacher has several columns in front of them. */}
                  <RemoveAction
                    label={list.name}
                    onClick={() => {
                      const name = list.name
                      commit((d, at) => {
                        actions.removeList(d, list.id, at)
                      })
                      undoToast(words.removed(name))
                    }}
                  />
                </span>
              </div>
            )
          })}

          <AddList section={section} />
        </div>
      </div>

      {/* A side sheet, which is what every row editor in Setup is -- see standard-editor,
          and the reason it gives: the list of columns stays visible behind it. Squeezed
          inline beside the list inside Setup's page gutters it was narrower than either of
          the app's two panel shapes and read as a third one. */}
      {editing !== undefined && (
        <ListSheet
          // Keyed by the column, for the reason lists-view gives: the form holds its boxes
          // in state, so without this the second column opened would be edited with the
          // first one's values.
          key={editing.id}
          sectionId={section.id}
          list={editing}
          onClose={() => {
            setEditing(undefined)
          }}
        />
      )}
    </div>
  )
}

// The last row of the list, on the same tracks as the rows above it.
function AddList({ section }: { section: Section }) {
  const commit = useCommit()
  const [typed, setTyped] = useState('')
  // While there is a name in the box. See the note in the contacts panel: these rows sit
  // on screen for as long as the teacher is in this part of Setup, so what is held is
  // the half-typed name rather than the panel.
  useHoldWhileBusy(typed !== '')

  const add = () => {
    if (typed.trim() === '') return
    commit((d, at) => {
      // A new column takes a yes or no until the teacher says otherwise: the commonest
      // kind, and the only one that can be answered with nothing else set up first.
      actions.addList(d, section.id, typed, { kind: 'check' }, at)
    })
    setTyped('')
  }

  return (
    <AddRow cols={listCols}>
      <span />
      <Input
        size="sm"
        value={typed}
        aria-label={words.add}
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
      <span />
      <span />
      <span />
      <Button variant="outline" size="xs" onClick={add} disabled={typed.trim() === ''}>
        {common.add}
      </Button>
    </AddRow>
  )
}

// What the class files its columns under, kept above them.
//
// A plain list of names, the shape the contact methods are: a teacher maintaining these is
// doing the same job on the same kind of thing. A name is all a category carries -- a
// column already has a color and a symbol of its own, and a third mark on that row is the
// two-unlabeled-grey-boxes problem the choice rows record.
function Categories({ section }: { section: Section }) {
  const gb = useGradebook()
  const commit = useCommit()
  const rows = selectListCategories(gb, section.id)
  const [typed, setTyped] = useState('')
  useHoldWhileBusy(typed !== '')

  const order = useReorder(
    rows.map((r) => r.category.id),
    (ordered) => {
      commit((d, at) => {
        actions.reorderListCategories(d, section.id, ordered as ListCategoryId[], at)
      })
    },
  )

  const add = () => {
    const name = typed.trim()
    if (name === '') return
    let made: ListCategoryId | undefined
    commit((d, at) => {
      made = actions.addListCategory(d, section.id, name, at)
    })
    if (made === undefined) {
      toast.error(setup.lists.categoryTaken(name))
      return
    }
    setTyped('')
  }

  return (
    <>
      <h3 className="mb-2 text-sm font-semibold">{setup.lists.categories}</h3>
      <div className="bg-card rounded-lg border">
        <div
          className={`text-muted-foreground grid items-center gap-2 border-b px-3 py-1.5 text-xs ${catCols}`}
        >
          <span />
          <span>{common.name}</span>
          <span>{setup.lists.listsColumn}</span>
          <span />
        </div>

        {rows.map(({ category, used }, i) => (
          <div
            key={category.id}
            className={`data-[over]:bg-accent grid items-center gap-2 border-b px-3 py-1.5 text-sm last:border-b-0 ${catCols}`}
            {...order.row(i)}
          >
            <DragHandle {...order.handle(i, category.name)} />
            {/* Keyed by the name as well as the id, so a rename from anywhere else
                re-seeds the box -- the contact methods' shape. */}
            <Input
              key={`${category.id}-${category.name}`}
              size="sm"
              defaultValue={category.name}
              aria-label={setup.lists.categoryName}
              onBlur={(e) => {
                const name = e.target.value.trim()
                if (name === '' || name === category.name) return
                let took: boolean | undefined
                commit((d, at) => {
                  took = actions.renameListCategory(d, category.id, name, at)
                })
                if (took === false) toast.error(setup.lists.categoryTaken(name))
              }}
            />
            <span className="text-muted-foreground text-xs tabular-nums">
              {used === 0 ? '' : setup.lists.listCount(used)}
            </span>
            <span className={ACTION_ALIGN}>
              {/* No "show them" beside the count, unlike the behavior and contact names:
                  what is using this is the list directly below it on the same screen, so a
                  button to go and look at it would go nowhere. The blocked trash on its
                  own is the choice rows' shape, which is the nearest list of all. */}
              <RemoveAction
                label={category.name}
                {...(used > 0 ? { blocked: setup.inUse(category.name) } : {})}
                onClick={() => {
                  if (used > 0) return
                  commit((d, at) => {
                    actions.removeListCategory(d, category.id, at)
                  })
                }}
              />
            </span>
          </div>
        ))}

        <AddRow cols={catCols}>
          <span />
          <Input
            size="sm"
            value={typed}
            aria-label={setup.lists.newCategory}
            placeholder={setup.lists.newCategoryPlaceholder}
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
          <span />
          <span className={ACTION_ALIGN}>
            {/* Named apart from the columns' own Add below it, the way the contact methods
                name theirs: two buttons both called "Add" on one screen is two buttons a
                teacher reading with a screen reader cannot tell apart. */}
            <Button
              variant="outline"
              size="xs"
              aria-label={setup.lists.addCategory}
              onClick={add}
              disabled={typed.trim() === ''}
            >
              {common.add}
            </Button>
          </span>
        </AddRow>
      </div>
    </>
  )
}

function kindWord(list: List): keyof typeof words.kind {
  switch (list.input.kind) {
    case 'check':
      return 'check'
    case 'choose':
      return list.input.pickMany ? 'chooseSeveral' : 'chooseOne'
    case 'number':
      return 'number'
    case 'text':
      return 'text'
    case 'date':
      return 'date'
    case 'time':
      return 'time'
    case 'student':
      return list.input.pickMany ? 'severalStudents' : 'student'
    default: {
      const never: never = list.input
      throw new Error(`Unhandled column ${String(never)}`)
    }
  }
}
