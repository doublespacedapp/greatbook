import { useEffect, useRef, useState } from 'react'
import { Check, X } from 'lucide-react'

import { common, lists as words } from '@/copy'
import { calendarDate, timeOfDay } from '@/domain/dates'
import type { ListOptionId, StudentId } from '@/domain/ids'
import { firstLast } from '@/domain/names'
import type { Gradebook, List, ListEntry, ListValue } from '@/domain/schema'
import { actions, listAnswer, selectListOptions, selectListsModel } from '@/store'

import { useCommit, useGradebook } from '../app-context'
import { DateField } from '../components/date-field'
import { NameChips } from '../components/name-chips'
import { NamePicker } from '../components/name-picker'
import { EditAction } from '../components/row-action'
import { TimeField } from '../components/time-field'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Textarea } from '../components/ui/textarea'
import { listAnswerText, listAnswerWithUnit } from '../lib/list-format'
import { showsDots } from './choice-color'

// What one cell shows, and what happens when a teacher edits it.
//
// A cell at rest is its answer in words and nothing else. It used to be the control that
// sets the answer -- a dropdown in every row of every column -- and a class of twenty-four
// with four columns is then ninety-six controls on screen at once, which reads as a wall
// rather than as a record of a class. So the value is text, and a pencil appears on the cell
// the pointer is over; pressing it opens the picker.
//
// The pencil is the one from row-action.tsx that every list in the app ends its rows with,
// so a teacher meets the same picture here as in Setup. It is hidden until the cell is
// hovered or the button itself has the keyboard -- that second half matters, or the only way
// to reach it would be a mouse.
//
// Per kind, which is the whole reason the input is a union: adding a kind fails to compile
// here until it has been given a way to be read and a way to be written.
//
// Reading is always listAnswerText, the one function that writes an answer as words, so a
// cell and the grouped view and a merge question cannot come to say the same answer three
// ways. What differs per kind is only the editor.

// Where the ring goes once an answer has been committed from the keyboard.
//
// Enter goes down a column and Tab goes across a row, which is what a spreadsheet does and
// what the marks grid already does here. 'stay' is every other ending -- Escape, a press
// somewhere else, the editor losing the keyboard -- where moving the ring would take the
// teacher somewhere they did not ask to go.
export type Move = 'down' | 'right' | 'stay'

// What a yes-or-no cell says next.
//
// Not asked becomes yes, yes becomes no, and no goes back to not asked. That last step is
// the one that matters: without it a teacher who ticked the wrong row could never get back
// to "I have not asked them". Undefined means the answer goes away entirely, which is not
// the same as answering no.
//
// Named and exported because two things press a check now -- the button in the cell and
// Enter on the grid's ring -- and a second copy of the cycle is a second chance for them
// to disagree.
export function nextCheck(entry: ListEntry | undefined): ListValue | undefined {
  if (entry === undefined) return { kind: 'check', checked: true }
  if (entry.value.kind === 'check' && entry.value.checked) return { kind: 'check', checked: false }
  return undefined
}

type Props = {
  list: List
  studentId: StudentId
  // Whether this cell is the one being edited, which the grid owns: one cell in the table is
  // open at a time, the way the marks grid and the screener grid both work.
  editing: boolean
  // What the teacher typed on the cell to open it, when that is how it was opened. The
  // editor starts on it, for the kinds that are typed into.
  typed?: string
  onEdit: () => void
  // Where to leave the ring, for the kinds whose editor can finish on a keystroke. The
  // pickers cannot: see CellEditor.
  onDone: (then?: Move) => void
  // Whether Tab finishes the answer and goes to the next cell, which is true inside the
  // grid and false in the grouped view. The grouped view is a column of rows in an
  // ordinary page, so Tab there has to go on meaning "the next control" -- a box that
  // swallowed it would close itself and leave the keyboard nowhere.
  commitOnTab?: boolean
  // Told after this cell's answer is written or cleared, so the grid can remember which
  // list the teacher was last working in.
  onWrote?: () => void
}

