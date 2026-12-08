// How a standard is written out, from where it lives now.
//
// It moved into src/domain/standard-text.ts when the Data tab's table needed to name a
// standard in a column: a dataset is built in the domain, and the domain cannot import the
// interface. Nothing about it was ever about a screen.
//
// Re-exported here so every component keeps importing it from where it always did.
export { standardName, standardShort, subjectName } from '@/domain/standard-text'
