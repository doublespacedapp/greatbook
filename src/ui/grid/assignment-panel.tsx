import { useMemo, useState } from 'react'
import { toast } from 'sonner'

import { assignments, common, copies, grid, setup } from '@/copy'
import {
  assignmentPartsFor,
  classesOf,
  scoredAcrossCopies,
  scoresLostBy,
  scoresOn,
  unavailableSaid,
} from '@/domain/copies'
import { categoryCounts, conversionLoss, unweightedShare } from '@/domain/compute'
import { type CalendarDate, todayLocal } from '@/domain/dates'
import { termOn } from '@/domain/query'
import type { NewAssignment } from '@/store/actions'
import type {
  AssignmentId,
  CategoryId,
  ScaleId,
  SectionId,
  StandardId,
  SubjectId,
} from '@/domain/ids'
import type { Assignment, ScoreType, Section } from '@/domain/schema'
import { depthOf } from '@/domain/standards-tree'
import { standardShort } from '@/domain/standard-text'
import {
  actions,
  selectCategories,
  selectScales,
  selectSections,
  selectStandards,
  selectSubjectsForSection,
  selectTerms,
} from '@/store'

import { useCommit, useGradebook } from '../app-context'
import { scoringLabel } from '../lib/score-format'
import { type ClassOption, ClassPicker } from '../components/class-picker'
import { type Erasure, ConfirmErase } from '../components/confirm-erase'
import { DateField } from '../components/date-field'
import { DuplicateField } from '../components/duplicate-field'
import { Field } from '../components/field'
import { Button } from '../components/ui/button'
import { Checkbox } from '../components/ui/checkbox'
import { Input } from '../components/ui/input'
import { NamePicker } from '../components/name-picker'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs'
import { useHoldWhileBusy } from '../hooks/use-hold-while-busy'
import { useUndoToast } from '../hooks/use-undo-toast'
import { StandardPicker } from './standard-picker'
import { X } from 'lucide-react'

// What a new assignment starts out holding, where whoever opened the panel already knows.
//
// Plan opens it from a lesson, and a lesson knows three things the teacher would otherwise
// type: which subject the block is, that the work was set today, and when the block next
// meets. The last of those is the one worth having -- "due next class" is a date a teacher
// works out by counting on a calendar, and the app already knows it.
//
// Only offered for a new one. Editing starts from what the assignment says, which is the
// whole point of editing it.
export type AssignmentStart = {
  subjectId?: SubjectId | undefined
  assignedDate?: CalendarDate | undefined
  dueDate?: CalendarDate | undefined
}

type Props = {
  section: Section
  // Editing an existing assignment, or creating when undefined.
  assignment: Assignment | undefined
  onClose: () => void
  startWith?: AssignmentStart | undefined
  // The work that was just made, so a caller that opened this from somewhere can record
  // where it came from. Called once, with every class the work landed in.
  onMade?: ((ids: readonly AssignmentId[]) => void) | undefined
}

type ScoringKind = ScoreType['kind']

