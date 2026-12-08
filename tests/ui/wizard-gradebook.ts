import { buildElementaryGradebook } from '@/domain/fixtures'
import type { Gradebook } from '@/domain/schema'
import { defaultTabBar, withTabShown } from '@/domain/tabs'
import { createMemoryRepository } from '@/persistence'
import { actions, createGradebookStore } from '@/store'

// A gradebook in the state the first-run wizard leaves it in: a class, its subjects, a
// roster, grading periods -- and no assignments, no scores, no benchmarks, no behaviors
// and no report
// cards.
//
// This is the state most of the app has nothing to show in, which is what the tour's
// sample class exists for, so several tests need it and none of the fixtures are it:
// every one of those is a gradebook with a term's work already in it.
//
// Built the way finish() in first-run.tsx builds it rather than by hand, so that it stays
// the same shape as a real first run if that ever changes.
export function buildWizardGradebook(
  options: { benchmarksMode?: boolean; behaviorsMode?: boolean; students?: boolean } = {},
): Gradebook {
  const store = createGradebookStore({ repository: createMemoryRepository() })
  store.getState().createNew({ startYear: 2026, teachingShape: 'oneClassManySubjects' })
  store.getState().commit((gb, at) => {
    const sectionId = actions.addSection(
      gb,
      {
        name: 'Room 12',
        gradeLevel: 4,
        gradingPolicy: {
          standardsMode: false,
          mode: { kind: 'totalPoints' },
          missingTreatment: { kind: 'zero' },
        },
        tabs: withTabShown(
          withTabShown(defaultTabBar(), 'benchmarks', options.benchmarksMode ?? false),
          'behaviors',
          options.behaviorsMode ?? false,
        ),
      },
      at,
    )
    actions.upsertSubject(gb, { sectionId, name: 'Math', color: '#3b82f6' }, at)
    if (options.students !== false) {
      actions.addStudents(
        gb,
        sectionId,
        [
          { firstName: 'Avery', lastName: 'Chen' },
          { firstName: 'Brooks', lastName: 'Jordan' },
        ],
        at,
      )
    }
  })
  const gb = store.getState().gradebook
  if (gb === null) throw new Error('The wizard gradebook was not created')
  return gb
}

// The other end of the range: a class with a term's work, scores, standards and two
// screeners already in it. Named here so a test reads as which of the two it is about.
export { buildElementaryGradebook as buildWorkingGradebook }