export function ListCell({
  list,
  studentId,
  editing,
  typed,
  onEdit,
  onDone,
  commitOnTab = false,
  onWrote,
}: Props) {
  const gb = useGradebook()
  const commit = useCommit()
  const entry = listAnswer(gb, list.id, studentId)

  const write = (value: ListValue) => {
    commit((d, at) => {
      actions.setListAnswer(d, list.id, studentId, value, at)
    })
    onWrote?.()
  }
  const clear = () => {
    commit((d, at) => {
      actions.clearListAnswer(d, list.id, studentId, at)
    })
    onWrote?.()
  }

  // A tick, a cross, or nothing, and pressing it is the whole interaction -- no editor and no
  // pencil, because a yes-or-no column that had to be opened before it could be answered
  // would be the slowest column in the app for the thing teachers do most of.
  //
  // Three states as two pictures and a blank rather than a picture and the word "No": a
  // column of the word reads as text a teacher has to parse, where a tick and a cross are
  // told apart without reading -- and not-asked has to look like nothing at all, which is the
  // whole reason a check stores a real yes or no rather than existing or not.
  if (list.input.kind === 'check') {
    const checked = entry?.value.kind === 'check' && entry.value.checked
    const answered = entry !== undefined
    const said = answered ? (checked ? words.checked : words.unchecked) : words.notSet
    return (
      <button
        type="button"
        className="flex size-full min-h-8 items-center justify-center"
        aria-pressed={checked}
        aria-label={`${list.name}: ${said}`}
        // Not its own stop on the way through the page: the grid around it is one stop and
        // its cells are reached with the arrow keys. See EditAction's tabIndex.
        tabIndex={-1}
        onClick={() => {
          const next = nextCheck(entry)
          if (next === undefined) clear()
          else write(next)
        }}
      >
        {checked ? (
          <Check className="text-primary size-4" aria-hidden />
        ) : answered ? (
          <X className="text-muted-foreground size-4" aria-hidden />
        ) : null}
      </button>
    )
  }

  if (!editing)
    return (
      <AtRest
        gb={gb}
        list={list}
        entry={entry}
        label={`${list.name}: ${entry === undefined ? words.notSet : listAnswerText(gb, entry.value)}`}
        onEdit={onEdit}
      />
    )

  switch (list.input.kind) {
    case 'choose':
      return (
        <ChooseEditor
          list={list}
          onWrite={write}
          onClear={clear}
          onDone={onDone}
          current={entry?.value.kind === 'choose' ? entry.value.optionIds : []}
        />
      )

    case 'student':
      return (
        <StudentEditor
          list={list}
          studentId={studentId}
          onWrite={write}
          onClear={clear}
          onDone={onDone}
          current={entry?.value.kind === 'student' ? entry.value.studentIds : []}
        />
      )

    case 'number':
    case 'text':
      return (
        <TypedEditor
          kind={list.input.kind}
          initial={
            entry?.value.kind === 'number'
              ? String(entry.value.amount)
              : entry?.value.kind === 'text'
                ? entry.value.text
                : ''
          }
          {...(typed === undefined ? {} : { typed })}
          multiline={list.input.kind === 'text' && list.input.multiline}
          commitOnTab={commitOnTab}
          onDone={(text, then) => {
            const trimmed = text.trim()
            if (trimmed === '') clear()
            else if (list.input.kind === 'number') {
              const amount = Number(trimmed)
              // A box that will not take a word rather than one that silently writes zero:
              // the teacher gets their own text back to correct.
              if (Number.isFinite(amount)) write({ kind: 'number', amount })
            } else write({ kind: 'text', text: trimmed })
            onDone(then)
          }}
          // Escape leaves the answer alone. It used to write the old one back, which saved
          // nothing new and still counted as a change to the gradebook.
          onCancel={() => {
            onDone('stay')
          }}
        />
      )

    case 'date':
      return (
        <CellEditor onDone={onDone}>
          <DateField
            value={entry?.value.kind === 'date' ? entry.value.date : undefined}
            size="sm"
            clearable
            onChange={(value, how) => {
              // Written as it is typed but only closed on a pick, which is what `how` is
              // for: typing walks through whole dates on the way to the one meant, so
              // closing on the first of them would leave 0002 in a teacher's record.
              if (value === undefined) {
                // Only an explicit Clear erases the answer. Typing walks through incomplete
                // dates too -- deleting a digit of a stored year reports undefined -- and
                // reading that as "erase this" deleted a teacher's record on the first
                // keystroke of correcting it, which is the most ordinary edit there is. An
                // incomplete date leaves the stored one alone until a whole one arrives.
                if (how === 'picked') {
                  clear()
                  onDone()
                }
                return
              }
              write({ kind: 'date', date: calendarDate(value) })
              if (how === 'picked') onDone()
            }}
          />
        </CellEditor>
      )

    case 'time':
      return (
        <CellEditor onDone={onDone}>
          <TimeField
            value={entry?.value.kind === 'time' ? entry.value.time : undefined}
            onChange={(value, how) => {
              // The same rule the date cell above follows, for the same reason: deleting a
              // digit of a stored time reports undefined, and erasing on that lost the
              // answer a teacher was in the middle of correcting. Only Clear erases.
              if (value === undefined) {
                if (how === 'picked') {
                  clear()
                  onDone()
                }
                return
              }
              write({ kind: 'time', time: timeOfDay(value) })
            }}
          />
        </CellEditor>
      )

    default: {
      const never: never = list.input
      throw new Error(`Unhandled column ${String(never)}`)
    }
  }
}

