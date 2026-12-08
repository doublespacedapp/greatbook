import { count } from '../format'

// Setting up a class's own columns: what they are filed under.
//
// The words a column is read and answered in live in src/copy/lists.ts, beside the tab that
// says them, and the editor's own words are in that file's `panel`. What is here is the
// band at the top of the Setup tab, which is a different job and a different screen -- the
// same split the contact methods keep.
export const listSetup = {
  categories: 'Categories',

  categoryName: 'Category name',
  newCategory: 'New category',
  // The placeholder in the add row's name box, under the list categories.
  newCategoryPlaceholder: 'New category',
  addCategory: 'Add category',

  // The heading over the columns themselves, which the tab never needed while the band
  // above did not exist: two lists under one title read as one list with a gap in it.
  lists: 'Lists',
  // The column on a list's row, and the count on a category's.
  category: 'Category',
  listsColumn: 'Lists',
  listCount: (n: number) => count(n, { one: 'list', other: 'lists' }),

  // In the editor, where a column is filed. Named for the column for the reason the color
  // and symbol pickers are: a picker with nothing written on it needs the thing it belongs
  // to said.
  pickCategory: 'Not filed',
  categoryForList: (name: string) => `Category for ${name}`,

  // The error toast when a list category is added or renamed to a name the class already
  // holds. The store refuses the same collision on its own; this is the message.
  categoryTaken: (name: string) => `A category named "${name}" already exists.`,
}
