import { type Result, err } from 'neverthrow'

import { storage } from '@/copy'
import { parseGradebook } from '@/domain/parse'
import type { Gradebook } from '@/domain/schema'

import { isLegacyDocument, upgradeLegacyDocument } from './legacy'
import { migrate } from './migrations'
import { PersistenceError } from './port'

export const GRADEBOOK_FILE_EXTENSION = '.greatbook.json'

// What the extension was before the app was renamed to Greatbook, still recognized
// wherever a name is read. A teacher who has been using the app has files on disk with
// this on the end, and they open and display the same as any other: the picker asks for
// JSON rather than for a full extension, so what this covers is the two places that take
// a name apart, plainName and the function below. Nothing writes it any more.
export const LEGACY_GRADEBOOK_FILE_EXTENSION = '.gradebook.json'

// What a place says when it is asked to call the gradebook something else.
//
// Three answers rather than two, because "nothing happened" used to cover both of the
// ways this fails and they are not the same thing to a teacher. A browser that cannot
// rename a file it was handed will never be able to, and the interface should say so
// before the button is pressed; a name already taken is about this attempt and this name.
// Collapsing them is what let a rename that silently did nothing look like one that
// worked, while the copy in Google Drive took the new name and the two drifted apart.
export type Renamed<Ref> =
  // The place did it, and this is what the file ended up being called.
  | { kind: 'renamed'; ref: Ref; name: string }
  // This place cannot rename at all, whatever the name.
  | { kind: 'unsupported' }
  // It could have, and would not: the name is taken, or the folder refused it.
  | { kind: 'refused'; why: string }

// The name a gradebook file is given, with the part that is not the teacher's business
// put back on. Here rather than in each place that renames, so the three agree.
export function withGradebookExtension(wanted: string): string {
  if (wanted.endsWith(GRADEBOOK_FILE_EXTENSION)) return wanted
  // A name that still carries the old extension loses it rather than keeping both, so
  // renaming a file made before the rename gives "Room 14.greatbook.json" and never
  // "Room 14.gradebook.json.greatbook.json".
  const stem = wanted.endsWith(LEGACY_GRADEBOOK_FILE_EXTENSION)
    ? wanted.slice(0, wanted.length - LEGACY_GRADEBOOK_FILE_EXTENSION.length)
    : wanted
  return `${stem}${GRADEBOOK_FILE_EXTENSION}`
}

// The backup file is the gradebook document as JSON, nothing more, so it stays
// readable by anything that reads JSON.
export function serializeGradebook(gradebook: Gradebook): string {
  return JSON.stringify(gradebook, null, 2)
}

// Text from a file the teacher picked. Upgraded from the oldest shape, migrated, then
// validated: the same three steps the browser store runs, in the same order, so a
// gradebook written through one door always opens through the other.
export function deserializeGradebook(text: string): Result<Gradebook, PersistenceError> {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return err(new PersistenceError('invalid', storage.file.notABackup))
  }
  const upgraded = isLegacyDocument(raw)
    ? upgradeLegacyDocument(raw as Record<string, unknown>)
    : raw
  return migrate(upgraded).andThen((doc) =>
    parseGradebook(doc).mapErr(
      (e) =>
        new PersistenceError(
          'invalid',
          storage.file.backupUnreadable,
          e.issues.map((i) => (i.path === '' ? i.message : `${i.message} (${i.path})`)),
        ),
    ),
  )
}

const yearPart = (schoolYear: string) => schoolYear.replace(/[^0-9a-zA-Z-]+/g, '-')

// greatbook-2026-27-2026-10-16-1432.greatbook.json
//
// The time is in the name as well as the day, so that two backups taken in one afternoon
// are two files rather than one offered name a teacher has to change by hand or one file
// silently written over. A teacher taking a second backup has almost always just done
// something they want to be able to come back from.
//
// Local rather than UTC, and to the minute rather than the second: this is a name a
// teacher reads and sorts by, so it should say the time they took it, and nobody takes
// two backups inside a minute on purpose.
export function backupFileName(gradebook: Gradebook, at: Date = new Date()): string {
  return datedBackupName(yearPart(gradebook.schoolYear), at)
}

// A copy of a saved record that would not open, kept before a restore replaces it. There
// is no school year to name it by, because the year is inside what would not be read.
// Named like every other copy otherwise, so the list dates it and the rule that clears old
// copies out counts it the same way.
export function unreadableBackupFileName(at: Date = new Date()): string {
  return datedBackupName(storage.fileName.unreadable, at)
}

function datedBackupName(label: string, at: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  const day = `${String(at.getFullYear())}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`
  const time = `${pad(at.getHours())}${pad(at.getMinutes())}`
  return storage.fileName.backup(label, day, time, GRADEBOOK_FILE_EXTENSION)
}

// The same moment as the name above says it, without the name around it: local, to the
// minute, and with no offset on the end.
//
// Here rather than wherever it is needed because it is half of the naming scheme. The
// time a copy was taken is read back out of its name, so it comes back local and naive,
// and anything comparing a moment against one of those has to be holding the same kind
// of thing. Comparing a naive local string with an instant in UTC is wrong by whatever
// the offset happens to be, which is nothing at all on a machine set to UTC and an hour
// or thirteen everywhere else.
export function localMinuteOf(at: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${String(at.getFullYear())}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}T${pad(
    at.getHours(),
  )}:${pad(at.getMinutes())}`
}

// greatbook-2026-27-backup.greatbook.json, the name offered for the one file backups
// are written to when they happen on their own.
//
// No date in it, unlike a backup taken by hand. The same file is written over each
// time, so a date would be a lie about a file that was last written this morning, and
// it would leave the teacher looking in their folder for a name that is not there. The
// school year stays, so two years of teaching do not end up in one file. It is offered
// during first run as well, before there is a gradebook to take a year from.
export function autoBackupFileName(schoolYear?: string): string {
  const year = schoolYear === undefined ? '' : `-${yearPart(schoolYear)}`
  return storage.fileName.autoBackup(year, GRADEBOOK_FILE_EXTENSION)
}
