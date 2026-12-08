import { useState } from 'react'
import { GripVertical } from 'lucide-react'

import { count, lists as words } from '@/copy'
import type { StudentId } from '@/domain/ids'
import { firstLast } from '@/domain/names'
import type { List } from '@/domain/schema'
import { type ListGroup, actions, selectListGroups, selectListRows } from '@/store'

import { useCommit, useGradebook } from '../app-context'
import { Empty } from '../components/empty'
import { anchor } from '../tour/anchors'
import { ListCell } from './list-cell'

type Props = { list: List }

// One column, read as the students under each answer.
//
// The second shape of this tab, and the reason it exists rather than being a flat list of
// rows: moving a name from Group 1 to Group 2 is the gesture a teacher doing seating
// actually wants, and a grid of dropdowns cannot offer it.
//
// Only the kinds with a fixed set of answers group -- a check and a set of choices. A
// number, a date, a time or a name is different for nearly every student, so grouping those
// would draw one group per child; those read as a sorted row per student instead, which is
// said in the copy rather than left as a surprise.
export function ListGroups({ list }: Props) {
  const gb = useGradebook()
  const groups = selectListGroups(gb, list.sectionId, list.id)
  const groupable = list.input.kind === 'check' || list.input.kind === 'choose'

  // What is being dragged and where it would land, held here rather than in each group,
  // because both facts are about the whole board: the name has to fade wherever it is drawn
  // and only one group at a time can be the one about to take it.
  //
  // The same two signals useReorder gives a list of rows -- the dragged thing at opacity-40
  // and the target carrying data-over -- so a teacher who has dragged a subject in Setup
  // recognizes this without being taught it.
  const [dragging, setDragging] = useState<StudentId | undefined>(undefined)
  const [from, setFrom] = useState<string | undefined>(undefined)
  const [over, setOver] = useState<string | undefined>(undefined)

  if (!groupable) return <SortedRows list={list} />

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4" {...anchor('lists-groups')}>
      <div className="flex flex-wrap items-start gap-4">
        {groups.map((group) => (
          <GroupColumn
            key={headingKey(group)}
            list={list}
            group={group}
            dragging={dragging}
            // Not the group the name came from: a group offering to take what it already
            // holds is an invitation to do nothing.
            isOver={over === headingKey(group) && from !== headingKey(group)}
            onDragStart={(studentId) => {
              setDragging(studentId)
              setFrom(headingKey(group))
            }}
            onDragEnd={() => {
              setDragging(undefined)
              setFrom(undefined)
              setOver(undefined)
            }}
            onOver={() => {
              setOver(headingKey(group))
            }}
          />
        ))}
      </div>
    </div>
  )
}

