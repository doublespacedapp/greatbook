// Every word the app says to a teacher. See docs/copy.md for the vocabulary this holds
// itself to and the rules a new entry follows.
//
// Areas are exported as separate bindings rather than assembled into one object, so a
// component that reads the grid's words does not depend on what setup says, and editing
// one area does not change the type of another.
//
// Nothing here names English. That is the whole of the locale seam: entries are plain
// strings and functions returning strings, with no `as const`, so `typeof scores` is
// already the shape a second table is checked against rather than a description of these
// particular words.
// The shapes, for a caller assembling a sentence out of parts the catalog cannot know:
// a list of names it was handed, a count it just computed. The words still come from an
// area below.
export { bullets, commaList, count, labeled, list, plural, possessive, present } from './format'
export type { PluralForms } from './format'

export { assignments } from './assignments'
export { benchmarks } from './benchmarks'
export { behaviors } from './behaviors'
export { calendar } from './calendar'
export { common } from './common'
export { contacts } from './contacts'
export { copies } from './copies'
export { curriculum } from './curriculum'
export { dates } from './dates'
export { explore } from './explore'
export { firstRun } from './first-run'
export { grading } from './grading'
export { grid } from './grid'
export { imports } from './imports'
export { install } from './install'
export { integrity } from './integrity'
export { license } from './license'
export { lists } from './lists'
export { people } from './people'
export { reportCard } from './report-card'
export { scores } from './scores'
export { settings } from './settings'
export { setup } from './setup'
export { shell } from './shell'
export { storage } from './storage'
export { tour } from './tour'
export { trends } from './trends'
