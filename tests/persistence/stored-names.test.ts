import { describe, expect, it } from 'vitest'

import {
  ALL_PARTS,
  CLASS_BUNDLE_KIND,
  LEGACY_CLASS_BUNDLE_KIND,
  deserializeClass,
  extractClass,
  serializeClass,
} from '@/domain/transfer'
import {
  GRADEBOOK_FILE_EXTENSION,
  LEGACY_GRADEBOOK_FILE_EXTENSION,
  backupTakenAt,
  withGradebookExtension,
} from '@/persistence'
import { DRIVE_GRADEBOOK_ID_KEY, DRIVE_MARKER } from '@/premium/config'
import { plainName } from '@/store'

import { instant } from '@/domain/dates'
import { buildElementaryGradebook } from '@/domain/fixtures'

const AT = instant('2026-10-16T09:00:00.000Z')

// One class lifted out of the sample gradebook, which is what a template holds.
function aTemplate() {
  const gb = buildElementaryGradebook()
  // From the section rather than from the key, because a SectionId is branded and the
  // keys of the map are plain strings as far as the type system is concerned.
  const section = Object.values(gb.sections)[0]
  if (section === undefined) throw new Error('the sample gradebook has no class')
  const bundle = extractClass(gb, section.id, ALL_PARTS, AT)
  if (bundle === undefined) throw new Error('the sample class could not be extracted')
  return bundle
}

// The names the app writes into places it does not own: a teacher's disk, their browser's
// storage, and their Google Drive. Renaming any of them is not a refactor, because the old
// name is still out there holding somebody's work, and nothing about a rename announces
// itself -- the app simply starts looking in a place nothing has ever written to, finds
// nothing, and carries on as though the teacher were new.
//
// These were all unasserted when the app was renamed from Gradebook to Greatbook, which is
// the reason for the file: five of them could have been changed by a careless
// find-and-replace with a green suite either side.

describe('the names written into Google Drive', () => {
  it('marks the files this app made', () => {
    // Queried, not just written: drive-api looks files up by this key, so changing it
    // makes every file a teacher already has invisible, and the app then makes a second
    // one rather than failing where anybody would see it.
    expect(DRIVE_MARKER).toEqual({ key: 'greatbook', value: 'true' })
  })

  it('says which gradebook a file holds', () => {
    expect(DRIVE_GRADEBOOK_ID_KEY).toBe('greatbookId')
  })
})

describe('the name a class template is marked with', () => {
  it('is written under the new name', () => {
    expect(CLASS_BUNDLE_KIND).toBe('greatbookClass')
  })

  it('still opens a template written under the old one', () => {
    // A template is a file one teacher hands to another, so copies written before the
    // rename are in other people's hands and cannot be reissued.
    const asOldFile = JSON.stringify({ ...aTemplate(), kind: LEGACY_CLASS_BUNDLE_KIND })

    const opened = deserializeClass(asOldFile)

    expect(opened.isOk()).toBe(true)
  })

  it('refuses a file that is not a template at all', () => {
    expect(deserializeClass(JSON.stringify({ kind: 'somethingElse' })).isErr()).toBe(true)
  })

  it('round-trips what it writes', () => {
    const reopened = deserializeClass(serializeClass(aTemplate()))

    expect(reopened._unsafeUnwrap().kind).toBe(CLASS_BUNDLE_KIND)
  })
})

describe('the extension on a gradebook file', () => {
  it('is put on a name that has none', () => {
    expect(withGradebookExtension('Room 14')).toBe(`Room 14${GRADEBOOK_FILE_EXTENSION}`)
  })

  it('is not put on twice', () => {
    expect(withGradebookExtension(`Room 14${GRADEBOOK_FILE_EXTENSION}`)).toBe(
      `Room 14${GRADEBOOK_FILE_EXTENSION}`,
    )
  })

  it('replaces the old extension rather than stacking on it', () => {
    // Otherwise renaming a file made before the rename offers the teacher
    // "Room 14.gradebook.json.greatbook.json".
    expect(withGradebookExtension(`Room 14${LEGACY_GRADEBOOK_FILE_EXTENSION}`)).toBe(
      `Room 14${GRADEBOOK_FILE_EXTENSION}`,
    )
  })

  it('is taken off either spelling when a teacher is shown the name', () => {
    expect(plainName(`Room 14${GRADEBOOK_FILE_EXTENSION}`)).toBe('Room 14')
    expect(plainName(`Room 14${LEGACY_GRADEBOOK_FILE_EXTENSION}`)).toBe('Room 14')
  })

  it('leaves a name that is neither alone', () => {
    expect(plainName('notes.txt')).toBe('notes.txt')
  })
})

describe('recognizing a backup in a folder', () => {
  it('reads the time out of one written under the new name', () => {
    expect(backupTakenAt('greatbook-2026-27-2026-10-16-1432.greatbook.json')).toBe(
      '2026-10-16T14:32',
    )
  })

  it('reads the same minute out of a second copy taken in it', () => {
    // A name only goes to the minute and a write truncates, so two copies asked for
    // inside one minute are named apart with a counter. Unrecognized here, such a copy
    // would be listed under its own filename where the time should be, sort as the
    // oldest thing in the folder, and be the first one cleared out -- which is precisely
    // the copy kept to make a restore reversible.
    expect(backupTakenAt('greatbook-2026-27-2026-10-16-1432-2.greatbook.json')).toBe(
      '2026-10-16T14:32',
    )
    expect(backupTakenAt('greatbook-2026-27-2026-10-16-1432-13.greatbook.json')).toBe(
      '2026-10-16T14:32',
    )
  })

  it('still reads one written under the old name', () => {
    // A folder a teacher has been backing up to all term holds these. Unrecognized, they
    // would stop being offered to restore from and stop being pruned, so they would sit
    // there for good while the folder filled up beside them.
    expect(backupTakenAt('gradebook-2026-27-2026-10-16-1432.gradebook.json')).toBe(
      '2026-10-16T14:32',
    )
  })

  it('is not fooled by a file that merely sits in the same folder', () => {
    expect(backupTakenAt('term plan.docx')).toBeUndefined()
    expect(backupTakenAt('greatbook-notes.greatbook.json')).toBeUndefined()
  })
})