// An answer at rest: the words, and a pencil for the cell the pointer is over.
//
// Blank rather than the words "Not set" where there is no answer, because a column of them
// would be a column of noise -- the grouped view is where who has not been answered for is
// said out loud. The pencil's own label says it instead, so nothing is lost to a reader who
// cannot see that the cell is empty.
function AtRest({
  gb,
  list,
  entry,
  label,
  onEdit,
}: {
  gb: Gradebook
  list: List
  entry: ListEntry | undefined
  label: string
  onEdit: () => void
}) {
  // The choice's own color, which is the point of a column having colors at all: a teacher
  // scanning the seating column tells the groups apart without reading. Where the column
  // takes one answer that is the cell itself -- painted by the grid, which owns the cell
  // and can fill it edge to edge -- and where it takes several it is a dot each, because
  // several colors cannot be one background. See choice-color.
  const dots =
    showsDots(list) && entry?.value.kind === 'choose'
      ? entry.value.optionIds
          .map((id) => gb.listOptions[id]?.color)
          .filter((color): color is string => color !== undefined)
      : []

  return (
    <div className="group/cell flex min-h-8 items-center justify-between gap-1 pr-0.5 pl-2">
      <span className="flex min-w-0 items-center gap-1.5">
        {dots.map((color, i) => (
          <span
            key={`${color}-${String(i)}`}
            aria-hidden
            className="size-2 flex-none rounded-full"
            style={{ background: color }}
          />
        ))}
        {/* With the unit where the column carries one, so a number reads as "3 points"
            rather than as a bare figure. listAnswerWithUnit rather than listAnswerText:
            the merge panel compares answers and wants the figure alone, and a cell is the
            one place the unit belongs. */}
        <span className="min-w-0 truncate">
          {entry === undefined ? '' : listAnswerWithUnit(gb, entry)}
        </span>
      </span>
      <EditAction
        label={label}
        onClick={onEdit}
        // Hidden until the cell is hovered, and shown whenever the button itself has the
        // keyboard -- without that second half the only way to reach it would be a mouse.
        className="opacity-0 transition-opacity group-hover/cell:opacity-100 focus-visible:opacity-100"
        // Reached by pressing Enter on the cell rather than by Tab. See EditAction.
        tabIndex={-1}
      />
    </div>
  )
}

