import { produce } from 'immer'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { type BroughtTogether, bringTogether } from '@/domain/bring-together'
import { type Instant, instant } from '@/domain/dates'
import { buildElementaryGradebook, buildSecondaryGradebook } from '@/domain/fixtures'
import { applyImport, planImport } from '@/domain/frameworks'
import { scoreKey } from '@/domain/ids'
import type { Gradebook } from '@/domain/schema'
import { actions } from '@/store'
import { answerSaid, differenceShown } from '@/ui/lib/what-differs'

import '../index.css'

// Every case of two copies being brought together, on one page, with what the teacher
// would be told about each.
//
// Not part of the app. It is served in development only -- the production build takes
// index.html and nothing else -- and it exists because the rules here are the kind that
// read as obviously right in a test and turn out to be wrong on a screen. A list of
// twenty-five questions about one reorder passes a unit test that asserts twenty-five
// questions.
//
//   pnpm dev
//   http://127.0.0.1:5173/merge-cases.html
//
// The sentences below are drafts, deliberately kept here rather than in src/copy. They are
// for reading and arguing with; the ones the app ships will be written into the copy tables
// with the notice that renders them, once these have been through a teacher's eyes.

const laptop = instant('2026-10-01T09:00:00.000Z')
const desktop = instant('2026-10-01T15:00:00.000Z')

type Case = {
  // What a teacher would say happened, not what the code calls it.
  readonly story: string
  // What each computer did, in the same words.
  readonly here: string
  readonly there: string
  readonly documents: () => { base: Gradebook; ours: Gradebook; theirs: Gradebook }
  // What to read back out of the result, for the cases that settle themselves.
  //
  // Worth the trouble: "brought together, nothing asked" is the answer a teacher wants and
  // is also what a merge that quietly dropped half the afternoon would say. A page that
  // only reported the verdict would look best exactly when it was most wrong.
  readonly shows?: (merged: Gradebook) => string
}

const edited = (gb: Gradebook, edit: (draft: Gradebook) => void): Gradebook => produce(gb, edit)

function aClassWithWork(gb: Gradebook, which = 0) {
  const section = Object.values(gb.sections)[which]
  if (section === undefined) throw new Error('the fixture has no class')
  const assignment = Object.values(gb.assignments).find((a) => a.sectionId === section.id)
  const roster = Object.values(gb.enrollments)
    .filter((e) => e.sectionId === section.id)
    .sort((a, b) => a.sortOrder - b.sortOrder)
  const first = roster[0]
  if (assignment === undefined || first === undefined) throw new Error('the fixture is too thin')
  return { section, assignment, roster, studentId: first.studentId }
}

const marked =
  (studentId: string, assignmentId: string, value: number, at: Instant) => (draft: Gradebook) => {
    actions.applyScoreInput(
      draft,
      studentId as never,
      assignmentId as never,
      { kind: 'set', status: { kind: 'scored', value } },
      at,
    )
  }

