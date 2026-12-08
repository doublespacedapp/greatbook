import { describe, expect, it } from 'vitest'

import { buildElementaryGradebook, buildSecondaryGradebook } from '@/domain/fixtures'
import { scheduleForDay, standardRollup } from '@/domain/compute'
import { parseGradebook } from '@/domain/parse'
import { ENTITY_MAPS, SCHEMA_VERSION } from '@/domain/schema'
import { backupFileName, deserializeGradebook, migrate, serializeGradebook } from '@/persistence'

import { aGradebookWithSomethingEverywhere } from '../domain/a-gradebook-with-something-everywhere'

describe('backup files', () => {
  it('round-trips a gradebook through text', () => {
    const gb = buildElementaryGradebook()
    const text = serializeGradebook(gb)
    const back = deserializeGradebook(text)
    expect(back.isOk()).toBe(true)
    expect(back._unsafeUnwrap()).toEqual(gb)
  })

  // The same trip over a document with something in every map.
  //
  // The test above is built from the sample class, which leaves six maps empty -- the
  // report cards, the lesson plans, the removal notes, the frameworks, the comment bank and
  // the rotations. Two empty maps compare equal whatever serializing does to them, so those
  // six had never been through this at all while the suite reported itself as passing. A
  // report card was the one to worry about: it carries a finalized time and a grade, a
  // comment and a snapshot per subject, every one of them optional.
  //
  // aGradebookWithSomethingEverywhere throws if any map it knows about has fewer than two
  // rows, so this cannot quietly go hollow again when a map is added.
  it('round-trips a gradebook with something in every map', () => {
    const gb = aGradebookWithSomethingEverywhere()
    const text = serializeGradebook(gb)
    const back = deserializeGradebook(text)
    expect(back.isOk()).toBe(true)
    expect(back._unsafeUnwrap()).toEqual(gb)
  })

  it('names the file after the school year, the day and the time', () => {
    // The time is there so two backups taken in one afternoon are two files rather than
    // one name the teacher has to change by hand, or one file written over.
    expect(backupFileName(buildElementaryGradebook(), new Date(2026, 9, 16, 14, 32))).toBe(
      'greatbook-2026-27-2026-10-16-1432.greatbook.json',
    )
  })

  it('rejects text that is not JSON, not a gradebook, or from a newer version', () => {
    expect(deserializeGradebook('not json')._unsafeUnwrapErr().kind).toBe('invalid')
    expect(deserializeGradebook('[1,2,3]')._unsafeUnwrapErr().kind).toBe('invalid')
    expect(deserializeGradebook('{"hello":"world"}')._unsafeUnwrapErr().kind).toBe('invalid')
    const newer = { ...buildElementaryGradebook(), schemaVersion: 99 }
    const err = deserializeGradebook(JSON.stringify(newer))._unsafeUnwrapErr()
    expect(err.kind).toBe('newerVersion')
    expect(err.message).toContain('newer version')
  })

  it('reports validation problems with details a person can read', () => {
    const broken = buildElementaryGradebook()
    const enrollment = Object.values(broken.enrollments)[0]
    if (enrollment === undefined) throw new Error('fixture changed')
    enrollment.studentId = 'ghost' as typeof enrollment.studentId
    const err = deserializeGradebook(JSON.stringify(broken))._unsafeUnwrapErr()
    expect(err.kind).toBe('invalid')
    expect(err.details.join('\n')).toContain('unknown student')
  })

  it('migrate passes the current version through unchanged', () => {
    const gb = buildElementaryGradebook()
    expect(migrate(gb)._unsafeUnwrap()).toBe(gb)
  })

  // Version 3 added the optional link back to a Google Classroom export, and version 4 the
  // behavior log. A version 2 gradebook has neither, so it climbs to whatever the current
  // version is, and the whole document must still open. Asserted against SCHEMA_VERSION
  // rather than a number, so the next bump does not have to remember this test.
  it('opens a version 2 gradebook, which had no imported links', () => {
    const gb: Record<string, unknown> = { ...buildElementaryGradebook(), schemaVersion: 2 }
    const upgraded = migrate(gb)._unsafeUnwrap() as Record<string, unknown>
    expect(upgraded['schemaVersion']).toBe(SCHEMA_VERSION)
    expect(deserializeGradebook(JSON.stringify(gb)).isOk()).toBe(true)
  })

  // Version 6 renamed the kind and gave a record room for several names on either side of
  // it. A version 5 document holds the old word and the old single field, and every part
  // of that has to arrive on the other side: the word renamed, the one antecedent a list
  // of one, a record that had none still holding none, and the consequences list there to
  // be added to.
  describe('a version 5 gradebook, before the rename', () => {
    const old = () => {
      const gb = buildElementaryGradebook()
      const records = Object.values(gb.behaviorRecords)
      const withAntecedent = records.find((r) => r.antecedentIds !== undefined)
      const without = records.find((r) => r.antecedentIds === undefined)
      const antecedentId = withAntecedent?.antecedentIds?.[0]
      if (withAntecedent === undefined || without === undefined || antecedentId === undefined)
        throw new Error('fixture changed')

      // Written out field by field rather than spread and blanked, because a key holding
      // undefined is a key, and what a version 5 document has is no key at all.
      const asFive = (r: (typeof records)[number], carries: string | undefined) => ({
        id: r.id,
        studentId: r.studentId,
        behaviorId: r.behaviorIds[0],
        date: r.date,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        ...(carries === undefined ? {} : { antecedentId: carries }),
      })

      const rest: Record<string, unknown> = { ...gb }
      delete rest['consequences']
      return {
        doc: {
          ...rest,
          schemaVersion: 5,
          behaviors: Object.fromEntries(
            Object.entries(gb.behaviors).map(([id, b]) => [
              id,
              // Both kinds put back the way version 5 wrote them, so what comes out the
              // far end has been through every rename since rather than only the last.
              { ...b, kind: b.kind === 'interfering' ? 'concerning' : 'positive' },
            ]),
          ),
          behaviorRecords: {
            [withAntecedent.id]: asFive(withAntecedent, antecedentId),
            [without.id]: asFive(without, undefined),
          },
        } as unknown as Record<string, unknown>,
        withAntecedent,
        without,
        antecedentId,
      }
    }

    it('renames the kind on every behavior that had it', () => {
      const upgraded = migrate(old().doc)._unsafeUnwrap() as Record<string, unknown>
      const behaviors = Object.values(upgraded['behaviors'] as Record<string, { kind: string }>)
      // Concerning became negative in version 7 and interfering in version 8, so a
      // document written before either arrives holding the word the app says today.
      expect(behaviors.some((b) => b.kind === 'interfering')).toBe(true)
      expect(behaviors.some((b) => b.kind === 'desired')).toBe(true)
      expect(behaviors.every((b) => b.kind !== 'concerning')).toBe(true)
      expect(behaviors.every((b) => b.kind !== 'negative' && b.kind !== 'positive')).toBe(true)
    })

    // The step on its own, from the version right before it. The case above comes through
    // two renames at once, which would still pass if this step did nothing to a document
    // that had already reached version 7.
    it('renames both kinds on a version 7 gradebook', () => {
      const gb = buildElementaryGradebook()
      const asSeven = {
        ...gb,
        schemaVersion: 7,
        behaviors: Object.fromEntries(
          Object.entries(gb.behaviors).map(([id, b]) => [
            id,
            { ...b, kind: b.kind === 'interfering' ? 'negative' : 'positive' },
          ]),
        ),
      } as unknown as Record<string, unknown>

      const upgraded = migrate(asSeven)._unsafeUnwrap() as Record<string, unknown>

      const kinds = Object.values(upgraded['behaviors'] as Record<string, { kind: string }>).map(
        (b) => b.kind,
      )
      expect(kinds).toContain('interfering')
      expect(kinds).toContain('desired')
      expect(kinds.every((kind) => kind !== 'negative' && kind !== 'positive')).toBe(true)
      // Parsed rather than only reshaped, because a document the schema refuses is a
      // teacher meeting the backup screen instead of their year.
      expect(parseGradebook(upgraded).isOk()).toBe(true)
    })

    it('turns the one antecedent into a list, and leaves a record without one alone', () => {
      const { doc, withAntecedent, without, antecedentId } = old()
      const upgraded = migrate(doc)._unsafeUnwrap() as Record<string, unknown>
      const records = upgraded['behaviorRecords'] as Record<string, Record<string, unknown>>
      expect(records[withAntecedent.id]?.['antecedentIds']).toEqual([antecedentId])
      expect(records[withAntecedent.id]).not.toHaveProperty('antecedentId')
      expect(records[without.id]).not.toHaveProperty('antecedentIds')
    })

    it('arrives with an empty consequences list, and the whole document still opens', () => {
      const { doc } = old()
      const upgraded = migrate(doc)._unsafeUnwrap() as Record<string, unknown>
      expect(upgraded['consequences']).toEqual({})
      expect(upgraded['schemaVersion']).toBe(SCHEMA_VERSION)
      expect(deserializeGradebook(JSON.stringify(doc)).isOk()).toBe(true)
    })
  })

  // Version 15 gave a record room for more than one behavior, the way version 7 gave it
  // room for more than one antecedent. A version 14 document holds the single field, and
  // every record has to arrive on the other side naming the same behavior in a list.
  describe('a version 14 gradebook, with one behavior to a record', () => {
    const asFourteen = () => {
      const gb = buildElementaryGradebook()
      const behaviorRecords = Object.fromEntries(
        Object.entries(gb.behaviorRecords).map(([id, r]) => {
          const { behaviorIds, ...rest } = r
          return [id, { ...rest, behaviorId: behaviorIds[0] }]
        }),
      )
      const doc = { ...gb, schemaVersion: 14, behaviorRecords } as unknown as Record<
        string,
        unknown
      >
      const first = Object.values(gb.behaviorRecords)[0]
      if (first === undefined) throw new Error('the sample class has records')
      return { doc, first }
    }

    it('turns the one behavior into a list of one', () => {
      const { doc, first } = asFourteen()
      const upgraded = migrate(doc)._unsafeUnwrap() as Record<string, unknown>
      const records = upgraded['behaviorRecords'] as Record<string, Record<string, unknown>>
      expect(records[first.id]?.['behaviorIds']).toEqual(first.behaviorIds)
      // The old key goes, rather than sitting beside the new one where a later reader
      // would have two answers to choose between.
      expect(records[first.id]).not.toHaveProperty('behaviorId')
    })

    it('leaves a document the schema will open', () => {
      const { doc } = asFourteen()
      const upgraded = migrate(doc)._unsafeUnwrap() as Record<string, unknown>
      expect(upgraded['schemaVersion']).toBe(SCHEMA_VERSION)
      // Parsed rather than only reshaped: a document the schema refuses is a teacher
      // meeting the backup screen instead of their year.
      expect(parseGradebook(upgraded).isOk()).toBe(true)
    })
  })

  // Version 16 gave a class a schedule, which is five maps where the step that creates
  // them first wrote four.
  //
  // This case is shaped differently from every other migration test in this file on
  // purpose, and the difference is the whole of its value. The others start from the
  // current fixture and stamp an old version onto it, so their input already carries every
  // map the shape asks for -- which means a step that forgets to create one still passes,
  // and one did. Here the keys are taken out, so the document is the shape version 15
  // actually had.
  //
  // The lesson for the next bump is in how the input is built rather than in an assertion:
  // a version's case has to lack what that version lacked.
  describe('a version 15 gradebook, from before the schedule', () => {
    const scheduleMaps = ['rotations', 'timeBlocks', 'pullouts', 'serviceMinutes', 'dayPlans']

    const asFifteen = () => {
      const doc = { ...buildElementaryGradebook(), schemaVersion: 15 } as unknown as Record<
        string,
        unknown
      >
      // Left out rather than emptied. A key holding {} is the one thing that would hide a
      // step which never created it, which is what the case above this one explains.
      return Object.fromEntries(
        Object.entries(doc).filter(([key]) => !scheduleMaps.includes(key)),
      ) as Record<string, unknown>
    }

    it('arrives holding every one of them', () => {
      const upgraded = migrate(asFifteen())._unsafeUnwrap() as Record<string, unknown>
      const missing = scheduleMaps.filter((map) => upgraded[map] === undefined)
      expect(missing).toEqual([])
    })

    it('opens, which a document short of a map cannot do', () => {
      const upgraded = migrate(asFifteen())._unsafeUnwrap() as Record<string, unknown>
      expect(upgraded['schemaVersion']).toBe(SCHEMA_VERSION)
      expect(parseGradebook(upgraded).isOk()).toBe(true)
    })
  })

  // Version 18 made the tab bar the teacher's. Five booleans on the grading policy became
  // one ordered list on the class, covering every tab rather than five of them.
  describe('a version 17 gradebook, from before the tab bar', () => {
    const tabFlags = [
      'benchmarksMode',
      'behaviorsMode',
      'contactsMode',
      'scheduleMode',
      'listsMode',
    ]

    // The fixture written the old way: the five flags back on the policy, and no bar.
    const asSeventeen = () => {
      const gb = buildElementaryGradebook()
      const sections: Record<string, unknown> = {}
      for (const [id, section] of Object.entries(gb.sections)) {
        const { tabs, ...rest } = section
        const on = (tab: string) => tabs.some((c) => c.tab === tab && 'shown' in c && c.shown)
        sections[id] = {
          ...rest,
          gradingPolicy: {
            ...section.gradingPolicy,
            benchmarksMode: on('benchmarks'),
            behaviorsMode: on('behaviors'),
            contactsMode: on('contacts'),
            scheduleMode: on('calendar'),
            listsMode: on('lists'),
          },
        }
      }
      return { ...gb, sections, schemaVersion: 17 } as unknown as Record<string, unknown>
    }

    const upgradedSections = () => {
      const upgraded = migrate(asSeventeen())._unsafeUnwrap() as Record<string, unknown>
      expect(upgraded['schemaVersion']).toBe(SCHEMA_VERSION)
      expect(parseGradebook(upgraded).isOk()).toBe(true)
      return Object.values(upgraded['sections'] as Record<string, Record<string, unknown>>)
    }

    it('keeps each class the tabs it had, in the order the bar stood in', () => {
      for (const section of upgradedSections()) {
        const tabs = section['tabs'] as { tab: string; shown?: boolean }[]
        expect(tabs.map((c) => c.tab)).toEqual([
          'setup',
          'grid',
          'benchmarks',
          'behaviors',
          'contacts',
          'calendar',
          'lists',
          'trends',
          'reportCards',
        ])
        // Room 14 gives screeners and logs behavior; Room 12 Math does neither. Both are
        // in the fixture, so this reads a real answer rather than one blanket value.
        const shown = (tab: string) => tabs.find((c) => c.tab === tab)?.shown
        const policy = section['gradingPolicy'] as Record<string, unknown>
        expect(shown('benchmarks')).toBe(section['name'] === 'Room 14')
        expect(shown('grid')).toBe(true)
        expect(shown('trends')).toBe(true)
        expect(shown('reportCards')).toBe(true)
        expect(policy).toBeDefined()
      }
    })

    it('leaves none of the five flags behind on any class', () => {
      for (const section of upgradedSections()) {
        const policy = section['gradingPolicy'] as Record<string, unknown>
        expect(tabFlags.filter((flag) => flag in policy)).toEqual([])
      }
    })
  })

  // Version 11 asks about missing work once instead of twice: the course grade's
  // three-option answer and the separate two-option one for levels became one field.
  describe('the one missing work setting', () => {
    const asTen = (missingTreatment: unknown, standards: unknown) => {
      const gb = buildElementaryGradebook()
      return {
        ...gb,
        schemaVersion: 10,
        sections: Object.fromEntries(
          Object.entries(gb.sections).map(([id, s]) => [
            id,
            {
              ...s,
              gradingPolicy: {
                ...s.gradingPolicy,
                missingTreatment,
                standardsMissingTreatment: standards,
              },
            },
          ]),
        ),
      } as unknown as Record<string, unknown>
    }

    const policyOf = (doc: Record<string, unknown>) => {
      const sections = doc['sections'] as Record<string, { gradingPolicy: Record<string, unknown> }>
      const first = Object.values(sections)[0]
      if (first === undefined) throw new Error('the fixture has a class')
      return first.gradingPolicy
    }

    it('keeps the answer a class chose, and drops the one for levels', () => {
      const upgraded = migrate(
        asTen({ kind: 'exclude' }, { kind: 'zero' }),
      )._unsafeUnwrap() as Record<string, unknown>
      const policy = policyOf(upgraded)
      expect(policy['missingTreatment']).toEqual({ kind: 'exclude' })
      expect(policy).not.toHaveProperty('standardsMissingTreatment')
      expect(parseGradebook(upgraded).isOk()).toBe(true)
    })

    // A minimum percent counted the paper, so it still counts -- as a zero, which is the
    // half of that answer the two remaining options can say.
    it('turns a minimum percent into a zero', () => {
      const upgraded = migrate(
        asTen({ kind: 'floorPercent', value: 0.5 }, { kind: 'exclude' }),
      )._unsafeUnwrap() as Record<string, unknown>
      expect(policyOf(upgraded)['missingTreatment']).toEqual({ kind: 'zero' })
      expect(parseGradebook(upgraded).isOk()).toBe(true)
    })
  })

  // Version 12 let a teacher name their gradebook.
  //
  // The step itself does nothing, and that is the point of testing it: what the bump buys
  // is the refusal. Without it a copy of the app that predates naming would open the file,
  // drop the name, and save it back without one.
  describe('naming a gradebook', () => {
    it('opens a version 11 gradebook, which had no name', () => {
      const doc: Record<string, unknown> = { ...buildElementaryGradebook(), schemaVersion: 11 }
      const upgraded = migrate(doc)._unsafeUnwrap() as Record<string, unknown>

      expect(upgraded['schemaVersion']).toBe(SCHEMA_VERSION)
      expect((upgraded['meta'] as Record<string, unknown>)['name']).toBeUndefined()
      expect(parseGradebook(upgraded).isOk()).toBe(true)
    })

    it('keeps a name that is already there', () => {
      const gb = buildElementaryGradebook()
      const named = { ...gb, meta: { ...gb.meta, name: 'Room 14' } }

      expect(parseGradebook(named)._unsafeUnwrap().meta.name).toBe('Room 14')
    })
  })

  // Version 13 let a class dock late work. Identity again, for the same reason: without
  // the bump, an older copy of the app would drop the setting and hand the file back
  // without it, so the teacher's answer would come and go between two computers.
  describe('docking late work', () => {
    it('opens a version 12 class, which docked nothing', () => {
      const gb = buildElementaryGradebook()
      const sections = Object.fromEntries(
        Object.entries(gb.sections).map(([id, s]) => {
          const policy: Record<string, unknown> = { ...s.gradingPolicy }
          delete policy['latePenalty']
          return [id, { ...s, gradingPolicy: policy }]
        }),
      )
      const doc: Record<string, unknown> = { ...gb, sections, schemaVersion: 12 }
      const upgraded = migrate(doc)._unsafeUnwrap() as Record<string, unknown>

      expect(upgraded['schemaVersion']).toBe(SCHEMA_VERSION)
      const parsed = parseGradebook(upgraded)
      expect(parsed.isOk()).toBe(true)
      for (const section of Object.values(parsed._unsafeUnwrap().sections)) {
        expect(section.gradingPolicy.latePenalty).toEqual({ kind: 'none' })
      }
    })

    it('keeps a penalty that is already set', () => {
      const gb = buildElementaryGradebook()
      const sections = Object.fromEntries(
        Object.entries(gb.sections).map(([id, s]) => [
          id,
          {
            ...s,
            gradingPolicy: { ...s.gradingPolicy, latePenalty: { kind: 'percent', amount: 10 } },
          },
        ]),
      )

      const parsed = parseGradebook({ ...gb, sections })._unsafeUnwrap()
      for (const section of Object.values(parsed.sections)) {
        expect(section.gradingPolicy.latePenalty).toEqual({ kind: 'percent', amount: 10 })
      }
    })
  })

  // Version 14 replaced the link a copied assignment kept to the one it was copied from
  // with a name every copy of one piece of work shares.
  describe('work kept in several classes', () => {
    // Two classes with the same assignment in both, described the old way: the copy in
    // the second class points at the original in the first.
    const asThirteen = (sourceOfCopy: string | undefined) => {
      const gb = buildSecondaryGradebook()
      const [original, copy] = Object.values(gb.assignments)
      if (original === undefined || copy === undefined) throw new Error('fixture changed')
      const assignments: Record<string, unknown> = { ...gb.assignments }
      assignments[copy.id] = { ...copy, sourceAssignmentId: sourceOfCopy ?? original.id }
      return {
        doc: { ...gb, assignments, schemaVersion: 13 } as unknown as Record<string, unknown>,
        originalId: original.id,
        copyId: copy.id,
      }
    }

    const assignmentsOf = (doc: Record<string, unknown>) =>
      doc['assignments'] as Record<string, Record<string, unknown>>

    it('puts the original and its copy in one group named by the original', () => {
      const { doc, originalId, copyId } = asThirteen(undefined)
      const upgraded = migrate(doc)._unsafeUnwrap() as Record<string, unknown>
      const after = assignmentsOf(upgraded)

      // The original's own id, so that two computers upgrading their own copy of one
      // gradebook separately arrive at the same group without having agreed first.
      expect(after[copyId]?.['copyGroupId']).toBe(originalId)
      expect(after[originalId]?.['copyGroupId']).toBe(originalId)
      expect(after[copyId]).not.toHaveProperty('sourceAssignmentId')
      expect(upgraded['schemaVersion']).toBe(SCHEMA_VERSION)
      expect(parseGradebook(upgraded).isOk()).toBe(true)
    })

    it('leaves an assignment that was never copied in no group', () => {
      const { doc, originalId, copyId } = asThirteen(undefined)
      const upgraded = migrate(doc)._unsafeUnwrap() as Record<string, unknown>
      const others = Object.entries(assignmentsOf(upgraded)).filter(
        ([id]) => id !== originalId && id !== copyId,
      )

      expect(others.length).toBeGreaterThan(0)
      for (const [, a] of others) expect(a['copyGroupId']).toBeUndefined()
    })

    // Version 13 held this: the link was only refused when the original was missing from
    // the same document, and a class carried in from a template arrived that way.
    it('leaves a copy whose original is not here in no group at all', () => {
      const { doc, copyId } = asThirteen('an-assignment-that-is-not-here')
      const upgraded = migrate(doc)._unsafeUnwrap() as Record<string, unknown>

      expect(assignmentsOf(upgraded)[copyId]?.['copyGroupId']).toBeUndefined()
      expect(assignmentsOf(upgraded)[copyId]).not.toHaveProperty('sourceAssignmentId')
      expect(parseGradebook(upgraded).isOk()).toBe(true)
    })
  })

  // Version 19 let a score remember what it was marked out of. The step does nothing, and
  // the test is here to say that on purpose: an absent field is what a version 18 document
  // already has, and absent already means the column's own total.
  describe('a version 18 gradebook, from before a paper could have its own total', () => {
    const asEighteen = () =>
      ({ ...buildElementaryGradebook(), schemaVersion: 18 }) as unknown as Record<string, unknown>

    it('opens with every mark exactly where it was', () => {
      const before = asEighteen()
      const upgraded = migrate(before)._unsafeUnwrap() as Record<string, unknown>

      expect(upgraded['schemaVersion']).toBe(SCHEMA_VERSION)
      expect(parseGradebook(upgraded).isOk()).toBe(true)
      expect(upgraded['scores']).toEqual(before['scores'])
    })

    it('gives no score a total of its own', () => {
      const upgraded = migrate(asEighteen())._unsafeUnwrap() as Record<string, unknown>
      const scores = Object.values(upgraded['scores'] as Record<string, { status: unknown }>)

      expect(scores.length).toBeGreaterThan(0)
      for (const score of scores) expect(score.status).not.toHaveProperty('outOf')
    })
  })

  // Version 20 gave a gradebook somewhere to record that a row was deliberately taken out,
  // and gave a block a second answer about who is there.
  describe('a version 19 gradebook, from before removals and the second adult', () => {
    // Built without the three things version 20 added rather than by stamping the version
    // on a current fixture. A fixture carries whatever the schema asks for today, so
    // stamping 19 on one would hand the step a document that already has the very things
    // the step exists to add, and the test would pass whether the step did anything or not.
    const asNineteen = () => {
      // Spread and deleted rather than blanked, because a key holding undefined is still
      // a key, and what a version 19 document has is no key at all.
      const doc: Record<string, unknown> = { ...buildElementaryGradebook(), schemaVersion: 19 }
      delete doc['removals']
      delete doc['adults']
      doc['timeBlocks'] = Object.fromEntries(
        Object.entries(doc['timeBlocks'] as Record<string, Record<string, unknown>>).map(
          ([id, block]) => {
            const old = { ...block }
            delete old['teacher']
            delete old['adultIds']
            return [id, old]
          },
        ),
      )
      return doc
    }

    it('would not open before the step runs', () => {
      // What makes the rest of this worth anything: the document really is missing it.
      expect(parseGradebook(asNineteen()).isOk()).toBe(false)
    })

    it('opens with somewhere to record a removal, and nothing recorded', () => {
      const upgraded = migrate(asNineteen())._unsafeUnwrap() as Record<string, unknown>

      expect(upgraded['schemaVersion']).toBe(SCHEMA_VERSION)
      expect(parseGradebook(upgraded).isOk()).toBe(true)
      // Correct empty: nothing was recording removals when this document was written, so
      // nothing here is known to have been taken out.
      expect(upgraded['removals']).toEqual({})
    })

    it('reads the teacher as with the class while the class was in the room', () => {
      const upgraded = migrate(asNineteen())._unsafeUnwrap() as Record<string, unknown>
      const blocks = Object.values(
        upgraded['timeBlocks'] as Record<string, { place: string; teacher: string }>,
      )

      // Both answers are represented, which is what makes the two assertions below mean
      // anything: a fixture that was all one way would pass either rule.
      expect(blocks.some((b) => b.place === 'here')).toBe(true)
      expect(blocks.some((b) => b.place === 'away')).toBe(true)
      for (const block of blocks) {
        expect(block.teacher).toBe(block.place === 'away' ? 'notWithThem' : 'withThem')
      }
    })

    it('names no adult on any block, and adds none to the class', () => {
      // A step may not guess, and there is nothing in a version 19 document to read a name
      // out of. The list arrives empty and the teacher fills it in.
      const upgraded = migrate(asNineteen())._unsafeUnwrap() as Record<string, unknown>
      const blocks = Object.values(upgraded['timeBlocks'] as Record<string, { adultIds: unknown }>)

      expect(upgraded['adults']).toEqual({})
      for (const block of blocks) expect(block.adultIds).toEqual([])
    })

    it('leaves every row exactly where it was', () => {
      const before = asNineteen()
      const upgraded = migrate(before)._unsafeUnwrap() as Record<string, unknown>

      // The blocks apart, which are the rows this step is about and are checked above.
      for (const map of ENTITY_MAPS) {
        if (map === 'timeBlocks' || map === 'adults') continue
        expect(upgraded[map], map).toEqual(before[map])
      }
    })

    it('changes nothing about a block but the two fields it adds', () => {
      const before = asNineteen()
      const upgraded = migrate(before)._unsafeUnwrap() as Record<string, unknown>
      const stripped = Object.fromEntries(
        Object.entries(upgraded['timeBlocks'] as Record<string, Record<string, unknown>>).map(
          ([id, block]) => {
            const back = { ...block }
            delete back['teacher']
            delete back['adultIds']
            return [id, back]
          },
        ),
      )

      expect(stripped).toEqual(before['timeBlocks'])
    })

    // The third day shape, which version 20 takes away.
    //
    // "Not meeting" emptied a date the school ran on, and the blocks have to be left saying
    // the same thing -- otherwise a teacher opens a field trip day to find a full timetable
    // they never taught. This is the half of the step that can go wrong quietly, so it is
    // checked by resolving the date rather than by reading the rows.
    const TRIP = '2026-09-15'
    const withATripDay = () => {
      const doc = asNineteen()
      const plans = { ...(doc['dayPlans'] as Record<string, unknown>) }
      const key = `${String(section().id)}:${TRIP}`
      plans[key] = {
        key,
        sectionId: section().id,
        date: TRIP,
        shape: { kind: 'notMeeting' },
        note: 'Field trip',
      }
      doc['dayPlans'] = plans
      return doc
    }
    const section = () => {
      const [first] = Object.values(buildElementaryGradebook().sections)
      if (first === undefined) throw new Error('the fixture has a class')
      return first
    }

    it('would have drawn a full timetable on the trip day if the step did nothing', () => {
      // What makes the test below worth anything: the date really does have lessons on it.
      const before = buildElementaryGradebook()
      const lessons = scheduleForDay(before, section().id, TRIP as never).classBlocks
      expect(lessons.length).toBeGreaterThan(0)
    })

    it('leaves the trip day as empty as the shape left it', () => {
      const upgraded = migrate(withATripDay())._unsafeUnwrap()
      const parsed = parseGradebook(upgraded)
      if (parsed.isErr()) throw new Error(parsed.error.issues.map((i) => i.message).join('\n'))

      const day = scheduleForDay(parsed.value, section().id, TRIP as never)
      expect(day.classBlocks).toEqual([])
      expect(day.outBlocks).toEqual([])
      // And the date is an ordinary one now, carrying the teacher's own words about it.
      expect(day.source.kind).toBe('usual')
      expect(day.note).toBe('Field trip')
    })

    it('leaves the other days, and the other class, exactly as they were', () => {
      const plain = migrate(asNineteen())._unsafeUnwrap() as Record<string, unknown>
      const tripped = migrate(withATripDay())._unsafeUnwrap() as Record<string, unknown>
      const mine = section().id
      const others = (doc: Record<string, unknown>) =>
        Object.values(doc['timeBlocks'] as Record<string, { sectionId: string }>).filter(
          (b) => b.sectionId !== mine,
        )

      // The second class never had the trip and must not gain a date off.
      expect(others(tripped)).toEqual(others(plain))
      // And the day before it is untouched.
      const parsed = parseGradebook(tripped)
      if (parsed.isErr()) throw new Error('the upgraded document opens')
      expect(
        scheduleForDay(parsed.value, mine, '2026-09-14' as never).classBlocks.length,
      ).toBeGreaterThan(0)
    })
  })

  // Version 21 says when a day plan, a service requirement and a lesson were last written.
  //
  // The step is the identity function, so what is worth testing is not what it does to a
  // document but what the version number does for one: these three maps are keyed by their
  // content, and the stamp is the only thing that tells a removal note the row it names has
  // been written again since. An older copy of the app strips a field it does not know and
  // saves the document back without it, which would put every one of those rows back into
  // the class of rows that stay removed. The bump is what stops that copy opening the file
  // at all.
  describe('a version 20 gradebook, from before the three rows said when they were written', () => {
    // Built without the stamps rather than by stamping the version on a current fixture.
    // They are optional, so a fixture carrying them would be a document the older shape
    // never had, and every assertion below would be about the wrong thing.
    const asTwenty = () => {
      const doc: Record<string, unknown> = {
        ...aGradebookWithSomethingEverywhere(),
        schemaVersion: 20,
      }
      for (const map of ['dayPlans', 'serviceMinutes', 'lessons'] as const) {
        doc[map] = Object.fromEntries(
          Object.entries(doc[map] as Record<string, Record<string, unknown>>).map(([key, row]) => {
            // Deleted rather than blanked: a key holding undefined is still a key, and
            // what a version 20 document has is no key at all.
            const old = { ...row }
            delete old['updatedAt']
            return [key, old]
          }),
        )
      }
      return doc
    }

    it('really is missing the stamps', () => {
      // What makes the rest of this worth anything.
      const doc = asTwenty()
      for (const map of ['dayPlans', 'serviceMinutes', 'lessons'] as const) {
        const rows = Object.values(doc[map] as Record<string, Record<string, unknown>>)
        expect(rows.length, map).toBeGreaterThan(0)
        for (const row of rows) expect(row, map).not.toHaveProperty('updatedAt')
      }
    })

    it('opens, and is brought up to the current version', () => {
      const upgraded = migrate(asTwenty())._unsafeUnwrap() as Record<string, unknown>

      expect(upgraded['schemaVersion']).toBe(SCHEMA_VERSION)
      expect(parseGradebook(upgraded).isOk()).toBe(true)
    })

    it('invents no stamp for a row that never had one', () => {
      // A step may not guess. There is nothing in a version 20 document to read a time out
      // of, and a guessed one would be worse than none: it would speak for the row against
      // a removal note it knows nothing about.
      const upgraded = migrate(asTwenty())._unsafeUnwrap() as Record<string, unknown>

      for (const map of ['dayPlans', 'serviceMinutes', 'lessons'] as const) {
        const rows = Object.values(upgraded[map] as Record<string, Record<string, unknown>>)
        for (const row of rows) expect(row, map).not.toHaveProperty('updatedAt')
      }
    })

    it('leaves every row exactly where it was', () => {
      const before = asTwenty()
      const upgraded = migrate(before)._unsafeUnwrap() as Record<string, unknown>

      for (const map of ENTITY_MAPS) expect(upgraded[map], map).toEqual(before[map])
    })

    it('refuses a document written by a version after this one', () => {
      // The whole point of the bump, from this side: the app that predates a field says so
      // rather than opening the file, dropping what it does not know and saving it back.
      const ahead = { ...aGradebookWithSomethingEverywhere(), schemaVersion: SCHEMA_VERSION + 1 }
      const refused = migrate(ahead)

      expect(refused.isErr()).toBe(true)
      expect(refused._unsafeUnwrapErr().kind).toBe('newerVersion')
    })
  })

  describe('a version 21 gradebook, from before a block could be left out of the planner', () => {
    // Built without the field rather than by stamping the version on a current fixture,
    // which has a block carrying it: that would be a document version 21 never wrote.
    const asTwentyOne = () => {
      const doc: Record<string, unknown> = {
        ...aGradebookWithSomethingEverywhere(),
        schemaVersion: 21,
      }
      doc['timeBlocks'] = Object.fromEntries(
        Object.entries(doc['timeBlocks'] as Record<string, Record<string, unknown>>).map(
          ([key, row]) => {
            const old = { ...row }
            delete old['planner']
            return [key, old]
          },
        ),
      )
      return doc
    }

    it('really is missing the field', () => {
      const blocks = Object.values(asTwentyOne()['timeBlocks'] as Record<string, unknown>)
      expect(blocks.length).toBeGreaterThan(0)
      for (const block of blocks) expect(block).not.toHaveProperty('planner')
    })

    it('opens, and is brought up to the current version', () => {
      const upgraded = migrate(asTwentyOne())._unsafeUnwrap() as Record<string, unknown>

      expect(upgraded['schemaVersion']).toBe(SCHEMA_VERSION)
      expect(parseGradebook(upgraded).isOk()).toBe(true)
    })

    it('leaves every block in the planner by writing nothing onto it', () => {
      const before = asTwentyOne()
      const upgraded = migrate(before)._unsafeUnwrap() as Record<string, unknown>

      for (const map of ENTITY_MAPS) expect(upgraded[map], map).toEqual(before[map])
    })
  })

  describe('a version 23 gradebook, from when a standard could be a group', () => {
    // Built with the field version 23 wrote on every standard, rather than by stamping the
    // version on a current fixture: the fixture's standards have no kind, so that document
    // would be one version 23 never saved. What held others was a group there.
    const asTwentyThree = () => {
      const doc: Record<string, unknown> = { ...buildElementaryGradebook(), schemaVersion: 23 }
      const rows = doc['standards'] as Record<string, Record<string, unknown>>
      const parents = new Set(Object.values(rows).map((row) => row['parentStandardId']))
      doc['standards'] = Object.fromEntries(
        Object.entries(rows).map(([key, row]) => [
          key,
          { ...row, kind: parents.has(key) ? 'group' : 'standard' },
        ]),
      )
      return doc
    }
    const groupsOf = (doc: Record<string, unknown>) =>
      Object.values(doc['standards'] as Record<string, Record<string, unknown>>).filter(
        (row) => row['kind'] === 'group',
      )

    it('really has groups in it', () => {
      expect(groupsOf(asTwentyThree()).length).toBeGreaterThan(0)
    })

    it('opens, and is brought up to the current version', () => {
      const upgraded = migrate(asTwentyThree())._unsafeUnwrap() as Record<string, unknown>

      expect(upgraded['schemaVersion']).toBe(SCHEMA_VERSION)
      expect(parseGradebook(upgraded).isOk()).toBe(true)
    })

    // The rule every step keeps: the ancestor the merge compares against is read back
    // through here, so a row this step rewrote would read as changed on both computers.
    it('rewrites no row on the way', () => {
      const before = asTwentyThree()
      const upgraded = migrate(before)._unsafeUnwrap() as Record<string, unknown>

      for (const map of ENTITY_MAPS) expect(upgraded[map], map).toEqual(before[map])
    })

    it('reads what was a group as a standard, with the level of what is under it', () => {
      const before = asTwentyThree()
      const gb = parseGradebook(migrate(before)._unsafeUnwrap())._unsafeUnwrap()
      const wasGroup = groupsOf(before).find((row) => row['code'] === '4.NBT')
      const standard = gb.standards[String(wasGroup?.['id'])]
      if (standard === undefined) throw new Error('the fixture has 4.NBT')

      expect(standard).not.toHaveProperty('kind')
      const student = Object.values(gb.students).find(
        (s) => standardRollup(gb, { studentId: s.id, standardId: standard.id }).kind === 'rollup',
      )
      expect(student).toBeDefined()
    })

    it('lets work be tagged with what was a group', () => {
      const before = asTwentyThree()
      const wasGroup = groupsOf(before).find((row) => row['code'] === '4.NBT')
      const assignments = before['assignments'] as Record<string, Record<string, unknown>>
      const [key, math] =
        Object.entries(assignments).find(
          ([, row]) => row['subjectId'] === wasGroup?.['subjectId'],
        ) ?? []
      if (key === undefined || math === undefined) throw new Error('the fixture has math work')
      before['assignments'] = {
        ...assignments,
        [key]: { ...math, standardIds: [wasGroup?.['id']] },
      }

      expect(parseGradebook(migrate(before)._unsafeUnwrap()).isOk()).toBe(true)
    })
  })
  describe('a version 24 gradebook, from before a benchmark could be a time or say less is better', () => {
    // The fixture's benchmarks say nothing about direction, which is what version 24
    // wrote, so stamping the version on it is that document. The first test holds the
    // fixture to that: one benchmark carrying the field would make this a document
    // version 24 never saved.
    const asTwentyFour = (): Record<string, unknown> => ({
      ...aGradebookWithSomethingEverywhere(),
      schemaVersion: 24,
    })
    const benchmarksOf = (doc: Record<string, unknown>) =>
      Object.values(doc['benchmarks'] as Record<string, Record<string, unknown>>)

    it('has benchmarks in it, and none of them says which way is good', () => {
      const rows = benchmarksOf(asTwentyFour())
      expect(rows.length).toBeGreaterThan(0)
      for (const row of rows) {
        expect('lowerIsBetter' in row).toBe(false)
        expect('scoreFormat' in row).toBe(false)
      }
    })

    it('opens, and is brought up to the current version', () => {
      const upgraded = migrate(asTwentyFour())._unsafeUnwrap() as Record<string, unknown>

      expect(upgraded['schemaVersion']).toBe(SCHEMA_VERSION)
      expect(parseGradebook(upgraded).isOk()).toBe(true)
    })

    it('rewrites no row on the way', () => {
      const before = asTwentyFour()
      const upgraded = migrate(before)._unsafeUnwrap() as Record<string, unknown>

      for (const map of ENTITY_MAPS) expect(upgraded[map], map).toEqual(before[map])
    })

    it('reads every benchmark as higher is better', () => {
      const gb = parseGradebook(migrate(asTwentyFour())._unsafeUnwrap())._unsafeUnwrap()

      for (const benchmark of Object.values(gb.benchmarks))
        expect(benchmark.lowerIsBetter).toBeUndefined()
    })
  })
  describe('a version 25 gradebook, from before a class could go without a grade level', () => {
    // Every class the fixture builds has a grade level, which is what version 25 wrote. The
    // first test holds the fixture to that.
    const asTwentyFive = (): Record<string, unknown> => ({
      ...aGradebookWithSomethingEverywhere(),
      schemaVersion: 25,
    })
    const sectionsOf = (doc: Record<string, unknown>) =>
      Object.values(doc['sections'] as Record<string, Record<string, unknown>>)

    it('has classes in it, and every one has a grade level', () => {
      const rows = sectionsOf(asTwentyFive())
      expect(rows.length).toBeGreaterThan(0)
      for (const row of rows) expect(row['gradeLevel']).toBeDefined()
    })

    it('opens, is brought up to the current version, and rewrites no row', () => {
      const before = asTwentyFive()
      const upgraded = migrate(before)._unsafeUnwrap() as Record<string, unknown>

      expect(upgraded['schemaVersion']).toBe(SCHEMA_VERSION)
      expect(parseGradebook(upgraded).isOk()).toBe(true)
      for (const map of ENTITY_MAPS) expect(upgraded[map], map).toEqual(before[map])
    })
  })

  it('opens a class with no grade level', () => {
    const doc = aGradebookWithSomethingEverywhere() as unknown as Record<string, unknown>
    const sections = doc['sections'] as Record<string, Record<string, unknown>>
    for (const row of Object.values(sections)) delete row['gradeLevel']

    const gb = parseGradebook(doc)._unsafeUnwrap()
    for (const section of Object.values(gb.sections)) expect(section.gradeLevel).toBeUndefined()
  })
})
