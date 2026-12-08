import { useMemo, useState } from 'react'
import { toast } from 'sonner'

import { commaList, common, setup } from '@/copy'
import {
  type ClassroomExport,
  type ClassroomImportOptions,
  type WorkChoice,
  applyClassroomImport,
  courseLastImported,
  fromClassroomCsv,
  planChangeCount,
  planClassroomImport,
} from '@/domain/classroom'
import { todayLocal } from '@/domain/dates'
import type { CategoryId, SectionId, StudentId, SubjectId } from '@/domain/ids'
import { firstLast } from '@/domain/names'
import { actions, selectCategories, selectSubjectsForSection } from '@/store'

import { useCommit, useGradebook } from '../app-context'
import { Button } from '../components/ui/button'
import { Checkbox } from '../components/ui/checkbox'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog'
import { Input } from '../components/ui/input'
import { Label } from '../components/ui/label'
import { NamePicker } from '../components/name-picker'
import { RadioGroup, RadioGroupItem } from '../components/ui/radio-group'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select'
import { useHoldWhileBusy } from '../hooks/use-hold-while-busy'
import { pickFile, readTextFile } from '../lib/files'

// The menu's way of saying "nobody": a value rather than an empty string, which a Select
// cannot hold.
const AS_NEW = 'new'

type Props = {
  sectionId: SectionId
  onClose: () => void
}

