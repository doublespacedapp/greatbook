import { Plus } from 'lucide-react'

import { useState } from 'react'

import { common, setup } from '@/copy'
import { type RosterName, parseRoster } from '@/domain/compute'
import { todayLocal } from '@/domain/dates'
import type { StudentId } from '@/domain/ids'
import { compareByLastFirst, firstLast, lastFirst } from '@/domain/names'
import type { EnrollmentStatus, Student } from '@/domain/schema'
import { actions, selectRoster } from '@/store'

import { useCommit, useGradebook } from '../app-context'
import { Empty } from '../components/empty'
import { HoverHint } from '../components/hover-hint'
import { DragHandle } from '../components/reorder'
import { RemoveAction } from '../components/row-action'
import { useHoldWhileBusy } from '../hooks/use-hold-while-busy'
import { useReorder } from '../hooks/use-reorder'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Label } from '../components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select'
import { Textarea } from '../components/ui/textarea'
import { useCurrentSection } from '../hooks/use-current-section'
import { useUndoToast } from '../hooks/use-undo-toast'
import { PageHeader } from '../components/frames'
import { AddRow } from '../components/add-row'
import { ACTION_ALIGN } from '../components/list-columns'

// Fixed tracks and one shared fraction, so the header, the rows and the add row all lay
// out the same. See ../components/list-columns.
// The status track holds "Transferred", for the reason the behaviors panel gives about
// its own fixed track.
const columns = 'grid-cols-[24px_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_172px_5rem]'

// The three fields a split name is shown in, in the order they read.
const NAME_PARTS = ['firstName', 'middleName', 'lastName'] as const

