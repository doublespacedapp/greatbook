import { count } from '../format'

// What an assignment is filed as: Homework, Test, Project. Whether a category carries a
// weight depends on how the class is graded, so the panel says which of the three states
// it is in rather than showing weights that do nothing.
export const categories = {
  title: 'Categories',
  // The description under the panel's title, one of three by how the class is graded.
  // This one shows in Standards mode.
  standardsModeDescription: 'No weights in Standards mode.',
  // The description in a class graded by weighted categories, with the running total of
  // the weights.
  //
  // The second sentence is added only while some categories have a weight and some do
  // not, and gives the figure a blank weight counts as.
  weightedDescription: (totalWeight: number, blankCountsAs?: number) =>
    `Weights are shares of the total (${String(totalWeight)}), not percents.` +
    (blankCountsAs === undefined
      ? ''
      : ` A blank weight counts as the average of the others (${String(blankCountsAs)}).`),
  // The description in a class graded by total points.
  description: 'Weights apply only with weighted categories, set in Grading.',

  // The switch that sets a category aside from the grade. The same words an assignment's
  // own box uses, because it is the same answer given for everything filed there at once.
  counts: 'Counts toward grade',
  countsFor: (name: string) => `${name} counts toward grade`,
  // Under the category on an assignment, so nobody wonders later why a score moved nothing.
  notCounted: (name: string) => `Work in ${name} does not count toward the grade.`,
  // And where it counts but nobody has said how much, in a class that weights categories.
  noWeightYet: (name: string, countsAs: number) =>
    `${name} has no weight yet and counts as ${String(countsAs)}. Set one in Setup.`,
  // On the column's hover in the grid.
  notCountedShort: 'Category does not count toward grade',

  weight: 'Weight',
  dropLowest: 'Drop lowest',
  assignments: 'Assignments',
  categoryName: 'Category name',
  // No weight at all, which is different from a weight of zero.
  noWeight: 'none',
  noDrop: '0',

  // The toast after a category is removed. When it held assignments they move to another
  // category, and the second sentence says how many and where.
  removed: (name: string) => `Removed ${name}.`,
  removedMoved: (name: string, moved: number, into: string) =>
    `Removed ${name}. ${count(moved, { one: 'assignment', other: 'assignments' })} moved to ${into}.`,

  newPlaceholder: 'New category',
  add: 'Add category',
}
