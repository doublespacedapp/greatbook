import { Plus } from 'lucide-react'
import { useState } from 'react'

import { common, setup } from '@/copy'
import type { SectionId, StandardId, SubjectId } from '@/domain/ids'
import type { Standard, Subject } from '@/domain/schema'
import { actions, selectStandards, selectSubjectsForSection } from '@/store'

import { useCommit, useGradebook } from '../app-context'
import { Empty } from '../components/empty'
import { HoverHint } from '../components/hover-hint'
import { DragHandle } from '../components/reorder'
import { AddUnderAction, EditAction } from '../components/row-action'
import { Button } from '../components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs'
import { useCurrentSection } from '../hooks/use-current-section'
import type { HandleProps, RowProps } from '../hooks/use-reorder'
import { useReorder } from '../hooks/use-reorder'
import { standardName, standardShort } from '../lib/standard-text'
import { PageHeader } from '../components/frames'
import { StandardEditor } from './standard-editor'
import { StandardsImportDialog } from './standards-import-dialog'

type Editing = { kind: 'edit'; id: StandardId } | { kind: 'new'; parentId: StandardId | undefined }

// What a level needs from the panel to draw itself and the levels under it.
type Tree = {
  subject: Subject
  childrenOf: (parentId: StandardId | undefined) => Standard[]
  usage: (id: StandardId) => number
  isOpen: (id: StandardId) => boolean
  onToggle: (id: StandardId) => void
  onEdit: (id: StandardId) => void
  onAddUnder: (parentId: StandardId) => void
  onReorder: (parentId: StandardId | undefined, ids: readonly StandardId[]) => void
}