// Bringing a class in from the grades download Google Classroom gives a teacher.
//
// Built the same way the standards import is built, because it is the same job: read a
// file, show what would change, change nothing until the button is pressed. The plan is
// recomputed as the teacher changes their mind, and thrown away and worked out again
// against the live gradebook when Import is pressed, so what is applied can never be a
// stale answer to a question the gradebook has moved on from.
export function ClassroomImportDialog({ sectionId, onClose }: Props) {
  const gb = useGradebook()
  const commit = useCommit()
  // For as long as this is on screen. It is mounted only while open, and everything in
  // it was taken from the gradebook as it was when it opened. On the panel rather than on
  // whichever screen opened it, so a second door cannot open it unheld.
  useHoldWhileBusy(true)
  const subjects = selectSubjectsForSection(gb, sectionId)
  const categories = selectCategories(gb, sectionId)
  const today = todayLocal()

  const [doc, setDoc] = useState<ClassroomExport | undefined>()
  const [fileName, setFileName] = useState('')
  const [problem, setProblem] = useState<string | undefined>()
  const [subjectId, setSubjectId] = useState<SubjectId | undefined>(subjects[0]?.id)
  const [categoryId, setCategoryId] = useState<CategoryId | undefined>(categories[0]?.id)
  const [addNewStudents, setAddNewStudents] = useState(true)
  const [onConflict, setOnConflict] = useState<'keep' | 'replace'>('keep')
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  const [points, setPoints] = useState<Record<string, string>>({})
  const [course, setCourse] = useState('')
  // Who the teacher said each unmatched row in the file is, by the row's email address.
  const [pairings, setPairings] = useState<Record<string, StudentId>>({})

  const options: ClassroomImportOptions | undefined =
    subjectId === undefined || categoryId === undefined
      ? undefined
      : {
          sectionId,
          subjectId,
          categoryId,
          work: (doc?.work ?? [])
            .filter((w) => chosen.has(w.externalId))
            .map((w): WorkChoice => {
              const typed = Number(points[w.externalId])
              return {
                externalId: w.externalId,
                ...(Number.isFinite(typed) && typed > 0 ? { pointsPossible: typed } : {}),
              }
            }),
          addNewStudents,
          pairings,
          onConflict,
          fallbackDueDate: today,
          ...(course.trim() === '' ? {} : { course: course.trim() }),
        }

  const plan = useMemo(
    () =>
      doc === undefined || options === undefined
        ? undefined
        : planClassroomImport(gb, doc, options, gb.meta.updatedAt),
    [doc, gb, options],
  )

  const chooseFile = async () => {
    const file = await pickFile('.csv,.tsv,.txt,text/csv')
    if (file === undefined) return
    const text = await readTextFile(file)
    fromClassroomCsv(text).match(
      (d) => {
        setDoc(d)
        setFileName(file.name)
        setProblem(undefined)
        // Answers about one file's students say nothing about another's.
        setPairings({})
        // Everything the gradebook does not already have starts ticked, so the common
        // case is one press. An assignment already here is left alone unless the teacher
        // says otherwise, because they may well have graded it themselves since.
        const already = new Set(
          Object.values(gb.assignments)
            .filter((a) => a.sectionId === sectionId)
            .map((a) => a.title.trim().toLowerCase()),
        )
        setChosen(
          new Set(
            d.work
              .filter((w) => !already.has(w.title.trim().toLowerCase()))
              .map((w) => w.externalId),
          ),
        )
        setPoints(
          Object.fromEntries(
            d.work.map((w) => [
              w.externalId,
              w.pointsPossible === undefined ? '' : String(w.pointsPossible),
            ]),
          ),
        )
        setCourse(
          d.courseName ?? courseLastImported(gb, sectionId) ?? file.name.replace(/\.[^.]+$/, ''),
        )
      },
      (e) => {
        setDoc(undefined)
        setProblem(e.message)
      },
    )
  }

  const toggle = (externalId: string, on: boolean) => {
    const next = new Set(chosen)
    if (on) next.add(externalId)
    else next.delete(externalId)
    setChosen(next)
  }

  const run = () => {
    if (doc === undefined || options === undefined || plan === undefined) return
    const changes = planChangeCount(plan)
    commit((d, at) => {
      applyClassroomImport(d, planClassroomImport(d, doc, options, at))
    })
    toast(setup.classroomImport.done(changes))
    onClose()
  }

  const pair = (externalId: string, choice: string) => {
    setPairings(
      Object.fromEntries(
        Object.entries(pairings)
          .filter(([id]) => id !== externalId)
          .concat(choice === AS_NEW ? [] : [[externalId, choice as StudentId]]),
      ),
    )
  }

  // Every row in the file that has a question hanging over it: matched to nobody, or
  // matched only because the teacher said so.
  const pairRows =
    doc === undefined || plan === undefined
      ? []
      : doc.students.filter(
          (s) =>
            pairings[s.externalId] !== undefined ||
            plan.students.unmatched.some((u) => u.externalId === s.externalId),
        )

  const marksFor = (externalId: string) =>
    (doc?.cells ?? []).filter((c) => c.workExternalId === externalId).length

  const alreadyHere = new Set(
    Object.values(gb.assignments)
      .filter((a) => a.sectionId === sectionId)
      .map((a) => a.title.trim().toLowerCase()),
  )

  const changes = plan === undefined ? 0 : planChangeCount(plan)

  // What is about to happen, in one line.
  const summary =
    doc === undefined
      ? ''
      : chosen.size === 0
        ? setup.classroomImport.nothingChosen
        : plan === undefined
          ? ''
          : changes === 0
            ? setup.classroomImport.nothingToDo
            : setup.classroomImport.summary(
                plan.assignments.create.length,
                plan.scores.set.length,
                plan.students.create.length,
              )

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{setup.classroomImport.title}</DialogTitle>
          <DialogDescription>{setup.classroomImport.description}</DialogDescription>
        </DialogHeader>

        <DialogBody>
          <div className="flex items-center gap-3">
            <Button variant="outline" size="sm" onClick={() => void chooseFile()}>
              {setup.classroomImport.chooseFile}
            </Button>
            {fileName !== '' && <span className="text-muted-foreground text-sm">{fileName}</span>}
          </div>
          {problem !== undefined && <p className="text-destructive text-sm">{problem}</p>}

          {doc !== undefined && (
            <div className="flex flex-col gap-4 border-t pt-4">
              {/* No grading period to choose. Imported work carries its due date from the
                  file, and which period that falls in follows from it, so asking would be
                  asking the teacher to set something the answer is already known for. */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label>{common.subject}</Label>
                  <Select
                    value={subjectId ?? ''}
                    onValueChange={(v) => {
                      setSubjectId(v as SubjectId)
                    }}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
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
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>{common.category}</Label>
                  {/* The same picker an assignment has, and for the same reason: work coming
                      in from Classroom is often the first of its kind, and the category it
                      belongs under may not exist yet. */}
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
                        made = actions.findOrCreateCategory(d, sectionId, typed, at)
                      })
                      if (made !== undefined) setCategoryId(made)
                    }}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-baseline justify-between gap-3">
                  <Label>{setup.classroomImport.work}</Label>
                  <span className="flex gap-3 text-xs">
                    <button
                      type="button"
                      className="text-primary hover:underline"
                      onClick={() => {
                        setChosen(new Set(doc.work.map((w) => w.externalId)))
                      }}
                    >
                      {common.all}
                    </button>
                    <button
                      type="button"
                      className="text-primary hover:underline"
                      onClick={() => {
                        setChosen(new Set())
                      }}
                    >
                      {common.none}
                    </button>
                  </span>
                </div>
                <div className="bg-card divide-y rounded-lg border">
                  {doc.work.map((w) => (
                    <label
                      key={w.externalId}
                      className="flex items-center gap-2.5 px-2.5 py-2 text-sm"
                    >
                      <Checkbox
                        checked={chosen.has(w.externalId)}
                        onCheckedChange={(on) => {
                          toggle(w.externalId, on === true)
                        }}
                      />
                      <span className="min-w-0 flex-1 truncate">{w.title}</span>
                      {alreadyHere.has(w.title.trim().toLowerCase()) && (
                        <span className="text-muted-foreground text-xs">
                          {setup.classroomImport.alreadyHere}
                        </span>
                      )}
                      <span className="text-muted-foreground text-xs">
                        {setup.classroomImport.marks(marksFor(w.externalId))}
                      </span>
                      <span className="flex items-center gap-1 text-xs">
                        {setup.classroomImport.outOf}
                        <Input
                          size="sm"
                          className="w-16"
                          inputMode="numeric"
                          value={points[w.externalId] ?? ''}
                          aria-label={setup.classroomImport.outOf}
                          onChange={(e) => {
                            setPoints({ ...points, [w.externalId]: e.target.value })
                          }}
                        />
                      </span>
                    </label>
                  ))}
                </div>
                <span className="text-muted-foreground text-xs">
                  {setup.classroomImport.outOfHelp}
                </span>
              </div>

              {plan !== undefined && (
                <div className="flex flex-col gap-2 border-t pt-4 text-sm">
                  <label className="flex items-center gap-2">
                    <Checkbox
                      checked={addNewStudents}
                      onCheckedChange={(on) => {
                        setAddNewStudents(on === true)
                      }}
                    />
                    {setup.classroomImport.addNewStudents}
                  </label>
                  {addNewStudents && plan.students.create.length > 0 && (
                    <p className="text-muted-foreground pl-6 text-xs">
                      {commaList(plan.students.create.map((s) => firstLast(s)))}
                    </p>
                  )}
                  {/*
                    The rows are taken from the file rather than from the plan, so that
                    answering one does not make it disappear: a paired student leaves the
                    plan's unmatched list the moment they are paired, and a teacher who
                    picked the wrong child needs the row to still be there to fix it.
                  */}
                  {pairRows.length > 0 && (
                    <div className="flex flex-col gap-1.5 pt-1">
                      <Label>{setup.classroomImport.pairTitle}</Label>
                      <span className="text-muted-foreground text-xs">
                        {setup.classroomImport.pairHint}
                      </span>
                      <div className="bg-card divide-y rounded-lg border">
                        {pairRows.map((s) => {
                          const picked = pairings[s.externalId]
                          const alsoPicked = picked === undefined ? undefined : gb.students[picked]
                          return (
                            <div
                              key={s.externalId}
                              className="flex items-center gap-2.5 px-2.5 py-2 text-sm"
                            >
                              <span className="min-w-0 flex-1 truncate">{firstLast(s)}</span>
                              <Select
                                value={picked ?? AS_NEW}
                                onValueChange={(v) => {
                                  pair(s.externalId, v)
                                }}
                              >
                                <SelectTrigger className="w-56" aria-label={firstLast(s)}>
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value={AS_NEW}>
                                    {setup.classroomImport.pairAsNew}
                                  </SelectItem>
                                  {/* Everyone still spare, plus whoever this row already
                                      points at, who is no longer spare because of it. */}
                                  {[
                                    ...plan.students.inClassNotInFile,
                                    ...(alsoPicked === undefined ? [] : [alsoPicked]),
                                  ].map((c) => (
                                    <SelectItem key={c.id} value={c.id}>
                                      {firstLast(c)}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          )
                        })}
                      </div>
                      {plan.students.inClassNotInFile.length > 0 && (
                        <span className="text-muted-foreground text-xs">
                          {setup.classroomImport.pairLeftOver(
                            plan.students.inClassNotInFile.length,
                          )}
                        </span>
                      )}
                    </div>
                  )}

                  {plan.students.matchedByName.length > 0 && (
                    <p className="text-xs">
                      {setup.classroomImport.matchedByName(
                        plan.students.matchedByName.map((m) => firstLast(m.student)),
                      )}
                    </p>
                  )}
                  {/* Said once. The pairing list above says the same thing in the place
                      where something can be done about it. */}
                  {pairRows.length === 0 && plan.students.inClassNotInFile.length > 0 && (
                    <p className="text-muted-foreground text-xs">
                      {setup.classroomImport.notInFile(plan.students.inClassNotInFile.length)}
                    </p>
                  )}
                  {plan.assignments.absentFromFile.length > 0 && (
                    <p className="text-xs">
                      {setup.classroomImport.absentFromFile(
                        plan.assignments.absentFromFile.map((a) => a.title),
                      )}
                    </p>
                  )}

                  {plan.scores.conflicts > 0 && (
                    <div className="flex flex-col gap-1.5 pt-1">
                      <Label>{setup.classroomImport.conflicts(plan.scores.conflicts)}</Label>
                      <RadioGroup
                        value={onConflict}
                        onValueChange={(v) => {
                          setOnConflict(v as 'keep' | 'replace')
                        }}
                        className="gap-1"
                      >
                        <label className="flex items-center gap-2 text-sm">
                          <RadioGroupItem value="keep" /> {setup.classroomImport.keepMine}
                        </label>
                        <label className="flex items-center gap-2 text-sm">
                          <RadioGroupItem value="replace" /> {setup.classroomImport.useTheirs}
                        </label>
                      </RadioGroup>
                    </div>
                  )}

                  {plan.scores.skipped.length > 0 && (
                    <p className="text-muted-foreground text-xs">
                      {setup.classroomImport.skipped(plan.scores.skipped.length)}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </DialogBody>

        <DialogFooter className="sm:items-center sm:justify-between">
          {/*
            Beside the button rather than at the end of the list above it. What is about
            to happen is the last thing a teacher should read before pressing Import, and
            in a long file the list scrolls, which would leave the summary somewhere the
            teacher has to go looking for it.
          */}
          <span className="text-muted-foreground text-sm">{summary}</span>
          <span className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button variant="outline" onClick={onClose}>
              {common.cancel}
            </Button>
            <Button disabled={changes === 0} onClick={run}>
              {common.importAction}
            </Button>
          </span>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
