// What a teacher is told when a gradebook file does not hold together.
//
// These are read only when a file is damaged, and they are read as a list, so they are
// written to one shape rather than sixty. Every one names the thing that is wrong and
// what it points at, in that order, so a teacher scanning ten of them can see the pattern
// without reading each to the end.
//
// The nouns are named once here rather than written into each sentence. That is what
// keeps "grading period" from becoming "term" in one message and "marking period" in the
// next, and it is the whole of the work a second locale has to do on this file.
const thing = {
  section: 'Class',
  enrollment: 'Enrollment',
  standard: 'Standard',
  assignment: 'Assignment',
  score: 'Score',
  benchmark: 'Benchmark',
  benchmarkWindow: 'Benchmark session',
  benchmarkResult: 'Benchmark result',
  behavior: 'Behavior',
  behaviorRecord: 'Behavior record',
  antecedent: 'Antecedent',
  consequence: 'Consequence',
  contactMethod: 'Contact method',
  contactRecord: 'Contact record',
  gradingPeriod: 'Grading period',
  rotation: 'Rotation',
  timeBlock: 'Block',
  pullout: 'Pullout',
  adult: 'Adult',
  dayPlan: 'Day',
  // What one block is doing on one date. "Lesson" is what a teacher calls the thing being
  // planned, and it is not the block: a block repeats, and this is one meeting of it.
  lesson: 'Lesson',
  serviceMinutes: 'Required minutes',
  // A column a class keeps for itself. "List" is what a teacher calls the whole thing, so
  // the row that holds one answer is named for the answer rather than for the list.
  list: 'List',
  listOption: 'List choice',
  listEntry: 'List answer',
  report: 'Report',
  reportCard: 'Report card',
  // The catch-all for the maps checked together at the end, where the kind of thing is
  // not worth naming one by one.
  entity: 'Entity',
}

// The same nouns as they appear inside a sentence rather than at the start of one.
const part = {
  section: 'class',
  student: 'student',
  subject: 'subject',
  parent: 'parent',
  framework: 'framework',
  gradingPeriod: 'grading period',
  report: 'report',
  category: 'category',
  standard: 'standard',
  assignment: 'assignment',
  benchmark: 'benchmark',
  benchmarkWindow: 'benchmark session',
  behavior: 'behavior',
  antecedent: 'antecedent',
  consequence: 'consequence',
  contactMethod: 'contact method',
  class: 'class',
  rotation: 'rotation',
  pullout: 'pullout',
  adult: 'adult',
  day: 'day',
  block: 'block',
  list: 'list',
  listOption: 'list choice',
}

export const integrity = {
  thing,
  part,

  // An entity filed under a key that is not its own id.
  keyMismatch: (what: string) => `${what} key does not match its id`,
  // The two that are filed under a pair rather than an id.
  keyMismatchOn: (what: string, parts: string) => `${what} key does not match its ${parts}`,

  // A reference to something that is not there. Three forms, because some things are
  // named, some carry a code, and some have neither and are known only by their kind.
  refersToUnknown: (what: string, other: string) => `${what} refers to an unknown ${other}`,
  namedRefersToUnknown: (what: string, name: string, other: string) =>
    `${what} "${name}" refers to an unknown ${other}`,
  codedRefersToUnknown: (what: string, code: string, other: string) =>
    `${what} ${code} refers to an unknown ${other}`,

  // Something that belongs to one class or subject being used by another.
  namedBelongsElsewhere: (what: string, name: string, where: string) =>
    `${what} "${name}" is in a ${where} belonging to another class`,
  taggedWrongSubject: (what: string, name: string, code: string) =>
    `${what} "${name}" is tagged with ${code}, which belongs to a different subject`,

  // The rest, each said only once.
  sectionScaleWrong: (name: string, kind: 'letter' | 'mastery') =>
    `Class "${name}" ${kind} scale is missing or not a ${kind} scale`,
  enrolledTwice: 'Student is enrolled in the same class twice',
  standardParentSubject: (code: string) =>
    `Standard ${code} and its parent are in different subjects`,
  assignmentScaleWrong: (title: string) =>
    `Assignment "${title}" is scored on a missing or non-mastery scale`,
  assignmentDuplicateClassroomWork: (title: string) =>
    `Assignment "${title}" came from the same Google Classroom work as another in this class`,
  percentRange: 'Percent score must be between 0 and 1',
  levelRange: 'Level score must be a level index on the scale',
  completeRange: 'Complete score must be 0 or 1',
  benchmarkTopBand: (name: string) =>
    `Benchmark "${name}" has a top range starting above its highest possible score`,
  windowTopBand: (benchmark: string, label: string) =>
    `"${benchmark}" session "${label}" has a top range starting above the highest possible score`,
  behaviorFromAnotherClass: 'Behavior record names behaviors belonging to different classes',
  antecedentFromAnotherClass: 'Behavior record uses an antecedent belonging to another class',
  consequenceFromAnotherClass: 'Behavior record uses a consequence belonging to another class',
  reportCardSubjectElsewhere: 'Report card has a subject from a class other than its report',
  blockClassMismatch: 'Block is in a schedule or a day belonging to another class',
  blockSubjectElsewhere: 'Block names a subject belonging to another class',
  blockPulloutElsewhere: 'Block names a pullout belonging to another class',
  blockAdultElsewhere: 'Block names an adult belonging to another class',
  // An answer of the wrong shape for the column it is filed under: a date in a column that
  // takes a check, or two choices where the column allows one.
  listAnswerWrongKind: (name: string) => `List "${name}" has an answer of the wrong kind`,
  listAnswerTooMany: (name: string) => `List "${name}" allows one answer and has more`,
  listOptionElsewhere: (name: string) =>
    `List "${name}" has an answer naming another list's choice`,

  // What the whole file is said to be when it will not parse at all.
  invalid: 'Invalid gradebook',
  problemCount: (n: number) => `${String(n)} problems found in the gradebook`,
  andMore: (n: number) => `and ${String(n)} more`,
  withPath: (message: string, path: string) => `${message} (${path})`,
}