export function StandardsPanel() {
  const gb = useGradebook()
  const commit = useCommit()
  const section = useCurrentSection()
  const subjects = section === undefined ? [] : selectSubjectsForSection(gb, section.id)
  const [subjectId, setSubjectId] = useState<SubjectId | undefined>(subjects[0]?.id)
  const [editing, setEditing] = useState<Editing | undefined>()
  const [importing, setImporting] = useState(false)
  const [collapsed, setCollapsed] = useState<Set<StandardId>>(new Set())

  const subject = subjects.find((s) => s.id === subjectId) ?? subjects[0]
  if (subject === undefined) {
    return (
      <div>
        <PageHeader title={common.standards} description={setup.standards.noSubject} />
      </div>
    )
  }

  const own = section === undefined ? [] : selectStandards(gb, section.id)
  const inSubject = own.filter((s) => s.subjectId === subject.id)
  const childrenOf = (id: StandardId | undefined) =>
    inSubject.filter((s) =>
      id === undefined
        ? s.parentStandardId === undefined || gb.standards[s.parentStandardId] === undefined
        : s.parentStandardId === id,
    )
  const usage = (id: StandardId) =>
    Object.values(gb.assignments).filter((a) => a.standardIds.includes(id)).length
  const countIn = (subjectIdToCount: SubjectId) =>
    own.filter((x) => x.subjectId === subjectIdToCount).length

  // Standards move within their own level, which is what a level's own useReorder
  // already means: a grip only ever sees the siblings its hook was given. Saving one
  // level rewrites the whole subject's order, walking the tree so parents keep their
  // children.
  const reorderLevel = (parentId: StandardId | undefined, siblings: readonly StandardId[]) => {
    const order: StandardId[] = []
    const walk = (at: StandardId | undefined) => {
      const level =
        (at ?? null) === (parentId ?? null)
          ? siblings.map((id) => gb.standards[id]).filter((x) => x !== undefined)
          : childrenOf(at)
      for (const child of level) {
        order.push(child.id)
        walk(child.id)
      }
    }
    walk(undefined)
    commit((d, at) => {
      actions.reorderStandards(d, order, at)
    })
  }

  const toggle = (id: StandardId) => {
    const next = new Set(collapsed)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setCollapsed(next)
  }

  // Everything a level needs to draw itself and the levels under it, so the recursion
  // carries two props and this object rather than a growing list.
  const tree: Tree = {
    subject,
    childrenOf,
    usage,
    isOpen: (id) => !collapsed.has(id),
    onToggle: toggle,
    onEdit: (id) => {
      setEditing({ kind: 'edit', id })
    },
    onAddUnder: (parentId) => {
      setEditing({ kind: 'new', parentId })
    },
    onReorder: reorderLevel,
  }

  return (
    <div>
      <PageHeader
        title={common.standards}
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setImporting(true)
              }}
            >
              {common.importAction}
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setEditing({ kind: 'new', parentId: undefined })
              }}
            >
              <Plus />
              {common.add}
            </Button>
          </>
        }
      />

      <Tabs
        value={subject.id}
        onValueChange={(v) => {
          setSubjectId(v as SubjectId)
        }}
      >
        <TabsList variant="line">
          {subjects.map((s) => (
            <TabsTrigger key={s.id} value={s.id}>
              {s.symbol !== undefined && <span>{s.symbol}</span>}
              {s.name}
              <span className="text-muted-foreground">{countIn(s.id)}</span>
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <div className="mt-3 flex flex-col gap-0.5">
        {inSubject.length === 0 && <Empty compact title={setup.standards.none(subject.name)} />}
        <Level parentId={undefined} depth={0} tree={tree} />
      </div>

      {editing !== undefined && (
        <StandardEditor
          sectionId={section?.id ?? ('' as SectionId)}
          subject={subject}
          standard={editing.kind === 'edit' ? gb.standards[editing.id] : undefined}
          defaultParentId={editing.kind === 'new' ? editing.parentId : undefined}
          onClose={() => {
            setEditing(undefined)
          }}
          onSave={(draft) => {
            commit((d, at) => {
              actions.upsertStandard(d, draft, at)
            })
            setEditing(undefined)
          }}
        />
      )}

      {importing && (
        <StandardsImportDialog
          sectionId={section?.id ?? ('' as SectionId)}
          defaultSubjectId={subject.id}
          classGrade={section?.gradeLevel}
          onClose={() => {
            setImporting(false)
          }}
        />
      )}
    </div>
  )
}

// One level of the tree, and one useReorder for it. That hook is what holds a drag to
// the level it started in: a grip only ever sees the siblings its own hook was given, so
// a row at another level never offers itself as a place to drop, and the arrow keys step
// through siblings the same way they do in a flat list.
function Level({
  parentId,
  depth,
  tree,
}: {
  parentId: StandardId | undefined
  depth: number
  tree: Tree
}) {
  const rows = tree.childrenOf(parentId)
  const order = useReorder(
    rows.map((s) => s.id),
    (ids) => {
      tree.onReorder(parentId, ids as StandardId[])
    },
  )
  return (
    <>
      {rows.map((s, i) => {
        const open = tree.isOpen(s.id)
        return (
          <div key={s.id} className="flex flex-col">
            <StandardRow
              standard={s}
              subject={tree.subject}
              depth={depth}
              handle={order.handle(i, standardShort(s))}
              row={order.row(i)}
              usage={tree.usage(s.id)}
              hasChildren={tree.childrenOf(s.id).length > 0}
              open={open}
              onToggle={() => {
                tree.onToggle(s.id)
              }}
              onEdit={() => {
                tree.onEdit(s.id)
              }}
              onAddUnder={() => {
                tree.onAddUnder(s.id)
              }}
            />
            {open && <Level parentId={s.id} depth={depth + 1} tree={tree} />}
          </div>
        )
      })}
    </>
  )
}

function StandardRow({
  standard,
  subject,
  depth,
  usage,
  hasChildren,
  open,
  onToggle,
  onEdit,
  onAddUnder,
  handle,
  row,
}: {
  standard: Standard
  subject: Subject
  depth: number
  usage: number
  hasChildren: boolean
  open: boolean
  onToggle: () => void
  onEdit: () => void
  onAddUnder: () => void
  handle: HandleProps
  row: RowProps
}) {
  const symbol = standard.symbol ?? subject.symbol
  const color = standard.color ?? subject.color
  return (
    <div
      className={
        'group hover:bg-muted data-[over]:bg-accent flex min-h-10 items-center gap-1.5 rounded-lg pr-2 ' +
        (hasChildren ? 'mt-1' : '') +
        (handle.dragging ? ' opacity-40' : '')
      }
      style={{ paddingLeft: 8 + depth * 22 }}
      {...row}
    >
      {/* Always drawn, like the add and edit buttons at the other end of the row. Its
          label names the rule the tree adds: a standard moves among the
          standards at its level and nowhere else. */}
      <DragHandle {...handle} label={setup.standards.move(standardShort(standard))} />
      <button
        type="button"
        aria-label={open ? setup.standards.collapse : setup.standards.expand}
        className={
          'text-muted-foreground w-5 text-center text-xs ' + (hasChildren ? '' : 'invisible')
        }
        onClick={onToggle}
      >
        {open ? setup.standards.openMark : setup.standards.closedMark}
      </button>
      {symbol !== undefined ? (
        <span className="w-5 text-center text-sm">{symbol}</span>
      ) : (
        <span className="mx-1.5 inline-block size-2.5 rounded-full" style={{ background: color }} />
      )}
      {/* One hover for the pair, on the label rather than on both. They carried the same
          string, so resting on the code and resting on its label opened the same card twice
          -- and the code is beside the words it belongs to, not a fact of its own. */}
      {/* Only where there is a code. A standard without one starts at its name, rather than
          after a blank the width of a code it does not have. */}
      {standard.code !== undefined && (
        <span className="text-muted-foreground w-28 flex-none truncate text-xs tabular-nums">
          {standard.code}
        </span>
      )}
      <HoverHint hint={standardName(standard)}>
        <span className={'min-w-0 flex-1 truncate text-sm ' + (hasChildren ? 'font-semibold' : '')}>
          {standard.label}
        </span>
      </HoverHint>
      {/* Silent when nothing uses a standard yet: that is the ordinary state of a freshly
          imported framework, and saying so on every row buries the rows that do carry work. */}
      <span className="text-muted-foreground flex-none text-xs">
        {usage === 0 ? '' : setup.standards.used(usage)}
      </span>
      <AddUnderAction label={standardShort(standard)} onClick={onAddUnder} />
      <EditAction label={standardShort(standard)} onClick={onEdit} />
    </div>
  )
}
