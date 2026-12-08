import { calendarDate } from '../dates'
import { type SubjectId, type TermId, newId } from '../ids'
import type {
  GradeLevel,
  GradeMode,
  LatePenalty,
  MissingTreatment,
  Section,
  Subject,
  TabBar,
  Term,
} from '../schema'

import type { ClassBundle } from './class-bundle'

// A template opened before there is a gradebook to put it in.
//
// The setup wizard shows the template's own answers and lets them be changed, which
// leaves two sets of the same facts: the bundle, and what the teacher typed over it.
// They are reconciled here, on the bundle, while it is still plain data -- rather than
// afterwards on the class insertClass wrote, which would mean matching what the teacher
// edited against ids the store had just minted.
//
// Everything downstream is unchanged by this: insertClass remints every id, so a subject
// invented here is no more new than one the template arrived with.

// One row of the wizard's subject list. fromId is the template's subject the row started
// as, so a renamed subject is still that subject rather than a second one beside it.
export type SubjectDraft = {
  fromId?: SubjectId
  name: string
  color: string
  symbol: string
}

// One row of the wizard's grading periods, with the dates in the form the date inputs
// hold them: text, and empty until typed.
export type TermDraft = {
  fromId?: TermId
  name: string
  startDate: string
  endDate: string
}

export type ClassDrafts = {
  name: string
  gradeLevel: GradeLevel | undefined
  standardsMode: boolean
  // The whole bar rather than the five switches this used to carry, because the wizard
  // now offers the whole bar: a teacher arranging a class from a template can put its
  // tabs in the order they want before the class exists.
  tabs: TabBar
  mode: GradeMode
  missingTreatment: MissingTreatment
  latePenalty: LatePenalty
  subjects: readonly SubjectDraft[]
  terms: readonly TermDraft[]
}

export function applyDrafts(bundle: ClassBundle, drafts: ClassDrafts): ClassBundle {
  const sectionId = bundle.section.id
  const was = new Map(bundle.subjects.map((subject) => [subject.id, subject]))
  const wasTerm = new Map(bundle.terms.map((term) => [term.id, term]))

  // A row with nothing typed in it is not a subject. The same rule the wizard applies
  // when it is building a class from scratch.
  const subjects: Subject[] = drafts.subjects
    .filter((draft) => draft.name.trim() !== '')
    .map((draft, i) => {
      const original = draft.fromId === undefined ? undefined : was.get(draft.fromId)
      const subject: Subject = {
        id: original?.id ?? newId.subject(),
        sectionId,
        name: draft.name.trim(),
        color: draft.color,
        sortOrder: i,
      }
      // Absent rather than empty: a subject with no symbol has no symbol field.
      if (draft.symbol !== '') subject.symbol = draft.symbol
      return subject
    })

  // A half-typed date is a period still being filled in, not a period from one date to
  // nowhere, so it is left out the way the wizard leaves it out.
  const terms: Term[] = drafts.terms
    .filter(
      (draft) => draft.startDate !== '' && draft.endDate !== '' && draft.startDate <= draft.endDate,
    )
    .map((draft, i) => {
      const original = draft.fromId === undefined ? undefined : wasTerm.get(draft.fromId)
      return {
        id: original?.id ?? newId.term(),
        sectionId,
        name: draft.name.trim() || `Term ${String(i + 1)}`,
        startDate: calendarDate(draft.startDate),
        endDate: calendarDate(draft.endDate),
        sortOrder: i,
      }
    })

  const section: Section = {
    ...bundle.section,
    name: drafts.name.trim() || bundle.section.name,
    // The scales the policy names are the template's own, and insertClass remaps them
    // to the scales it creates from the bundle.
    gradingPolicy: {
      ...bundle.section.gradingPolicy,
      standardsMode: drafts.standardsMode,
      mode: drafts.mode,
      missingTreatment: drafts.missingTreatment,
      latePenalty: drafts.latePenalty,
    },
    tabs: drafts.tabs,
  }
  // Absent rather than undefined: a class with no grade level has no grade level field.
  if (drafts.gradeLevel === undefined) delete section.gradeLevel
  else section.gradeLevel = drafts.gradeLevel

  return { ...bundle, section, subjects, terms }
}
