import type { StandardId, SubjectId } from '@/domain/ids'
import type { Standard } from '@/domain/schema'
import type { GradeFilters } from '@/store'

// What choosing a subject does to the standard beside it.
//
// The standards a teacher can choose from are the ones under the chosen subjects, so a
// standard left over from a subject that is no longer chosen would be a narrowing with
// nothing on screen to undo it. The ones still under a chosen subject are kept: a teacher
// who adds a second subject to a narrowing they have built has added to it, not started
// again. Choosing no subject at all keeps every standard, because the list widens back.
//
// One function rather than the same expression in each toolbar, since the grades tab's two
// shapes share this filter and a teacher switching between them should not find it
// pruned one way on one side and another on the other.
export function subjectsChosen(
  standards: Record<string, Standard>,
  subjectIds: readonly SubjectId[],
  standardIds: readonly StandardId[],
): Partial<GradeFilters> {
  return {
    subjectIds,
    standardIds:
      subjectIds.length === 0
        ? standardIds
        : standardIds.filter((id) => {
            const subjectId = standards[id]?.subjectId
            return subjectId !== undefined && subjectIds.includes(subjectId)
          }),
  }
}
