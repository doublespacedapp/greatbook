import type { Gradebook } from '../schema'
import { GradebookBuilder, rng } from './build'

export type LargeGradebookOptions = {
  sections?: number
  studentsPerSection?: number
  assignmentsPerSection?: number
}

// A gradebook at the top of the expected range, for performance checks:
// six sections of thirty students with two hundred assignments each by default.
export function buildLargeGradebook(opts: LargeGradebookOptions = {}): Gradebook {
  const sectionCount = opts.sections ?? 6
  const studentCount = opts.studentsPerSection ?? 30
  const assignmentCount = opts.assignmentsPerSection ?? 200

  const b = new GradebookBuilder('large', '2026-27', 'manyClassesOneSubject')
  const rand = rng(42)
  for (let s = 0; s < sectionCount; s += 1) {
    const section = b.section(`Period ${s + 1}`, 7)
    // Every class keeps its own, which is the point of the shape: six classes here means
    // six Quarter 1s, and any one of them could be re-dated without moving the other five.
    const q1 = b.term(section, 'Quarter 1', '2026-09-01', '2026-10-30')
    const math = b.subject('Math', '#2a78d6')
    const homework = b.category('Homework')
    const categories = [homework, b.category('Quiz'), b.category('Test')]
    const standards = Array.from({ length: 12 }, (_, i) =>
      b.standard(math, `7.S.${i + 1}`, `Standard ${i + 1}`),
    )
    const students = Array.from({ length: studentCount }, (_, i) =>
      b.student(`Student${i + 1}`, `Section${s + 1}`),
    )
    b.enroll(section, students)
    for (let a = 0; a < assignmentCount; a += 1) {
      const day = 1 + Math.floor((a / assignmentCount) * 59)
      const month = day <= 30 ? '09' : '10'
      const dom = day <= 30 ? day : day - 30
      const std = standards[a % standards.length]
      const assignment = b.assignment({
        section,
        term: q1,
        subject: math,
        title: `Assignment ${a + 1}`,
        dueDate: `2026-${month}-${String(dom).padStart(2, '0')}`,
        points: 10,
        category: categories[a % categories.length] ?? homework,
        standards: std === undefined ? [] : [std],
      })
      for (const student of students) {
        const roll = rand()
        if (roll < 0.04) b.score(student, assignment, { kind: 'missing' })
        else b.score(student, assignment, { kind: 'scored', value: Math.round(3 + rand() * 7) })
      }
    }
  }
  return b.build()
}
