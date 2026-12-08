import { useState } from 'react'
import { X } from 'lucide-react'
import { toast } from 'sonner'

import { common, lists as words, setup } from '@/copy'
import type { ListCategoryId, ListId, SectionId } from '@/domain/ids'
import type { List, ListInput } from '@/domain/schema'
import { actions, selectListAnswerCount, selectListCategories } from '@/store'

import { useCommit, useGradebook } from '../app-context'
import { ColorPicker } from '../components/color-picker'
import { EmojiPicker } from '../components/emoji-picker'
import { Field } from '../components/field'
import { NamePicker } from '../components/name-picker'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select'
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from '../components/ui/sheet'
import { type DraftChoice, DraftChoices, SavedChoices } from './choice-rows'
import { anchor } from '../tour/anchors'
import { useHoldWhileBusy } from '../hooks/use-hold-while-busy'

// Setting a column up: what it is called, what kind of answer it takes, and the choices it
// offers where it offers a set of them.
//
// One form behind two doors, and the doors are deliberately different frames because the
// app already draws them differently. The tab opens it as an inline panel down the right,
// which is what grid/assignment-panel.tsx and schedule/block-panel.tsx are. Setup opens it
// as a side sheet, which is what setup/standard-editor.tsx is, and for the reason that file
// gives: the list of rows stays visible behind it. Squeezed inline inside Setup's page
// gutters it was a third shape, narrower than either.
//
// What the two share is everything that matters -- the fields, the rules, and the save --
// through useListEditor. Neither door holds a copy of any of it.

// Symbol, name, color, on the widths the subjects panel uses for the same three controls,
// so a teacher who has set a subject up meets the row they already know.
const lookCols = 'grid-cols-[3rem_minmax(0,1fr)_3rem]'

type Props = {
  sectionId: SectionId
  // The column being edited, or nothing for one being made.
  list: List | undefined
  onClose: () => void
  onMade?: (listId: ListId) => void
}

// What the teacher picks between, which is deliberately a longer list than the union has
// cases.
//
// Two of the cases carry a flag -- pickMany on a set of choices and on a name, multiline on
// text -- and a flag is not a thing a teacher chooses separately from the kind: they are
// deciding "one group or several", not "a set of choices, and separately, how many". So the
// menu is ten entries over seven cases, and each one names a whole ListInput.
//
// Driving this off LIST_KINDS was wrong and quietly so: the union has one `choose`, so the
// menu offered one entry whose label came from a flag that a new column has no way to set,
// and "Choose several" could not be reached at all.
const offered: readonly { key: keyof typeof words.kind; input: ListInput }[] = [
  { key: 'check', input: { kind: 'check' } },
  { key: 'chooseOne', input: { kind: 'choose', pickMany: false } },
  { key: 'chooseSeveral', input: { kind: 'choose', pickMany: true } },
  { key: 'number', input: { kind: 'number' } },
  { key: 'text', input: { kind: 'text', multiline: false } },
  { key: 'longText', input: { kind: 'text', multiline: true } },
  { key: 'date', input: { kind: 'date' } },
  { key: 'time', input: { kind: 'time' } },
  { key: 'student', input: { kind: 'student', pickMany: false } },
  { key: 'severalStudents', input: { kind: 'student', pickMany: true } },
]

// Which menu entry a saved column is, so the chooser opens on what the column actually is.
function offeredFor(input: ListInput): keyof typeof words.kind {
  switch (input.kind) {
    case 'choose':
      return input.pickMany ? 'chooseSeveral' : 'chooseOne'
    case 'student':
      return input.pickMany ? 'severalStudents' : 'student'
    case 'text':
      return input.multiline ? 'longText' : 'text'
    case 'check':
      return 'check'
    case 'number':
      return 'number'
    case 'date':
      return 'date'
    case 'time':
      return 'time'
    default: {
      const never: never = input
      throw new Error(`Unhandled kind ${String(never)}`)
    }
  }
}

