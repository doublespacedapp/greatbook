import { useMemo, useState } from 'react'

import { common, firstRun, setup } from '@/copy'
import {
  type ClassroomExport,
  applyClassroomImport,
  fromClassroomCsv,
  planClassroomImport,
} from '@/domain/classroom'
import { type RosterName, parseRoster } from '@/domain/compute'
import { calendarDate, todayLocal } from '@/domain/dates'
import { defaultTermDates, schoolYearStartFor } from '@/domain/defaults'
import {
  type GradeLevel,
  type LatePenalty,
  type TeachingShape,
  type Term,
  allGradeLevels,
  gradeLevelLabel,
  parseGradeLevel,
} from '@/domain/schema'
import type { Gradebook, TabBar } from '@/domain/schema'
import { applyTabOrder, defaultTabBar, tabBarFor, withTabShown } from '@/domain/tabs'
import { ALL_PARTS, type ClassBundle, applyDrafts, deserializeClass } from '@/domain/transfer'
import { actions } from '@/store'

import { useEarlierCopies, useStores } from '../app-context'
import { Lockup } from '../components/brand'
import { Block } from '../components/frames'
import { Button } from '../components/ui/button'
import { Checkbox } from '../components/ui/checkbox'
import { Input } from '../components/ui/input'
import { Label } from '../components/ui/label'
import { RadioGroup, RadioGroupItem } from '../components/ui/radio-group'
import { Switch } from '../components/ui/switch'
import { TabList } from '../setup/tab-list'
import { LatePenaltyField } from '../components/late-penalty-field'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select'
import { Textarea } from '../components/ui/textarea'
import { pickFile, readTextFile } from '../lib/files'
import { useChooseCopiesFolder } from '../shell/use-backup'
import { elementarySubjects, nextSubjectColor } from '../lib/palette'
import {
  Footer,
  PeriodList,
  ShapeOption,
  type SubjectDraft,
  SubjectList,
  type TermDraft,
} from './first-run-parts'

const gradeLevels: readonly GradeLevel[] = allGradeLevels

// The bar a class starts the wizard with: the one a new class gets, with Benchmarks
// switched on.
//
// On here and off everywhere else, which is the one place the wizard disagrees with
// defaultTabBar. Most elementary classes give a screener two or three times a year, and
// a teacher who does not is one switch away from saying so, on the list right in front
// of them.
const startingBar: TabBar = withTabShown(defaultTabBar(), 'benchmarks', true)

// Three short steps: how you teach, the class, grading periods. Nothing is written
// until the last step, so backing out costs nothing.
const NAME_PARTS = ['firstName', 'middleName', 'lastName'] as const

// Adding a class to a gradebook that already exists.
export function AddClass() {
  return <FirstRun mode="addClass" />
}

// Where backups go, asked once, here, while the teacher is already answering questions
// about how they work. Asked here because after this they should never be asked again:
// the app writes a backup there by itself from then on, and the only way it can do that
// without a dialog is to have been told once by a click.
//
// Nothing is said where the platform has no dialog to offer, since there would be
// nothing a teacher could do about it, and Setup says it properly.
function BackupOffer() {
  const place = useEarlierCopies((s) => s.place)
  const canChooseFolder = useEarlierCopies((s) => s.canChooseFolder)
  const chooseFolder = useChooseCopiesFolder()
  const [busy, setBusy] = useState(false)
  if (!canChooseFolder || place.kind === 'deciding') return null

  return (
    <div className="mt-6 border-t pt-4">
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-semibold">{firstRun.backups.heading}</span>
      </div>
      <p className="text-muted-foreground mt-1 text-xs">{firstRun.backups.body}</p>
      <div className="mt-2 flex items-center gap-3">
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => {
            setBusy(true)
            void chooseFolder().finally(() => {
              setBusy(false)
            })
          }}
        >
          {place.kind === 'inFolder' ? firstRun.backups.change : firstRun.backups.choose}
        </Button>
        {place.kind === 'inFolder' && (
          <span className="text-muted-foreground text-xs">
            {firstRun.backups.goTo(place.shownAs)}
          </span>
        )}
      </div>
    </div>
  )
}

