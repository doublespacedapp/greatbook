import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'

import { test } from 'vitest'

import { parseGradebook } from '@/domain/parse'
import { ENTITY_MAPS, type EntityMapName, type Gradebook } from '@/domain/schema'
import { deserializeGradebook, serializeGradebook } from '@/persistence/file'

// Folds rows out of a teacher's earlier copies back into their gradebook.
//
// This exists because of one teacher and one evening. Her gradebook was kept on two
// computers through Google Drive; on 2026-09-18 the document on one of them was replaced
// wholesale by the copy from the other, which had last agreed with Drive three days
// earlier. A class set of benchmark scores, four behavior records and three parent
// conversations stopped being on her screen. Every one of them was still sitting in the
// backups folder beside the gradebook, because the app had been taking hourly copies all
// along and nothing had pruned them yet.
//
// So this is a rescue and not a feature. It is run by hand, at somebody's request, over a
// folder that exists on one person's computer, and it is deliberately not part of
// `pnpm test`: see scripts/rescue.vitest.config.ts for why it has its own config and how
// to run it.
//
//   GREATBOOK_FOLDER=... GREATBOOK_OUT=... \
//     pnpm vitest run --config scripts/rescue.vitest.config.ts
//
// GREATBOOK_FOLDER is the folder holding the gradebook and a backups/ directory beside
// it. GREATBOOK_OUT is where the repaired document is written; the teacher opens it
// through Settings, Restore, which reads it through exactly the reader used here.
//
// What it does, and the whole of what it does: for every entity map in the document, take
// the union of the rows that stamp themselves with an updatedAt, keeping for each id the
// one stamped latest. It never removes a row and never touches anything outside those
// maps -- not meta, not the school year, not the tab arrangement -- because those are
// settings the teacher has since changed on purpose and the copies would drag them
// backwards.
//
// Only rows that stamp themselves, and that restriction is the difference between a rescue
// and a mess. A row with no stamp cannot be told from an older version of itself, so
// "latest wins" means nothing for it and the only honest answer is the document the
// teacher is using today. Run without that rule over the folder this was written for, it
// brought back fifty-nine standards she had deleted on purpose -- a framework she had
// trimmed, restored in full, on the same pass that restored her benchmark scores.
//
// What it still costs, said plainly because whoever runs this has to weigh it: a stamped
// row deliberately deleted since the oldest copy comes back. That is why the report below
// names every row it brings back rather than printing a count. It is meant to be read
// before anybody is asked to trust the file.

type Row = Record<string, unknown> & { updatedAt?: unknown }

// The stamp a row carries, or nothing when it does not carry one.
//
// A row without one is left alone entirely rather than being given an empty stamp that
// would lose every comparison: see the header for what happened the one time it was
// treated as merely the earliest.
const stampOf = (row: Row): string | undefined =>
  typeof row.updatedAt === 'string' ? row.updatedAt : undefined

type Restored = {
  readonly map: EntityMapName
  readonly id: string
  readonly what: 'brought back' | 'stamped later elsewhere'
  readonly from: string
  readonly was: string
  readonly now: string
  readonly row: Row
}

// Every gradebook in the folder, oldest first, with the one in use last.
//
// Backup names carry the date and the minute (see backupFileName in
// src/persistence/file.ts), so sorting them by name sorts them by age. AppleDouble files
// are skipped: a folder that has been through a zip on a Mac has a ._name.json beside
// every real one, and they are not JSON.
function copiesInOrder(folder: string): readonly { name: string; text: string }[] {
  const backups = join(folder, 'backups')
  const earlier = readdirSync(backups)
    .filter((name) => name.endsWith('.json') && !name.startsWith('._'))
    .sort()
    .map((name) => ({
      name: join('backups', name),
      text: readFileSync(join(backups, name), 'utf8'),
    }))
  const current = readdirSync(folder)
    .filter((name) => name.endsWith('.json') && !name.startsWith('._') && name !== 'settings.json')
    .filter((name) => name !== 'google.json')
  if (current.length !== 1) {
    throw new Error(
      `expected one gradebook in ${folder}, found ${current.length}: ${current.join(', ')}`,
    )
  }
  const name = current[0] as string
  return [...earlier, { name, text: readFileSync(join(folder, name), 'utf8') }]
}