// The form, its rules and its save, for whichever frame is drawing it.
//
// A hook returning the fields rather than a component, because the two frames put the title
// and the save button in places only they know -- a sheet has a SheetHeader and a
// SheetFooter, an inline panel has its own bar and its own foot -- and the alternative was
// each frame declaring the same eight pieces of state.
function useListEditor({ sectionId, list, onClose, onMade }: Props) {
  const gb = useGradebook()
  const commit = useCommit()
  // Half-filled work, and both frames are mounted only while open. In the hook rather than
  // in either frame, so a second door cannot open the form unheld -- the sheet in Setup
  // once did, and its Save wrote back a column another computer had changed underneath it.
  // See useHoldWhileBusy.
  useHoldWhileBusy(true)
  // The column being edited, which is the one given or the one just made. A new column is
  // saved and the frame closes, so madeId matters only for the moment between the two.
  const [madeId, setMadeId] = useState<ListId | undefined>(undefined)
  const editing = list ?? (madeId === undefined ? undefined : gb.lists[madeId])

  const [name, setName] = useState(list?.name ?? '')
  const [chosen, setChosen] = useState<keyof typeof words.kind>(
    list === undefined ? 'check' : offeredFor(list.input),
  )
  // The choices of a column that does not exist yet. Emptied once it does, because from
  // then on the rows themselves are the answer and this would be a second copy of them.
  const [drafts, setDrafts] = useState<DraftChoice[]>([])
  // How the column looks and what it is for. Held here so it can be set while the column is
  // being made; a saved column writes each change through as well, so the two never drift.
  const [look, setLook] = useState({
    color: list?.color ?? '',
    symbol: list?.symbol ?? '',
    note: list?.note ?? '',
  })

  // Where the column is filed. Held here so it can be set while the column is being made,
  // and written through at once on a column that exists -- the shape `look` has, and for
  // the same reason: the two must never drift.
  const categories = selectListCategories(gb, sectionId)
  const [categoryId, setCategoryId] = useState<ListCategoryId | undefined>(list?.categoryId)
  const fileUnder = (id: ListCategoryId | undefined) => {
    setCategoryId(id)
    if (editing === undefined) return
    const target = editing
    commit((d, at) => {
      actions.setListCategory(d, target.id, id, at)
    })
  }

  // What a number is of. On the input rather than beside it, because that is where the
  // schema keeps it -- so it is saved by the same Save that writes the kind, and changing it
  // clears nothing: setListInput only clears when the kind itself changes.
  const [unit, setUnit] = useState(list?.input.kind === 'number' ? (list.input.unit ?? '') : '')

  const answers = editing === undefined ? 0 : selectListAnswerCount(gb, editing.id)
  const chosenInput = offered.find((o) => o.key === chosen)?.input ?? { kind: 'check' }
  const input: ListInput =
    chosenInput.kind === 'number' && unit.trim() !== ''
      ? { kind: 'number', unit: unit.trim() }
      : chosenInput
  // Only a change of kind clears the answers; turning a flag on or off keeps them, which is
  // the whole payoff for those being flags.
  const clears = editing !== undefined && input.kind !== editing.input.kind && answers > 0

  const save = () => {
    if (name.trim() === '') return
    if (editing === undefined) {
      // The column and its choices in one commit, so one undo takes the whole thing back
      // rather than leaving a column with no choices in it.
      commit((d, at) => {
        const id = actions.addList(d, sectionId, name, input, at)
        if (id === undefined) return
        actions.updateList(d, id, look, at)
        // In the same commit as the column itself, so one undo takes back the column and
        // where it was filed together.
        if (categoryId !== undefined) actions.setListCategory(d, id, categoryId, at)
        for (const draft of drafts)
          actions.addListOption(d, id, draft.label, at, {
            ...(draft.color === '' ? {} : { color: draft.color }),
          })
        setMadeId(id)
        setDrafts([])
        onMade?.(id)
      })
      onClose()
      return
    }
    const target = editing
    commit((d, at) => {
      if (!actions.renameList(d, target.id, name, at) && name.trim() !== target.name)
        toast.error(words.taken(name))
      actions.setListInput(d, target.id, input, at)
    })
    onClose()
  }

  const fields = (
    <>
      {/* Column labels over the row rather than a Field around each control, which is how
          the subjects panel does it and the only way the three line up: a Field stacks its
          label on its control, and these three controls are three different heights, so
          per-control labels sat at three different baselines whichever way the row was
          aligned. The controls keep their own aria-labels, so nothing is lost by the
          heading being a column head rather than a `for`. */}
      <div className="flex flex-col gap-1">
        <div className={`text-muted-foreground grid gap-2 text-xs ${lookCols}`}>
          <span>{common.symbol}</span>
          <span>{common.name}</span>
          <span>{common.colorLabel}</span>
        </div>
        <div className={`grid items-center gap-2 ${lookCols}`}>
          <EmojiPicker
            value={look.symbol}
            aria-label={words.panel.symbolFor(name)}
            onChange={(symbol) => {
              const next = symbol ?? ''
              setLook({ ...look, symbol: next })
              if (editing !== undefined)
                commit((d, at) => {
                  actions.updateList(d, editing.id, { symbol: next }, at)
                })
            }}
          />
          <Input
            id="list-name"
            size="sm"
            value={name}
            aria-label={common.name}
            onChange={(e) => {
              setName(e.target.value)
            }}
          />
          <ColorPicker
            value={look.color}
            label={words.panel.colorForList(name)}
            onChange={(color) => {
              setLook({ ...look, color })
              if (editing !== undefined)
                commit((d, at) => {
                  actions.updateList(d, editing.id, { color }, at)
                })
            }}
          />
        </div>
      </div>

      <Field label={words.panel.takes} htmlFor="list-kind">
        <Select
          value={chosen}
          onValueChange={(value) => {
            setChosen(value as keyof typeof words.kind)
          }}
        >
          <SelectTrigger id="list-kind" size="sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {offered.map((one) => (
              <SelectItem key={one.key} value={one.key}>
                {words.kind[one.key]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      {/* Where the column is filed. A picker that can also add, rather than a plain Select,
          because a teacher filing a column under "Permission slips" while they are looking
          at it should not have to go to Setup to invent the words first -- the trip
          findOrCreateList exists to save. Clearable, because filed under nothing is a real
          place. */}
      <Field label={setup.lists.category}>
        <NamePicker
          options={categories.map(({ category }) => ({ id: category.id, name: category.name }))}
          value={categoryId}
          placeholder={setup.lists.pickCategory}
          label={setup.lists.categoryForList(name === '' ? words.panel.newList : name)}
          clearable
          onPick={(id) => {
            fileUnder(id as ListCategoryId | undefined)
          }}
          onAdd={(typed) => {
            let made: ListCategoryId | undefined
            commit((d, at) => {
              made = actions.findOrCreateListCategory(d, sectionId, typed, at)
            })
            if (made !== undefined) fileUnder(made)
          }}
        />
      </Field>

      {/* Said before it happens rather than discovered afterwards, because nothing here is
          converted: "Group 2" is not the number 2. The whole change is one commit, so one
          undo puts the answers back. */}
      {clears && (
        <p className="text-muted-foreground text-sm">{words.panel.changingKindClears(answers)}</p>
      )}

      {/* A set of choices is typed in the same pass as the name: a column that exists keeps
          them as rows and every edit is an action, and one still being made keeps them here
          until Save writes them. One markup either way -- see ChoiceRows. */}
      {input.kind === 'choose' &&
        (editing === undefined ? (
          <DraftChoices drafts={drafts} onChange={setDrafts} />
        ) : (
          <SavedChoices list={editing} />
        ))}

      {/* What the number is of, which the schema has always had room for and nothing could
          set: the field was missing, so "3 points" was unreachable and both the schema field
          and this copy were dead weight. Only offered for a number, because only a number
          has one. */}
      {input.kind === 'number' && (
        <Field label={words.panel.unit} htmlFor="list-unit">
          <Input
            id="list-unit"
            size="sm"
            value={unit}
            placeholder={words.panel.unitExample}
            onChange={(e) => {
              setUnit(e.target.value)
            }}
          />
        </Field>
      )}

      <Field label={words.panel.note} htmlFor="list-note">
        <Input
          id="list-note"
          size="sm"
          value={look.note}
          onChange={(e) => {
            setLook({ ...look, note: e.target.value })
          }}
          onBlur={(e) => {
            if (editing !== undefined)
              commit((d, at) => {
                actions.updateList(d, editing.id, { note: e.target.value }, at)
              })
          }}
        />
      </Field>

      {editing !== undefined && (
        <Field label={words.panel.duplicate}>
          {/* Stacked rather than side by side: at either frame's width two sentences in a
              row either wrap raggedly or squeeze each other, and each is a whole decision
              about what the copy carries. */}
          <div className="flex flex-col items-start gap-1.5">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                commit((d, at) => {
                  actions.duplicateList(d, editing.id, { withAnswers: false }, at)
                })
              }}
            >
              {words.panel.duplicateEmpty}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                commit((d, at) => {
                  actions.duplicateList(d, editing.id, { withAnswers: true }, at)
                })
              }}
            >
              {words.panel.duplicateWithAnswers}
            </Button>
          </div>
        </Field>
      )}
    </>
  )

  return {
    title: editing === undefined ? words.panel.newList : words.panel.editList,
    fields,
    save,
    canSave: name.trim() !== '',
    // What the save button says. Add for a column being made and Save for one being
    // changed, which is what the standards editor says in the same two cases.
    saveWord: editing === undefined ? common.add : common.save,
  }
}