type Props = {
  // 'first' sets up the gradebook itself; 'addClass' adds another class to one that
  // already exists.
  mode?: 'first' | 'addClass'
  // Where the first step's Back button goes, when there is a screen behind this one.
  //
  // Given on first run, where the way in asks whether this is a new gradebook or one the
  // teacher already has. Absent when adding a class, which opens on step two and has a
  // Back of its own from there.
  onBack?: () => void
}

export function FirstRun({ mode = 'first', onBack }: Props) {
  const { gradebook: store, prefs } = useStores()
  const existing = store.getState().gradebook
  const startYear = schoolYearStartFor(todayLocal())
  const adding = mode === 'addClass'

  const [step, setStep] = useState<1 | 2 | 3>(adding ? 2 : 1)
  const [shape, setShape] = useState<TeachingShape>(
    existing?.teachingShape ?? 'oneClassManySubjects',
  )
  const [className, setClassName] = useState('')
  const [gradeLevel, setGradeLevel] = useState<GradeLevel | undefined>(undefined)
  const [subjects, setSubjects] = useState<SubjectDraft[]>(
    elementarySubjects.map((s) => ({ ...s })),
  )
  const [rosterText, setRosterText] = useState('')
  // A Google Classroom grades download, when the teacher started from one. Held rather
  // than acted on, because nothing may be written until the last step.
  const [classroom, setClassroom] = useState<ClassroomExport | undefined>()
  const [classroomName, setClassroomName] = useState('')
  const [classroomWork, setClassroomWork] = useState(true)
  const [classroomProblem, setClassroomProblem] = useState<string | undefined>()
  // Edits to the split of a pasted name, keyed by its line, so retyping the paste
  // does not silently undo a correction.
  const [nameEdits, setNameEdits] = useState<Record<number, RosterName>>({})
  // A class somebody else saved to a file, when the teacher started from one. Held rather
  // than acted on, like the Classroom download above it: nothing may be written until the
  // last step, and every answer it filled in below is still theirs to change.
  const [template, setTemplate] = useState<ClassBundle | undefined>()
  const [templateFile, setTemplateFile] = useState('')
  const [templateStudents, setTemplateStudents] = useState(false)
  const [templateProblem, setTemplateProblem] = useState<string | undefined>()
  const [standardsMode, setStandardsMode] = useState(false)
  // The class's bar: which tabs it has and the order it draws them in.
  //
  // Asked here, rather than left to Setup, for the reason the five switches this replaced
  // were: a teacher who never opens Setup never finds out a tab exists at all. The whole
  // bar rather than five switches, so the one control a teacher meets here is the one
  // they will meet again under Class.
  const [tabs, setTabs] = useState<TabBar>(startingBar)
  const [gradeMode, setGradeMode] = useState<'totalPoints' | 'weightedCategories'>('totalPoints')
  const [missingIsZero, setMissingIsZero] = useState(false)
  // Nothing docked, matching defaultGradingPolicy: whether late work loses marks is
  // usually a decision a school has already made, so the wizard does not make it.
  const [latePenalty, setLatePenalty] = useState<LatePenalty>({ kind: 'none' })
  // The dates the wizard opens on. Grading periods belong to a class and the class does
  // not exist yet, so this is the shape they have before there is one to hang them on.
  //
  // Reopened on a gradebook that already has classes, it shows the first one's, because
  // the wizard asks the question once and every class it adds inherits from the one
  // before it.
  const [terms, setTerms] = useState<TermDraft[]>(() =>
    (existing === null ? defaultTermDates(startYear) : termsOfFirstClass(existing)).map((t) => ({
      name: t.name,
      startDate: t.startDate,
      endDate: t.endDate,
    })),
  )

  const roster = useMemo(() => parseRoster(rosterText), [rosterText])
  const rosterNames: RosterName[] = (roster.isOk() ? roster.value : []).map(
    (n, i) => nameEdits[i] ?? n,
  )

  const chooseShape = (next: TeachingShape) => {
    setShape(next)
    // A template has already answered both of these, and answered them about a real
    // class. Overwriting them with the defaults for a shape would throw that away for a
    // click that was only ever about how the gradebook is arranged.
    if (template !== undefined) return
    setSubjects(
      next === 'oneClassManySubjects'
        ? elementarySubjects.map((s) => ({ ...s }))
        : [{ name: '', symbol: '' }],
    )
  }

  // A template file, opened before there is a gradebook to open it into. What it holds
  // becomes the answers to the steps below, so a teacher walks the same three steps and
  // can change any of them.
  const chooseTemplateFile = async () => {
    setTemplateProblem(undefined)
    const file = await pickFile('.json,application/json')
    if (file === undefined) return
    const text = await readTextFile(file)
    const parsed = deserializeClass(text)
    if (parsed.isErr()) {
      setTemplateProblem(parsed.error.message)
      return
    }
    const bundle = parsed.value
    const policy = bundle.section.gradingPolicy
    setTemplate(bundle)
    setTemplateFile(file.name)
    setTemplateStudents(false)
    // A bundle does not carry how the teacher who wrote it teaches, and the wizard has
    // to open on one shape or the other. Several subjects is a homeroom.
    setShape(bundle.subjects.length > 1 ? 'oneClassManySubjects' : 'manyClassesOneSubject')
    setClassName(bundle.section.name)
    setGradeLevel(bundle.section.gradeLevel)
    setSubjects(
      [...bundle.subjects]
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((s) => ({ fromId: s.id, name: s.name, symbol: s.symbol ?? '' })),
    )
    setTerms(
      [...bundle.terms]
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((t) => ({
          fromId: t.id,
          name: t.name,
          startDate: t.startDate,
          endDate: t.endDate,
        })),
    )
    setStandardsMode(policy.standardsMode)
    // The template's own bar, which is the arrangement its author set up. Reconciled on
    // the way in, because a template written before a class had a bar at all has none.
    setTabs(tabBarFor(bundle.section))
    setGradeMode(policy.mode.kind)
    setMissingIsZero(policy.missingTreatment.kind === 'zero')
    setLatePenalty(policy.latePenalty)
    // The class list box stays empty. A template is a colleague's class setup; their
    // children are not this teacher's roster, and the checkbox on the next step is where
    // a teacher who does want them says so.
    setStep(2)
  }

  const canContinueClass = className.trim() !== '' && subjects.some((s) => s.name.trim() !== '')

  // The download fills the roster box rather than a list of its own, so the names go
  // through exactly the same reading and the same correctable split as a pasted column.
  const chooseClassroomFile = async () => {
    setClassroomProblem(undefined)
    const file = await pickFile('.csv,.tsv,.txt,text/csv')
    if (file === undefined) return
    const text = await readTextFile(file)
    fromClassroomCsv(text).match(
      (doc) => {
        setClassroom(doc)
        setClassroomName(doc.courseName ?? file.name.replace(/\.[^.]+$/, ''))
        setClassroomWork(true)
        setRosterText(
          doc.students
            .map((s) =>
              [s.firstName, s.middleName, s.lastName]
                .filter((p) => p !== undefined && p !== '')
                .join(' '),
            )
            .join('\n'),
        )
        setNameEdits({})
        if (className.trim() === '' && doc.courseName !== undefined) setClassName(doc.courseName)
      },
      (e) => {
        setClassroom(undefined)
        setClassroomProblem(e.message)
      },
    )
  }

  const finish = () => {
    if (store.getState().gradebook === null) {
      store.getState().createNew({ startYear, teachingShape: shape })
    }
    store.getState().commit((gb, at) => {
      // A color per subject, in the order they are shown. A subject the template
      // arrived with keeps the one it had, so a class looks the way its author left it.
      const usedColors: string[] = []
      const namedSubjects = subjects.filter((s) => s.name.trim() !== '')
      const coloredSubjects = namedSubjects.map((s) => {
        const color =
          template?.subjects.find((x) => x.id === s.fromId)?.color ?? nextSubjectColor(usedColors)
        usedColors.push(color)
        return { ...s, color }
      })

      // Two ways to make a class, and everything after them is the same. A template
      // arrives whole -- its standards, its assignments, its scales -- so it goes in as
      // one bundle with the wizard's answers folded into it first, rather than being
      // taken apart into the calls below and put back together.
      const sectionId =
        template === undefined
          ? actions.addSection(
              gb,
              {
                name: className.trim(),
                ...(gradeLevel === undefined ? {} : { gradeLevel }),
                gradingPolicy: {
                  standardsMode,
                  mode: { kind: gradeMode },
                  missingTreatment: { kind: missingIsZero ? 'zero' : 'exclude' },
                  latePenalty,
                },
                tabs,
              },
              at,
            )
          : actions.addSectionFromBundle(
              gb,
              applyDrafts(template, {
                name: className,
                gradeLevel,
                standardsMode,
                tabs,
                mode: { kind: gradeMode },
                missingTreatment: { kind: missingIsZero ? 'zero' : 'exclude' },
                latePenalty,
                subjects: coloredSubjects,
                terms,
              }),
              {
                name: className.trim(),
                ...ALL_PARTS,
                // Somebody else's children, only when asked for. Their marks never travel
                // in a template at all, at any setting.
                students: templateStudents,
              },
              at,
            )

      // After the class, because a grading period belongs to one now.
      //
      // addSection has already given it a set: the default four on a first run, or a copy
      // of another class's when there is one. What the wizard collected replaces that set
      // in place, keeping the ids so nothing that was written against them moves, and
      // anything left over at the end goes.
      //
      // Only on a first run. A class added later inherits the periods of the class before
      // it, and changes them under Setup if that is wrong -- which is a better default
      // than asking every teacher the same dates twice.
      // A template brought its own, folded into the bundle above, so there is nothing
      // seeded here to replace.
      if (!adding && template === undefined) {
        const seeded = Object.values(gb.terms)
          .filter((t) => t.sectionId === sectionId)
          .sort((x, y) => x.sortOrder - y.sortOrder)
        terms.forEach((t, i) => {
          const id = seeded[i]?.id
          if (t.startDate === '' || t.endDate === '' || t.startDate > t.endDate) return
          actions.upsertTerm(
            gb,
            {
              ...(id === undefined ? {} : { id }),
              sectionId,
              name: t.name.trim() || `Term ${i + 1}`,
              startDate: calendarDate(t.startDate),
              endDate: calendarDate(t.endDate),
            },
            at,
          )
        })
        for (const extra of seeded.slice(terms.length)) actions.removeTerm(gb, extra.id, at)
      }

      // The same subjects, written the other way: a class built from the wizard's answers
      // has none yet, and a class from a template already carries them.
      if (template === undefined)
        for (const s of coloredSubjects) {
          actions.upsertSubject(
            gb,
            {
              sectionId,
              name: s.name.trim(),
              color: s.color,
              ...(s.symbol === '' ? {} : { symbol: s.symbol }),
            },
            at,
          )
        }
      if (rosterNames.length > 0) actions.addStudents(gb, sectionId, rosterNames, at)

      // The assignments and marks from a Google Classroom download, if the teacher chose
      // one and left them ticked.
      //
      // It happens here, at the end, rather than back on the step where the file was
      // chosen, because there was no class then: an import needs a subject and a category
      // to file work under, and both have only just been made. No grading period any more,
      // because imported work carries its due date and the period follows from that.
      // The students went in above with no link to the download, so the import
      // matches them by name and writes the link onto them, which is the same path a
      // teacher takes who typed their roster first and imported afterwards.
      if (classroom !== undefined && classroomWork) {
        const subject = Object.values(gb.subjects)
          .filter((s) => s.sectionId === sectionId)
          .sort((x, y) => x.sortOrder - y.sortOrder)[0]
        const category = Object.values(gb.categories)
          .filter((c) => c.sectionId === sectionId)
          .sort((x, y) => x.sortOrder - y.sortOrder)[0]
        if (subject !== undefined && category !== undefined) {
          applyClassroomImport(
            gb,
            planClassroomImport(
              gb,
              classroom,
              {
                sectionId,
                subjectId: subject.id,
                categoryId: category.id,
                work: classroom.work.map((w) => ({ externalId: w.externalId })),
                // The roster above already came from this file, so there is nobody left
                // to add; anyone the names could not be matched to is added here.
                addNewStudents: true,
                onConflict: 'replace',
                fallbackDueDate: todayLocal(),
                ...(classroomName === '' ? {} : { course: classroomName }),
              },
              at,
            ),
          )
        }
      }
      prefs.getState().setSection(sectionId)
    })
    // A class with a roster already has something to mark, so it opens on Grades. One
    // written without names opens on Setup, which is where the next thing to do is and
    // where an empty grid would send the teacher anyway.
    //
    // Decided here, once, rather than by sending an empty class to Setup every time it is
    // looked at: a teacher who then presses Grades on a class they have not filled in yet
    // means to be on Grades.
    prefs.getState().setView(rosterNames.length > 0 ? 'grid' : 'setup')
  }

  return (
    // #root is nailed to the window and never scrolls, so anything rendered straight into it
    // has to carry its own scroller or the bottom of a tall step is simply unreachable. The
    // adding branch is inside the Shell, which already provides one.
    <div
      className={
        adding
          ? 'min-h-0 flex-1 overflow-y-auto'
          : 'bg-background text-foreground h-full overflow-y-auto'
      }
    >
      {/* Adding a class happens inside the app, which has its own header already. The bar
          drawn here is the app's own, mark and all, so the wizard does not read as a
          different program with the same name in it. */}
      {!adding && (
        <header className="bg-card flex h-12 items-center border-b px-4">
          <Lockup className="h-7" />
        </header>
      )}
      <div className={adding ? 'flex justify-center px-6 py-8' : 'flex justify-center px-6 pt-12'}>
        <div className="bg-card w-full max-w-2xl rounded-lg border p-7">
          <div className="text-muted-foreground flex items-center justify-between text-xs">
            <span>{firstRun.step(adding ? step - 1 : step, adding ? 2 : 3)}</span>
            {adding && (
              <button
                type="button"
                className="hover:underline"
                onClick={() => {
                  prefs.getState().setView('setup')
                }}
              >
                {common.cancel}
              </button>
            )}
          </div>

          {step === 1 && (
            <>
              <h1 className="mt-1 text-xl font-semibold">{firstRun.shape.title}</h1>
              <div className="mt-5 flex flex-col gap-2">
                <ShapeOption
                  selected={shape === 'oneClassManySubjects'}
                  onSelect={() => {
                    chooseShape('oneClassManySubjects')
                  }}
                  title={firstRun.shape.oneClassManySubjects}
                  body={firstRun.shape.oneClassManySubjectsBody}
                />
                <ShapeOption
                  selected={shape === 'manyClassesOneSubject'}
                  onSelect={() => {
                    chooseShape('manyClassesOneSubject')
                  }}
                  title={firstRun.shape.manyClassesOneSubject}
                  body={firstRun.shape.manyClassesOneSubjectBody}
                />
              </div>
              {/*
                A way past this step that is not answering it: a class somebody sent.
                It sits under the question rather than beside the Next button, because it
                is not the way most teachers go.

                A look at the sample class used to sit here too, above it. That is on the
                screen before this one now: a teacher works out whether this app is for
                them before they answer any question about their own gradebook, and this
                footer is one question in.
              */}
              <button
                type="button"
                className="text-primary mt-4 block text-sm hover:underline"
                onClick={() => {
                  void chooseTemplateFile()
                }}
              >
                {firstRun.template.offer}
              </button>
              {templateProblem !== undefined && (
                <p className="text-destructive mt-4 text-sm">{templateProblem}</p>
              )}
              {/* Back on the left of every step, including this one.

                  It had none while this was the first screen a teacher saw. It is not any
                  more -- the way in asks whether they are starting or opening something
                  they already have -- so without this, answering "new gradebook" was a
                  one-way door: no way back to the other answer, and no way back to the
                  sample that exists to help them choose. */}
              <Footer
                left={
                  onBack === undefined ? undefined : (
                    <Button variant="outline" onClick={onBack}>
                      {common.back}
                    </Button>
                  )
                }
                right={
                  <Button
                    onClick={() => {
                      setStep(2)
                    }}
                  >
                    {common.next}
                  </Button>
                }
              />
            </>
          )}

          {step === 2 && (
            <>
              <h1 className="mt-1 text-xl font-semibold">{firstRun.class.title}</h1>
              {template !== undefined && (
                <p className="text-muted-foreground mt-1 text-sm">
                  {firstRun.template.opened(templateFile)}
                </p>
              )}
              {/* The same pair of fields the Class panel opens with, so a teacher who
                  comes back to change either one finds them where they left them. */}
              <div className="mt-5 grid grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="class-name">{setup.class.className}</Label>
                  <Input
                    id="class-name"
                    value={className}
                    placeholder={setup.class.namePlaceholder}
                    onChange={(e) => {
                      setClassName(e.target.value)
                    }}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>{setup.class.gradeLevel}</Label>
                  <Select
                    // 'none' stands for no grade level, as it does on the Class panel.
                    value={gradeLevel === undefined ? 'none' : String(gradeLevel)}
                    onValueChange={(v) => {
                      setGradeLevel(parseGradeLevel(v))
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">{setup.class.noGradeLevel}</SelectItem>
                      {gradeLevels.map((g) => (
                        <SelectItem key={String(g)} value={String(g)}>
                          {gradeLevelLabel(g)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="mt-4 flex flex-col gap-1.5">
                <Label>{firstRun.class.subjects(shape)}</Label>
                <SubjectList
                  subjects={subjects}
                  onChange={setSubjects}
                  canAdd={shape === 'oneClassManySubjects'}
                />
              </div>

              {/*
                A teacher who grades in Google Classroom should not have to type their
                class list in at all. The file fills the box below, so the split of every
                name is still shown and still correctable, and what else the file holds is
                offered as one question rather than a list to work through -- the full
                choice of which assignments come is in Setup afterwards, and importing the
                same file again changes nothing, so nothing is lost by taking the lot now.
              */}
              <div className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void chooseClassroomFile()
                  }}
                >
                  {firstRun.classroom.start}
                </Button>
                <span className="text-muted-foreground text-xs">{firstRun.classroom.where}</span>
              </div>
              {classroomProblem !== undefined && (
                <p className="text-destructive mt-2 text-sm">{classroomProblem}</p>
              )}
              {classroom !== undefined && classroom.work.length > 0 && (
                <label className="mt-2 flex items-start gap-2 text-sm">
                  <Checkbox
                    checked={classroomWork}
                    className="mt-0.5"
                    onCheckedChange={(v) => {
                      setClassroomWork(v === true)
                    }}
                  />
                  <span>
                    {firstRun.classroom.bringInToo(classroom.work.length, classroom.cells.length)}
                  </span>
                </label>
              )}

              {/*
                Sits above the class list box, because it is about that box: ticked, the
                template's roster comes and anything typed below is added to it.
              */}
              {template !== undefined && template.students.length > 0 && (
                <label className="mt-4 flex items-start gap-2 text-sm">
                  <Checkbox
                    checked={templateStudents}
                    className="mt-0.5"
                    onCheckedChange={(v) => {
                      setTemplateStudents(v === true)
                    }}
                  />
                  <span>{firstRun.template.bringStudents(template.students.length)}</span>
                </label>
              )}

              <div className="mt-4 grid grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="roster">{common.students}</Label>
                  <Textarea
                    id="roster"
                    className="h-48 resize-none font-[inherit]"
                    value={rosterText}
                    onChange={(e) => {
                      setRosterText(e.target.value)
                      setNameEdits({})
                    }}
                  />
                  <p className="text-muted-foreground text-xs">{firstRun.roster.help}</p>
                </div>
                <div className="flex flex-col gap-1.5">
                  <div className="text-muted-foreground flex justify-between text-xs">
                    <span>{firstRun.roster.split}</span>
                    <span>
                      {rosterNames.length === 0
                        ? firstRun.roster.none
                        : firstRun.roster.studentCount(rosterNames.length)}
                    </span>
                  </div>
                  <div className="bg-background h-48 overflow-y-auto rounded-lg border text-sm">
                    {rosterNames.map((n, i) => (
                      <div key={i} className="grid grid-cols-3 gap-1 border-b p-1 last:border-b-0">
                        {NAME_PARTS.map((key) => (
                          <Input
                            key={key}
                            value={n[key] ?? ''}
                            aria-label={firstRun.roster.namePart(key, i + 1)}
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
                </div>
              </div>
              <Footer
                left={
                  adding ? undefined : (
                    <Button
                      variant="outline"
                      onClick={() => {
                        setStep(1)
                      }}
                    >
                      {common.back}
                    </Button>
                  )
                }
                right={
                  <Button
                    disabled={!canContinueClass}
                    onClick={() => {
                      setStep(3)
                    }}
                  >
                    {common.next}
                  </Button>
                }
              />
            </>
          )}

          {step === 3 && (
            <>
              <h1 className="mt-1 text-xl font-semibold">{firstRun.terms.title(mode)}</h1>
              {/* Setup's own grading-period list, add row and all. Hidden rather than
                  left out when a class is being added, because that class inherits the
                  periods of the one before it and the state behind this is still the
                  thing the finish button reads. */}
              <div hidden={adding} className="mt-5">
                <PeriodList terms={terms} onChange={setTerms} />
              </div>

              {/* The questions the Grading panel asks, in the controls it asks them in.
                  They were four checkboxes with a line of explanation under each; three
                  of them are not checkboxes in Setup, and a teacher who answers here and
                  then goes looking for the answer should recognize it. */}
              <div className={adding ? 'mt-5' : 'mt-6 border-t pt-4'}>
                <h3 className="mb-3 text-sm font-semibold">{firstRun.grading.heading}</h3>
                <Block
                  title={setup.grading.standardsMode}
                  htmlFor="standards-mode"
                  description={setup.grading.standardsModeBody}
                  action={
                    <Switch
                      id="standards-mode"
                      checked={standardsMode}
                      onCheckedChange={setStandardsMode}
                    />
                  }
                />
                {!standardsMode && (
                  <section className="mb-8">
                    <h3 className="mb-3 text-sm font-semibold">{setup.grading.courseGrade}</h3>
                    <RadioGroup
                      value={gradeMode}
                      onValueChange={(v) => {
                        setGradeMode(
                          v === 'weightedCategories' ? 'weightedCategories' : 'totalPoints',
                        )
                      }}
                      className="gap-2"
                    >
                      <label className="flex items-start gap-2 text-sm">
                        <RadioGroupItem value="totalPoints" className="mt-0.5" />
                        <span>
                          <span className="font-medium">{setup.grading.totalPoints}</span>
                          <span className="text-muted-foreground block">
                            {setup.grading.totalPointsHint}
                          </span>
                        </span>
                      </label>
                      <label className="flex items-start gap-2 text-sm">
                        <RadioGroupItem value="weightedCategories" className="mt-0.5" />
                        <span>
                          <span className="font-medium">{setup.grading.weightedCategories}</span>
                          <span className="text-muted-foreground block">
                            {setup.grading.weightedCategoriesHint}
                          </span>
                        </span>
                      </label>
                    </RadioGroup>
                  </section>
                )}
                <section className="mb-8">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1.5">
                      <Label>{setup.grading.missingWork}</Label>
                      <Select
                        value={missingIsZero ? 'zero' : 'exclude'}
                        onValueChange={(v) => {
                          setMissingIsZero(v === 'zero')
                        }}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="zero">{setup.grading.missingZero}</SelectItem>
                          <SelectItem value="exclude">{setup.grading.missingExclude}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <LatePenaltyField penalty={latePenalty} onChange={setLatePenalty} />
                  </div>
                </section>

                {/* The same list the Class panel keeps, and nothing said about any row,
                    because none of them changes a grade: what the list decides is which
                    tabs this class has and in what order. Only benchmarks was asked here
                    once, so the other four existed but were found only by a teacher who
                    went looking in Setup -- and the order was found by nobody, because
                    there was nothing to find. */}
                <TabList
                  bar={tabs}
                  onReorder={(order) => {
                    setTabs(applyTabOrder(tabs, order))
                  }}
                  onToggle={(tab, on) => {
                    setTabs(withTabShown(tabs, tab, on))
                  }}
                />
              </div>

              {!adding && <BackupOffer />}
              <Footer
                left={
                  <Button
                    variant="outline"
                    onClick={() => {
                      setStep(2)
                    }}
                  >
                    {common.back}
                  </Button>
                }
                right={<Button onClick={finish}>{firstRun.finish(mode)}</Button>}
              />
            </>
          )}
        </div>
      </div>
    </div>
  )
}

// The grading periods of whichever class the gradebook lists first.
//
// The wizard shows one set, and with periods belonging to classes there is no single set
// to show. The first class's is the honest answer to "what does this teacher's year look
// like", and it is only ever a starting point: what the wizard saves goes to the class it
// is adding, and every other class keeps what it had.
function termsOfFirstClass(gb: Gradebook): Term[] {
  const first = Object.values(gb.sections).sort((a, b) => a.sortOrder - b.sortOrder)[0]
  if (first === undefined) return []
  return Object.values(gb.terms)
    .filter((t) => t.sectionId === first.id)
    .sort((a, b) => a.sortOrder - b.sortOrder)
}
