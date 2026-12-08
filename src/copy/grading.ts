// Working out a grade, and the words for what comes out.
export const grading = {
  // The ranges an assignment's spread is reported in. Written as spans rather than
  // letters because an assignment is not always graded on letters, and a teacher reading
  // a distribution wants the percents.
  distribution: {
    below60: 'Below 60%',
    sixties: '60 to 69%',
    seventies: '70 to 79%',
    eighties: '80 to 89%',
    nineties: '90 to 100%',
  },

  // Work a teacher has not filed under any category of their own.
  uncategorized: 'Uncategorized',

  // The percents one level covers, so a legend says what a color means rather than only
  // naming it, and the scale editor says what each minimum adds up to. Shared by the grid's
  // key and the setup editor, which is why it sits here rather than under either one.
  levelRange: (low: number, high: number) => `${String(low)}-${String(high)}%`,
  // The top level, which has no end: a percent can pass 100 on extra credit, and a
  // ceiling that is not there should not be printed as though it were.
  levelFrom: (low: number) => `${String(low)}%+`,

  // Rules a scale has to follow, said when a teacher has just broken one in setup.
  scale: {
    letterNeedsLabel: 'Every letter grade needs a label',
    levelsAscending: 'Scale levels must be in ascending order of minimum percent',
    rangesAscending: 'Ranges must be in ascending order of lowest score',
  },

  // A grading period that ends before it starts.
  termBackwards: 'Term must end on or after it starts',
  reportBackwards: 'Report must end on or after it starts',
}