// The way out of an editor that cannot close itself on one answer.
//
// A single pick closes its own popover and that is the end of it, so those need none of
// this. The others do: picking several is not finished by the first choice, and a date being
// typed is not finished until the teacher says so.
//
// Escape and a button, and deliberately not "closes when the focus leaves". The popovers
// underneath are portaled out of this element, so focus moving into the list of choices
// reads as focus leaving the cell -- a blur rule would shut the editor the instant a teacher
// reached for the thing they came to press.
function CellEditor({ onDone, children }: { onDone: () => void; children: React.ReactNode }) {
  return (
    <div
      className="flex items-center gap-1 px-1 py-1"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          onDone()
        }
      }}
    >
      <span className="min-w-0 flex-1">{children}</span>
      <Button variant="ghost" size="xs" onClick={onDone}>
        {common.done}
      </Button>
    </div>
  )
}

function TypedEditor({
  kind,
  initial,
  typed,
  multiline,
  commitOnTab,
  onDone,
  onCancel,
}: {
  kind: 'number' | 'text'
  initial: string
  // The character that opened the box, when typing on the cell did, in place of `initial`.
  typed?: string
  multiline: boolean
  commitOnTab: boolean
  onDone: (text: string, then: Move) => void
  onCancel: () => void
}) {
  const [text, setText] = useState(typed ?? initial)
  // The box finishes once. Finishing closes it and hands the keyboard back to the grid, and
  // that takes the focus off the box while it is still on the screen -- so a blur followed
  // every Enter, Tab and Escape, and saved what was in the box. After Escape that was the
  // answer the teacher had just thrown away.
  const finished = useRef(false)
  const finish = (answer: string, then: Move) => {
    if (finished.current) return
    finished.current = true
    onDone(answer, then)
  }
  const oneLine = useRef<HTMLInputElement>(null)
  const manyLines = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const box = multiline ? manyLines.current : oneLine.current
    if (box === null) return
    // Opened by typing: the box already holds what was typed, so the caret goes after it
    // and the next key carries on. Selecting it would have the second key replace the first.
    if (typed !== undefined) {
      box.focus()
      box.setSelectionRange(typed.length, typed.length)
      return
    }
    // Selected on opening, so typing replaces rather than appends -- what a spreadsheet does.
    box.select()
    // Only on opening: `typed` is what the box was opened with and does not change after.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [multiline])

  const keys = (e: React.KeyboardEvent) => {
    // Enter commits a single line and is a newline in a long one, which is the whole
    // difference the teacher chose when they picked "Long text". Escape gives the original
    // back either way.
    if (e.key === 'Enter' && !multiline) {
      e.preventDefault()
      finish(text, 'down')
    }
    // Tab commits and goes across, and it does so in a long-text column too -- that is the
    // one way out of a box where Enter means a newline. Only inside the grid: see
    // commitOnTab.
    if (e.key === 'Tab' && commitOnTab) {
      e.preventDefault()
      finish(text, 'right')
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      if (!finished.current) {
        finished.current = true
        onCancel()
      }
    }
    // The grid behind this box walks cells on these same keys, so what has been handled
    // here must not reach it as well.
    e.stopPropagation()
  }

  // A real textarea for a long answer. It was an Input whichever the column was, so "Long
  // text" persisted its flag and then behaved exactly like "Text" -- a menu entry that
  // claimed something the cell did not do.
  if (multiline)
    return (
      <Textarea
        ref={manyLines}
        value={text}
        rows={3}
        className="min-h-16 rounded-none border-0 py-1 shadow-none focus-visible:ring-0"
        onChange={(e) => {
          setText(e.target.value)
        }}
        onBlur={() => {
          finish(text, 'stay')
        }}
        onKeyDown={keys}
      />
    )

  return (
    <Input
      ref={oneLine}
      size="sm"
      value={text}
      inputMode={kind === 'number' ? 'decimal' : undefined}
      className="rounded-none border-0 shadow-none focus-visible:ring-0"
      onChange={(e) => {
        setText(e.target.value)
      }}
      onBlur={() => {
        finish(text, 'stay')
      }}
      onKeyDown={keys}
    />
  )
}

