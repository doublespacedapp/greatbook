import { produce } from 'immer'
import { describe, expect, it } from 'vitest'

import { calendarDate, instant } from '@/domain/dates'
import { GradebookBuilder } from '@/domain/fixtures'
import type { ConsequenceId } from '@/domain/ids'
import { parseGradebook } from '@/domain/parse'
import type { Gradebook } from '@/domain/schema'
import { actions } from '@/store'

const at = instant('2026-10-20T09:00:00.000Z')

// Every step is parsed, because most of what these check is that the document stays
// valid: a record left pointing at a deleted behavior would stop the gradebook opening.
function apply(gb: Gradebook, fn: (draft: Gradebook) => void): Gradebook {
  const next = produce(gb, fn)
  const parsed = parseGradebook(next)
  if (parsed.isErr()) throw new Error(parsed.error.summary())
  return next
}

function setup() {
  const b = new GradebookBuilder('t', '2026-27', 'oneClassManySubjects')
  const section = b.section('Room 1', 2, { tabs: { behaviors: true } })
  b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
  const other = b.section('Room 2', 3, { tabs: { behaviors: true } })
  const ada = b.student('Ada', 'Lovelace')
  const bo = b.student('Bo', 'Diddley')
  b.enroll(section, [ada, bo])
  b.enroll(other, [ada])
  const calling = b.behavior(section, 'Calling out', 'interfering')
  const helping = b.behavior(section, 'Helped a classmate', 'desired')
  const transition = b.antecedent(section, 'Transition')
  b.behaviorRecord({
    student: ada,
    behavior: calling,
    date: '2026-09-14',
    time: '10:15',
    minutes: 4,
    antecedents: [transition],
  })
  return { gb: b.build(), section, other, ada, bo, calling, helping, transition }
}

describe('behavior names', () => {
  it('reuses a name already in the class, however it was typed', () => {
    const { gb, section, calling } = setup()
    let found = ''
    apply(gb, (d) => {
      found = actions.findOrCreateBehavior(d, section.id, '  calling OUT ', 'desired', at)
    })
    expect(found).toBe(calling.id)
  })

  it('adds a name the class does not have', () => {
    const { gb, section } = setup()
    const next = apply(gb, (d) => {
      actions.findOrCreateBehavior(d, section.id, 'Left the room', 'interfering', at)
    })
    expect(Object.values(next.behaviors).map((b) => b.name)).toContain('Left the room')
  })

  // A name that matches is the same name, not the same kind: whether calling out is
  // interfering is settled in the class's list, not by whoever is filling in a box.
  it('leaves an existing name its kind', () => {
    const { gb, section, calling } = setup()
    const next = apply(gb, (d) => {
      actions.findOrCreateBehavior(d, section.id, 'Calling out', 'desired', at)
    })
    expect(next.behaviors[calling.id]?.kind).toBe('interfering')
  })

  // The lists are per class, so two classes may each hold "Calling out" and they are two
  // different names with two separate logs under them.
  it('does not reach into another class for a name', () => {
    const { gb, other, calling } = setup()
    let found = ''
    const next = apply(gb, (d) => {
      found = actions.findOrCreateBehavior(d, other.id, 'Calling out', 'interfering', at)
    })
    expect(found).not.toBe(calling.id)
    expect(next.behaviors[found]?.sectionId).toBe(other.id)
  })
})

describe('renaming', () => {
  it('renames everywhere at once, because a record holds the id', () => {
    const { gb, calling } = setup()
    const next = apply(gb, (d) => {
      expect(actions.renameBehavior(d, calling.id, 'Shouting out', at)).toBe(true)
    })
    expect(next.behaviors[calling.id]?.name).toBe('Shouting out')
    expect(Object.values(next.behaviorRecords)[0]?.behaviorIds).toEqual([calling.id])
  })

  it('refuses a rename onto a name the class already has', () => {
    const { gb, calling, helping } = setup()
    const next = apply(gb, (d) => {
      expect(actions.renameBehavior(d, calling.id, 'helped a classmate', at)).toBe(false)
    })
    expect(next.behaviors[calling.id]?.name).toBe('Calling out')
    expect(next.behaviors[helping.id]?.name).toBe('Helped a classmate')
  })
})

