import { produce } from 'immer'
import { describe, expect, it } from 'vitest'

import { calendarDate, instant } from '@/domain/dates'
import { defaultContactMethodNames } from '@/domain/defaults'
import { GradebookBuilder } from '@/domain/fixtures'
import { parseGradebook } from '@/domain/parse'
import type { Gradebook } from '@/domain/schema'
import { actions } from '@/store'

const at = instant('2026-10-20T09:00:00.000Z')

// Every step is parsed, because most of what these check is that the document stays valid:
// a contact left pointing at a deleted method would stop the gradebook opening.
function apply(gb: Gradebook, fn: (draft: Gradebook) => void): Gradebook {
  const next = produce(gb, fn)
  const parsed = parseGradebook(next)
  if (parsed.isErr()) throw new Error(parsed.error.summary())
  return next
}

function setup() {
  const b = new GradebookBuilder('t', '2026-27', 'oneClassManySubjects')
  const section = b.section('Room 1', 2, { tabs: { contacts: true } })
  b.term(section, 'Quarter 1', '2026-09-01', '2026-10-31')
  const other = b.section('Room 2', 3, { tabs: { contacts: true } })
  const ada = b.student('Ada', 'Lovelace')
  const bo = b.student('Bo', 'Diddley')
  b.enroll(section, [ada, bo])
  b.enroll(other, [ada])
  const phone = b.contactMethod(section, 'Phone call')
  const email = b.contactMethod(section, 'Email')
  b.contact({ student: ada, method: phone, date: '2026-09-14', contacted: 'Mum', note: 'Rang.' })
  return { gb: b.build(), section, other, ada, bo, phone, email }
}

describe('contact methods', () => {
  it('reuses a name already in the class, however it was typed', () => {
    const { gb, section, phone } = setup()
    let found = ''
    apply(gb, (d) => {
      found = actions.findOrCreateContactMethod(d, section.id, '  phone CALL ', at)
    })
    expect(found).toBe(phone.id)
  })

  it('adds a name the class does not have', () => {
    const { gb, section } = setup()
    const next = apply(gb, (d) => {
      actions.findOrCreateContactMethod(d, section.id, 'ClassDojo message', at)
    })
    expect(Object.values(next.contactMethods).map((m) => m.name)).toContain('ClassDojo message')
  })

  it('keeps each class its own list, so the same name in two classes is two methods', () => {
    const { gb, section, other } = setup()
    let mine = ''
    let theirs = ''
    const next = apply(gb, (d) => {
      mine = actions.findOrCreateContactMethod(d, section.id, 'Phone call', at)
      theirs = actions.findOrCreateContactMethod(d, other.id, 'Phone call', at)
    })
    expect(mine).not.toBe(theirs)
    expect(Object.values(next.contactMethods).filter((m) => m.name === 'Phone call')).toHaveLength(
      2,
    )
  })

  it('renames in place, so every contact already logged reads the new word', () => {
    const { gb, phone } = setup()
    const next = apply(gb, (d) => {
      actions.renameContactMethod(d, phone.id, 'Telephone', at)
    })
    expect(next.contactMethods[phone.id]?.name).toBe('Telephone')
    // The contact was not touched: it points at the same method, which now reads
    // differently. That is the whole reason a method is an entity.
    expect(Object.values(next.contactRecords)[0]?.methodId).toBe(phone.id)
  })

  it('refuses a rename onto a name the class already has, rather than merging the two', () => {
    const { gb, phone } = setup()
    let ok = true
    const next = apply(gb, (d) => {
      ok = actions.renameContactMethod(d, phone.id, 'email', at)
    })
    expect(ok).toBe(false)
    expect(next.contactMethods[phone.id]?.name).toBe('Phone call')
  })

  it('will not remove a method while a contact still holds it', () => {
    const { gb, phone } = setup()
    let ok = true
    const next = apply(gb, (d) => {
      ok = actions.removeContactMethod(d, phone.id, at)
    })
    expect(ok).toBe(false)
    expect(next.contactMethods[phone.id]).toBeDefined()
  })

  it('removes a method nothing is using', () => {
    const { gb, email } = setup()
    const next = apply(gb, (d) => {
      actions.removeContactMethod(d, email.id, at)
    })
    expect(next.contactMethods[email.id]).toBeUndefined()
  })
})