export function StudentsPanel() {
  const gb = useGradebook()
  const section = useCurrentSection()
  const commit = useCommit()
  const undoToast = useUndoToast()
  const [pasted, setPasted] = useState('')
  const [nameEdits, setNameEdits] = useState<Record<number, RosterName>>({})
  const [draft, setDraft] = useState({ first: '', middle: '', last: '' })
  // While a roster is pasted in and not yet accepted, a pasted name is being corrected,
  // or the add row has something typed in it. Conditional rather than for the panel's
  // lifetime, because this is on screen for as long as the teacher is in this part of
  // Setup. The pasted roster is the one that matters most: it is a whole class list that
  // exists nowhere else yet.
  useHoldWhileBusy(
    pasted !== '' ||
      Object.keys(nameEdits).length > 0 ||
      draft.first !== '' ||
      draft.middle !== '' ||
      draft.last !== '',
  )
  const roster = section === undefined ? [] : selectRoster(gb, section.id)
  const sectionId = section?.id
  const reorder = useReorder(
    roster.map((r) => r.student.id),
    (ids) => {
      if (sectionId === undefined) return
      commit((d, at) => {
        actions.reorderRoster(d, sectionId, ids as StudentId[], at)
      })
    },
  )
  if (section === undefined) return null

  // The order teachers reach for most, offered as one button rather than a drag per
  // student. Dragging still wins afterwards; this only sets a starting point.
  const alphabetical = [...roster].sort((x, y) => compareByLastFirst(x.student, y.student))
  const alreadyAlphabetical = alphabetical.every((r, i) => r.student.id === roster[i]?.student.id)
  const sortByLastName = () => {
    if (sectionId === undefined) return
    commit((d, at) => {
      actions.reorderRoster(
        d,
        sectionId,
        alphabetical.map((r) => r.student.id),
        at,
      )
    })
    undoToast(setup.students.sorted)
  }

  // The paste as read, with any correction a teacher has typed over it. Keyed by line, so
  // a correction survives typing more lines under it and is dropped when the paste itself
  // changes -- the same rule first run's roster box follows.
  const parsed = parseRoster(pasted)
  const read = parsed.isOk() ? parsed.value : []
  const pending = read.map((n, i) => nameEdits[i] ?? n)

  const save = (
    student: Student,
    patch: Partial<Pick<Student, 'firstName' | 'middleName' | 'lastName'>>,
  ) => {
    commit((d, at) => {
      actions.updateStudent(d, student.id, patch, at)
    })
  }

  const addOne = () => {
    if (draft.first.trim() === '') return
    commit((d, at) => {
      actions.addStudents(
        d,
        section.id,
        [
          {
            firstName: draft.first.trim(),
            middleName: draft.middle.trim(),
            lastName: draft.last.trim(),
          },
        ],
        at,
      )
    })
    setDraft({ first: '', middle: '', last: '' })
  }

  const addPasted = () => {
    if (pending.length === 0) return
    commit((d, at) => {
      actions.addStudents(d, section.id, pending, at)
    })
    setPasted('')
    setNameEdits({})
  }

  return (
    <div>
      <PageHeader
        title={common.students}
        description={setup.students.description(roster.length, section.name, alreadyAlphabetical)}
        actions={
          // Why the button is off goes in the header's own description, not on the button.
          // The roster is already sorted exactly when the button is disabled, which is exactly
          // when a hover cannot be read. What Sort does is a hover, because that one is
          // only ever offered while the button can be pressed.
          <HoverHint hint={alreadyAlphabetical ? undefined : setup.students.sortHow}>
            <Button
              variant="outline"
              size="sm"
              disabled={roster.length < 2 || alreadyAlphabetical}
              onClick={sortByLastName}
            >
              {setup.students.sort}
            </Button>
          </HoverHint>
        }
      />

      <div className="bg-card rounded-lg border">
        <div
          className={`grid ${columns} text-muted-foreground items-center gap-2 border-b px-3 py-1.5 text-xs`}
        >
          <span />
          <span>{setup.students.first}</span>
          <span>{setup.students.middle}</span>
          <span>{setup.students.last}</span>
          <span>{setup.students.status}</span>
          <span />
        </div>
        {roster.map(({ student, enrollment }, i) => (
          <div
            key={student.id}
            className={`grid ${columns} data-[over]:bg-accent items-center gap-2 border-b px-3 py-1 last:border-b-0`}
            {...reorder.row(i)}
          >
            <DragHandle {...reorder.handle(i, firstLast(student))} />
            <NameInput
              label={setup.students.firstName}
              value={student.firstName}
              onSave={(v) => {
                if (v !== '') save(student, { firstName: v })
              }}
            />
            <NameInput
              label={setup.students.middleName}
              value={student.middleName ?? ''}
              onSave={(v) => {
                commit((d, at) => {
                  const s = d.students[student.id]
                  if (s === undefined) return
                  if (v === '') delete s.middleName
                  else s.middleName = v
                  d.meta.updatedAt = at
                })
              }}
            />
            <NameInput
              label={setup.students.lastName}
              value={student.lastName}
              onSave={(v) => {
                save(student, { lastName: v })
              }}
            />
            <Select
              value={enrollment.status.kind}
              onValueChange={(v) => {
                const status: EnrollmentStatus =
                  v === 'active'
                    ? { kind: 'active' }
                    : { kind: v === 'withdrawn' ? 'withdrawn' : 'transferred', date: todayLocal() }
                commit((d, at) => {
                  actions.setEnrollmentStatus(d, section.id, student.id, status, at)
                })
              }}
            >
              {/* w-full, not the component's own w-fit: in a column repeated once per
                  student, a trigger sized to its own text made Transferred wider than
                  Active. */}
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="active">{setup.students.active}</SelectItem>
                <SelectItem value="withdrawn">{setup.students.withdrawn}</SelectItem>
                <SelectItem value="transferred">{setup.students.transferred}</SelectItem>
              </SelectContent>
            </Select>
            <RemoveAction
              className={ACTION_ALIGN}
              label={setup.students.removeFrom(lastFirst(student), section.name)}
              onClick={() => {
                commit((d, at) => {
                  actions.removeStudentFromSection(d, section.id, student.id, at)
                })
                undoToast(setup.students.removed(lastFirst(student), section.name))
              }}
            />
          </div>
        ))}
        {roster.length === 0 && <Empty compact title={setup.students.none} />}
        {/* Inside the card, as the last row of the roster, so the three boxes sit under
            the three columns they fill. It was under the card with a heading of its own,
            which read as a second form rather than the end of the list. */}
        <AddRow cols={columns}>
          {/* The drag handle's track, empty here, so these fields sit under the ones above. */}
          <span />
          <Input
            value={draft.first}
            aria-label={setup.students.newFirstName}
            onChange={(e) => {
              setDraft({ ...draft, first: e.target.value })
            }}
          />
          <Input
            value={draft.middle}
            aria-label={setup.students.newMiddleName}
            onChange={(e) => {
              setDraft({ ...draft, middle: e.target.value })
            }}
          />
          <Input
            value={draft.last}
            aria-label={setup.students.newLastName}
            onChange={(e) => {
              setDraft({ ...draft, last: e.target.value })
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') addOne()
            }}
          />
          <span />
          <Button
            size="sm"
            className={ACTION_ALIGN}
            disabled={draft.first.trim() === ''}
            onClick={addOne}
          >
            <Plus />
            {common.add}
          </Button>
        </AddRow>
      </div>

      {/* The paste box and the split of every name it made, laid out the way first run
          lays out the same pair. It showed four names and a "12 more", read-only: a
          teacher who could see that one name had split wrong had to go back to the text
          and retype it. Every name is here, scrolling, in fields that correct it. */}
      <div className="mt-6 grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="add-students">{setup.students.addMany}</Label>
          <Textarea
            id="add-students"
            className="h-48 resize-none font-[inherit]"
            value={pasted}
            onChange={(e) => {
              setPasted(e.target.value)
              setNameEdits({})
            }}
          />
          <p className="text-muted-foreground text-xs">{setup.students.addManyHelp}</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <div className="text-muted-foreground flex justify-between text-xs">
            <span>{setup.students.split}</span>
            <span>
              {pending.length === 0 ? setup.students.none : setup.students.toAdd(pending.length)}
            </span>
          </div>
          <div className="bg-background h-48 overflow-y-auto rounded-lg border text-sm">
            {pending.map((n, i) => (
              <div key={i} className="grid grid-cols-3 gap-1 border-b p-1 last:border-b-0">
                {NAME_PARTS.map((key) => (
                  <Input
                    key={key}
                    value={n[key] ?? ''}
                    aria-label={setup.students.namePart(key, i + 1)}
                    size="sm"
                    className="px-1.5 text-sm"
                    onChange={(e) => {
                      setNameEdits({ ...nameEdits, [i]: { ...n, [key]: e.target.value } })
                    }}
                  />
                ))}
              </div>
            ))}
          </div>
          <Button
            size="sm"
            className="self-start"
            disabled={pending.length === 0}
            onClick={addPasted}
          >
            <Plus />
            {setup.students.addTo(section.name)}
          </Button>
        </div>
      </div>
    </div>
  )
}

function NameInput({
  label,
  value,
  onSave,
}: {
  label: string
  value: string
  onSave: (value: string) => void
}) {
  return (
    <Input
      key={value}
      defaultValue={value}
      aria-label={label}
      className="h-9 shadow-none"
      onBlur={(e) => {
        const next = e.target.value.trim()
        if (next !== value) onSave(next)
      }}
    />
  )
}