// Nothing here knows what a row means, which is the point: the rule is the same for a
// benchmark result and a parent conversation, and a map added to the schema is walked by
// this the day it is added because ENTITY_MAPS is derived from the shape rather than
// written out by hand.
function foldIn(
  current: Gradebook,
  earlier: readonly { name: string; gradebook: Gradebook }[],
): { document: Gradebook; restored: readonly Restored[] } {
  const working = structuredClone(current) as unknown as Record<string, Record<string, Row>>
  const held = new Map<string, Restored>()
  const asItStands = current as unknown as Record<string, Record<string, Row>>

  for (const map of ENTITY_MAPS) {
    const mine = working[map] ?? {}
    for (const { name, gradebook } of earlier) {
      const theirs = (gradebook as unknown as Record<string, Record<string, Row>>)[map] ?? {}
      for (const [id, row] of Object.entries(theirs)) {
        const stamp = stampOf(row)
        if (stamp === undefined) continue
        const here = mine[id]
        const hereStamp = here === undefined ? undefined : stampOf(here)
        // A row that is here and says nothing about when it changed stays exactly as it
        // is. Replacing it would be choosing an older copy over the teacher's own on no
        // evidence at all.
        if (here !== undefined && hereStamp === undefined) continue
        if (hereStamp !== undefined && hereStamp >= stamp) continue
        // Held rather than written straight in, so that a row appearing in six copies is
        // reported once, naming the copy whose version actually won. No map name has a
        // colon in it, so the pair reads as one name and two rows cannot collide.
        held.set(`${map}:${id}`, {
          map,
          id,
          what: asItStands[map]?.[id] === undefined ? 'brought back' : 'stamped later elsewhere',
          from: name,
          was: hereStamp ?? '-',
          now: stamp,
          row,
        })
        mine[id] = row
      }
    }
    working[map] = mine
  }

  return { document: working as unknown as Gradebook, restored: [...held.values()] }
}

// How a row reads to somebody checking this by eye, rather than as JSON.
//
// A benchmark result says which child and which sitting, because a bare compound key and a
// number is exactly what nobody can check. Everything else falls back to naming the child,
// which is the one thing every kind of row here has.
function describe(gb: Gradebook, one: Restored): string {
  const row = one.row
  const named = (id: unknown): string | undefined => {
    const student = typeof id === 'string' ? gb.students[id] : undefined
    return student === undefined ? undefined : `${student.firstName} ${student.lastName}`
  }
  if (one.map === 'benchmarkResults') {
    const window = typeof row.windowId === 'string' ? gb.benchmarkWindows[row.windowId] : undefined
    const test = window === undefined ? undefined : gb.benchmarks[window.benchmarkId]
    return `${named(row.studentId) ?? one.id} -- ${test?.name ?? '?'} ${window?.label ?? '?'} -- ${String(row.score)}`
  }
  const when = typeof row.date === 'string' ? ` on ${row.date}` : ''
  const note = typeof row.note === 'string' ? ` -- ${row.note.length} characters of note` : ''
  // Whatever the row is, it is named by the child where it has one and by its own id
  // where it does not, so a map nobody thought about here still reads as something a
  // person can go and look at.
  return `${named(row.studentId) ?? one.id}${when}${note}`
}

test('folds rows out of the earlier copies back into the gradebook', () => {
  const folder = process.env['GREATBOOK_FOLDER']
  const out = process.env['GREATBOOK_OUT']
  if (folder === undefined || out === undefined) {
    throw new Error('set GREATBOOK_FOLDER and GREATBOOK_OUT; see the header of this file')
  }

  // Every copy read through the app's own reader, so each one arrives at the current
  // schema version in the current shape and the fold below is comparing like with like. A
  // copy that will not read is reported and skipped rather than stopping the rescue: the
  // whole value of this is in the copies that do read.
  const read: { name: string; gradebook: Gradebook }[] = []
  for (const copy of copiesInOrder(folder)) {
    const parsed = deserializeGradebook(copy.text)
    if (parsed.isErr()) {
      console.log(`skipped ${copy.name}: ${parsed.error.message}`)
      continue
    }
    read.push({ name: copy.name, gradebook: parsed.value })
  }
  const last = read[read.length - 1]
  if (last === undefined) throw new Error('no copy in that folder could be read')

  const earlier = read.slice(0, -1)
  console.log(`\nread ${read.length} copies; ${basename(last.name)} is the one in use\n`)

  const { document, restored } = foldIn(last.gradebook, earlier)

  // Validated through the same check the app runs on anything it opens. A union of rows
  // from several documents can break a rule no single row is wrong about, so the result
  // cannot be assumed to open however carefully it was built.
  const checked = parseGradebook(document)
  if (checked.isErr()) {
    console.log(checked.error.summary(20))
    throw checked.error
  }

  const byMap = new Map<EntityMapName, Restored[]>()
  for (const one of restored) byMap.set(one.map, [...(byMap.get(one.map) ?? []), one])
  for (const [map, rows] of byMap) {
    console.log(`${map}: ${rows.length}`)
    for (const one of rows) {
      console.log(`  ${one.what.padEnd(23)} ${describe(checked.value, one)}`)
      console.log(`  ${''.padEnd(23)} was ${one.was}, now ${one.now}, from ${one.from}`)
    }
    console.log('')
  }
  if (restored.length === 0) console.log('nothing to bring back\n')

  writeFileSync(out, serializeGradebook(checked.value), 'utf8')
  console.log(`wrote ${out}\n`)
})