// A side panel, not a dialog, so the grid stays in view while an assignment is set up.
export function AssignmentPanel({ section, assignment, onClose, startWith, onMade }: Props) {
  const gb = useGradebook()
  const commit = useCommit()
  // For as long as this is on screen. It is mounted only while open, and everything in
  // it was taken from the gradebook as it was when it opened. On the panel rather than on
  // whichever screen opened it, so a second door cannot open it unheld.
  useHoldWhileBusy(true)
  const undoToast = useUndoToast()
  const subjects = selectSubjectsForSection(gb, section.id)
  const terms = selectTerms(gb, section.id)
  const categories = selectCategories(gb, section.id)
  const masteryScales = selectScales(gb, section.id).filter((s) => s.kind === 'mastery')
  const today = todayLocal()

  const [title, setTitle] = useState(assignment?.title ?? '')
  const [dueDate, setDueDate] = useState<CalendarDate | undefined>(
    assignment?.dueDate ?? startWith?.dueDate ?? today,
  )
  const [categoryId, setCategoryId] = useState<CategoryId | undefined>(
    assignment?.categoryId ?? categories[0]?.id,
  )
  const [subjectId, setSubjectId] = useState<SubjectId | undefined>(
    assignment?.subjectId ?? startWith?.subjectId ?? subjects[0]?.id,
  )
  const [standardIds, setStandardIds] = useState<StandardId[]>(assignment?.standardIds ?? [])
  const [scoring, setScoring] = useState<ScoringKind>(assignment?.scoreType.kind ?? 'points')
  const [total, setTotal] = useState(
    assignment?.scoreType.kind === 'points' ? String(assignment.scoreType.total) : '10',
  )
  const [scaleId, setScaleId] = useState<ScaleId | undefined>(
    assignment?.scoreType.kind === 'masteryLevel'
      ? assignment.scoreType.scaleId
      : (section.gradingPolicy.masteryScaleId ?? masteryScales[0]?.id),
  )
  const [counts, setCounts] = useState(assignment?.countsTowardGrade ?? true)
  const [extraCredit, setExtraCredit] = useState(assignment?.extraCredit ?? false)
  const [classIds, setClassIds] = useState<SectionId[]>(
    assignment === undefined ? [section.id] : classesOf(gb, assignment),
  )
  const [pending, setPending] = useState<Erasure | undefined>(undefined)
  // The categories added from this panel since it opened.
  //
  // Kept because of the other classes. A class with no category by the chosen name is
  // normally told so and left out, but one typed here a moment ago is a name no other
  // class could have yet -- so those classes are given it on save instead. See categoryFor
  // in src/domain/copies.ts.
  const [added, setAddedCategories] = useState<CategoryId[]>([])
  const newCategory = categoryId !== undefined && added.includes(categoryId)
  const category = categories.find((c) => c.id === categoryId)
  const policy = section.gradingPolicy
  const categoryNote =
    category === undefined
      ? undefined
      : !categoryCounts(category)
        ? setup.categories.notCounted(category.name)
        : !policy.standardsMode &&
            policy.mode.kind === 'weightedCategories' &&
            category.weight === undefined &&
            categories.some((c) => c.weight !== undefined && categoryCounts(c))
          ? setup.categories.noWeightYet(
              category.name,
              Math.round(unweightedShare(categories) * 10) / 10,
            )
          : undefined

  const standards = useMemo(
    () => selectStandards(gb, section.id).filter((s) => s.subjectId === subjectId),
    [gb.standards, subjectId],
  )

  const scoreType = (): ScoreType | undefined => {
    switch (scoring) {
      case 'points': {
        const n = Number(total)
        return Number.isFinite(n) && n > 0 ? { kind: 'points', total: n } : undefined
      }
      case 'percent':
        return { kind: 'percent' }
      case 'masteryLevel':
        return scaleId === undefined ? undefined : { kind: 'masteryLevel', scaleId }
      case 'completeIncomplete':
        return { kind: 'completeIncomplete' }
      default: {
        const never: never = scoring
        throw new Error(`Unhandled scoring ${String(never)}`)
      }
    }
  }

  // Which grading period the due date falls in, as a word rather than a choice. A field
  // still being typed into holds no date, and a dash is the honest answer to which period
  // no date falls in.
  const periodName =
    dueDate === undefined ? '–' : (termOn(terms, dueDate)?.name ?? grid.assignment.noGradingPeriod)

  const type = scoreType()
  const valid =
    title.trim() !== '' &&
    dueDate !== undefined &&
    categoryId !== undefined &&
    subjectId !== undefined &&
    type !== undefined

  // Every class, with the reason the ones that cannot hold this assignment cannot. Read
  // off the form rather than off the saved assignment, so ticking a class is answered
  // against the category and subject in front of the teacher rather than yesterday's.
  const classOptions: ClassOption[] = useMemo(() => {
    const wanted = {
      subject: subjectId === undefined ? '' : (gb.subjects[subjectId]?.name ?? ''),
      category: categoryId === undefined ? '' : (gb.categories[categoryId]?.name ?? ''),
      scale:
        scoring === 'masteryLevel' && scaleId !== undefined ? gb.scales[scaleId]?.name : undefined,
      standardIds,
      newCategory,
    }
    return selectSections(gb).map((s) => {
      if (s.id === section.id) return { section: s }
      const parts = assignmentPartsFor(gb, s.id, wanted)
      return parts.ok ? { section: s } : { section: s, unavailable: unavailableSaid(parts.because) }
    })
  }, [gb, section.id, subjectId, categoryId, scoring, scaleId, standardIds, newCategory])

  // Undefined while the form is not yet worth saving. valid narrows the three fields this
  // needs, so there is nothing left to check here.
  const draftNow = (): NewAssignment | undefined =>
    !valid
      ? undefined
      : {
          sectionId: section.id,
          subjectId,
          title: title.trim(),
          dueDate,
          scoreType: type,
          categoryId,
          standardIds,
          countsTowardGrade: counts,
          extraCredit,
          // Kept only where the caller supplied one. The panel has no box for it: what a
          // teacher fills in is when work is due, and when it was set is a fact the screen
          // it was set from already knows.
          ...(assignment === undefined && startWith?.assignedDate !== undefined
            ? { assignedDate: startWith.assignedDate }
            : {}),
        }

  const write = (draft: NewAssignment) => {
    // Captured out of the commit rather than returned from it, because a commit hands back
    // nothing: the store wraps it in undo history and autosave, and neither has any use for
    // a value.
    let made: readonly AssignmentId[] = []
    commit((d, at) => {
      const options = { newCategory }
      if (assignment === undefined)
        made = actions.addAssignmentToClasses(d, draft, classIds, at, options)
      else actions.setAssignmentClasses(d, assignment.id, draft, classIds, at, options)
    })
    if (made.length > 0) onMade?.(made)
    if (assignment === undefined)
      toast(
        classIds.length > 1
          ? copies.added(draft.title, classIds.length)
          : grid.assignment.added(draft.title),
      )
    else if (classIds.length > 1) toast(copies.saved(classIds.length))
    onClose()
  }

  const save = () => {
    const draft = draftNow()
    if (draft === undefined) return

    // Each loss the save would cause, as its own question. A teacher can be doing two
    // things at once -- untick a class and change the scoring -- and the two are different
    // losses in different classes, so they are asked one after the other rather than run
    // together into a sentence about both.
    const asks: Omit<Erasure, 'act'>[] = []

    const losing = assignment === undefined ? [] : scoresLostBy(gb, assignment, classIds)
    const erasing = losing.filter((l) => l.records > 0)
    if (erasing.length > 0)
      asks.push({
        title: copies.removeTitle(
          title.trim(),
          erasing.map((l) => l.className),
        ),
        body: copies.removeBody(erasing.reduce((n, l) => n + l.records, 0)),
        confirm: copies.remove,
      })

    const loss =
      assignment === undefined ? 'none' : conversionLoss(assignment.scoreType, draft.scoreType)
    if (assignment !== undefined && loss !== 'none' && marked > 0) {
      // Done / not done has nowhere to put a figure, so those marks go rather than
      // convert, and saying both would be the dialog contradicting itself.
      const cleared = draft.scoreType.kind === 'completeIncomplete'
      asks.push({
        title: grid.assignment.rescoreTitle(title.trim()),
        body: cleared
          ? grid.assignment.rescoreCleared(marked)
          : [
              grid.assignment.rescoreBody(
                marked,
                scoringLabel(assignment.scoreType, gb.scales),
                scoringLabel(draft.scoreType, gb.scales),
              ),
              loss === 'coarse' ? grid.assignment.rescoreCoarse : undefined,
            ]
              .filter((line) => line !== undefined)
              .join(' '),
        confirm: cleared ? common.delete : grid.assignment.rescoreConfirm,
      })
    }

    // Chained back to front, so each answer raises the next question and the last one
    // writes. An unanswered question simply never sets the one behind it.
    const run = asks.reduceRight<() => void>(
      (next, ask) => () => {
        setPending({ ...ask, act: next })
      },
      () => {
        write(draft)
      },
    )
    run()
  }

  const scored = assignment === undefined ? 0 : scoresOn(gb, assignment.id)
  // Only the rows carrying a number, which are the only ones a change of scoring touches.
  const marked = assignment === undefined ? 0 : scoredAcrossCopies(gb, assignment)

  const erase = () => {
    if (assignment === undefined) return
    commit((d, at) => {
      actions.removeAssignment(d, assignment.id, at)
    })
    undoToast(
      scored === 0
        ? assignments.deleted(assignment.title)
        : assignments.deletedWithScores(assignment.title, scored),
    )
    onClose()
  }

  const remove = () => {
    if (assignment === undefined) return
    if (scored === 0) {
      erase()
      return
    }
    setPending({
      title: copies.deleteTitle(assignment.title),
      body: copies.deleteBody(section.name, scored),
      confirm: common.delete,
      act: erase,
    })
  }

  return (
    <aside
      className="bg-card flex w-85 flex-none flex-col border-l"
      aria-label={assignment === undefined ? grid.assignment.new : grid.assignment.edit}
    >
      <div className="flex h-12 flex-none items-center justify-between border-b pr-2 pl-4">
        <span className="text-sm font-semibold">
          {assignment === undefined ? grid.assignment.new : grid.assignment.edit}
        </span>
        <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label={common.close}>
          <X />
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto p-4">
        <Field label={grid.assignment.title} htmlFor="asg-title">
          <Input
            id="asg-title"
            value={title}
            placeholder={grid.assignment.titlePlaceholder}
            autoFocus
            onChange={(e) => {
              setTitle(e.target.value)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') save()
            }}
          />
        </Field>
        {/* Under the name, because "what is it and who gets it" is one thought. The cost
            is that the fields below it decide which classes can hold the work, so a class
            can become unavailable after the list has already been read. Worth it: the
            fields below all open with an answer already in them, so the list is settled
            by the time it is looked at, and for the periods this feature is for nothing
            is ever unavailable. */}
        <ClassPicker options={classOptions} chosen={classIds} onChange={setClassIds} />
        <div className="grid grid-cols-2 gap-3">
          <Field label={grid.assignment.dueDate} htmlFor="asg-due">
            <DateField id="asg-due" value={dueDate} onChange={setDueDate} />
          </Field>
          {/* Which period the work counts toward: shown, not chosen.

              It was a dropdown, and a teacher could set it to disagree with the due date.
              The date decides now, so there is nothing to choose -- but it is still worth
              saying out loud, because it is the one place a date that falls in no grading
              period at all can be noticed while it is being typed rather than found later
              as a grade that quietly left the work out. */}
          <Field label={common.gradingPeriod}>
            <p className="text-muted-foreground pt-2 text-sm">{periodName}</p>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {/* A picker that can also add, rather than a plain Select. Teachers file work under
              categories to find it again as well as to grade it, and the moment one is
              wanted is while the work is being set -- not on a trip to Setup first. The new
              one has no weight; Setup is where it is given one. Not clearable, because work
              has to be filed under something. */}
          <Field label={common.category}>
            <NamePicker
              options={categories.map((c) => ({ id: c.id, name: c.name }))}
              value={categoryId}
              placeholder={common.picker.chooseCategory}
              label={common.category}
              onPick={(id) => {
                if (id !== undefined) setCategoryId(id as CategoryId)
              }}
              onAdd={(typed) => {
                let made: CategoryId | undefined
                commit((d, at) => {
                  made = actions.findOrCreateCategory(d, section.id, typed, at)
                })
                if (made === undefined) return
                // Remembered only where it is new to this class, so a name that turned out
                // to be one the class already had is treated like any other pick.
                if (!categories.some((c) => c.id === made)) setAddedCategories([...added, made])
                setCategoryId(made)
              }}
            />
            {/* What filing it here does to the grade, where that is not what a teacher would
                assume: the category is set aside, or it counts and nobody has said how
                much. Said here so a score that moves nothing is explained before it is
                entered rather than wondered about afterwards. */}
            {categoryNote !== undefined && (
              <p className="text-muted-foreground text-xs">{categoryNote}</p>
            )}
          </Field>
          {subjects.length > 1 && (
            <Field label={common.subject}>
              <Select
                value={subjectId ?? ''}
                onValueChange={(v) => {
                  setSubjectId(v as SubjectId)
                  setStandardIds([])
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder={common.choose} />
                </SelectTrigger>
                <SelectContent>
                  {subjects.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.symbol !== undefined ? `${s.symbol} ` : ''}
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
        </div>

        <Field label={common.standards}>
          <div className="flex flex-wrap items-center gap-1.5">
            {standardIds.map((id) => {
              const s = gb.standards[id]
              if (s === undefined) return null
              return (
                <span
                  key={id}
                  className="bg-background flex h-6 items-center gap-1 rounded-lg border pr-1 pl-2 text-xs"
                >
                  {(s.symbol ?? gb.subjects[s.subjectId]?.symbol) !== undefined && (
                    <span>{s.symbol ?? gb.subjects[s.subjectId]?.symbol}</span>
                  )}
                  {standardShort(s)}
                  <button
                    type="button"
                    aria-label={common.removeThing(standardShort(s))}
                    className="text-muted-foreground hover:bg-muted hover:text-foreground rounded-lg p-0.5"
                    onClick={() => {
                      setStandardIds(standardIds.filter((x) => x !== id))
                    }}
                  >
                    <X className="size-3" />
                  </button>
                </span>
              )
            })}
            <StandardPicker
              options={standards
                .filter((s) => !standardIds.includes(s.id))
                .map((s) => ({
                  id: s.id,
                  code: s.code,
                  label: s.label,
                  indent: depthOf(gb.standards, s.id),
                }))}
              onPick={(id) => {
                setStandardIds([...standardIds, id])
              }}
              disabled={subjectId === undefined}
            />
          </div>
          {standards.length === 0 && subjectId !== undefined && (
            <span className="text-muted-foreground text-xs">{grid.assignment.noStandards}</span>
          )}
        </Field>

        <Field label={grid.assignment.scoring}>
          <Tabs
            value={scoring}
            onValueChange={(v) => {
              setScoring(v as ScoringKind)
            }}
          >
            <TabsList className="w-full">
              <TabsTrigger value="points">{grid.assignment.points}</TabsTrigger>
              <TabsTrigger value="percent">{grid.assignment.percent}</TabsTrigger>
              <TabsTrigger value="masteryLevel">{grid.assignment.levels}</TabsTrigger>
              <TabsTrigger value="completeIncomplete">
                {grid.assignment.completeIncomplete}
              </TabsTrigger>
            </TabsList>
          </Tabs>
          {scoring === 'points' && (
            <div className="mt-2 flex items-center gap-2">
              <Input
                value={total}
                inputMode="decimal"
                aria-label={grid.assignment.pointsPossibleLabel}
                className="w-24"
                onChange={(e) => {
                  setTotal(e.target.value)
                }}
              />
              <span className="text-muted-foreground text-sm">
                {grid.assignment.pointsPossible}
              </span>
            </div>
          )}
          {/* Changing the total does not touch a single mark, so there is nothing to agree
              to and no dialog. It does move every grade on the work, which a teacher
              correcting a typo would expect and a teacher rescaling the paper would not, so
              it is said here while the number is being typed rather than afterwards. */}
          {scoring === 'points' &&
            assignment?.scoreType.kind === 'points' &&
            marked > 0 &&
            Number(total) !== assignment.scoreType.total && (
              <span className="text-muted-foreground mt-2 block text-xs">
                {grid.assignment.totalChanged(marked)}
              </span>
            )}
          {scoring === 'masteryLevel' && (
            <div className="mt-2">
              <Select
                value={scaleId ?? ''}
                onValueChange={(v) => {
                  setScaleId(v as ScaleId)
                }}
              >
                <SelectTrigger aria-label={grid.assignment.scale}>
                  <SelectValue placeholder={grid.assignment.chooseScale} />
                </SelectTrigger>
                <SelectContent>
                  {masteryScales.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {grid.assignment.scaleOption(
                        s.name,
                        s.levels.map((l) => l.label ?? ''),
                      )}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </Field>

        <div className="flex flex-col gap-2 border-t pt-3">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={counts}
              onCheckedChange={(v) => {
                setCounts(v === true)
              }}
            />
            {grid.assignment.countsTowardGrade}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={extraCredit}
              onCheckedChange={(v) => {
                setExtraCredit(v === true)
              }}
            />
            {grid.assignment.extraCredit}
          </label>
        </div>

        {/* A second assignment from this one as it was saved, in this class. The panel
            stays on the one it opened on. */}
        {assignment !== undefined && (
          <DuplicateField
            label={grid.assignment.duplicate}
            empty={grid.assignment.duplicateEmpty}
            full={grid.assignment.duplicateWithScores}
            onDuplicate={(withScores) => {
              let made: string | undefined
              commit((d, at) => {
                const id = actions.duplicateAssignment(d, assignment.id, { withScores }, at)
                made = id === undefined ? undefined : d.assignments[id]?.title
              })
              if (made !== undefined) toast(grid.assignment.added(made))
            }}
          />
        )}
      </div>
      {/* Both the save that empties another class and the delete that empties this one
          come through here: the same loss, asked the same way. */}
      <ConfirmErase
        pending={pending}
        onCancel={() => {
          setPending(undefined)
        }}
      />
      <div className="flex flex-none items-center gap-2 border-t p-3">
        <Button onClick={save} disabled={!valid}>
          {assignment === undefined ? assignments.add : common.save}
        </Button>
        <Button variant="outline" onClick={onClose}>
          {common.cancel}
        </Button>
        {assignment !== undefined && (
          <>
            <div className="flex-1" />
            <Button variant="ghost" className="text-destructive" onClick={remove}>
              {common.delete}
            </Button>
          </>
        )}
      </div>
    </aside>
  )
}
