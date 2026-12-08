import { type Result, err, ok } from 'neverthrow'

import { storage } from '@/copy'

import {
  type ClassBundle,
  CLASS_BUNDLE_FORMAT,
  CLASS_BUNDLE_KIND,
  LEGACY_CLASS_BUNDLE_KIND,
} from './class-bundle'

// A class saved to a file as a template, so it can be handed to another teacher or
// used as the starting point for next year. The file is the same bundle a duplicate
// is built from, in plain JSON, with the format version it was written by.

export class ClassFileError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ClassFileError'
  }
}

export function serializeClass(bundle: ClassBundle): string {
  return JSON.stringify(bundle, null, 2)
}

// A name a teacher typed, made safe to put in a file name. Empty when nothing survives,
// which the caller answers for: a template falls back to its own word for untitled, and
// nothing here knows what any particular file is called.
//
// Its own function because there is more than one kind of file named after a class now, and
// two sanitizers that disagree about which characters are allowed is how one of them ends
// up letting a slash through into a path.
export function fileSlug(name: string): string {
  return name
    .trim()
    .replace(/[^\w -]+/g, '')
    .replace(/\s+/g, '-')
    .toLowerCase()
}

export function classFileName(name: string, today: string): string {
  const safe = fileSlug(name)
  return storage.template.fileName(safe === '' ? storage.template.untitled : safe, today)
}

// Reads a class file. The shape is checked far enough to give a teacher a plain
// answer; the parts that land in the gradebook are validated by the schema on save.
export function deserializeClass(text: string): Result<ClassBundle, ClassFileError> {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return err(new ClassFileError(storage.template.notATemplate))
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw))
    return err(new ClassFileError(storage.template.notATemplate))
  const value = raw as Record<string, unknown>
  // Either marker: a template written before the rename to Greatbook is a file somebody
  // already has, and refusing it would break a handover that used to work.
  if (value['kind'] !== CLASS_BUNDLE_KIND && value['kind'] !== LEGACY_CLASS_BUNDLE_KIND)
    return err(new ClassFileError(storage.template.notATemplateFix))
  const format = value['formatVersion']
  if (typeof format !== 'number' || format > CLASS_BUNDLE_FORMAT)
    return err(new ClassFileError(storage.template.tooNew))
  if (typeof value['section'] !== 'object' || value['section'] === null)
    return err(new ClassFileError(storage.template.missingClass))
  // Anything missing becomes empty rather than an error, which is what lets a template
  // written before benchmarks or behaviors existed still open and simply bring none.
  //
  // A template written while templates still carried marks has scores and benchmarkResults
  // in it. They are not listed here and nothing reads them, so such a file opens as the
  // class it describes and leaves the marks in the file.
  for (const field of BUNDLE_LISTS) {
    if (!Array.isArray(value[field])) value[field] = []
  }
  return ok(value as unknown as ClassBundle)
}

// Every field of a bundle that is a list of rows.
//
// Worked out from the bundle's own type rather than written out by hand, which is the point:
// the loop above is what lets an old template open and simply bring none of what it
// predates, so a field the loop has forgotten arrives as undefined and every reader that
// walks it throws. That is not a rule a hand-kept list can be trusted with -- it was one,
// and it had already lost the three the schedule added.
//
// A record rather than an array, so the type insists on every name: adding a list to
// ClassBundle stops the app compiling until it has been added here too, and the error names
// the one left out.
type BundleList = {
  [K in keyof ClassBundle]: ClassBundle[K] extends readonly unknown[] ? K : never
}[keyof ClassBundle]

const everyBundleList: Record<BundleList, true> = {
  standards: true,
  frameworks: true,
  categories: true,
  scales: true,
  assignments: true,
  benchmarks: true,
  benchmarkWindows: true,
  behaviors: true,
  antecedents: true,
  consequences: true,
  contactMethods: true,
  terms: true,
  rotations: true,
  timeBlocks: true,
  pullouts: true,
  adults: true,
  lists: true,
  listCategories: true,
  listOptions: true,
  subjects: true,
  students: true,
  enrollments: true,
}

const BUNDLE_LISTS = Object.keys(everyBundleList) as readonly BundleList[]
