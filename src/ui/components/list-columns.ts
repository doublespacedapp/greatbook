// The rule every list of rows lays itself out by: Setup's panels, and the two lists the
// first-run wizard shows before there is a gradebook for Setup to open.
//
// A list here is not a table: the header, each row and the add row are separate grid
// containers that repeat the same track list. Separate grids only line up when no track
// sizes itself from its own content, so a track list may not end in `auto` and may not use a
// bare `1fr` — `1fr` means `minmax(auto,1fr)`, which a long name can still widen. Fixed
// widths and fractions of the same leftover space line up; anything content-sized does not.
// This is the rule assignments-view.tsx states over its own columns, written once here
// because every panel in Setup follows it.
//
// The tracks stay spelled out as whole literal strings in each panel rather than being
// assembled from pieces here, because Tailwind only emits a class it can find written out in
// the source. The widths those literals use:
//
//   24px            the drag handle at the head of a reorderable row
//   minmax(0,1fr)   the name column, and anything else sharing what is left over
//   2rem            actions, where the column only ever holds one icon button
//   4rem            actions, where the add row sits in the same grid and says "Add"
//   8.5rem          actions, where the add row says "Add" and "Cancel"
//
// The actions width is per list rather than global: it has to fit the widest control that
// column ever holds in that list, and the lists differ in whether their add row is inside
// the grid or beside it. It is in rem because index.css sets the root font to 20px, so
// `size-8` is 40px here and a px track would drift from the button if that scale changed.

// Rows center their action controls in that reserved track, so a column of trash cans
// reads as a column and sits over the middle of the add row's wider Add button. Against
// the right edge, which is where they were, a 2rem icon in a 4rem track lined up with
// nothing above or below it.
export const ACTION_ALIGN = 'justify-self-center'