const CASES: readonly Case[] = [
  {
    story: 'An afternoon of marking on each computer, on different work',
    here: 'Marked a spelling quiz',
    there: 'Marked a math quiz',
    documents: () => {
      const base = buildSecondaryGradebook()
      const one = aClassWithWork(base, 0)
      const two = aClassWithWork(base, 1)
      return {
        base,
        ours: edited(base, marked(one.studentId, one.assignment.id, 18, laptop)),
        theirs: edited(base, marked(two.studentId, two.assignment.id, 20, desktop)),
      }
    },
    shows: (merged) => {
      const base = buildSecondaryGradebook()
      const one = aClassWithWork(base, 0)
      const two = aClassWithWork(base, 1)
      const markOf = (studentId: string, assignmentId: string) => {
        const status = merged.scores[scoreKey(studentId as never, assignmentId as never)]?.status
        return status?.kind === 'scored' ? String(status.value) : 'nothing'
      }
      return `Both marks are in the gradebook: ${markOf(
        one.studentId,
        one.assignment.id,
      )} and ${markOf(two.studentId, two.assignment.id)}.`
    },
  },
  {
    story: 'The same cell, marked differently on each computer',
    here: 'Gave 18',
    there: 'Gave 20',
    documents: () => {
      const base = buildSecondaryGradebook()
      const { studentId, assignment } = aClassWithWork(base)
      return {
        base,
        ours: edited(base, marked(studentId, assignment.id, 18, laptop)),
        theirs: edited(base, marked(studentId, assignment.id, 20, desktop)),
      }
    },
  },
  {
    story: 'The same cell, marked the same on each computer',
    here: 'Gave 18',
    there: 'Gave 18, a few hours later',
    documents: () => {
      const base = buildSecondaryGradebook()
      const { studentId, assignment } = aClassWithWork(base)
      return {
        base,
        ours: edited(base, marked(studentId, assignment.id, 18, laptop)),
        theirs: edited(base, marked(studentId, assignment.id, 18, desktop)),
      }
    },
  },
  {
    story: 'The roster put in a different order on each computer',
    here: 'Reversed the roster',
    there: 'Swapped the first two children',
    documents: () => {
      const base = buildSecondaryGradebook()
      const { section, roster } = aClassWithWork(base)
      const ids = roster.map((e) => e.studentId)
      return {
        base,
        ours: edited(base, (d) => {
          actions.reorderRoster(d, section.id, [...ids].reverse(), laptop)
        }),
        theirs: edited(base, (d) => {
          const swapped = [ids[1], ids[0], ...ids.slice(2)].filter(
            (id): id is (typeof ids)[number] => id !== undefined,
          )
          actions.reorderRoster(d, section.id, swapped, desktop)
        }),
      }
    },
  },
  {
    story: 'A new child added on each computer',
    here: 'Added Ada Ng',
    there: 'Added Bo Fell',
    documents: () => {
      const base = buildSecondaryGradebook()
      const { section } = aClassWithWork(base)
      return {
        base,
        ours: edited(base, (d) => {
          actions.addStudents(d, section.id, [{ firstName: 'Ada', lastName: 'Ng' }], laptop)
        }),
        theirs: edited(base, (d) => {
          actions.addStudents(d, section.id, [{ firstName: 'Bo', lastName: 'Fell' }], desktop)
        }),
      }
    },
    shows: (merged) => {
      const names = Object.values(merged.students).map((s) => s.firstName)
      return `Both children are on the roster: ${names.includes('Ada') ? 'Ada' : 'Ada is missing'}, ${
        names.includes('Bo') ? 'Bo' : 'Bo is missing'
      }. Neither computer rearranged anything, so nothing is asked about the order.`
    },
  },
  {
    story: 'The same Google Classroom work imported on both computers',
    here: 'Imported it, and marked one child',
    there: 'Imported it too, and marked one child',
    documents: () => {
      const base = buildSecondaryGradebook()
      const { assignment, studentId } = aClassWithWork(base)
      const fromClassroom = { system: 'googleClassroom' as const, externalId: 'course-1-work-9' }
      const alsoImported = (title: string, at: Instant) => (d: Gradebook) => {
        const id = actions.addAssignment(
          d,
          {
            sectionId: assignment.sectionId,
            subjectId: assignment.subjectId,
            title,
            dueDate: assignment.dueDate,
            scoreType: { kind: 'points', total: 10 },
            categoryId: assignment.categoryId,
            standardIds: [],
            countsTowardGrade: true,
            extraCredit: false,
            source: fromClassroom,
          },
          at,
        )
        actions.applyScoreInput(
          d,
          studentId,
          id,
          { kind: 'set', status: { kind: 'scored', value: 9 } },
          at,
        )
      }
      return {
        base,
        ours: edited(base, alsoImported('Unit 4 quiz (mine)', laptop)),
        theirs: edited(base, alsoImported('Unit 4 quiz (theirs)', desktop)),
      }
    },
    shows: (merged) => {
      const both = Object.values(merged.assignments).filter((a) =>
        a.title.startsWith('Unit 4 quiz'),
      )
      const marks = Object.values(merged.scores).filter((s) =>
        both.some((a) => a.id === s.assignmentId),
      )
      return `Both copies of the work are kept, with all ${String(
        marks.length,
      )} marks on them. One of the two no longer points back at Classroom, so a later import will not recognize it -- which is the price of never dropping a mark.`
    },
  },
  {
    story: 'A child taken off the roster on one computer, and marked on the other',
    here: 'Entered a mark for her',
    there: 'Took her off the roster',
    documents: () => {
      const base = buildSecondaryGradebook()
      const { section, studentId, assignment } = aClassWithWork(base)
      return {
        base,
        ours: edited(base, marked(studentId, assignment.id, 18, laptop)),
        theirs: edited(base, (d) => {
          actions.removeStudentFromSection(d, section.id, studentId, desktop)
        }),
      }
    },
  },
  {
    story: 'The same child put into the same class on both computers',
    here: 'Added her to the class',
    there: 'Added her to the class as well',
    documents: () => {
      const base = buildSecondaryGradebook()
      const second = Object.values(base.sections)[1]
      const student = Object.values(base.students).find(
        (s) =>
          second !== undefined &&
          !Object.values(base.enrollments).some(
            (e) => e.sectionId === second.id && e.studentId === s.id,
          ),
      )
      if (second === undefined || student === undefined) throw new Error('the fixture is too thin')
      return {
        base,
        ours: edited(base, (d) => {
          actions.enrollStudent(d, second.id, student.id, laptop)
        }),
        theirs: edited(base, (d) => {
          actions.enrollStudent(d, second.id, student.id, desktop)
        }),
      }
    },
  },
  {
    story: 'The same standards imported on each computer',
    here: 'Imported Common Core',
    there: 'Imported Common Core as well',
    documents: () => {
      const base = buildElementaryGradebook()
      const { section } = aClassWithWork(base)
      const subject = Object.values(base.subjects).find((s) => s.sectionId === section.id)
      if (subject === undefined) throw new Error('the fixture has no subject')
      const commonCore = {
        name: 'Common Core',
        nodes: [
          { externalId: 'CCSS.RL.4.9', code: 'RL.4.9', label: 'Compare stories' },
          { externalId: 'CCSS.RL.4.10', code: 'RL.4.10', label: 'Read and comprehend' },
        ],
      }
      const importedAt = (at: Instant) => (d: Gradebook) => {
        applyImport(
          d,
          planImport(d, commonCore, { sectionId: section.id, subjectId: subject.id }, at),
        )
      }
      return {
        base,
        ours: edited(base, importedAt(laptop)),
        theirs: edited(base, importedAt(desktop)),
      }
    },
    shows: (merged) => {
      const imported = Object.values(merged.standards).filter(
        (s) => s.source?.externalId.startsWith('CCSS.') === true,
      )
      return `One framework and ${String(imported.length)} standards, not two frameworks and ${String(
        imported.length * 2,
      )} standards. Each import mints its own ids, so this used to double the whole tree and leave a teacher deleting rows by hand.`
    },
  },
  {
    story: 'The gradebook named on both computers',
    here: 'Called it Room 3, mine',
    there: 'Called it Room 3, theirs',
    documents: () => {
      const base = buildSecondaryGradebook()
      return {
        base,
        ours: edited(base, (d) => {
          d.meta.name = 'Room 3, mine'
        }),
        theirs: edited(base, (d) => {
          d.meta.name = 'Room 3, theirs'
        }),
      }
    },
  },
  {
    story: 'A marking scale shortened on one computer, with a top mark on the other',
    here: 'Marked a child at the top level',
    there: 'Took two levels off the scale',
    documents: () => {
      const base = buildElementaryGradebook()
      const { studentId, assignment, roster } = aClassWithWork(base)
      const scale = Object.values(base.scales).find((s) => s.kind === 'mastery')
      if (scale === undefined) throw new Error('the fixture has no mastery scale')
      // Every mark on the work moved onto a level that exists, so the gradebook the two
      // computers start from is itself valid. Without that the ancestor would not open and
      // no merge of anything could, which is a way to make this page report a refusal and
      // look as though the rule had been tried.
      const againstLevels = edited(base, (d) => {
        actions.updateAssignment(
          d,
          assignment.id,
          { scoreType: { kind: 'masteryLevel', scaleId: scale.id } },
          laptop,
        )
        for (const enrollment of roster)
          actions.applyScoreInput(
            d,
            enrollment.studentId,
            assignment.id,
            { kind: 'set', status: { kind: 'scored', value: 1 } },
            laptop,
          )
      })
      return {
        base: againstLevels,
        ours: edited(
          againstLevels,
          marked(studentId, assignment.id, scale.levels.length - 1, laptop),
        ),
        theirs: edited(againstLevels, (d) => {
          const theirScale = d.scales[scale.id]
          if (theirScale !== undefined) theirScale.levels = theirScale.levels.slice(0, 2)
        }),
      }
    },
  },
  {
    story: 'Not two copies of one gradebook at all',
    here: 'This year',
    there: 'A colleague’s gradebook',
    documents: () => {
      const base = buildSecondaryGradebook()
      return {
        base,
        ours: base,
        theirs: edited(base, (d) => {
          d.meta.documentId = 'aaaaaaaaaaaa' as never
        }),
      }
    },
  },
]