function GroupColumn({
  list,
  group,
  dragging,
  isOver,
  onDragStart,
  onDragEnd,
  onOver,
}: {
  list: List
  group: ListGroup
  dragging: StudentId | undefined
  isOver: boolean
  onDragStart: (studentId: StudentId) => void
  onDragEnd: () => void
  onOver: () => void
}) {
  const commit = useCommit()

  // Dropping a name in moves it, because a student holds one answer per column: the same
  // row is written rather than a second one added, which is what the compound key makes
  // true by construction.
  const take = (studentId: string) => {
    commit((d, at) => {
      const id = studentId as Parameters<typeof actions.setListAnswer>[2]
      if (group.kind === 'unanswered') {
        actions.clearListAnswer(d, list.id, id, at)
        return
      }
      if (group.kind === 'yes' || group.kind === 'no') {
        actions.setListAnswer(d, list.id, id, { kind: 'check', checked: group.kind === 'yes' }, at)
        return
      }
      if (group.option !== undefined)
        actions.setListAnswer(d, list.id, id, { kind: 'choose', optionIds: [group.option.id] }, at)
    })
  }

  return (
    <section
      className="bg-card data-[over]:border-primary data-[over]:bg-accent w-56 rounded-lg border transition-colors"
      {...(isOver ? { 'data-over': '' } : {})}
      onDragOver={(e) => {
        // Only while something of ours is in the air, and preventDefault is what makes this
        // element a place a drop can happen at all.
        if (dragging === undefined) return
        e.preventDefault()
        onOver()
      }}
      onDrop={(e) => {
        e.preventDefault()
        const studentId = e.dataTransfer.getData('text/plain')
        if (studentId !== '') take(studentId)
        onDragEnd()
      }}
    >
      <h3 className="flex items-baseline justify-between gap-2 border-b px-3 py-2 text-sm font-semibold">
        <span className="flex min-w-0 items-center gap-1.5">
          {group.option?.color !== undefined && (
            <span
              aria-hidden
              className="size-2 flex-none rounded-full"
              style={{ background: group.option.color }}
            />
          )}
          <span className="truncate">{heading(group)}</span>
        </span>
        <span className="text-muted-foreground flex-none text-xs font-normal">
          {count(group.students.length, words.group.students)}
        </span>
      </h3>
      <ul className="p-1">
        {group.students.map((row) => (
          <li key={row.student.id}>
            <div
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', row.student.id)
                e.dataTransfer.effectAllowed = 'move'
                onDragStart(row.student.id)
              }}
              onDragEnd={onDragEnd}
              className={
                // select-none and -webkit-user-drag keep the press a drag rather than a
                // text selection in WebKit.
                'hover:bg-muted flex cursor-grab items-center gap-1.5 rounded-xs px-1 py-1 text-sm select-none [-webkit-user-drag:element] ' +
                // Faded while it is the one in the air, which is what the grip does in every
                // reorderable list in the app.
                (dragging === row.student.id ? 'opacity-40' : '')
              }
            >
              {/* The same grip the reorderable lists show, so what can be dragged looks
                  draggable before anybody tries it. Not a DragHandle: that one is the drag
                  source itself and carries the arrow-key reordering, where here the whole
                  row is the source and there is no order to step through. */}
              <GripVertical className="text-muted-foreground size-3.5 flex-none" aria-hidden />
              <span className="truncate">{firstLast(row.student)}</span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

function heading(group: ListGroup): string {
  switch (group.kind) {
    case 'yes':
      return words.checked
    case 'no':
      return words.unchecked
    case 'unanswered':
      return words.notSet
    case 'option':
      return group.option === undefined
        ? words.notSet
        : group.option.symbol === undefined
          ? group.option.label
          : `${group.option.symbol} ${group.option.label}`
    default: {
      const never: never = group.kind
      throw new Error(`Unhandled group ${String(never)}`)
    }
  }
}

const headingKey = (group: ListGroup): string => group.option?.id ?? group.kind

// The shape the kinds that cannot be grouped take: one row per student with their answer
// beside their name, ordered by the answer where the kind has an order.
function SortedRows({ list }: { list: List }) {
  const gb = useGradebook()
  // Every student, through the selector built for this. It used to flatten the grouped
  // answer, which for a column with no choices is a single "unanswered" group -- so the view
  // showed the students nobody had filled in and silently left out everyone who had an
  // answer, which is the opposite of what it is for.
  const everyone = selectListRows(gb, list.sectionId, list.id)
  // Which row is open, by the student it is about. One at a time, as the grid does it -- and
  // it is here rather than the rows being read-only, because a teacher scanning a column of
  // dates soonest-first is exactly the teacher who has spotted the one that is wrong.
  const [open, setOpen] = useState<StudentId | undefined>(undefined)

  if (everyone.length === 0) return <Empty title={words.empty.title} body={words.empty.body} />

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4" {...anchor('lists-groups')}>
      <div className="bg-card max-w-xl rounded-lg border">
        {everyone.map(({ row }) => (
          <div
            key={row.student.id}
            className="grid grid-cols-[minmax(0,1fr)_minmax(0,14rem)] items-center gap-3 border-b px-3 py-1 text-sm last:border-b-0"
          >
            <span className="truncate">{firstLast(row.student)}</span>
            <ListCell
              list={list}
              studentId={row.student.id}
              editing={open === row.student.id}
              onEdit={() => {
                setOpen(row.student.id)
              }}
              onDone={() => {
                setOpen(undefined)
              }}
            />
          </div>
        ))}
      </div>
    </div>
  )
}
