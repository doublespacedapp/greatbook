import { produce } from 'immer'
import { describe, expect, it } from 'vitest'

import {
  type BroughtTogether,
  type OrderedList,
  type Side,
  ORDERED_LISTS,
  bringTogether,
} from '@/domain/bring-together'
import { type Instant, calendarDate, instant } from '@/domain/dates'
import { buildElementaryGradebook, buildSecondaryGradebook } from '@/domain/fixtures'
import { applyImport, planImport } from '@/domain/frameworks'
import {
  type AssignmentId,
  type BehaviorId,
  type CategoryId,
  type ContactMethodId,
  type SectionId,
  type StudentId,
  type SubjectId,
  newId,
  scoreKey,
} from '@/domain/ids'
import { parseGradebook } from '@/domain/parse'
import { notesAfter } from '@/domain/removals'
import { applyTabOrder } from '@/domain/tabs'
import { type EntityMapName, type Gradebook, ENTITY_MAPS, holdsMarkingIn } from '@/domain/schema'

import { aGradebookWithSomethingEverywhere } from './a-gradebook-with-something-everywhere'
import { actions } from '@/store'

// Every rule in bring-together, over plain objects: no network, no clock, no store.
//
// Both copies are made with the real actions wherever a test is about removing something,
// because a removal in the app takes a cascade with it -- taking a child off a roster
// removes her marks, her screener results, her behavior records and her contacts -- and a
// merge tested against hand-made deletions would be tested against a document the app
// never produces.

const laptop = instant('2026-10-01T09:00:00.000Z')
const desktop = instant('2026-10-01T15:00:00.000Z')

type Edit = (draft: Gradebook) => void

// An edit as the app makes it, notes and all.
//
// The store writes a removal note for every row a change takes out, on the same commit,
// and the merge now reads those notes rather than inferring a removal from absence alone.
// So an edit made here with produce and nothing else is not a document the app produces:
// it is one where every deletion has lost its explanation, and a merge tested against it
// is tested against a case that cannot occur. Mirrors commit in gradebook-store.
const edited = (gb: Gradebook, edit: Edit, at: Instant = laptop): Gradebook => {
  const changed = produce(gb, edit)
  const notes = notesAfter(gb, changed, at)
  return notes === changed.removals
    ? changed
    : produce(changed, (draft) => {
        draft.removals = notes
      })
}

function twoClasses() {
  const base = buildSecondaryGradebook()
  const sections = Object.values(base.sections)
  const first = sections[0]
  const second = sections[1] ?? sections[0]
  if (first === undefined || second === undefined) throw new Error('fixture has no classes')
  return { base, first, second }
}

// One piece of work in a class, and a child on its roster.
function somethingToMark(gb: Gradebook, sectionId: SectionId) {
  const assignment = Object.values(gb.assignments).find((a) => a.sectionId === sectionId)
  const enrollment = Object.values(gb.enrollments).find((e) => e.sectionId === sectionId)
  if (assignment === undefined || enrollment === undefined)
    throw new Error('fixture has no work or nobody enrolled')
  return { assignment, studentId: enrollment.studentId, enrollment }
}

// A child, and one of each thing that can be recorded about her, so that a removal can be
// asked what it would take with it.
//
// The elementary fixture rather than the secondary one the other removal cases use: the
// behavior log and the contact log are only set up in that one, and a case built on a
// class with neither would pass by having nothing to lose.
type Recordable = {
  base: Gradebook
  sectionId: SectionId
  studentId: StudentId
  behaviorId: BehaviorId
  methodId: ContactMethodId
}

function somethingToRecord(): Recordable {
  const base = buildElementaryGradebook()
  const behavior = Object.values(base.behaviors)[0]
  if (behavior === undefined) throw new Error('fixture has no behavior to record')
  const sectionId = behavior.sectionId
  const enrollment = Object.values(base.enrollments).find((e) => e.sectionId === sectionId)
  const method = Object.values(base.contactMethods).find((m) => m.sectionId === sectionId)
  if (enrollment === undefined) throw new Error('fixture has nobody enrolled')
  if (method === undefined) throw new Error('fixture has no way to contact anyone')
  return {
    base,
    sectionId,
    studentId: enrollment.studentId,
    behaviorId: behavior.id,
    methodId: method.id,
  }
}

const mark =
  (studentId: StudentId, assignmentId: AssignmentId, value: number, at = laptop): Edit =>
  (draft) => {
    actions.applyScoreInput(
      draft,
      studentId,
      assignmentId,
      { kind: 'set', status: { kind: 'scored', value } },
      at,
    )
  }

function togetherOrThrow(outcome: BroughtTogether): Gradebook {
  if (outcome.kind !== 'together')
    throw new Error(
      outcome.kind === 'needsTheTeacher'
        ? `expected no questions, got: ${outcome.questions.map((q) => q.key).join(', ')}`
        : `expected a merge, got cannotBeDone: ${outcome.why.kind}`,
    )
  return outcome.gradebook
}

function questionsOf(outcome: BroughtTogether) {
  if (outcome.kind !== 'needsTheTeacher') throw new Error(`expected questions, got ${outcome.kind}`)
  return outcome.questions
}