// What one question is about, named the way a teacher would name it.
//
// This is the part the notice itself will have to do, so it is prototyped here rather than
// described: whether these sentences are worth putting in front of somebody is the whole
// question this page exists to answer.
// What the app itself would say about each of these, in the words it ships.
//
// The page drew its own sentences while the app had none, which was the right thing when
// this was a sketch and the wrong thing the moment the panel existed: two wordings of one
// difference is one wording nobody keeps level with the other. What is rendered below is
// the interface a teacher actually meets.

function Outcome({
  outcome,
  ours,
  theirs,
  shows,
}: {
  outcome: BroughtTogether
  ours: Gradebook
  theirs: Gradebook
  shows?: (merged: Gradebook) => string
}) {
  if (outcome.kind === 'together')
    return (
      <div className="bg-card rounded border p-3 text-sm">
        <div className="font-semibold">Brought together. The teacher is asked nothing.</div>
        <p className="text-muted-foreground mt-1">
          {shows?.(outcome.gradebook) ?? 'Both afternoons are in the gradebook.'} One line appears
          to say newer work arrived from another computer, which is what the app already says today.
        </p>
      </div>
    )

  if (outcome.kind === 'cannotBeDone')
    return (
      <div className="border-destructive/40 bg-card rounded border p-3 text-sm">
        <div className="font-semibold">
          Could not be brought together:{' '}
          {outcome.why.kind === 'differentGradebooks'
            ? 'these are two different gradebooks'
            : 'the two would add up to a gradebook that will not open'}
        </div>
        <p className="text-muted-foreground mt-1">
          So the teacher sees exactly the notice they see today, with the two buttons on it, and
          nothing has been changed either way.
        </p>
        {outcome.why.kind === 'wouldNotOpen' && (
          <ul className="text-muted-foreground mt-2 list-disc pl-5 font-mono text-xs">
            {outcome.why.issues.slice(0, 3).map((issue) => (
              <li key={issue.path}>
                {issue.path}: {issue.message}
              </li>
            ))}
          </ul>
        )}
      </div>
    )

  return (
    <div className="border-primary/40 bg-card rounded border p-3 text-sm">
      <div className="font-semibold">
        {outcome.questions.length === 1
          ? 'One thing needs the teacher'
          : `${String(outcome.questions.length)} things need the teacher`}
      </div>
      <p className="text-muted-foreground mt-1">
        Everything else is already settled. Nothing is applied until these are answered.
      </p>
      <div className="mt-3 space-y-2">
        {outcome.questions.map((question) => {
          const shown = differenceShown(question, ours, theirs)
          return (
            <div key={question.key} className="bg-background rounded border p-3">
              <div>{shown.sentence}</div>
              {shown.rows.length > 0 && (
                <div className="mt-2 grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <div className="text-muted-foreground">On this computer</div>
                    {shown.rows.map((row) => (
                      <div key={row.cell.id}>{row.here ?? 'Not there'}</div>
                    ))}
                  </div>
                  <div>
                    <div className="text-muted-foreground">On the other computer</div>
                    {shown.rows.map((row) => (
                      <div key={row.cell.id}>{row.there ?? 'Not there'}</div>
                    ))}
                  </div>
                </div>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                {question.answers.map((side) => (
                  <button
                    key={side}
                    type="button"
                    className="bg-secondary rounded border px-2 py-1 text-xs"
                  >
                    {answerSaid(side)}
                  </button>
                ))}
              </div>
              {question.answers.length === 1 && (
                <p className="text-muted-foreground mt-2 text-xs">
                  Only one way to settle this one: the other would take marks with it.
                </p>
              )}
              <p className="text-muted-foreground mt-2 font-mono text-xs break-all">
                {question.because.kind} &middot; {String(question.cells.length)} row
                {question.cells.length === 1 ? '' : 's'} &middot; {question.key}
              </p>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Cases() {
  return (
    <div className="mx-auto max-w-3xl p-6">
      <h1 className="text-xl font-semibold">Two copies, case by case</h1>
      <p className="text-muted-foreground mt-2 text-sm">
        Each one is a real pair of gradebooks put through the same rules the app uses, and what the
        teacher would be told about it. The wording is a draft.
      </p>

      <div className="mt-6 space-y-6">
        {CASES.map((one) => {
          const { base, ours, theirs } = one.documents()
          const outcome = bringTogether(base, ours, theirs)
          return (
            <section key={one.story} className="bg-card rounded-lg border p-4">
              <h2 className="font-semibold">{one.story}</h2>
              <dl className="text-muted-foreground mt-2 grid grid-cols-[10rem_1fr] gap-x-3 text-sm">
                <dt>On this computer</dt>
                <dd>{one.here}</dd>
                <dt>On the other one</dt>
                <dd>{one.there}</dd>
              </dl>
              <div className="mt-3">
                <Outcome
                  outcome={outcome}
                  ours={ours}
                  theirs={theirs}
                  {...(one.shows === undefined ? {} : { shows: one.shows })}
                />
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}

const container = document.getElementById('root')
if (container === null) throw new Error('Root element #root not found')
createRoot(container).render(
  <StrictMode>
    <Cases />
  </StrictMode>,
)