describe('removing a name', () => {
  it('refuses while a record still holds it, and changes nothing', () => {
    const { gb, calling } = setup()
    const next = apply(gb, (d) => {
      expect(actions.removeBehavior(d, calling.id, at)).toBe(false)
    })
    expect(next.behaviors[calling.id]).toBeDefined()
    expect(Object.keys(next.behaviorRecords)).toHaveLength(1)
  })

  it('removes one nothing holds', () => {
    const { gb, helping } = setup()
    const next = apply(gb, (d) => {
      expect(actions.removeBehavior(d, helping.id, at)).toBe(true)
    })
    expect(next.behaviors[helping.id]).toBeUndefined()
  })

  // The same rule for both lists, so a teacher learns it once rather than finding that
  // delete works in one column and not the other.
  it('refuses an antecedent in use and removes one that is not', () => {
    const { gb, section, transition } = setup()
    const next = apply(gb, (d) => {
      expect(actions.removeAntecedent(d, transition.id, at)).toBe(false)
      const spare = actions.findOrCreateAntecedent(d, section.id, 'Lining up', at)
      expect(actions.removeAntecedent(d, spare, at)).toBe(true)
    })
    expect(next.antecedents[transition.id]).toBeDefined()
  })

  it('refuses a consequence in use and removes one that is not', () => {
    const { gb, section, ada, calling } = setup()
    let held = ''
    const next = apply(gb, (d) => {
      held = actions.findOrCreateConsequence(d, section.id, 'Call home', at)
      const spare = actions.findOrCreateConsequence(d, section.id, 'Moved seats', at)
      actions.addBehaviorRecord(
        d,
        {
          studentId: ada.id,
          behaviorIds: [calling.id],
          date: calendarDate('2026-09-15'),
          consequenceIds: [held as ConsequenceId],
        },
        at,
      )
      expect(actions.removeConsequence(d, held as ConsequenceId, at)).toBe(false)
      expect(actions.removeConsequence(d, spare, at)).toBe(true)
    })
    expect(next.consequences[held]).toBeDefined()
  })
})

describe('records', () => {
  // One incident answered by two things, and preceded by two others. The point of the
  // lists is that both survive a round trip through the document rather than the first of
  // each being kept and the rest quietly dropped.
  it('holds several antecedents and several consequences', () => {
    const { gb, section, ada, calling, transition } = setup()
    let recordId = ''
    const next = apply(gb, (d) => {
      const lining = actions.findOrCreateAntecedent(d, section.id, 'Lining up', at)
      const reminder = actions.findOrCreateConsequence(d, section.id, 'Reminder', at)
      const home = actions.findOrCreateConsequence(d, section.id, 'Call home', at)
      recordId = actions.addBehaviorRecord(
        d,
        {
          studentId: ada.id,
          behaviorIds: [calling.id],
          date: calendarDate('2026-09-16'),
          antecedentIds: [transition.id, lining],
          consequenceIds: [reminder, home],
        },
        at,
      )
    })
    expect(next.behaviorRecords[recordId]?.antecedentIds).toHaveLength(2)
    expect(next.behaviorRecords[recordId]?.consequenceIds).toHaveLength(2)
  })

  it('clears a list emptied on the form rather than storing an empty one', () => {
    const { gb } = setup()
    const record = Object.values(gb.behaviorRecords)[0]
    if (record === undefined) throw new Error('the fixture has a record')
    const next = apply(gb, (d) => {
      actions.updateBehaviorRecord(d, record.id, { antecedentIds: undefined }, at)
    })
    expect('antecedentIds' in (next.behaviorRecords[record.id] ?? {})).toBe(false)
  })

  it('clears an optional field rather than storing undefined', () => {
    const { gb } = setup()
    const record = Object.values(gb.behaviorRecords)[0]
    if (record === undefined) throw new Error('the fixture has a record')
    const next = apply(gb, (d) => {
      actions.updateBehaviorRecord(d, record.id, { minutes: undefined, note: '   ' }, at)
    })
    const after = next.behaviorRecords[record.id]
    if (after === undefined) throw new Error('the record is still there')
    // Absent, not present and holding undefined, which would not survive a round trip
    // through a file.
    expect('minutes' in after).toBe(false)
    expect('note' in after).toBe(false)
  })

  // A record written against the wrong child or the wrong day is corrected by changing
  // it. It stays the one record it was, with everything else on it as it stood.
  it('moves a record to another day and another child', () => {
    const { gb, bo } = setup()
    const record = Object.values(gb.behaviorRecords)[0]
    if (record === undefined) throw new Error('the fixture has a record')
    const count = Object.keys(gb.behaviorRecords).length
    const next = apply(gb, (d) => {
      actions.updateBehaviorRecord(
        d,
        record.id,
        { studentId: bo.id, date: calendarDate('2026-09-15') },
        at,
      )
    })
    expect(Object.keys(next.behaviorRecords)).toHaveLength(count)
    const after = next.behaviorRecords[record.id]
    expect(after?.studentId).toBe(bo.id)
    expect(after?.date).toBe('2026-09-15')
    expect(after?.timeOfDay).toBe(record.timeOfDay)
    expect(after?.behaviorIds).toEqual(record.behaviorIds)
  })
})

describe('cascades', () => {
  it('takes the behaviors, both name lists and the records of a class it removes', () => {
    const { gb, section } = setup()
    const next = apply(gb, (d) => {
      actions.findOrCreateConsequence(d, section.id, 'Reminder', at)
      actions.removeSection(d, section.id, at)
    })
    expect(Object.keys(next.behaviors)).toHaveLength(0)
    expect(Object.keys(next.antecedents)).toHaveLength(0)
    expect(Object.keys(next.consequences)).toHaveLength(0)
    expect(Object.keys(next.behaviorRecords)).toHaveLength(0)
  })

  it('takes a leaving student records and leaves the names standing', () => {
    const { gb, section, ada, calling } = setup()
    const next = apply(gb, (d) => {
      actions.removeStudentFromSection(d, section.id, ada.id, at)
    })
    expect(Object.keys(next.behaviorRecords)).toHaveLength(0)
    expect(next.behaviors[calling.id]).toBeDefined()
  })
})
