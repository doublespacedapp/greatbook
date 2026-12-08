// Duplicating a class, saving one to a file, and opening a file all move the same parts,
// so one dialog asks the same question three ways and these words follow it.
export const transfer = {
  duplicateTitle: (name: string) => `Duplicate ${name}`,
  exportTitle: (name: string) => `Export ${name} as a template`,
  importTitle: 'Import a template',

  // Bringing a class in names the file it came from, because a teacher who has just
  // chosen a file wants to see which.
  fromFile: (fileName: string) => `From ${fileName}.`,

  // The buttons. Import is common.importAction; these two are only ever said here.
  duplicate: 'Duplicate',
  export: 'Export',

  // Each part with how many of it there are, so a teacher can tell an empty tick box from
  // a full one before pressing anything.
  subjects: (n: number) => `Subjects (${String(n)})`,
  standards: (n: number) => `Standards (${String(n)})`,
  categories: (n: number) => `Categories (${String(n)})`,
  grading: 'Grading settings and scales',
  assignments: (n: number) => `Assignments (${String(n)})`,
  benchmarks: (n: number) => `Benchmarks (${String(n)})`,
  behaviors: (n: number) => `Behaviors (${String(n)})`,
  contactMethods: (n: number) => `Contact methods (${String(n)})`,
  // The one row whose number is not a count of what the row is named after: a class has
  // one schedule and the figure worth showing is how much is in it. So the noun is said
  // out loud rather than leaving "Schedule (45)" to be read as forty-five schedules.
  schedule: (n: number) => `Schedule (${String(n)} blocks)`,
  students: (n: number) => `Students (${String(n)})`,

  // Whether the work that lands in the copy is the same work as this class's, or the new
  // class's own. Only ever asked when duplicating a class.
  //
  // Link rather than sync, which this app already uses for keeping copies of a whole
  // gradebook in agreement across places, and one word means one idea. Link also has two
  // ends, which is the part that matters: an edit to either class reaches the other, so a
  // word suggesting one of them leads would be describing something else.
  //
  // One row per part, sitting under the part it names, because they are separate
  // decisions: a second period of one course usually sets the same work, and may or may
  // not screen against the first period's tests.
  linkAssignments: 'Link assignments to the new class',
  linkBenchmarks: 'Link benchmarks to the new class',
  // The hint under each of the two link rows in the duplicate dialog.
  linkHint: 'Edits in either class apply to both.',
}