// The tab's door: an inline panel down the right, like the assignment and block panels.
export function ListPanel(props: Props) {
  const { title, fields, save, canSave, saveWord } = useListEditor(props)

  return (
    <div className="bg-card flex w-96 flex-none flex-col border-l" {...anchor('lists-panel')}>
      <div className="flex h-12 flex-none items-center justify-between border-b pr-2 pl-4">
        <h2 className="text-sm font-semibold">{title}</h2>
        <Button variant="ghost" size="icon-sm" onClick={props.onClose} aria-label={common.close}>
          <X className="size-4" aria-hidden />
        </Button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">{fields}</div>

      <div className="flex flex-none items-center justify-end gap-2 border-t p-3">
        <Button size="sm" onClick={save} disabled={!canSave}>
          {saveWord}
        </Button>
      </div>
    </div>
  )
}

// Setup's door: a side sheet, which is what every row editor in Setup is. The sheet draws
// the title, the close and the backdrop, so nothing here repeats them -- the redundant Done
// beside a sheet's own close is a thing the visual inventory already called out once.
export function ListSheet(props: Props) {
  const { title, fields, save, canSave, saveWord } = useListEditor(props)

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) props.onClose()
      }}
    >
      <SheetContent className="flex w-100 flex-col gap-0 sm:max-w-100" {...anchor('lists-panel')}>
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
        </SheetHeader>
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4">{fields}</div>
        <SheetFooter className="flex-row items-center justify-end border-t">
          <Button onClick={save} disabled={!canSave}>
            {saveWord}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