// A choice, or several, through the control the app already uses for "choose from a list or
// add to it". What it does that a plain dropdown cannot is the reason it is here: a teacher
// filling in seating who needs a fourth group types it in the cell instead of leaving for
// Setup, and the add row appears only once what they typed matches nothing.
//
// Opened as it is drawn, because by the time it exists the teacher has pressed the pencil --
// see NamePicker's autoOpen. Without that every edit would be two presses.
function ChooseEditor({
  list,
  onWrite,
  onClear,
  onDone,
  current,
}: {
  list: List
  onWrite: (value: ListValue) => void
  onClear: () => void
  onDone: () => void
  current: readonly ListOptionId[]
}) {
  const gb = useGradebook()
  const commit = useCommit()
  const options = selectListOptions(gb, list.id).map((o) => ({
    id: o.id,
    name: o.symbol === undefined ? o.label : `${o.symbol} ${o.label}`,
    icon:
      o.color === undefined ? undefined : (
        <span aria-hidden className="size-2 rounded-full" style={{ background: o.color }} />
      ),
  }))

  // Adding a choice from the cell, which returns the new id so it can be put straight on the
  // student rather than making the teacher pick what they have just typed.
  const addChoice = (label: string): ListOptionId | undefined => {
    let made: ListOptionId | undefined
    commit((d, at) => {
      made = actions.addListOption(d, list.id, label, at)
    })
    return made
  }

  if (list.input.kind === 'choose' && list.input.pickMany) {
    return (
      <CellEditor onDone={onDone}>
        <NameChips
          options={options}
          values={[...current]}
          placeholder={words.panel.addChoice}
          label={list.name}
          autoOpen
          onChange={(values) => {
            if (values.length === 0) onClear()
            else onWrite({ kind: 'choose', optionIds: values as ListOptionId[] })
          }}
          onAdd={(label) => addChoice(label)}
        />
      </CellEditor>
    )
  }

  return (
    <div className="px-2 py-1">
      <NamePicker
        options={options}
        value={current[0]}
        placeholder={words.notSet}
        label={list.name}
        clearable
        autoOpen
        // Every way the popover shuts leaves the cell, not only a pick: Escape and a press
        // outside are a teacher changing their mind, and leaving the control sitting where
        // the answer was is the mess this whole shape exists to avoid.
        onClose={onDone}
        onPick={(id) => {
          if (id === undefined) onClear()
          else onWrite({ kind: 'choose', optionIds: [id as ListOptionId] })
        }}
        onAdd={(label) => {
          const made = addChoice(label)
          if (made !== undefined) onWrite({ kind: 'choose', optionIds: [made] })
        }}
      />
    </div>
  )
}

// The one kind whose choices are the roster, through the same control -- and with no add row,
// for the reason NamePicker's own comment gives: a child is enrolled under Setup and nowhere
// else, so a picker over the roster offers what the class has and no way to invent one.
function StudentEditor({
  list,
  studentId,
  onWrite,
  onClear,
  onDone,
  current,
}: {
  list: List
  studentId: StudentId
  onWrite: (value: ListValue) => void
  onClear: () => void
  onDone: () => void
  current: readonly StudentId[]
}) {
  const gb = useGradebook()
  // Everyone but this child: a reading buddy of themselves is not a thing a teacher means,
  // and offering it is a row they have to read past every time.
  const options = selectListsModel(gb, list.sectionId)
    .rows.filter((r) => r.student.id !== studentId)
    .map((r) => ({ id: r.student.id, name: firstLast(r.student) }))

  if (list.input.kind === 'student' && list.input.pickMany) {
    return (
      <CellEditor onDone={onDone}>
        <NameChips
          options={options}
          values={[...current]}
          placeholder={common.student}
          label={list.name}
          autoOpen
          onChange={(values) => {
            if (values.length === 0) onClear()
            else onWrite({ kind: 'student', studentIds: values as StudentId[] })
          }}
        />
      </CellEditor>
    )
  }

  return (
    <div className="px-2 py-1">
      <NamePicker
        options={options}
        value={current[0]}
        placeholder={words.notSet}
        label={list.name}
        clearable
        autoOpen
        onClose={onDone}
        onPick={(id) => {
          if (id === undefined) onClear()
          else onWrite({ kind: 'student', studentIds: [id as StudentId] })
        }}
      />
    </div>
  )
}
