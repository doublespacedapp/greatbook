import { common } from '../common'

// How a grade is worked out for one class: the shape of the course grade, what a missing
// paper counts as, how a percent is rounded, and the two scales.
//
// The words for what comes out of the calculation live in src/copy/grading.ts. These are
// the words the teacher sets it up in.
export const gradingSetup = {
  title: (className: string) => `Grading for ${className}`,

  // The one switch that changes everything else on the page. standardsModeBody is the
  // description beside it, in the Grading panel and in first run, and says what the
  // switch does when on.
  standardsMode: 'Standards mode',
  standardsModeBody: 'Every score becomes a level. No percents or letter grades.',

  // The two ways a course grade is worked out, each with a hint under its name, in the
  // Grading panel and in first run.
  courseGrade: 'Course grade',
  totalPoints: 'Total points',
  totalPointsHint: 'Points earned out of points possible.',
  weightedCategories: 'Weighted categories',
  weightedCategoriesHint:
    'Each category is graded alone, then combined by the weights in Categories.',

  // What a paper that never arrived counts as, in the grade and in a level alike.
  //
  // Two answers, said plainly in terms of what happens rather than named after the policy
  // a school gives them. There were five words across two boxes -- three for the grade,
  // including a minimum percent, and two for levels -- and a teacher choosing between them
  // wants to know only whether the paper counts.
  missingWork: 'Missing work',
  missingZero: 'Counts as 0',
  missingExclude: 'Does not count',

  // What a paper handed in late loses. Set here once for the class; a score is marked late
  // in the grid, one cell at a time.
  //
  // "Takes off" rather than "penalty" in the sentence under the boxes, because what a
  // teacher needs to know is what happens to the number. The label stays the words a
  // school hands its teachers in a policy, which is what they will be looking for.
  latePenalty: 'Late penalty',
  // The first choice in the late penalty menu: no penalty.
  latePenaltyNone: 'None',
  latePenaltyPoints: 'Points',
  latePenaltyPercent: 'Percent',
  latePenaltyAmount: 'Amount taken off late work',
  // A worked example against a real total, because "minus ten percent" is ambiguous until
  // it is put against one: it is ten percent of what the assignment is worth, not ten
  // percent of what the child earned. Computed from the setting so it moves with it, the
  // way the rounding example does.
  latePenaltyExample: (original: string, adjusted: string, total: string) =>
    `Example: ${original} out of ${total} handed in late counts as ${adjusted}.`,
  // Levels and done / not done are quantities of nothing, so there is nothing to take off.
  // Said here rather than left for a teacher to discover from a cell that did not change.
  latePenaltySkips: 'Levels and done / not done are never docked.',

  rounding: 'Rounding',
  wholePercent: 'Whole percent',
  oneDecimal: 'One decimal',
  twoDecimals: 'Two decimals',
  // Rounding is abstract until one number is put through it, so a worked example sits
  // under the box and moves as it does.
  example: (shown: string, letter: string | undefined) =>
    `Example: 89.45% shows as ${shown}${letter === undefined ? '' : `, a ${letter}`}.`,

  // The two scales. Rows read from highest to lowest, the way a teacher reads a scale. On
  // a mastery scale the number comes from the row's position and cannot be typed; a letter
  // scale is nothing but labels, so it needs one.
  levels: 'Levels',
  letterGrades: 'Letter grades',
  number: 'Number',
  label: 'Label',
  fromPercent: 'From percent',
  // The heading over what each minimum works out to. Read from the level above rather than
  // typed, so it is a heading over an answer and not over a field.
  range: 'Range',
  color: common.colorLabel,
  noLabel: 'None',
  minimumPercent: 'Minimum percent',
  // The number is what a teacher types in a cell to give the level, which is not obvious
  // from a column of digits.
  typeToGive: (level: number) => `Type ${String(level)} in a cell to give this level`,
  colorForLevel: (level: number) => `Color for level ${String(level)}`,
  levelName: (level: number) => `level ${String(level)}`,
  // The label a new letter grade arrives with, in a field the teacher types over.
  newLevelLabel: 'New',
  addLevel: 'Add level',
  addLetterGrade: 'Add letter grade',
}
