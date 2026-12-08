import { describe, expect, it } from 'vitest'

import { integrity } from '@/copy'

// The integrity messages are built from patterns rather than written out one by one, so
// that "grading period" cannot become "term" in one of them. A pattern is worth having
// only if it says exactly what the sentence it replaced said, and only one of these
// fifty-nine sentences is reached by any other test: a file has to be damaged in a
// particular way to see one, and the suite has no damaged files for most of them.
//
// So they are pinned here, as whole sentences, deliberately spelled out rather than
// generated from the same builders they check. A test that called the builder to work out
// what to expect would pass for any wording at all, including none.
const { thing, part } = integrity

describe('a key that is not the entity it files', () => {
  it('names the thing and says what it should have matched', () => {
    expect(integrity.keyMismatch(thing.section)).toBe('Class key does not match its id')
    expect(integrity.keyMismatch(thing.enrollment)).toBe('Enrollment key does not match its id')
    expect(integrity.keyMismatch(thing.standard)).toBe('Standard key does not match its id')
    expect(integrity.keyMismatch(thing.assignment)).toBe('Assignment key does not match its id')
    expect(integrity.keyMismatch(thing.benchmark)).toBe('Benchmark key does not match its id')
    expect(integrity.keyMismatch(thing.behavior)).toBe('Behavior key does not match its id')
    expect(integrity.keyMismatch(thing.antecedent)).toBe('Antecedent key does not match its id')
    expect(integrity.keyMismatch(thing.gradingPeriod)).toBe(
      'Grading period key does not match its id',
    )
    expect(integrity.keyMismatch(thing.reportCard)).toBe('Report card key does not match its id')
    expect(integrity.keyMismatch(thing.benchmarkWindow)).toBe(
      'Benchmark session key does not match its id',
    )
    expect(integrity.keyMismatch(thing.behaviorRecord)).toBe(
      'Behavior record key does not match its id',
    )
    expect(integrity.keyMismatch(thing.entity)).toBe('Entity key does not match its id')
  })

  it('says both halves for the two filed under a pair', () => {
    expect(integrity.keyMismatchOn(thing.score, 'student and assignment')).toBe(
      'Score key does not match its student and assignment',
    )
    expect(integrity.keyMismatchOn(thing.benchmarkResult, 'student and window')).toBe(
      'Benchmark result key does not match its student and window',
    )
  })
})

describe('a reference to something that is not there', () => {
  it('says it plainly when the thing has no name of its own', () => {
    expect(integrity.refersToUnknown(thing.enrollment, part.section)).toBe(
      'Enrollment refers to an unknown class',
    )
    expect(integrity.refersToUnknown(thing.enrollment, part.student)).toBe(
      'Enrollment refers to an unknown student',
    )
    expect(integrity.refersToUnknown(thing.score, part.student)).toBe(
      'Score refers to an unknown student',
    )
    expect(integrity.refersToUnknown(thing.score, part.assignment)).toBe(
      'Score refers to an unknown assignment',
    )
    expect(integrity.refersToUnknown(thing.benchmarkResult, part.student)).toBe(
      'Benchmark result refers to an unknown student',
    )
    expect(integrity.refersToUnknown(thing.benchmarkResult, part.benchmarkWindow)).toBe(
      'Benchmark result refers to an unknown benchmark session',
    )
    expect(integrity.refersToUnknown(thing.behaviorRecord, part.student)).toBe(
      'Behavior record refers to an unknown student',
    )
    expect(integrity.refersToUnknown(thing.behaviorRecord, part.behavior)).toBe(
      'Behavior record refers to an unknown behavior',
    )
    expect(integrity.refersToUnknown(thing.behaviorRecord, part.antecedent)).toBe(
      'Behavior record refers to an unknown antecedent',
    )
    expect(integrity.refersToUnknown(thing.reportCard, part.student)).toBe(
      'Report card refers to an unknown student',
    )
    expect(integrity.refersToUnknown(thing.reportCard, part.gradingPeriod)).toBe(
      'Report card refers to an unknown grading period',
    )
    expect(integrity.refersToUnknown(thing.reportCard, part.subject)).toBe(
      'Report card refers to an unknown subject',
    )
  })

  it('quotes the name when the thing has one', () => {
    expect(integrity.namedRefersToUnknown(thing.assignment, 'Chapter 3 quiz', part.section)).toBe(
      'Assignment "Chapter 3 quiz" refers to an unknown class',
    )
    expect(
      integrity.namedRefersToUnknown(thing.assignment, 'Chapter 3 quiz', part.gradingPeriod),
    ).toBe('Assignment "Chapter 3 quiz" refers to an unknown grading period')
    expect(integrity.namedRefersToUnknown(thing.assignment, 'Chapter 3 quiz', part.subject)).toBe(
      'Assignment "Chapter 3 quiz" refers to an unknown subject',
    )
    expect(integrity.namedRefersToUnknown(thing.assignment, 'Chapter 3 quiz', part.category)).toBe(
      'Assignment "Chapter 3 quiz" refers to an unknown category',
    )
    expect(integrity.namedRefersToUnknown(thing.assignment, 'Chapter 3 quiz', part.standard)).toBe(
      'Assignment "Chapter 3 quiz" refers to an unknown standard',
    )
    expect(integrity.namedRefersToUnknown(thing.benchmark, 'DIBELS ORF', part.section)).toBe(
      'Benchmark "DIBELS ORF" refers to an unknown class',
    )
    expect(integrity.namedRefersToUnknown(thing.benchmark, 'DIBELS ORF', part.subject)).toBe(
      'Benchmark "DIBELS ORF" refers to an unknown subject',
    )
    expect(integrity.namedRefersToUnknown(thing.benchmark, 'DIBELS ORF', part.standard)).toBe(
      'Benchmark "DIBELS ORF" refers to an unknown standard',
    )
    expect(integrity.namedRefersToUnknown(thing.benchmarkWindow, 'Fall', part.benchmark)).toBe(
      'Benchmark session "Fall" refers to an unknown benchmark',
    )
    expect(integrity.namedRefersToUnknown(thing.behavior, 'Calling out', part.class)).toBe(
      'Behavior "Calling out" refers to an unknown class',
    )
    expect(integrity.namedRefersToUnknown(thing.antecedent, 'Transition', part.class)).toBe(
      'Antecedent "Transition" refers to an unknown class',
    )
    expect(integrity.namedRefersToUnknown(thing.gradingPeriod, 'Quarter 1', part.class)).toBe(
      'Grading period "Quarter 1" refers to an unknown class',
    )
  })

  it('uses the code, unquoted, for a standard', () => {
    expect(integrity.codedRefersToUnknown(thing.standard, '4.NBT.B.5', part.subject)).toBe(
      'Standard 4.NBT.B.5 refers to an unknown subject',
    )
    expect(integrity.codedRefersToUnknown(thing.standard, '4.NBT.B.5', part.parent)).toBe(
      'Standard 4.NBT.B.5 refers to an unknown parent',
    )
    expect(integrity.codedRefersToUnknown(thing.standard, '4.NBT.B.5', part.framework)).toBe(
      'Standard 4.NBT.B.5 refers to an unknown framework',
    )
  })
})

