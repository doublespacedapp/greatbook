import { common } from '../common'
import { behaviorNames } from './behaviors'
import { categories } from './categories'
import { contactNames } from './contacts'
import { gradingPeriods, setupClass, tabList } from './class'
import { gradingSetup } from './grading'
import { listSetup } from './lists'
import { nameLists } from './names'
import { classroomImport, standardsImport } from './imports'
import { standardEditor, standards } from './standards'
import { students } from './students'
import { subjects } from './subjects'
import { transfer } from './transfer'

// Setting a class up: everything a teacher decides once and then marks against.
//
// One area, split across files because it is the largest screen in the app and a single
// table would be unreadable. The split follows the panels a teacher sees, so a word is
// found where the screen that says it is.
export const setup = {
  // The rail down the left. These name the panels rather than the things in them, which
  // is why several come from common and the rest do not: "Class" and "Grading" are only
  // ever said here, and "Students" is the same word the grid puts over its first column.
  rail: {
    class: 'Class',
    students: common.students,
    subjects: subjects.title,
    standards: common.standards,
    categories: categories.title,
    behaviors: common.behaviors,
    contacts: common.contacts,
    calendar: common.calendar,
    lists: common.lists,
    grading: 'Grading',
  },

  // A row holding work will not go, and says what is in the way rather than showing
  // nothing to press. Said by the grading periods and by every list of names, which are
  // the places in setup that refuse rather than offering an undo.
  inUse: (name: string) => `${name} is in use and cannot be removed`,

  names: nameLists,

  class: setupClass,
  tabs: tabList,
  gradingPeriods,
  transfer,
  students,
  subjects,
  categories,
  standards,
  standardEditor,
  behaviors: behaviorNames,
  contacts: contactNames,
  lists: listSetup,
  grading: gradingSetup,
  classroomImport,
  standardsImport,
}