// Work read against levels, with every mark on it a level that really exists, so the
// document is valid before either computer touches it.
//
// Getting that wrong made this test pass for the wrong reason for a while: converting the
// work to levels leaves the other children's points marks out of range, so the ancestor
// itself would not open, and of course no merge of two invalid copies is valid. The
// assertion held while proving nothing about the rule it named.
function workMarkedAgainstLevels() {
  const { base, first } = twoClasses()
  const { assignment } = somethingToMark(base, first.id)
  const scale = Object.values(base.scales).find(
    (s) => s.kind === 'mastery' && s.sectionId === first.id,
  )
  if (scale === undefined) throw new Error('no mastery scale in the fixture')
  const roster = Object.values(base.enrollments).filter((e) => e.sectionId === first.id)

  const valid = edited(base, (d) => {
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
  expect(parseGradebook(valid).isOk()).toBe(true)

  const marked = Object.values(valid.enrollments).find((e) => e.sectionId === first.id)
  if (marked === undefined) throw new Error('nobody is enrolled')
  return { base: valid, assignment, scale, studentId: marked.studentId }
}

describe('bringing two copies together', () => {
  it('drops a copy group left with one member in it', () => {
    // A holiday kept in two classes, with one of the two rows gone on one computer.
    //
    // The actions that remove rows tidy the group up as they go; a merge has to do it too,
    // because what it produces is a document nobody's actions built -- one copy's rows
    // chosen against another's -- and a group with one member left in it reads as kept in
    // several classes when it is kept in one.
    //
    // Deleted by hand rather than through removeSection, which prunes on its way out and
    // would leave this testing nothing.
    const base = buildElementaryGradebook()
    const shared = Object.values(base.dayPlans).filter((d) => d.copyGroupId !== undefined)
    const one = shared[0]
    if (one === undefined || shared.length < 2) throw new Error('the fixture shares no day off')

    // Rebuilt without that row rather than deleted out of a draft, which lint forbids by
    // key and which the merge itself never does either: what it holds are whole maps.
    const ours: Gradebook = {
      ...base,
      dayPlans: Object.fromEntries(
        Object.entries(base.dayPlans).filter(([key]) => key !== one.key),
      ),
    }
    const merged = togetherOrThrow(bringTogether(base, ours, ours))

    const left = Object.values(merged.dayPlans).filter((d) => d.copyGroupId === one.copyGroupId)
    expect(left).toHaveLength(0)
    const orphaned = Object.values(merged.dayPlans).filter(
      (d) => d.date === one.date && d.copyGroupId !== undefined,
    )
    expect(orphaned).toEqual([])
  })

  it('merges an afternoon of marking on each computer with nothing to ask', () => {
    // The case the whole feature exists for. Spelling on one computer, math on the other.
    const { base, first, second } = twoClasses()
    const here = somethingToMark(base, first.id)
    const there = somethingToMark(base, second.id)

    const ours = edited(base, mark(here.studentId, here.assignment.id, 18))
    const theirs = edited(base, mark(there.studentId, there.assignment.id, 20, desktop))

    const merged = togetherOrThrow(bringTogether(base, ours, theirs))

    expect(merged.scores[scoreKey(here.studentId, here.assignment.id)]?.status).toEqual({
      kind: 'scored',
      value: 18,
    })
    expect(merged.scores[scoreKey(there.studentId, there.assignment.id)]?.status).toEqual({
      kind: 'scored',
      value: 20,
    })
  })

  it('asks about one cell when the same cell was marked differently on both', () => {
    const { base, first } = twoClasses()
    const { studentId, assignment } = somethingToMark(base, first.id)

    const ours = edited(base, mark(studentId, assignment.id, 18))
    const theirs = edited(base, mark(studentId, assignment.id, 20, desktop))

    const asked = questionsOf(bringTogether(base, ours, theirs))

    expect(asked).toHaveLength(1)
    expect(asked[0]?.because).toEqual({
      kind: 'changedOnBoth',
      map: 'scores',
      id: scoreKey(studentId, assignment.id),
    })
  })

  // A class's tab bar is a field on the class like its name, and an array, so two
  // computers that arrange it differently disagree about that field. Worth stating: an
  // array compared loosely enough to call two different orders equal would let one
  // teacher's arrangement quietly win over the other's.
  it('asks when the bar was arranged differently on each computer', () => {
    const { base, first } = twoClasses()

    const ours = edited(base, (d) => {
      const section = d.sections[first.id]
      if (section !== undefined)
        section.tabs = applyTabOrder(section.tabs, ['reportCards', 'setup', 'grid'])
    })
    const theirs = edited(base, (d) => {
      const section = d.sections[first.id]
      if (section !== undefined) section.tabs = applyTabOrder(section.tabs, ['trends', 'setup'])
    })

    const asked = questionsOf(bringTogether(base, ours, theirs))
    expect(asked).toHaveLength(1)
    expect(asked[0]?.because).toEqual({ kind: 'changedOnBoth', map: 'sections', id: first.id })
  })

  it('says nothing when both computers arranged the bar the same way', () => {
    const { base, first } = twoClasses()
    const rearrange = (d: Gradebook) => {
      const section = d.sections[first.id]
      if (section !== undefined) section.tabs = applyTabOrder(section.tabs, ['trends', 'setup'])
    }
    const merged = togetherOrThrow(
      bringTogether(base, edited(base, rearrange), edited(base, rearrange)),
    )
    expect(merged.sections[first.id]?.tabs[0]?.tab).toBe('trends')
  })

  it('says nothing about a cell both computers marked the same', () => {
    // The stamps on the two rows differ, because each was typed at a different moment. That
    // is not a disagreement about the mark, and treating it as one would put a question on
    // the screen about two computers that agree.
    const { base, first } = twoClasses()
    const { studentId, assignment } = somethingToMark(base, first.id)

    const ours = edited(base, mark(studentId, assignment.id, 18))
    const theirs = edited(base, mark(studentId, assignment.id, 18, desktop))

    const merged = togetherOrThrow(bringTogether(base, ours, theirs))

    expect(merged.scores[scoreKey(studentId, assignment.id)]?.status).toEqual({
      kind: 'scored',
      value: 18,
    })
  })

  it('takes the changed copy when only one of them moved', () => {
    const { base, first } = twoClasses()
    const { studentId, assignment } = somethingToMark(base, first.id)
    const theirs = edited(base, mark(studentId, assignment.id, 20, desktop))

    const merged = togetherOrThrow(bringTogether(base, base, theirs))

    expect(merged.scores[scoreKey(studentId, assignment.id)]?.status).toEqual({
      kind: 'scored',
      value: 20,
    })
  })

  it('honors a removal nobody contradicted', () => {
    const { base, first } = twoClasses()
    const { studentId } = somethingToMark(base, first.id)
    const theirs = edited(base, (d) => {
      actions.removeStudentFromSection(d, first.id, studentId, desktop)
    })

    const merged = togetherOrThrow(bringTogether(base, base, theirs))

    expect(Object.values(merged.enrollments).some((e) => e.studentId === studentId)).toBe(false)
  })

  it('consults no timestamp: the older copy still wins where it is the one that moved', () => {
    // There is no newest-wins anywhere in here, and there must not be. A teacher's two
    // computers disagree about the time often enough, undo moves a stamp backwards, and a
    // copy sitting on a shut laptop is old by definition rather than wrong.
    const { base, first } = twoClasses()
    const { studentId, assignment } = somethingToMark(base, first.id)
    const longAgo = instant('2019-01-01T00:00:00.000Z')

    const theirs = edited(base, mark(studentId, assignment.id, 20, longAgo))
    const merged = togetherOrThrow(bringTogether(base, base, theirs))

    expect(merged.scores[scoreKey(studentId, assignment.id)]?.status).toEqual({
      kind: 'scored',
      value: 20,
    })
  })

  it('is the same answer run again on its own result', () => {
    // What makes it safe to hold a merged document on this computer before it has reached
    // the place it came from: the next round merges against an older ancestor and has to
    // arrive at the same document rather than a different one.
    const { base, first, second } = twoClasses()
    const here = somethingToMark(base, first.id)
    const there = somethingToMark(base, second.id)
    const ours = edited(base, mark(here.studentId, here.assignment.id, 18))
    const theirs = edited(base, mark(there.studentId, there.assignment.id, 20, desktop))

    const once = togetherOrThrow(bringTogether(base, ours, theirs))
    const twice = togetherOrThrow(bringTogether(base, once, theirs))

    expect(twice).toEqual(once)
  })

  it('still resolves when the copy they last agreed on is out of date', () => {
    // The agreed copy is not moved until a write lands, so a second round can be measured
    // against an ancestor that is older than either copy.
    const { base, first, second } = twoClasses()
    const here = somethingToMark(base, first.id)
    const there = somethingToMark(base, second.id)
    const ours = edited(base, mark(here.studentId, here.assignment.id, 18))
    const theirs = edited(base, mark(there.studentId, there.assignment.id, 20, desktop))
    const merged = togetherOrThrow(bringTogether(base, ours, theirs))

    // They mark something else again, while the ancestor stays where it was.
    const later = edited(theirs, mark(there.studentId, here.assignment.id, 11, desktop))
    const second2 = togetherOrThrow(bringTogether(base, merged, later))

    expect(second2.scores[scoreKey(here.studentId, here.assignment.id)]?.status).toEqual({
      kind: 'scored',
      value: 18,
    })
    expect(second2.scores[scoreKey(there.studentId, here.assignment.id)]?.status).toEqual({
      kind: 'scored',
      value: 11,
    })
  })
})

describe('a row added on each computer, in every map', () => {
  // The test that catches a map being left out of the walk altogether. Everything else in
  // this file could pass while a year of contact records quietly failed to survive a merge,
  // because nothing else looks at more than a handful of maps.
  it('keeps both, for every map a gradebook has', () => {
    // Over a document with something in every map, and it asserts at the end that it
    // really did try all of them: on the fixtures alone this swept eleven maps of
    // twenty-three and passed, which is precisely the sort of quiet half-coverage that
    // would let a whole map be dropped without a single red test.
    const base = aGradebookWithSomethingEverywhere()
    const swept: string[] = []

    for (const map of ENTITY_MAPS) {
      const rows = Object.entries(base[map] as Record<string, unknown>)
      const [firstId, firstRow] = rows[0] ?? []
      const [secondId, secondRow] = rows[1] ?? rows[0] ?? []
      if (firstId === undefined || secondId === undefined || firstId === secondId) continue

      // The ancestor has neither row; each copy has one of them. So each row is one the
      // other computer added, which is the case that has to survive for every map.
      const holding = (...ids: string[]): Gradebook => ({
        ...base,
        [map]: Object.fromEntries(rows.filter(([rowId]) => ids.includes(rowId))),
      })

      const neither = holding(
        ...Object.keys(base[map] as Record<string, unknown>).filter(
          (id) => id !== firstId && id !== secondId,
        ),
      )
      const oursHasFirst = holding(
        ...Object.keys(base[map] as Record<string, unknown>).filter((id) => id !== secondId),
      )
      const theirsHasSecond = holding(
        ...Object.keys(base[map] as Record<string, unknown>).filter((id) => id !== firstId),
      )

      const outcome = bringTogether(neither, oursHasFirst, theirsHasSecond)
      // Taking two rows out of a document by hand leaves whatever pointed at them dangling,
      // so for some maps the honest answer really is a question or a refusal. What must not
      // happen is a merge that says it worked and has lost one of the two rows.
      if (outcome.kind !== 'together') {
        swept.push(`${map} (${outcome.kind})`)
        continue
      }

      const merged = outcome.gradebook[map] as Record<string, unknown>
      expect(Object.keys(merged), `${map} lost the row this computer added`).toContain(firstId)
      expect(Object.keys(merged), `${map} lost the row the other computer added`).toContain(
        secondId,
      )
      expect(firstRow, `${map} first row`).toBeDefined()
      expect(secondRow, `${map} second row`).toBeDefined()
      swept.push(map)
    }

    expect(swept).toHaveLength(ENTITY_MAPS.length)
  })

  it('leaves every map of the document present', () => {
    const base = buildSecondaryGradebook()
    const { first } = twoClasses()
    const { studentId, assignment } = somethingToMark(base, first.id)
    const ours = edited(base, mark(studentId, assignment.id, 18))

    const merged = togetherOrThrow(bringTogether(base, ours, base))

    for (const map of ENTITY_MAPS) {
      expect(Object.keys(merged[map] as Record<string, unknown>), `${map} came back empty`).toEqual(
        Object.keys(base[map] as Record<string, unknown>),
      )
    }
  })
})

describe('an order', () => {
  it('is one question for the whole roster, not one per child', () => {
    const { base, first } = twoClasses()
    const roster = Object.values(base.enrollments)
      .filter((e) => e.sectionId === first.id)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((e) => e.studentId)
    expect(roster.length).toBeGreaterThan(2)

    const ours = edited(base, (d) => {
      actions.reorderRoster(d, first.id, [...roster].reverse(), laptop)
    })
    const theirs = edited(base, (d) => {
      const shuffled = [roster[1], roster[0], ...roster.slice(2)].filter(
        (id): id is (typeof roster)[number] => id !== undefined,
      )
      actions.reorderRoster(d, first.id, shuffled, desktop)
    })

    const asked = questionsOf(bringTogether(base, ours, theirs))

    expect(asked).toHaveLength(1)
    expect(asked[0]?.because).toEqual({
      kind: 'theOrderOf',
      map: 'enrollments',
      within: first.id,
    })
  })

  it('says nothing when only one computer reordered', () => {
    const { base, first } = twoClasses()
    const roster = Object.values(base.enrollments)
      .filter((e) => e.sectionId === first.id)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((e) => e.studentId)

    const ours = edited(base, (d) => {
      actions.reorderRoster(d, first.id, [...roster].reverse(), laptop)
    })

    const merged = togetherOrThrow(bringTogether(base, ours, base))
    const after = Object.values(merged.enrollments)
      .filter((e) => e.sectionId === first.id)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((e) => e.studentId)

    expect(after).toEqual([...roster].reverse())
  })

  it('says nothing when each computer simply added a child', () => {
    // The correction this rule needed. Two appends are not a reordering, and comparing
    // every surviving row rather than the ones all three copies share would have called
    // them one and asked a teacher about a roster neither computer rearranged.
    const { base, first } = twoClasses()

    const ours = edited(base, (d) => {
      actions.addStudents(d, first.id, [{ firstName: 'Ada', lastName: 'Ng' }], laptop)
    })
    const theirs = edited(base, (d) => {
      actions.addStudents(d, first.id, [{ firstName: 'Bo', lastName: 'Fell' }], desktop)
    })

    const merged = togetherOrThrow(bringTogether(base, ours, theirs))

    const names = Object.values(merged.students).map((s) => s.firstName)
    expect(names).toContain('Ada')
    expect(names).toContain('Bo')
  })
})

describe('two rows appended to one list on two computers', () => {
  const numbersIn = (gb: Gradebook, sectionId: SectionId): number[] =>
    Object.values(gb.enrollments)
      .filter((e) => e.sectionId === sectionId)
      .map((e) => e.sortOrder)

  it('leaves the list in one order rather than two rows claiming one place', () => {
    // Both computers gave their new child the number after the last one, because that is
    // what adding does. The merge keeps both children, and until this rule the roster held
    // two rows saying they were in the same place -- which draws differently on the two
    // computers, since all that separates them there is the order the keys happen to sit
    // in, and no amount of syncing settles it.
    const { base, first } = twoClasses()

    const ours = edited(base, (d) => {
      actions.addStudents(d, first.id, [{ firstName: 'Ada', lastName: 'Ng' }], laptop)
    })
    const theirs = edited(base, (d) => {
      actions.addStudents(d, first.id, [{ firstName: 'Bo', lastName: 'Fell' }], desktop)
    })

    const merged = togetherOrThrow(bringTogether(base, ours, theirs))

    const numbers = numbersIn(merged, first.id)
    expect(new Set(numbers).size).toBe(numbers.length)
  })

  it('reaches the same order on both computers, which is the whole point of settling it', () => {
    // The two run this separately, each with its own copy as the one on this computer, so
    // an arrangement that depended on which side a row came from would leave the laptop and
    // the desktop holding two different rosters and calling it agreement.
    const { base, first } = twoClasses()

    const ours = edited(base, (d) => {
      actions.addStudents(d, first.id, [{ firstName: 'Ada', lastName: 'Ng' }], laptop)
    })
    const theirs = edited(base, (d) => {
      actions.addStudents(d, first.id, [{ firstName: 'Bo', lastName: 'Fell' }], desktop)
    })

    const onTheLaptop = togetherOrThrow(bringTogether(base, ours, theirs))
    const onTheDesktop = togetherOrThrow(bringTogether(base, theirs, ours))

    const named = (gb: Gradebook): string[] =>
      Object.values(gb.enrollments)
        .filter((e) => e.sectionId === first.id)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((e) => gb.students[e.studentId]?.firstName ?? '?')

    expect(named(onTheLaptop)).toEqual(named(onTheDesktop))
  })

  it('leaves the numbers alone where nothing is claiming one place twice', () => {
    // Only a scope holding two rows on one number is renumbered, and the gaps are left in.
    //
    // Taking a child off a roster leaves a hole where her number was, so gaps are the
    // ordinary state of these lists rather than damage. Closing them up would rewrite rows
    // in a list neither computer touched -- and a row this merge rewrote is a row the other
    // copy does not hold, which is a difference to settle on the next round that nobody
    // made.
    const { base: fixture, first } = twoClasses()
    const roster = Object.values(fixture.enrollments)
      .filter((e) => e.sectionId === first.id)
      .sort((a, b) => a.sortOrder - b.sortOrder)
    expect(roster.length).toBeGreaterThan(1)
    const base = produce(fixture, (d) => {
      roster.forEach((enrollment, index) => {
        const row = d.enrollments[enrollment.id]
        if (row !== undefined) row.sortOrder = index * 4 + 1
      })
    })

    const merged = togetherOrThrow(bringTogether(base, base, base))

    for (const enrollment of roster)
      expect(merged.enrollments[enrollment.id]?.sortOrder).toBe(
        base.enrollments[enrollment.id]?.sortOrder,
      )
  })
})

describe('something removed that the other computer leaned on', () => {
  it('asks, and the question owns the roster row that went with her', () => {
    const { base, first } = twoClasses()
    const { studentId, assignment } = somethingToMark(base, first.id)

    // She is taken off the roster there, which takes her marks with her; here, a mark is
    // entered for her.
    const theirs = edited(base, (d) => {
      actions.removeStudentFromSection(d, first.id, studentId, desktop)
    })
    const ours = edited(base, mark(studentId, assignment.id, 18))

    const asked = questionsOf(bringTogether(base, ours, theirs))
    const aboutHer = asked.find(
      (q) => q.because.kind === 'removedButLeanedOn' && q.because.id === studentId,
    )

    expect(aboutHer, `asked instead: ${asked.map((q) => q.key).join(', ')}`).toBeDefined()
    expect(aboutHer?.cells.map((cell) => cell.map)).toContain('enrollments')
  })

  it('keeps her, and her marks, rather than a document that would not open', () => {
    // This used to re-parse a document that came out of parseGradebook and assert it was
    // valid, which it cannot fail to be, inside a branch where the other assertion was
    // already true. It passed with the whole backstop disabled.
    const { base, first } = twoClasses()
    const { studentId, assignment } = somethingToMark(base, first.id)
    const theirs = edited(base, (d) => {
      actions.removeStudentFromSection(d, first.id, studentId, desktop)
    })
    const ours = edited(base, mark(studentId, assignment.id, 18))

    const asked = questionsOf(bringTogether(base, ours, theirs))
    const aboutHer = asked.find((q) => q.because.kind === 'removedButLeanedOn')
    if (aboutHer === undefined) throw new Error('expected a question about the removal')

    const kept = togetherOrThrow(
      bringTogether(base, ours, theirs, new Map([[aboutHer.key, 'here']])),
    )

    // She is back, her roster row with her, and the mark is where it was put.
    expect(kept.students[studentId]).toBeDefined()
    expect(Object.values(kept.enrollments).some((e) => e.studentId === studentId)).toBe(true)
    expect(kept.scores[scoreKey(studentId, assignment.id)]?.status).toEqual({
      kind: 'scored',
      value: 18,
    })
  })
})

describe('two copies that are not two copies', () => {
  it('refuses two different gradebooks rather than combining them', () => {
    const base = buildSecondaryGradebook()
    const somebodyElses = edited(base, (d) => {
      d.meta.documentId = 'aaaaaaaaaaaa' as never
    })

    const outcome = bringTogether(base, base, somebodyElses)

    expect(outcome.kind).toBe('cannotBeDone')
    expect(outcome.kind === 'cannotBeDone' && outcome.why.kind).toBe('differentGradebooks')
  })
})

describe('an answer', () => {
  it('settles the question it was given to', () => {
    const { base, first } = twoClasses()
    const { studentId, assignment } = somethingToMark(base, first.id)
    const ours = edited(base, mark(studentId, assignment.id, 18))
    const theirs = edited(base, mark(studentId, assignment.id, 20, desktop))
    const asked = questionsOf(bringTogether(base, ours, theirs))
    const only = asked[0]
    if (only === undefined) throw new Error('expected a question')

    const answers = new Map<string, Side>([[only.key, 'there']])
    const merged = togetherOrThrow(bringTogether(base, ours, theirs, answers))

    expect(merged.scores[scoreKey(studentId, assignment.id)]?.status).toEqual({
      kind: 'scored',
      value: 20,
    })
  })

  it('is gone when the teacher settled that row by hand in the meantime', () => {
    // The notice does not stop them marking while they decide, so an answer arrives against
    // a document that has moved on. Their own typing is the answer in that case.
    const { base, first } = twoClasses()
    const { studentId, assignment } = somethingToMark(base, first.id)
    const ours = edited(base, mark(studentId, assignment.id, 18))
    const theirs = edited(base, mark(studentId, assignment.id, 20, desktop))
    const asked = questionsOf(bringTogether(base, ours, theirs))
    const only = asked[0]
    if (only === undefined) throw new Error('expected a question')

    // They type the other computer's value themselves, which settles it.
    const sinceThen = edited(ours, mark(studentId, assignment.id, 20))
    const merged = togetherOrThrow(bringTogether(base, sinceThen, theirs))

    expect(merged.scores[scoreKey(studentId, assignment.id)]?.status).toEqual({
      kind: 'scored',
      value: 20,
    })
  })
})

describe('the same thing made on both computers', () => {
  it('settles one child enrolled in one class twice, with no question at all', () => {
    // Two computers can each put the same child into the same class, and the document may
    // hold only one of those enrollments. Nothing anywhere refers to an enrollment by its
    // id, so dropping one orphans nothing -- and the two say the same child is in the same
    // class by definition, which is why this needs no question.
    const { base, first, second } = twoClasses()
    const student = Object.values(base.students).find(
      (s) =>
        !Object.values(base.enrollments).some(
          (e) => e.sectionId === second.id && e.studentId === s.id,
        ),
    )
    if (student === undefined) throw new Error('every child is already in both classes')

    const ours = edited(base, (d) => {
      actions.enrollStudent(d, second.id, student.id, laptop)
    })
    const theirs = edited(base, (d) => {
      actions.enrollStudent(d, second.id, student.id, desktop)
    })

    const merged = togetherOrThrow(bringTogether(base, ours, theirs))

    const inThatClass = Object.values(merged.enrollments).filter(
      (e) => e.sectionId === second.id && e.studentId === student.id,
    )
    expect(inThatClass).toHaveLength(1)
    expect(first.id).toBeDefined()
  })

  it('keeps both copies of the same imported work, and every mark on them', () => {
    // The obvious thing here was to ask, and it would have been wrong: one of the two
    // answers has to drop an assignment, and dropping an assignment drops the marks on it.
    const { base, first } = twoClasses()
    const { assignment, studentId } = somethingToMark(base, first.id)
    const fromClassroom = { system: 'googleClassroom' as const, externalId: 'course-1-work-9' }

    const alsoImported =
      (title: string, at: typeof laptop): Edit =>
      (d) => {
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

    const ours = edited(base, alsoImported('Quiz 9 (mine)', laptop))
    const theirs = edited(base, alsoImported('Quiz 9 (theirs)', desktop))

    const merged = togetherOrThrow(bringTogether(base, ours, theirs))

    const both = Object.values(merged.assignments).filter((a) => a.title.startsWith('Quiz 9'))
    expect(both).toHaveLength(2)
    // Every mark survives, which is the whole reason for doing it this way.
    expect(
      Object.values(merged.scores).filter((s) => both.some((a) => a.id === s.assignmentId)),
    ).toHaveLength(2)
    // And only one of them still claims the Classroom work, so the document opens.
    expect(both.filter((a) => a.source !== undefined)).toHaveLength(1)
  })
})

describe('a value the gradebook keeps about itself', () => {
  it('asks when the gradebook was renamed on both computers', () => {
    const { base } = twoClasses()
    const ours = edited(base, (d) => {
      d.meta.name = 'Room 3, mine'
    })
    const theirs = edited(base, (d) => {
      d.meta.name = 'Room 3, theirs'
    })

    const asked = questionsOf(bringTogether(base, ours, theirs))

    expect(asked.map((q) => q.because)).toEqual([
      { kind: 'aThingAboutTheGradebook', field: 'name' },
    ])
  })

  it('says nothing about a name only one of them changed', () => {
    const { base } = twoClasses()
    const theirs = edited(base, (d) => {
      d.meta.name = 'Room 3'
    })

    expect(togetherOrThrow(bringTogether(base, base, theirs)).meta.name).toBe('Room 3')
  })
})

describe('two questions about two different things are two questions', () => {
  it('does not answer one list by answering another in the same class', () => {
    // What a question is recorded against is a key, and a key that left out the map read
    // the same for every list within one class: reordering the subjects and the categories
    // on both computers made two questions with one key between them, so answering either
    // answered both -- and a teacher who chose their own arrangement of one list had the
    // other computer's arrangement of the other applied without being asked.
    const base = aGradebookWithSomethingEverywhere()
    const inOrder = (rows: readonly { sortOrder: number; id: string }[]): string[] =>
      [...rows].sort((a, b) => a.sortOrder - b.sortOrder).map((row) => row.id)
    // A class that has two of each, rather than the first one in the document: what this is
    // about is two lists within one class, so a class with one subject in it proves nothing.
    const section = Object.values(base.sections).find(
      (one) =>
        Object.values(base.subjects).filter((s) => s.sectionId === one.id).length > 1 &&
        Object.values(base.categories).filter((c) => c.sectionId === one.id).length > 1,
    )
    if (section === undefined) throw new Error('no class has two subjects and two categories')
    const subjects = inOrder(Object.values(base.subjects).filter((s) => s.sectionId === section.id))
    const categories = inOrder(
      Object.values(base.categories).filter((c) => c.sectionId === section.id),
    )

    const ours = edited(base, (d) => {
      actions.reorderSubjects(d, [...subjects].reverse() as SubjectId[], laptop)
      actions.reorderCategories(d, [...categories].reverse() as CategoryId[], laptop)
    })
    const theirOrder = <T>(ids: readonly T[]): T[] =>
      [ids[1], ids[0], ...ids.slice(2)].filter((id): id is T => id !== undefined)
    const theirs = edited(base, (d) => {
      actions.reorderSubjects(d, theirOrder(subjects) as SubjectId[], desktop)
      actions.reorderCategories(d, theirOrder(categories) as CategoryId[], desktop)
    })

    const asked = questionsOf(bringTogether(base, ours, theirs))

    expect(asked).toHaveLength(2)
    expect(new Set(asked.map((q) => q.key)).size).toBe(2)

    // And one answer settles one of them, leaving the other still to be asked.
    const key = asked[0]?.key
    if (key === undefined) throw new Error('no question to answer')
    const after = bringTogether(base, ours, theirs, new Map<string, Side>([[key, 'there']]))
    expect(questionsOf(after)).toHaveLength(1)
  })
})

describe('the handful of things a gradebook says about itself', () => {
  // Not a row, so none of the twelve cases above reaches it, and every one of these values
  // is settled by a line of its own. That is the whole reason this block exists: a line
  // written by hand and never tried is a line that can take the wrong copy's value, or
  // silently take neither, with every other test in this file still green.

  const withMeta = (gb: Gradebook, edit: (draft: Gradebook) => void): Gradebook => produce(gb, edit)

  it('honors the answer to a question about the name', () => {
    const base = aGradebookWithSomethingEverywhere()
    const ours = withMeta(base, (d) => {
      d.meta.name = 'Room 12'
    })
    const theirs = withMeta(base, (d) => {
      d.meta.name = 'Grade 4 Blue'
    })

    const asked = questionsOf(bringTogether(base, ours, theirs))
    const key = asked[0]?.key
    if (key === undefined) throw new Error('no question to answer')

    const here = togetherOrThrow(
      bringTogether(base, ours, theirs, new Map<string, Side>([[key, 'here']])),
    )
    const there = togetherOrThrow(
      bringTogether(base, ours, theirs, new Map<string, Side>([[key, 'there']])),
    )

    expect(here.meta.name).toBe('Room 12')
    expect(there.meta.name).toBe('Grade 4 Blue')
  })

  it('takes the school year the one computer that changed it chose', () => {
    const base = aGradebookWithSomethingEverywhere()
    const theirs = withMeta(base, (d) => {
      d.schoolYear = '2027-2028'
    })

    expect(togetherOrThrow(bringTogether(base, base, theirs)).schoolYear).toBe('2027-2028')
    expect(togetherOrThrow(bringTogether(base, theirs, base)).schoolYear).toBe('2027-2028')
  })

  it('asks about a school year the two computers set differently, and honors the answer', () => {
    const base = aGradebookWithSomethingEverywhere()
    const ours = withMeta(base, (d) => {
      d.schoolYear = '2027-2028'
    })
    const theirs = withMeta(base, (d) => {
      d.schoolYear = '2028-2029'
    })

    const asked = questionsOf(bringTogether(base, ours, theirs))
    expect(asked).toHaveLength(1)
    expect(asked[0]?.because).toEqual({ kind: 'aThingAboutTheGradebook', field: 'schoolYear' })

    const key = asked[0]?.key
    if (key === undefined) throw new Error('no question to answer')
    const there = togetherOrThrow(
      bringTogether(base, ours, theirs, new Map<string, Side>([[key, 'there']])),
    )
    expect(there.schoolYear).toBe('2028-2029')
  })

  it('takes the way of teaching the one computer that changed it chose', () => {
    const base = aGradebookWithSomethingEverywhere()
    const shape = base.teachingShape
    const other =
      shape === 'oneClassManySubjects' ? 'manyClassesOneSubject' : 'oneClassManySubjects'
    const theirs = withMeta(base, (d) => {
      d.teachingShape = other
    })

    expect(togetherOrThrow(bringTogether(base, base, theirs)).teachingShape).toBe(other)
    expect(togetherOrThrow(bringTogether(base, theirs, base)).teachingShape).toBe(other)
  })

  it('keeps the day the gradebook was started, whatever either copy says', () => {
    // Neither copy restarted the year, so this is the ancestor's and nothing else. Taken
    // from a copy instead, a gradebook that was opened on a computer whose clock is wrong
    // would carry that date for the rest of its life.
    const base = aGradebookWithSomethingEverywhere()
    const started = base.meta.createdAt
    const ours = withMeta(base, (d) => {
      d.meta.createdAt = instant('2020-01-01T00:00:00.000Z')
      d.meta.name = 'Room 12'
    })
    const theirs = withMeta(base, (d) => {
      d.meta.createdAt = instant('2031-01-01T00:00:00.000Z')
    })

    expect(togetherOrThrow(bringTogether(base, ours, theirs)).meta.createdAt).toBe(started)
  })

  it('never moves the last-changed stamp backwards against either copy', () => {
    // It orders nothing and is only ever printed, so it is not a tiebreaker and not a
    // question. What it must not be is earlier than something a teacher can see happened.
    const base = aGradebookWithSomethingEverywhere()
    const ours = withMeta(base, (d) => {
      d.meta.updatedAt = instant('2026-10-01T09:00:00.000Z')
      d.meta.name = 'Room 12'
    })
    const theirs = withMeta(base, (d) => {
      d.meta.updatedAt = instant('2026-10-01T15:00:00.000Z')
    })

    expect(togetherOrThrow(bringTogether(base, ours, theirs)).meta.updatedAt).toBe(
      instant('2026-10-01T15:00:00.000Z'),
    )
    expect(togetherOrThrow(bringTogether(base, theirs, ours)).meta.updatedAt).toBe(
      instant('2026-10-01T15:00:00.000Z'),
    )
  })

  it('keeps the later backup, and the one backup there is when only one copy has one', () => {
    // News about one copy rather than a difference anybody made. A teacher who backed up on
    // the desktop this morning and opens the laptop is owed the true answer, and the laptop
    // saying the gradebook has never been backed up is what the banner reads to decide
    // whether to worry them.
    const base = aGradebookWithSomethingEverywhere()
    const morning = instant('2026-10-01T09:00:00.000Z')
    const afternoon = instant('2026-10-01T15:00:00.000Z')
    const clean = withMeta(base, (d) => {
      delete d.meta.lastBackupAt
    })
    const early = withMeta(clean, (d) => {
      d.meta.lastBackupAt = morning
    })
    const late = withMeta(clean, (d) => {
      d.meta.lastBackupAt = afternoon
    })

    expect(togetherOrThrow(bringTogether(clean, early, late)).meta.lastBackupAt).toBe(afternoon)
    expect(togetherOrThrow(bringTogether(clean, late, early)).meta.lastBackupAt).toBe(afternoon)
    expect(togetherOrThrow(bringTogether(clean, clean, late)).meta.lastBackupAt).toBe(afternoon)
    expect(togetherOrThrow(bringTogether(clean, late, clean)).meta.lastBackupAt).toBe(afternoon)
  })
})

describe('what it will not attempt', () => {
  it('asks about a mark and a scale that no longer agree, rather than giving up', () => {
    // A mark against levels is a position in the scale, and the schema checks it against
    // how many levels there are. Shortening the scale on one computer while the other
    // marks the top level is two rows that are each perfectly good on their own -- and
    // the pair is what is wrong, which no whole-row comparison can see.
    //
    // This used to be the end of the road: the whole-document choice, for the most
    // ordinary afternoon there is.
    const { base, assignment, scale, studentId } = workMarkedAgainstLevels()

    const ours = edited(base, mark(studentId, assignment.id, scale.levels.length - 1))
    const theirs = edited(base, (d) => {
      const theirScale = d.scales[scale.id]
      if (theirScale !== undefined) theirScale.levels = theirScale.levels.slice(0, 2)
    })

    const asked = questionsOf(bringTogether(base, ours, theirs))

    const aboutThePair = asked.find((q) => q.because.kind === 'doNotAgreeWithEachOther')
    expect(aboutThePair, `asked instead: ${asked.map((q) => q.key).join(', ')}`).toBeDefined()
    // The question names the mark and the scale together, because settling it takes both
    // from one side or the other.
    expect(aboutThePair?.cells.map((cell) => cell.map)).toContain('scales')
    expect(aboutThePair?.answers).toEqual(['here', 'there'])
  })

  it('keeps the mark and the scale that fits it when that question is answered', () => {
    const { base, assignment, scale, studentId } = workMarkedAgainstLevels()
    const ours = edited(base, mark(studentId, assignment.id, scale.levels.length - 1))
    const theirs = edited(base, (d) => {
      const theirScale = d.scales[scale.id]
      if (theirScale !== undefined) theirScale.levels = theirScale.levels.slice(0, 2)
    })
    const asked = questionsOf(bringTogether(base, ours, theirs))
    const answers = new Map(asked.map((q) => [q.key, q.answers[0] ?? 'here'] as const))

    const settled = togetherOrThrow(bringTogether(base, ours, theirs, answers))

    expect(settled.scores[scoreKey(studentId, assignment.id)]?.status).toEqual({
      kind: 'scored',
      value: scale.levels.length - 1,
    })
    expect(settled.scales[scale.id]?.levels).toHaveLength(scale.levels.length)
  })

  it('does not offer, or honor, an answer that would erase marking', () => {
    // Accepting the removal would take the marks entered here with it. There is nothing a
    // teacher gains from a button that does that, so it is not among the answers -- and
    // passing it anyway changes nothing, because the promise is kept by the merge rather
    // than by whatever asks it.
    const { base, first } = twoClasses()
    const { studentId, assignment } = somethingToMark(base, first.id)
    const theirs = edited(base, (d) => {
      actions.removeStudentFromSection(d, first.id, studentId, desktop)
    })
    const ours = edited(base, mark(studentId, assignment.id, 18))

    const asked = questionsOf(bringTogether(base, ours, theirs))
    const aboutHer = asked.find((q) => q.because.kind === 'removedButLeanedOn')
    if (aboutHer === undefined) throw new Error('expected a question about the removal')

    expect(aboutHer.answers).toEqual(['here'])

    const insisted = bringTogether(base, ours, theirs, new Map([[aboutHer.key, 'there']]))
    const stillAsked = questionsOf(insisted)

    expect(stillAsked.map((q) => q.key)).toContain(aboutHer.key)
  })

  // Marking is wider than a score, and this is the part that was wrong.
  //
  // Taking a child off a roster removes her marks, her screener results, her behavior
  // records, her contacts and her answers in every column -- the cascade this file's own
  // header describes. The promise was kept for the first two and not for the rest, so the
  // incident that the two-copy work was written to answer -- a class set of benchmark
  // scores, four behavior records and three parent conversations -- was still half
  // possible through this door afterwards.
  //
  // One case per map so that a failure names which kind of row went, rather than saying
  // only that something did.
  const alsoMarking: readonly { map: EntityMapName; record: (r: Recordable) => Edit }[] = [
    {
      map: 'behaviorRecords',
      record:
        ({ studentId, behaviorId }) =>
        (d) => {
          actions.addBehaviorRecord(
            d,
            { studentId, behaviorIds: [behaviorId], date: calendarDate('2026-10-01') },
            laptop,
          )
        },
    },
    {
      map: 'contactRecords',
      record:
        ({ studentId, methodId }) =>
        (d) => {
          actions.addContactRecord(
            d,
            {
              studentId,
              methodId,
              date: calendarDate('2026-10-01'),
              note: 'Called home about reading',
            },
            laptop,
          )
        },
    },
  ]

  for (const { map, record } of alsoMarking) {
    it(`does not offer an answer that would erase ${map}`, () => {
      const recordable = somethingToRecord()
      const { base, sectionId } = recordable
      const theirs = edited(base, (d) => {
        actions.removeStudentFromSection(d, sectionId, recordable.studentId, desktop)
      })
      const ours = edited(base, record(recordable))

      // The row really is there to be lost, or the case below proves nothing.
      expect(Object.keys(ours[map]).length).toBeGreaterThan(Object.keys(base[map]).length)

      const asked = questionsOf(bringTogether(base, ours, theirs))
      const aboutHer = asked.find((q) => q.because.kind === 'removedButLeanedOn')
      if (aboutHer === undefined) throw new Error('expected a question about the removal')

      expect(aboutHer.answers).toEqual(['here'])
    })
  }

  it('counts every kind of row a teacher cannot write again as marking', () => {
    // Pinned rather than derived, because there is nothing to derive it from: which rows
    // are irreplaceable is a judgement about what the app is for, not a fact about the
    // schema. What this catches is the judgement being narrowed by accident -- which is
    // exactly how the old two-map list came to leave out the behavior records and parent
    // conversations a teacher had already lost once.
    //
    // Adding a map to the schema does not fail here; it fails at holdsMarking, where the
    // compiler asks the question. This is for changing an answer already given.
    const marking = ENTITY_MAPS.filter(holdsMarkingIn)

    expect([...marking].sort()).toEqual([
      'behaviorRecords',
      'benchmarkResults',
      'contactRecords',
      'lessons',
      'listEntries',
      'reportCards',
      'scores',
    ])
  })
})

describe('one question per thing the teacher did', () => {
  it('does not also ask about a mark the removal would have taken', () => {
    // Taking a child off a roster removes her marks with her, so a mark entered for her
    // here came up twice: once as itself, changed here and removed there, and once as one
    // of the reasons she cannot simply be removed. The smaller of the two is unanswerable
    // on its own -- settling it either way says nothing about whether she is on the roster
    // -- and it offered a button that would have deleted the mark.
    const { base, first } = twoClasses()
    const { studentId, assignment } = somethingToMark(base, first.id)
    const ours = edited(base, mark(studentId, assignment.id, 18))
    const theirs = edited(base, (d) => {
      actions.removeStudentFromSection(d, first.id, studentId, desktop)
    })

    const asked = questionsOf(bringTogether(base, ours, theirs))

    expect(asked.map((q) => q.because.kind)).toEqual(['removedButLeanedOn'])
    // And the one question that is left is the one that names the child.
    expect(asked[0]?.because.kind === 'removedButLeanedOn' && asked[0].because.id).toBe(studentId)
  })
})

describe('a question is never asked where both answers reach the same result', () => {
  it('says nothing when both computers put the roster in the same order', () => {
    // The most expensive mistake this file had. The only caller accepts nothing but a
    // clean merge, so this one pointless question threw away the whole afternoon and put
    // the choose-one-copy notice back up -- for two computers that agreed.
    const { base, first } = twoClasses()
    const roster = Object.values(base.enrollments)
      .filter((e) => e.sectionId === first.id)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((e) => e.studentId)
    const theSameNewOrder = [...roster].reverse()

    const ours = edited(base, (d) => {
      actions.reorderRoster(d, first.id, theSameNewOrder, laptop)
    })
    const theirs = edited(base, (d) => {
      actions.reorderRoster(d, first.id, theSameNewOrder, desktop)
    })

    const merged = togetherOrThrow(bringTogether(base, ours, theirs))

    expect(
      Object.values(merged.enrollments)
        .filter((e) => e.sectionId === first.id)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((e) => e.studentId),
    ).toEqual(theSameNewOrder)
  })
})

// A report a teacher set up, and a card for one child on it made separately on each
// computer. One helper rather than four near-identical ones, because the four tests below
// differ only in what the two cards say.
function aReportWithACardOnEachComputer(saying: { here: string; there: string }) {
  const { base, first } = twoClasses()
  const student = Object.values(base.students)[0]
  const subject = Object.values(base.subjects).find((s) => s.sectionId === first.id)
  if (student === undefined || subject === undefined) throw new Error('the fixture is too thin')

  const reportId = newId.report()
  const withReport = edited(base, (d) => {
    d.reports[reportId] = {
      id: reportId,
      sectionId: first.id,
      name: 'Autumn report',
      startDate: '2026-09-01' as never,
      endDate: '2026-12-18' as never,
      includes: {
        grades: true,
        standards: false,
        categories: false,
        benchmarks: false,
        behaviors: false,
        contacts: false,
      },
      sortOrder: 0,
    }
  })
  const cardSaying = (comment: string, at: Instant): Gradebook =>
    edited(withReport, (d) => {
      const id = newId.reportCard()
      d.reportCards[id] = {
        id,
        studentId: student.id,
        reportId,
        subjects: [{ subjectId: subject.id, comment }],
        updatedAt: at,
      }
    })

  return {
    base: withReport,
    ours: cardSaying(saying.here, laptop),
    theirs: cardSaying(saying.there, desktop),
  }
}

describe('one report card for one child, made on both computers', () => {
  const different = { here: 'Reads beautifully aloud.', there: 'A quiet term, much improved.' }

  it('keeps one without asking when the two say the same thing', () => {
    const said = 'Reads beautifully aloud.'
    const { base, ours, theirs } = aReportWithACardOnEachComputer({ here: said, there: said })

    const merged = togetherOrThrow(bringTogether(base, ours, theirs))

    expect(Object.values(merged.reportCards)).toHaveLength(1)
    expect(Object.values(merged.reportCards)[0]?.subjects[0]?.comment).toBe(said)
  })

  it('asks when they say different things, because somebody wrote both by hand', () => {
    const { base, ours, theirs } = aReportWithACardOnEachComputer(different)

    const asked = questionsOf(bringTogether(base, ours, theirs))

    expect(asked.map((q) => q.because.kind)).toEqual(['madeOnBothComputers'])
    expect(asked[0]?.answers).toEqual(['here', 'there'])
    // Both cards come along, or the notice cannot say which two it means.
    expect(asked[0]?.cells).toHaveLength(2)
  })

  it('keeps this computer while the question stands, and never both', () => {
    const { base, ours, theirs } = aReportWithACardOnEachComputer(different)

    const outcome = bringTogether(base, ours, theirs)
    if (outcome.kind !== 'needsTheTeacher') throw new Error('expected a question')

    // Nothing is applied while a question stands, but the provisional document the later
    // rules read must hold one card rather than two, or the schema's own reckoning of a
    // card would be built on a document no teacher will ever see.
    expect(outcome.questions).toHaveLength(1)
  })

  it('honors an answer either way', () => {
    const { base, ours, theirs } = aReportWithACardOnEachComputer(different)
    const only = questionsOf(bringTogether(base, ours, theirs))[0]
    if (only === undefined) throw new Error('expected a question')

    const keptHere = togetherOrThrow(
      bringTogether(base, ours, theirs, new Map([[only.key, 'here']])),
    )
    const keptThere = togetherOrThrow(
      bringTogether(base, ours, theirs, new Map([[only.key, 'there']])),
    )

    expect(Object.values(keptHere.reportCards)[0]?.subjects[0]?.comment).toBe(different.here)
    expect(Object.values(keptThere.reportCards)[0]?.subjects[0]?.comment).toBe(different.there)
    expect(Object.values(keptHere.reportCards)).toHaveLength(1)
    expect(Object.values(keptThere.reportCards)).toHaveLength(1)
  })
})

describe('the order the winning copy chose is the order the merge writes', () => {
  // Every test above this one had the winning order arrive by accident.
  //
  // sortOrder is left out of the comparison that decides which row to take, so a copy that
  // only reordered a list holds rows whose bodies are identical to this computer's, and the
  // entity rule takes this computer's -- numbers and all. Where this computer is the one
  // that reordered, that is the right answer and the order rule has nothing left to do,
  // which is why deleting the renumbering entirely left the suite green. Where the other
  // computer is the one that reordered, the renumbering is the only thing that carries
  // their arrangement across, and without it a teacher who dragged a roster on the desktop
  // would open the laptop the next morning and find the roster exactly as it was.

  // One scope of an ordered list with at least two rows in it, and the two rows swapped.
  // Swapping is enough to be a reordering and changes nothing else, so the entity rule sees
  // two identical bodies and the order rule is the only thing that can carry it.
  function swapTwo(gb: Gradebook, list: OrderedList): { after: Gradebook; wanted: string[] } {
    const rows = gb[list.map] as Record<string, { sortOrder: number }>
    const scopeOf = (id: string): string =>
      list.within === undefined
        ? ''
        : String((rows[id] as unknown as Record<string, unknown>)[list.within])
    const byScope = new Map<string, string[]>()
    for (const id of Object.keys(rows)) {
      const scope = scopeOf(id)
      byScope.set(scope, [...(byScope.get(scope) ?? []), id])
    }
    const found = [...byScope.values()]
      .map((ids) => ids.sort((a, b) => (rows[a]?.sortOrder ?? 0) - (rows[b]?.sortOrder ?? 0)))
      .find((ids) => ids.length >= 2)
    if (found === undefined)
      throw new Error(`nothing in ${list.map} has two rows in one scope to reorder`)

    const [first, second, ...rest] = found
    if (first === undefined || second === undefined) throw new Error('unreachable')
    const wanted = [second, first, ...rest]
    const after = produce(gb, (draft) => {
      const drafted = draft[list.map] as Record<string, { sortOrder: number }>
      wanted.forEach((id, index) => {
        const row = drafted[id]
        if (row !== undefined) row.sortOrder = index
      })
    })
    return { after, wanted }
  }

  const orderIn = (gb: Gradebook, list: OrderedList, wanted: readonly string[]): string[] => {
    const rows = gb[list.map] as Record<string, { sortOrder: number }>
    return [...wanted].sort((a, b) => (rows[a]?.sortOrder ?? 0) - (rows[b]?.sortOrder ?? 0))
  }

  // Every map whose rows carry an order, read off a document rather than taken from the
  // table under test. The first version of this walked ORDERED_LISTS, which cannot fail
  // the way it needs to: an entry deleted from the table is one the loop stops visiting,
  // so the sweep went green over thirteen lists and said nothing about the fourteenth.
  const mapsWithAnOrder = (gb: Gradebook): readonly EntityMapName[] =>
    ENTITY_MAPS.filter((map) =>
      Object.values(gb[map] as Record<string, Record<string, unknown>>).some(
        (row) => typeof row['sortOrder'] === 'number',
      ),
    )

  it('is told about every list in the gradebook that has one', () => {
    const gb = aGradebookWithSomethingEverywhere()
    expect([...ORDERED_LISTS].map((list) => list.map).sort()).toEqual(
      [...mapsWithAnOrder(gb)].sort(),
    )
  })

  it('carries the arrangement made on the other computer across, for every list', () => {
    // Driven over the document's own maps, and the table is consulted only for what each
    // order is an order within. A map the table has forgotten is read as one order over the
    // whole gradebook, which does not carry a class's roster, and this fails.
    const base = aGradebookWithSomethingEverywhere()

    for (const map of mapsWithAnOrder(base)) {
      const list = ORDERED_LISTS.find((one) => one.map === map) ?? {
        map,
        within: undefined,
        teacherArrangesIt: false,
      }
      const { after: theirs, wanted } = swapTwo(base, list)

      const merged = togetherOrThrow(bringTogether(base, base, theirs))

      expect(orderIn(merged, list, wanted), `${list.map} kept this computer's order`).toEqual(
        wanted,
      )
    }
  })

  it('takes the order from the other computer when the teacher answers that way', () => {
    const { base, first } = twoClasses()
    const roster = Object.values(base.enrollments)
      .filter((e) => e.sectionId === first.id)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((e) => e.studentId)
    expect(roster.length).toBeGreaterThan(2)

    const ours = edited(base, (d) => {
      actions.reorderRoster(d, first.id, [...roster].reverse(), laptop)
    })
    const theirOrder = [roster[1], roster[0], ...roster.slice(2)].filter(
      (id): id is (typeof roster)[number] => id !== undefined,
    )
    const theirs = edited(base, (d) => {
      actions.reorderRoster(d, first.id, theirOrder, desktop)
    })

    const asked = questionsOf(bringTogether(base, ours, theirs))
    const key = asked[0]?.key
    if (key === undefined) throw new Error('no question to answer')

    const merged = togetherOrThrow(
      bringTogether(base, ours, theirs, new Map<string, Side>([[key, 'there']])),
    )

    const after = Object.values(merged.enrollments)
      .filter((e) => e.sectionId === first.id)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((e) => e.studentId)
    expect(after).toEqual(theirOrder)
  })

  it('says nothing about a list no teacher arranges, even when both computers moved it', () => {
    // A grading period's sortOrder is not something a teacher drags and not something
    // they can see -- periods are drawn by their dates -- so a difference here is not
    // worth putting a question on the screen about, and the other half of that rule is
    // that the difference is still settled rather than left.
    //
    // Assignments used to be the example here, and then benchmarks, and deliberately
    // neither is now: each got a grip that moves it, so a disagreement about its order
    // became a disagreement about something somebody decided.
    const base = aGradebookWithSomethingEverywhere()
    const counts = new Map<string, number>()
    for (const term of Object.values(base.terms))
      counts.set(term.sectionId, (counts.get(term.sectionId) ?? 0) + 1)
    const section = [...counts].find(([, n]) => n > 2)?.[0]
    const work = Object.values(base.terms)
      .filter((term) => term.sectionId === section)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((term) => term.id)
    // Three at least: two can only be swapped, and then both computers have the same
    // arrangement and there is nothing to settle.
    expect(work.length).toBeGreaterThan(2)

    const ours = produce(base, (d) => {
      work.forEach((id, index) => {
        const row = d.terms[id]
        if (row !== undefined) row.sortOrder = work.length - index
      })
    })
    // A different arrangement from this computer's and from the ancestor's, which is what
    // it takes to reach the rule at all. Numbers in the ancestor's order, however unlike
    // the ancestor's numbers, are not a reordering and were settled long before here.
    const theirs = produce(base, (d) => {
      const swapped = [work[1], work[0], ...work.slice(2)]
      swapped.forEach((id, index) => {
        const row = id === undefined ? undefined : d.terms[id]
        if (row !== undefined) row.sortOrder = index
      })
    })

    const merged = togetherOrThrow(bringTogether(base, ours, theirs))

    const after = [...work].sort(
      (a, b) => (merged.terms[a]?.sortOrder ?? 0) - (merged.terms[b]?.sortOrder ?? 0),
    )
    const here = [...work].sort(
      (a, b) => (ours.terms[a]?.sortOrder ?? 0) - (ours.terms[b]?.sortOrder ?? 0),
    )
    expect(after).toEqual(here)
  })
})

describe('an order is settled within the list a teacher actually drags', () => {
  it('keeps both computers arrangements when each reordered a different subject', () => {
    // The standards panel reorders one subject's tree at a time. Scoped by the class
    // instead, math on one computer and reading on the other read as one disagreement
    // about one list, and settling it discarded the other subject's arrangement.
    const base = buildElementaryGradebook()
    const bySubject = (gb: Gradebook, subjectId: string) =>
      Object.values(gb.standards)
        .filter((s) => s.subjectId === subjectId)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((s) => s.id)
    const subjects = Object.values(base.subjects)
      .filter((s) => bySubject(base, s.id).length > 1)
      .slice(0, 2)
    const [math, reading] = subjects
    if (math === undefined || reading === undefined)
      throw new Error('the fixture needs two subjects with standards')

    const ours = edited(base, (d) => {
      actions.reorderStandards(d, [...bySubject(base, math.id)].reverse(), laptop)
    })
    const theirs = edited(base, (d) => {
      actions.reorderStandards(d, [...bySubject(base, reading.id)].reverse(), desktop)
    })

    const merged = togetherOrThrow(bringTogether(base, ours, theirs))

    expect(bySubject(merged, math.id)).toEqual([...bySubject(base, math.id)].reverse())
    expect(bySubject(merged, reading.id)).toEqual([...bySubject(base, reading.id)].reverse())
  })

  it('asks once, not twice, when the same subject was reordered on both', () => {
    const base = buildElementaryGradebook()
    const subject = Object.values(base.subjects).find(
      (s) => Object.values(base.standards).filter((x) => x.subjectId === s.id).length > 2,
    )
    if (subject === undefined) throw new Error('the fixture needs a subject with standards')
    const ids = Object.values(base.standards)
      .filter((s) => s.subjectId === subject.id)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((s) => s.id)

    const ours = edited(base, (d) => {
      actions.reorderStandards(d, [...ids].reverse(), laptop)
    })
    const theirs = edited(base, (d) => {
      const swapped = [ids[1], ids[0], ...ids.slice(2)].filter(
        (id): id is (typeof ids)[number] => id !== undefined,
      )
      actions.reorderStandards(d, swapped, desktop)
    })

    const asked = questionsOf(bringTogether(base, ours, theirs))

    expect(asked).toHaveLength(1)
    expect(asked[0]?.because).toEqual({
      kind: 'theOrderOf',
      map: 'standards',
      within: subject.id,
    })
  })
})

describe('accepting a removal does what the app itself would do', () => {
  // Answering used to delete every row that leaned on the removed one. The app has never
  // worked that way, and removeStandard is the proof: it strips the tag from work and keeps
  // the work, re-parents a child standard, and deletes only the standard.
  function aTaggedAssignment() {
    const base = buildElementaryGradebook()
    const standard = Object.values(base.standards).find((s) => s.parentStandardId !== undefined)
    if (standard === undefined) throw new Error('the fixture has no standard')
    const assignment = Object.values(base.assignments).find(
      (a) => a.subjectId === standard.subjectId,
    )
    if (assignment === undefined) throw new Error('the fixture has no work in that subject')

    // The work is already tagged with it. Renamed here; the standard deleted there --
    // which strips the tag over there, so the work is changed on both computers and this
    // computer's copy is the one still carrying a tag that has nowhere to point.
    const tagged = edited(base, (d) => {
      const row = d.assignments[assignment.id]
      if (row !== undefined) row.standardIds = [standard.id]
    })
    const ours = edited(tagged, (d) => {
      actions.updateAssignment(d, assignment.id, { title: 'Friday spelling' }, laptop)
    })
    const theirs = edited(tagged, (d) => {
      actions.removeStandard(d, standard.id, desktop)
    })
    return { base: tagged, ours, theirs, standard, assignment }
  }

  // Answers every question the merge asks, the way a teacher working through the notice
  // would, keeping this computer's copy unless told otherwise.
  function answeringEverything(
    base: Gradebook,
    ours: Gradebook,
    theirs: Gradebook,
    saying: ReadonlyMap<string, Side>,
  ): Gradebook {
    const answers = new Map(saying)
    for (let round = 0; round < 6; round += 1) {
      const outcome = bringTogether(base, ours, theirs, answers)
      if (outcome.kind === 'together') return outcome.gradebook
      if (outcome.kind === 'cannotBeDone')
        throw new Error(`answering everything still could not be done: ${outcome.why.kind}`)
      for (const question of outcome.questions)
        if (!answers.has(question.key)) answers.set(question.key, question.answers[0] ?? 'here')
    }
    throw new Error('the questions never ran out')
  }

  it('strips the tag and keeps the work, rather than deleting it', () => {
    const { base, ours, theirs, standard, assignment } = aTaggedAssignment()
    const aboutIt = questionsOf(bringTogether(base, ours, theirs)).find(
      (q) => q.because.kind === 'removedButLeanedOn',
    )
    if (aboutIt === undefined) throw new Error('expected a question about the standard')

    const accepted = answeringEverything(base, ours, theirs, new Map([[aboutIt.key, 'there']]))

    // The standard is gone, as the teacher asked...
    expect(accepted.standards[standard.id]).toBeUndefined()
    // ...and the work is still there, with the tag taken off it rather than deleted along
    // with the standard, which is what removeStandard does on one computer.
    expect(accepted.assignments[assignment.id]).toBeDefined()
    expect(accepted.assignments[assignment.id]?.standardIds).toEqual([])
  })

  it('leaves a document that opens however the questions are answered', () => {
    const { base, ours, theirs } = aTaggedAssignment()
    const aboutIt = questionsOf(bringTogether(base, ours, theirs)).find(
      (q) => q.because.kind === 'removedButLeanedOn',
    )
    if (aboutIt === undefined) throw new Error('expected a question about the standard')

    for (const side of ['here', 'there'] as const) {
      const settled = answeringEverything(base, ours, theirs, new Map([[aboutIt.key, side]]))
      expect(parseGradebook(settled).isOk(), `answering ${side}`).toBe(true)
      // And the work survives either way. Nothing a teacher answers may delete it.
      expect(Object.keys(settled.assignments), `answering ${side}`).toEqual(
        Object.keys(base.assignments),
      )
    }
  })

  it('keeps a word the app would refuse to remove, and asks nothing', () => {
    // removeAntecedent returns false while any record names it, so honoring the removal
    // here would do something the app declines to do on one computer. The removal is what
    // gives way, and a teacher is not asked to confirm the app's own rule.
    const fixture = buildElementaryGradebook()
    const first = Object.values(fixture.sections)[0]
    const student = Object.values(fixture.students)[0]
    if (first === undefined || student === undefined) throw new Error('fixture is too thin')
    const behavior = Object.values(fixture.behaviors).find((b) => b.sectionId === first.id)
    if (behavior === undefined) throw new Error('the fixture has no behavior vocabulary')

    // A word nobody has used yet, because every one in the fixture is already on a record
    // and the app refuses to remove those on either computer -- so with one of them there
    // would be no removal to honor and nothing for this test to be about.
    let antecedentId = ''
    const base = edited(fixture, (d) => {
      antecedentId = actions.addAntecedent(d, { sectionId: first.id, name: 'Fire drill' }, laptop)
    })
    const antecedent = base.antecedents[antecedentId]
    if (antecedent === undefined) throw new Error('the antecedent was not added')

    const ours = edited(base, (d) => {
      actions.addBehaviorRecord(
        d,
        {
          studentId: student.id,
          behaviorIds: [behavior.id],
          date: '2026-10-01' as never,
          antecedentIds: [antecedent.id],
        },
        laptop,
      )
    })
    const theirs = edited(base, (d) => {
      actions.removeAntecedent(d, antecedent.id, desktop)
    })

    const merged = togetherOrThrow(bringTogether(base, ours, theirs))

    expect(merged.antecedents[antecedent.id]).toBeDefined()
    expect(Object.values(merged.behaviorRecords).some((r) => r.studentId === student.id)).toBe(true)
  })
})

describe('when this computer is the one that removed something', () => {
  // Every removal test used to be on the other computer's side, so four of the twelve
  // cases in the row rule were never reached at all -- including two that silently lose
  // work, and one where the two reasons could be swapped with nothing noticing.
  // A comment template: a row nothing else in the document points at, so removing one on
  // this computer exercises the rule and nothing else. The fixtures have none, so this is
  // the document that has something in every map.
  function somethingToRemoveHere() {
    const base = aGradebookWithSomethingEverywhere()
    const template = Object.values(base.commentTemplates)[0]
    if (template === undefined) throw new Error('the document has no comment templates')
    return { base, template }
  }

  it('honors a removal here that the other computer left alone', () => {
    const { base, template } = somethingToRemoveHere()
    const ours = edited(base, (d) => {
      actions.removeCommentTemplate(d, template.id, laptop)
    })

    const merged = togetherOrThrow(bringTogether(base, ours, base))

    expect(merged.commentTemplates[template.id]).toBeUndefined()
  })

  it('asks when this computer removed it and the other one changed it', () => {
    const { base, template } = somethingToRemoveHere()
    const ours = edited(base, (d) => {
      actions.removeCommentTemplate(d, template.id, laptop)
    })
    const theirs = edited(base, (d) => {
      const row = d.commentTemplates[template.id]
      if (row !== undefined) row.text = 'A steady term, and a pleasure to teach.'
    })

    const asked = questionsOf(bringTogether(base, ours, theirs))

    // Named from this computer's point of view: removed here, changed there. The other way
    // round is a different sentence to a teacher, and the two were interchangeable.
    expect(asked.map((q) => q.because)).toEqual([
      { kind: 'removedHereChangedThere', map: 'commentTemplates', id: template.id },
    ])
    expect(asked[0]?.answers).toEqual(['here', 'there'])
  })

  it('asks the other way round when the two computers swap roles', () => {
    const { base, template } = somethingToRemoveHere()
    const ours = edited(base, (d) => {
      const row = d.commentTemplates[template.id]
      if (row !== undefined) row.text = 'A steady term, and a pleasure to teach.'
    })
    const theirs = edited(base, (d) => {
      actions.removeCommentTemplate(d, template.id, desktop)
    })

    const asked = questionsOf(bringTogether(base, ours, theirs))

    expect(asked.map((q) => q.because)).toEqual([
      { kind: 'changedHereRemovedThere', map: 'commentTemplates', id: template.id },
    ])
  })

  it('settles a removal here either way it is answered', () => {
    const { base, template } = somethingToRemoveHere()
    const ours = edited(base, (d) => {
      actions.removeCommentTemplate(d, template.id, laptop)
    })
    const theirs = edited(base, (d) => {
      const row = d.commentTemplates[template.id]
      if (row !== undefined) row.text = 'A steady term, and a pleasure to teach.'
    })
    const only = questionsOf(bringTogether(base, ours, theirs))[0]
    if (only === undefined) throw new Error('expected a question')

    const keptHere = togetherOrThrow(
      bringTogether(base, ours, theirs, new Map([[only.key, 'here']])),
    )
    const keptThere = togetherOrThrow(
      bringTogether(base, ours, theirs, new Map([[only.key, 'there']])),
    )

    // "Here" is this computer, which removed it, so answering here honors the removal.
    expect(keptHere.commentTemplates[template.id]).toBeUndefined()
    expect(keptThere.commentTemplates[template.id]?.text).toBe(
      'A steady term, and a pleasure to teach.',
    )
  })

  it('honors a removal both computers made', () => {
    const { base, template } = somethingToRemoveHere()
    const ours = edited(base, (d) => {
      actions.removeCommentTemplate(d, template.id, laptop)
    })
    const theirs = edited(base, (d) => {
      actions.removeCommentTemplate(d, template.id, desktop)
    })

    const merged = togetherOrThrow(bringTogether(base, ours, theirs))

    expect(merged.commentTemplates[template.id]).toBeUndefined()
  })

  it('never resurrects a row the other computer merely left alone', () => {
    // The case that silently put back something the teacher removed here.
    const { base, template } = somethingToRemoveHere()
    const ours = edited(base, (d) => {
      actions.removeCommentTemplate(d, template.id, laptop)
    })
    const theirs = edited(base, (d) => {
      const other = Object.values(d.commentTemplates).find((t) => t.id !== template.id)
      if (other !== undefined) other.text = 'Something else entirely.'
    })

    const merged = togetherOrThrow(bringTogether(base, ours, theirs))

    expect(merged.commentTemplates[template.id]).toBeUndefined()
  })
})

describe('the same thing made separately on each computer', () => {
  // None of this is a disagreement, so none of it is a question. What it needs is the app's
  // own answer to "is this the same thing", which it already has in three places.
  it('does not import a framework twice, or double the standards tree', () => {
    // The worst of them. Each import mints its own ids, so two computers that each import
    // Common Core used to end up with two frameworks and every standard twice -- and a
    // teacher's way back was deleting several hundred rows by hand.
    const fixture = buildElementaryGradebook()
    const section = Object.values(fixture.sections)[0]
    const subject = Object.values(fixture.subjects).find((s) => s.sectionId === section?.id)
    if (section === undefined || subject === undefined) throw new Error('fixture is too thin')

    const commonCore = {
      name: 'Common Core',
      nodes: [
        { externalId: 'CCSS.RL.4.9', code: 'RL.4.9', label: 'Compare stories' },
        { externalId: 'CCSS.RL.4.10', code: 'RL.4.10', label: 'Read and comprehend' },
      ],
    }
    const importedOn = (at: typeof laptop): Gradebook =>
      edited(fixture, (d) => {
        applyImport(
          d,
          planImport(d, commonCore, { sectionId: section.id, subjectId: subject.id }, at),
        )
      })

    const ours = importedOn(laptop)
    const theirs = importedOn(desktop)
    // Each computer really did make its own copy of everything.
    expect(Object.keys(ours.frameworks)).toHaveLength(1)
    expect(Object.keys(theirs.frameworks)).toHaveLength(1)
    expect(Object.keys(ours.frameworks)[0]).not.toBe(Object.keys(theirs.frameworks)[0])

    const merged = togetherOrThrow(bringTogether(fixture, ours, theirs))

    expect(Object.keys(merged.frameworks)).toHaveLength(1)
    // Named exactly, because the fixture has standards of its own whose codes look alike.
    const imported = Object.values(merged.standards).filter(
      (s) => s.source?.externalId.startsWith('CCSS.') === true,
    )
    expect(imported.map((s) => s.code).sort()).toEqual(['RL.4.10', 'RL.4.9'])
    // And every standard still names a framework that is there.
    for (const standard of imported)
      if (standard.source !== undefined)
        expect(merged.frameworks[standard.source.frameworkId]).toBeDefined()
  })

  it('does not double a standards tree whose child comes before its parent', () => {
    // A child standard points at its parent, so it only matches the other computer's once
    // that parent has been matched and the pointer rewritten. Whichever order the rows are
    // in, the tree must come out once.
    const fixture = buildElementaryGradebook()
    const section = Object.values(fixture.sections)[0]
    const subject = Object.values(fixture.subjects).find((s) => s.sectionId === section?.id)
    if (section === undefined || subject === undefined) throw new Error('fixture is too thin')

    const commonCore = {
      name: 'Common Core',
      nodes: [
        { externalId: 'CCSS.RL.4', code: 'RL.4', label: 'Reading literature' },
        {
          externalId: 'CCSS.RL.4.9',
          code: 'RL.4.9',
          label: 'Compare stories',
          parentExternalId: 'CCSS.RL.4',
        },
        {
          externalId: 'CCSS.RL.4.10',
          code: 'RL.4.10',
          label: 'Read and comprehend',
          parentExternalId: 'CCSS.RL.4',
        },
      ],
    }
    const importedOn = (at: typeof laptop): Gradebook =>
      edited(fixture, (d) => {
        applyImport(
          d,
          planImport(d, commonCore, { sectionId: section.id, subjectId: subject.id }, at),
        )
      })

    const ours = importedOn(laptop)
    const imported = importedOn(desktop)
    // The same rows, children first.
    const theirs: Gradebook = {
      ...imported,
      standards: Object.fromEntries(Object.entries(imported.standards).reverse()),
    }

    const merged = togetherOrThrow(bringTogether(fixture, ours, theirs))

    const tree = Object.values(merged.standards).filter(
      (s) => s.source?.externalId.startsWith('CCSS.') === true,
    )
    expect(tree.map((s) => s.code).sort()).toEqual(['RL.4', 'RL.4.10', 'RL.4.9'])
    // And every child still names a parent that is there.
    for (const standard of tree)
      if (standard.parentStandardId !== undefined)
        expect(merged.standards[standard.parentStandardId]).toBeDefined()
  })

  it('keeps one of a word both computers added, and the records that name it', () => {
    const fixture = buildElementaryGradebook()
    const section = Object.values(fixture.sections)[0]
    const student = Object.values(fixture.students)[0]
    const behavior = Object.values(fixture.behaviors).find((b) => b.sectionId === section?.id)
    if (section === undefined || student === undefined || behavior === undefined)
      throw new Error('fixture is too thin')

    const addedOn = (at: typeof laptop): Gradebook =>
      edited(fixture, (d) => {
        const id = actions.addAntecedent(d, { sectionId: section.id, name: 'Fire drill' }, at)
        actions.addBehaviorRecord(
          d,
          {
            studentId: student.id,
            behaviorIds: [behavior.id],
            date: '2026-10-01' as never,
            antecedentIds: [id],
          },
          at,
        )
      })

    const merged = togetherOrThrow(bringTogether(fixture, addedOn(laptop), addedOn(desktop)))

    const drills = Object.values(merged.antecedents).filter((a) => a.name === 'Fire drill')
    expect(drills).toHaveLength(1)
    // Both records are kept, and both name the one that survived. Filtered to the two this
    // test made, because the fixture has a dozen records of its own.
    const kept = drills[0]?.id
    const records = Object.values(merged.behaviorRecords).filter((r) =>
      (r.antecedentIds ?? []).includes(kept as never),
    )
    expect(records).toHaveLength(2)
    for (const record of records) expect(record.antecedentIds).toEqual([kept])
  })

  it('leaves alone two things a teacher deliberately keeps apart', () => {
    // Same name, different classes, and both were there before. Nothing about this is a
    // duplicate, whatever the words are.
    const fixture = buildElementaryGradebook()
    const sections = Object.values(fixture.sections)
    const first = sections[0]
    if (first === undefined) throw new Error('fixture is too thin')
    const categories = Object.values(fixture.categories).filter((c) => c.sectionId === first.id)
    expect(categories.length).toBeGreaterThan(1)

    const merged = togetherOrThrow(bringTogether(fixture, fixture, fixture))

    expect(Object.keys(merged.categories)).toEqual(Object.keys(fixture.categories))
  })

  it('is still the same answer run again', () => {
    const fixture = buildElementaryGradebook()
    const section = Object.values(fixture.sections)[0]
    if (section === undefined) throw new Error('fixture is too thin')
    const addedOn = (at: typeof laptop): Gradebook =>
      edited(fixture, (d) => {
        actions.addAntecedent(d, { sectionId: section.id, name: 'Fire drill' }, at)
      })
    const ours = addedOn(laptop)
    const theirs = addedOn(desktop)

    const once = togetherOrThrow(bringTogether(fixture, ours, theirs))
    const twice = togetherOrThrow(bringTogether(fixture, once, theirs))

    expect(twice).toEqual(once)
  })
})

describe('what the same-thing rule must not touch', () => {
  it.each([false, true])(
    'does not collapse multiple additions into one match (swapped: %s)',
    (swapped) => {
      const base = buildElementaryGradebook()
      const category = Object.values(base.categories)[0]
      if (category === undefined) throw new Error('fixture has no category')
      const ids = [newId.category(), newId.category(), newId.category()]
      const add = (draft: Gradebook, wanted: typeof ids) => {
        for (const id of wanted) draft.categories[id] = { ...category, id, name: 'New category' }
      }
      const one = edited(base, (draft) => {
        add(draft, ids.slice(0, 1))
      })
      const two = edited(base, (draft) => {
        add(draft, ids.slice(1))
      })
      const merged = togetherOrThrow(bringTogether(base, swapped ? two : one, swapped ? one : two))
      expect(
        Object.values(merged.categories).filter((row) => row.name === 'New category'),
      ).toHaveLength(2)
    },
  )

  it.each([false, true])(
    'keeps differently weighted categories (opposite sides: %s)',
    (opposite) => {
      const base = buildElementaryGradebook()
      const category = Object.values(base.categories)[0]
      if (category === undefined) throw new Error('fixture has no category')
      const first = newId.category()
      const second = newId.category()
      const ours = edited(base, (d) => {
        d.categories[first] = { ...category, id: first, name: 'New category', weight: 20 }
        if (!opposite)
          d.categories[second] = { ...category, id: second, name: 'New category', weight: 80 }
      })
      const theirs = edited(base, (d) => {
        if (opposite)
          d.categories[second] = { ...category, id: second, name: 'New category', weight: 80 }
      })
      const merged = togetherOrThrow(bringTogether(base, ours, theirs))
      expect(merged.categories[first]?.weight).toBe(20)
      expect(merged.categories[second]?.weight).toBe(80)
    },
  )

  it('rewrites references without rewriting text equal to a discarded id', () => {
    const base = buildElementaryGradebook()
    const category = Object.values(base.categories)[0]
    const assignment = Object.values(base.assignments).find(
      (a) => a.sectionId === category?.sectionId,
    )
    if (category === undefined || assignment === undefined) throw new Error('fixture too thin')
    const first = newId.category()
    const second = newId.category()
    const ours = edited(base, (d) => {
      d.categories[first] = { ...category, id: first, name: 'New category' }
    })
    const theirs = edited(base, (d) => {
      d.categories[second] = { ...category, id: second, name: 'New category' }
      const work = d.assignments[assignment.id]
      if (work !== undefined) {
        work.categoryId = second
        work.title = second
      }
    })
    const merged = togetherOrThrow(bringTogether(base, ours, theirs))
    expect(merged.assignments[assignment.id]?.categoryId).toBe(first)
    expect(merged.assignments[assignment.id]?.title).toBe(second)
  })

  it('leaves two same-named rows the ancestor already had', () => {
    // A teacher can end up with two words that normalize alike in one class -- nothing in
    // the schema forbids it, and a rename can produce it. Rows the two copies already
    // agreed on are not duplicates of each other, whatever they are called, and folding
    // them would be this rule quietly tidying a teacher's own gradebook.
    const fixture = buildElementaryGradebook()
    const section = Object.values(fixture.sections)[0]
    if (section === undefined) throw new Error('fixture is too thin')
    const base = edited(fixture, (d) => {
      actions.addAntecedent(d, { sectionId: section.id, name: 'Fire drill' }, laptop)
      actions.addAntecedent(d, { sectionId: section.id, name: 'fire  drill' }, laptop)
    })
    const drillsIn = (gb: Gradebook) =>
      Object.values(gb.antecedents).filter((a) => a.name.toLowerCase().startsWith('fire'))
    expect(drillsIn(base)).toHaveLength(2)

    // Something unrelated moves, so the merge really runs over the document.
    const theirs = edited(base, (d) => {
      d.meta.name = 'Room 14'
    })
    const merged = togetherOrThrow(bringTogether(base, base, theirs))

    expect(drillsIn(merged)).toHaveLength(2)
  })

  it('preserves two separately added standards on the same computer', () => {
    // One side can hold two standards with the same code in one subject, because
    // upsertStandard keys by id and nothing else forbids it. Both fold into one, and a
    // piece of work tagged with both would then name the survivor twice.
    const fixture = buildElementaryGradebook()
    const subject = Object.values(fixture.subjects)[0]
    const assignment = Object.values(fixture.assignments).find((a) => a.subjectId === subject?.id)
    if (subject === undefined || assignment === undefined) throw new Error('fixture is too thin')

    const ours = edited(fixture, (d) => {
      const one = newId.standard()
      const two = newId.standard()
      for (const id of [one, two])
        d.standards[id] = {
          id,
          sectionId: subject.sectionId,
          subjectId: subject.id,
          code: 'RL.9.9',
          label: 'Compare two versions',
          sortOrder: 90,
        }
      const work = d.assignments[assignment.id]
      if (work !== undefined) work.standardIds = [one, two]
    })
    const theirs = edited(fixture, (d) => {
      d.meta.name = 'Room 14'
    })

    const merged = togetherOrThrow(bringTogether(fixture, ours, theirs))

    const tags = merged.assignments[assignment.id]?.standardIds ?? []
    expect(tags).toHaveLength(2)
    expect(merged.standards[tags[0] ?? '']?.code).toBe('RL.9.9')
  })
})

describe('what a question about two rows is allowed to touch', () => {
  it('names only the rows the two copies hold differently', () => {
    // The walk that finds the other half of a pair reaches everything within a few
    // references -- for a mark that is the child, the work, the class, the subject, the
    // category and the scale. Settling a question about a mark and a scale by taking all
    // of those from one computer would quietly undo anything else a teacher had done to
    // any of them.
    const { base, assignment, scale, studentId } = workMarkedAgainstLevels()

    // Something else entirely changed here, on a row the walk passes through.
    const ours = edited(base, (d) => {
      const subject = Object.values(d.subjects)[0]
      if (subject !== undefined) subject.name = 'Mathematics'
      actions.applyScoreInput(
        d,
        studentId,
        assignment.id,
        { kind: 'set', status: { kind: 'scored', value: scale.levels.length - 1 } },
        laptop,
      )
    })
    const theirs = edited(base, (d) => {
      const theirScale = d.scales[scale.id]
      if (theirScale !== undefined) theirScale.levels = theirScale.levels.slice(0, 2)
    })

    const asked = questionsOf(bringTogether(base, ours, theirs))
    const aboutThePair = asked.find((q) => q.because.kind === 'doNotAgreeWithEachOther')
    if (aboutThePair === undefined) throw new Error('expected a question about the pair')

    // The mark and the scale, and nothing else.
    expect([...aboutThePair.cells.map((cell) => cell.map)].sort()).toEqual(['scales', 'scores'])

    // And answering it the other way leaves the subject renamed here alone.
    const settled = togetherOrThrow(
      bringTogether(base, ours, theirs, new Map([[aboutThePair.key, 'there']])),
    )
    expect(Object.values(settled.subjects)[0]?.name).toBe('Mathematics')
  })
})

describe('a pair at odds is never mended by deleting marking', () => {
  // The rule these two share: taking the pair from one computer means taking its version
  // of every row in it, and a row it does not have is a row that goes. The guard that
  // stops that from taking marking asked only whether the *other* computer was missing
  // one -- while the side it falls back to, and the side an answer of 'here' takes, is
  // this one. So a mark the other computer had entered and this one never held was the
  // one thing the guard could not see.
  function aMarkOnlyTheOtherComputerHas() {
    const { base, assignment, scale, studentId } = workMarkedAgainstLevels()

    // An empty cell in the ancestor, so the mark below is an addition rather than a change.
    const emptied = scoreKey(studentId, assignment.id)
    const withAGap = edited(base, (d) => {
      d.scores = Object.fromEntries(Object.entries(d.scores).filter(([k]) => k !== emptied))
    })
    expect(parseGradebook(withAGap).isOk()).toBe(true)
    expect(scale.levels.length).toBeGreaterThan(2)

    // This computer shortens the scale, which is a setting and not marking.
    const ours = edited(withAGap, (d) => {
      const mine = d.scales[scale.id]
      if (mine !== undefined) mine.levels = mine.levels.slice(0, 2)
    })
    // The other computer marks the empty cell at a level this computer has just dropped.
    const theirs = edited(withAGap, (d) => {
      actions.applyScoreInput(
        d,
        studentId,
        assignment.id,
        { kind: 'set', status: { kind: 'scored', value: scale.levels.length - 1 } },
        laptop,
      )
    })

    const key = scoreKey(studentId, assignment.id)
    expect(ours.scores[key]).toBeUndefined()
    expect(theirs.scores[key]).toBeDefined()
    return { base: withAGap, ours, theirs, key }
  }

  it('does not offer the answer that would delete the mark', () => {
    const { base, ours, theirs } = aMarkOnlyTheOtherComputerHas()

    const asked = questionsOf(bringTogether(base, ours, theirs))
    const aboutThePair = asked.find((q) => q.because.kind === 'doNotAgreeWithEachOther')
    if (aboutThePair === undefined) throw new Error('expected a question about the pair')

    // Keeping this computer's scale means the mark goes, so that is not an answer the
    // teacher is offered -- the same promise the removal rule keeps.
    expect(aboutThePair.answers).toEqual(['there'])
  })

  it('keeps the mark when this computer is the answer', () => {
    const { base, ours, theirs, key } = aMarkOnlyTheOtherComputerHas()

    const asked = questionsOf(bringTogether(base, ours, theirs))
    const aboutThePair = asked.find((q) => q.because.kind === 'doNotAgreeWithEachOther')
    if (aboutThePair === undefined) throw new Error('expected a question about the pair')

    // Answered the way the losing button is pressed. An answer recorded before this rule
    // was right is still on file for gradebooks in the field, so it has to be honored
    // safely rather than assumed absent.
    const outcome = bringTogether(base, ours, theirs, new Map([[aboutThePair.key, 'here']]))
    const settled = togetherOrThrow(outcome)

    expect(settled.scores[key]).toBeDefined()
  })
})

describe('a removal is honored on evidence, not on absence', () => {
  // An ancestor is only what two copies last agreed on for as long as nothing puts one of
  // them back. A teacher restores an earlier copy and nothing clears the record; a sync
  // client swaps in a conflict copy; a Drive revision is put back by hand. After any of
  // those, a row the other computer still holds and never touched is absent here -- and
  // read as a deletion, honored, and taken out of both copies without a word.
  //
  // Edited straight through produce, with no note written, which is exactly what a
  // document that lost the row some other way looks like.
  const withoutANote = (gb: Gradebook, edit: Edit): Gradebook => produce(gb, edit)

  it('asks about a mark that went missing here with nothing saying it was removed', () => {
    const { base, assignment, studentId } = workMarkedAgainstLevels()
    const key = scoreKey(studentId, assignment.id)
    expect(base.scores[key]).toBeDefined()

    // This copy no longer has the mark, and cannot say why.
    const ours = withoutANote(base, (d) => {
      d.scores = Object.fromEntries(Object.entries(d.scores).filter(([k]) => k !== key))
    })
    expect(ours.removals[`scores:${key}`]).toBeUndefined()
    // The other copy still has it, untouched, and has moved on elsewhere.
    const theirs = edited(base, (d) => {
      d.meta.name = 'Room 14'
    })

    const asked = questionsOf(bringTogether(base, ours, theirs))
    expect(asked.some((q) => q.because.kind === 'removedHereChangedThere')).toBe(true)
  })

  it('still honors one the copy is on record as having made', () => {
    // The ordinary case, and it must not have become a question: the teacher deleted it
    // here, the note says so, and nobody is asked to confirm their own deletion.
    const { base, assignment, studentId } = workMarkedAgainstLevels()
    const key = scoreKey(studentId, assignment.id)

    const ours = edited(base, (d) => {
      d.scores = Object.fromEntries(Object.entries(d.scores).filter(([k]) => k !== key))
    })
    expect(ours.removals[`scores:${key}`]).toBeDefined()
    const theirs = edited(base, (d) => {
      d.meta.name = 'Room 14'
    })

    const merged = togetherOrThrow(bringTogether(base, ours, theirs))
    expect(merged.scores[key]).toBeUndefined()
  })

  it('leaves a setting alone: only marking is held to the note', () => {
    // A subject or a scale going missing costs a setting a teacher can put back in one
    // press, and asking about every one of those would bury the questions that matter.
    const { base: start } = twoClasses()
    // A spare nothing points at, so this is a clean case about the rule rather than about
    // what a dangling reference does. Every category the fixture ships is in use.
    const model = Object.values(start.categories)[0]
    if (model === undefined) throw new Error('fixture is too thin')
    const spare = newId.category()
    const base = edited(start, (d) => {
      d.categories[spare] = { ...model, id: spare, name: 'Spare' }
    })

    const ours = withoutANote(base, (d) => {
      d.categories = Object.fromEntries(Object.entries(d.categories).filter(([k]) => k !== spare))
    })
    const theirs = edited(base, (d) => {
      d.meta.name = 'Room 14'
    })

    const merged = togetherOrThrow(bringTogether(base, ours, theirs))
    expect(merged.categories[spare]).toBeUndefined()
  })
})

// A session put under a different test on one computer while the other deletes that test.
// The move is one field on the session's row, and the reference table says a session
// cannot exist without its test, so this is the removed-but-leaned-on case with the
// leaning made by a move rather than by a new row.
describe('a session moved under a test the other computer deleted', () => {
  function movedHereDeletedThere() {
    const base = buildElementaryGradebook()
    const facts = Object.values(base.benchmarks).find((b) => b.max !== undefined)
    const winter = Object.values(base.benchmarkWindows).find((w) => w.label === 'Winter')
    if (facts === undefined || winter === undefined) throw new Error('fixture changed')
    const results = Object.values(base.benchmarkResults).filter((r) => r.windowId === winter.id)
    const ours = edited(base, (d) => {
      actions.moveBenchmarkWindow(d, winter.id, facts.id, laptop)
      // Its own ranges start above the maths test's maximum, which the document refuses.
      actions.updateBenchmarkWindow(d, winter.id, { bands: undefined }, laptop)
    })
    const theirs = edited(base, (d) => {
      actions.removeBenchmark(d, facts.id, desktop)
    })
    return { base, ours, theirs, facts, winter, results }
  }

  const aboutTheTest = (outcome: BroughtTogether, testId: string) => {
    const asked = questionsOf(outcome)
    const question = asked.find(
      (q) => q.because.kind === 'removedButLeanedOn' && q.because.id === testId,
    )
    if (question === undefined)
      throw new Error(`asked instead: ${asked.map((q) => q.key).join(', ')}`)
    return question
  }

  it('asks, and the question owns the session and the results that moved', () => {
    const { base, ours, theirs, facts, results } = movedHereDeletedThere()
    const question = aboutTheTest(bringTogether(base, ours, theirs), facts.id)
    expect(question.cells.map((cell) => cell.map)).toContain('benchmarkWindows')
    expect(results.length).toBeGreaterThan(0)
    expect(
      question.cells.filter((cell) => cell.map === 'benchmarkResults').length,
    ).toBeGreaterThanOrEqual(results.length)
  })

  it('kept here, the test comes back with the session under it and every result', () => {
    const { base, ours, theirs, facts, winter, results } = movedHereDeletedThere()
    const question = aboutTheTest(bringTogether(base, ours, theirs), facts.id)
    const kept = togetherOrThrow(
      bringTogether(base, ours, theirs, new Map([[question.key, 'here']])),
    )
    expect(kept.benchmarks[facts.id]).toBeDefined()
    expect(kept.benchmarkWindows[winter.id]?.benchmarkId).toBe(facts.id)
    for (const r of results) expect(kept.benchmarkResults[r.key]?.score).toBe(r.score)
  })

  // The session holds no marking itself, and everything in it is marking. Accepting the
  // removal used to be offered, and answering it left a session pointing at nothing, which
  // the backstop refused -- after the teacher had answered.
  it('does not offer the removal, which would take the results with the session', () => {
    const { base, ours, theirs, facts, winter, results } = movedHereDeletedThere()
    const question = aboutTheTest(bringTogether(base, ours, theirs), facts.id)
    expect(question.answers).toEqual(['here'])

    // Answered that way all the same, it is still a question and nothing has been lost.
    const insisted = bringTogether(base, ours, theirs, new Map([[question.key, 'there']]))
    expect(aboutTheTest(insisted, facts.id).answers).toEqual(['here'])
    const kept = togetherOrThrow(
      bringTogether(base, ours, theirs, new Map([[question.key, 'here']])),
    )
    expect(kept.benchmarkWindows[winter.id]).toBeDefined()
    expect(results.every((r) => kept.benchmarkResults[r.key] !== undefined)).toBe(true)
  })

  // The same hole without a move in it: a session added under the test and scored.
  it('nor for a new session with a result in it', () => {
    const { base, theirs, facts } = movedHereDeletedThere()
    const child = Object.values(base.benchmarkResults)[0]?.studentId
    if (child === undefined) throw new Error('fixture changed')
    const ours = edited(base, (d) => {
      const id = actions.addBenchmarkWindow(
        d,
        { benchmarkId: facts.id, label: 'Spring', givenDate: calendarDate('2027-05-01') },
        laptop,
      )
      actions.applyBenchmarkInput(d, child, id, { kind: 'set', score: 12 }, laptop)
    })
    expect(aboutTheTest(bringTogether(base, ours, theirs), facts.id).answers).toEqual(['here'])
  })

  // An empty session is not marking, and going with its test is what deleting the test on
  // one computer would have done to it.
  it('still offers it for a new session nobody has scored', () => {
    const { base, theirs, facts } = movedHereDeletedThere()
    const ours = edited(base, (d) => {
      actions.addBenchmarkWindow(
        d,
        { benchmarkId: facts.id, label: 'Spring', givenDate: calendarDate('2027-05-01') },
        laptop,
      )
    })
    const question = aboutTheTest(bringTogether(base, ours, theirs), facts.id)
    expect(question.answers).toEqual(['here', 'there'])
    const gone = togetherOrThrow(
      bringTogether(base, ours, theirs, new Map([[question.key, 'there']])),
    )
    expect(gone.benchmarks[facts.id]).toBeUndefined()
    expect(Object.values(gone.benchmarkWindows).some((w) => w.label === 'Spring')).toBe(false)
  })
})