describe('something belonging to another class or subject', () => {
  it('says which class it strayed from', () => {
    expect(
      integrity.namedBelongsElsewhere(thing.assignment, 'Chapter 3 quiz', part.gradingPeriod),
    ).toBe('Assignment "Chapter 3 quiz" is in a grading period belonging to another class')
    expect(integrity.namedBelongsElsewhere(thing.benchmark, 'DIBELS ORF', part.subject)).toBe(
      'Benchmark "DIBELS ORF" is in a subject belonging to another class',
    )
  })

  it('says what the tag was and why it does not fit', () => {
    expect(integrity.taggedWrongSubject(thing.assignment, 'Chapter 3 quiz', '4.NBT.B.5')).toBe(
      'Assignment "Chapter 3 quiz" is tagged with 4.NBT.B.5, which belongs to a different subject',
    )
    expect(integrity.taggedWrongSubject(thing.benchmark, 'DIBELS ORF', '4.NBT.B.5')).toBe(
      'Benchmark "DIBELS ORF" is tagged with 4.NBT.B.5, which belongs to a different subject',
    )
  })
})

describe('the ones said only once', () => {
  it('says them the way they were always said', () => {
    expect(integrity.sectionScaleWrong('Room 14', 'letter')).toBe(
      'Class "Room 14" letter scale is missing or not a letter scale',
    )
    expect(integrity.sectionScaleWrong('Room 14', 'mastery')).toBe(
      'Class "Room 14" mastery scale is missing or not a mastery scale',
    )
    expect(integrity.enrolledTwice).toBe('Student is enrolled in the same class twice')
    expect(integrity.standardParentSubject('4.NBT.B.5')).toBe(
      'Standard 4.NBT.B.5 and its parent are in different subjects',
    )
    expect(integrity.assignmentScaleWrong('Chapter 3 quiz')).toBe(
      'Assignment "Chapter 3 quiz" is scored on a missing or non-mastery scale',
    )
    expect(integrity.assignmentDuplicateClassroomWork('Chapter 3 quiz')).toBe(
      'Assignment "Chapter 3 quiz" came from the same Google Classroom work as another in this class',
    )
    expect(integrity.percentRange).toBe('Percent score must be between 0 and 1')
    expect(integrity.levelRange).toBe('Level score must be a level index on the scale')
    expect(integrity.completeRange).toBe('Complete score must be 0 or 1')
    expect(integrity.benchmarkTopBand('DIBELS ORF')).toBe(
      'Benchmark "DIBELS ORF" has a top range starting above its highest possible score',
    )
    expect(integrity.windowTopBand('DIBELS ORF', 'Fall')).toBe(
      '"DIBELS ORF" session "Fall" has a top range starting above the highest possible score',
    )
    expect(integrity.antecedentFromAnotherClass).toBe(
      'Behavior record uses an antecedent belonging to another class',
    )
    // A card names a report rather than a grading period now, and the sentence follows it.
    expect(integrity.reportCardSubjectElsewhere).toBe(
      'Report card has a subject from a class other than its report',
    )
  })
})

describe('a file that will not parse at all', () => {
  it('says how many problems, and how many were not listed', () => {
    expect(integrity.invalid).toBe('Invalid gradebook')
    expect(integrity.problemCount(4)).toBe('4 problems found in the gradebook')
    expect(integrity.andMore(3)).toBe('and 3 more')
    expect(integrity.withPath('Score refers to an unknown student', 'scores.abc')).toBe(
      'Score refers to an unknown student (scores.abc)',
    )
  })
})