describe('the starter list', () => {
  it('is given to a class that turns the tab on with no methods of its own', () => {
    const b = new GradebookBuilder('s', '2026-27', 'oneClassManySubjects')
    const section = b.section('Room 3', 1)
    const gb = b.build()
    const next = apply(gb, (d) => {
      actions.setTabShown(d, section.id, 'contacts', true, at)
    })
    expect(Object.values(next.contactMethods).map((m) => m.name)).toEqual([
      ...defaultContactMethodNames,
    ])
  })

  it('is not given again when the tab is turned off and back on', () => {
    const b = new GradebookBuilder('s', '2026-27', 'oneClassManySubjects')
    const section = b.section('Room 3', 1)
    const gb = b.build()
    const next = apply(gb, (d) => {
      actions.setTabShown(d, section.id, 'contacts', true, at)
      // A teacher who cut the list down to the two they use should find those two, not
      // those two with the defaults piled back on top.
      for (const m of Object.values(d.contactMethods))
        if (m.name !== 'Phone call') actions.removeContactMethod(d, m.id, at)
      actions.setTabShown(d, section.id, 'contacts', false, at)
      actions.setTabShown(d, section.id, 'contacts', true, at)
    })
    expect(Object.values(next.contactMethods).map((m) => m.name)).toEqual(['Phone call'])
  })

  it('leaves a class that already had methods alone', () => {
    const { gb, section } = setup()
    const before = Object.keys(gb.contactMethods).length
    const next = apply(gb, (d) => {
      actions.setTabShown(d, section.id, 'contacts', false, at)
      actions.setTabShown(d, section.id, 'contacts', true, at)
    })
    expect(Object.keys(next.contactMethods)).toHaveLength(before)
  })
})

describe('contacts', () => {
  it('records one, and reads its class through its method', () => {
    const { gb, ada, email } = setup()
    const next = apply(gb, (d) => {
      const date = calendarDate('2026-10-01')
      actions.addContactRecord(d, { studentId: ada.id, methodId: email.id, date }, at)
    })
    expect(Object.keys(next.contactRecords)).toHaveLength(2)
  })

  it('removes a cleared field rather than storing it as absent', () => {
    const { gb } = setup()
    const record = Object.values(gb.contactRecords)[0]
    if (record === undefined) throw new Error('no contact to edit')
    const id = record.id
    const next = apply(gb, (d) => {
      actions.updateContactRecord(d, id, { contacted: undefined, note: '   ' }, at)
    })
    const after = next.contactRecords[id]
    // Present-but-undefined would not survive JSON, so a field cleared in the form has to
    // be gone from the object rather than set to undefined.
    expect(after !== undefined && 'contacted' in after).toBe(false)
    expect(after !== undefined && 'note' in after).toBe(false)
  })

  // A contact written against the wrong child or the wrong day is corrected by changing
  // it. It stays the one record it was, with everything else on it as it stood.
  it('moves a contact to another day and another child', () => {
    const { gb, bo } = setup()
    const record = Object.values(gb.contactRecords)[0]
    if (record === undefined) throw new Error('no contact to edit')
    const id = record.id
    const next = apply(gb, (d) => {
      actions.updateContactRecord(d, id, { studentId: bo.id, date: calendarDate('2026-09-15') }, at)
    })
    expect(Object.keys(next.contactRecords)).toHaveLength(1)
    const after = next.contactRecords[id]
    expect(after?.studentId).toBe(bo.id)
    expect(after?.date).toBe('2026-09-15')
    expect(after?.contacted).toBe('Mum')
    expect(after?.note).toBe('Rang.')
  })

  it(`takes a class's contact log with the class`, () => {
    const { gb, section } = setup()
    const next = apply(gb, (d) => {
      actions.removeSection(d, section.id, at)
    })
    expect(Object.keys(next.contactMethods)).toHaveLength(0)
    expect(Object.keys(next.contactRecords)).toHaveLength(0)
  })

  it(`takes a student's contacts when they leave the class, and only that class`, () => {
    const { gb, section, other, ada } = setup()
    const otherMethod = apply(gb, (d) => {
      const id = actions.findOrCreateContactMethod(d, other.id, 'Phone call', at)
      const date = calendarDate('2026-09-20')
      actions.addContactRecord(d, { studentId: ada.id, methodId: id, date }, at)
    })
    const next = apply(otherMethod, (d) => {
      actions.removeStudentFromSection(d, section.id, ada.id, at)
    })
    // The one in the class she left is gone; the one in the class she is still in stays.
    expect(Object.keys(next.contactRecords)).toHaveLength(1)
    expect(Object.values(next.contactRecords)[0]?.date).toBe('2026-09-20')
  })
})
