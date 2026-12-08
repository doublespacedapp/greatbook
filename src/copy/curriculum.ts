// What a class is made of: standards, subjects, grade levels. The words here are read in
// the grid, in setup, and on a report card, which is why they are one table rather than
// three.

// The shape of a grade level, written out here rather than imported: copy depends on
// nothing, and this union is small enough that repeating it is cheaper than an edge from
// the catalog to the domain.
type Level = number | 'K' | 'other'

export const curriculum = {
  // How a standard is written out, so the same fields always mean the same thing: the
  // code identifies it and the label is its statement, the words a framework publishes.
  // The description holds anything extra a framework adds, such as an assessment
  // boundary, and that belongs in the standards editor rather than in a tooltip.
  //
  // A standard need not have a code. Without one it is written by its label alone.
  standardName: (code: string | undefined, label: string) =>
    code === undefined ? label : `${code} ${label}`,
  // The short form, for a chip or a column header where there is room for one thing: the
  // code where there is one, and otherwise the label, which is then all it is known by.
  standardShort: (code: string | undefined, label: string) => code ?? label,

  // A grade level as a label of its own.
  gradeLevel: (level: Level) =>
    level === 'K' ? 'Kindergarten' : level === 'other' ? 'Other' : `Grade ${String(level)}`,

  // The same level part-way through a sentence: "a set for grade 4". Written out rather
  // than lowercased at the call site, because case is not a transformation a language
  // will survive: a German noun keeps its capital and a Turkish I lowercases to a
  // dotless one.
  gradeLevelLower: (level: Level) =>
    level === 'K' ? 'kindergarten' : level === 'other' ? 'other' : `grade ${String(level)}`,
}
