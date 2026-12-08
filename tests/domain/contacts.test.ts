import { describe, expect, it } from 'vitest'

import { calendarDate } from '@/domain/dates'
import {
  bucketContactsByStudentDay,
  contactMethodUseCount,
  contactMethodsForSection,
  contactRecordsForSection,
  lastContactByStudent,
} from '@/domain/compute'
import { GradebookBuilder, buildElementaryGradebook } from '@/domain/fixtures'
import { parseGradebook } from '@/domain/parse'

function setup() {
  const b = new GradebookBuilder('t', '2026-27', 'oneClassManySubjects')
  const section = b.section('Room 1', 2, { tabs: { contacts: true } })
  const other = b.section('Room 2', 3, { tabs: { contacts: true } })
  const ada = b.student('Ada', 'Lovelace')
  const bo = b.student('Bo', 'Diddley')
  b.enroll(section, [ada, bo])
  b.enroll(other, [ada])
  const phone = b.contactMethod(section, 'Phone call')
  const theirPhone = b.contactMethod(other, 'Phone call')
  b.contact({ student: ada, method: phone, date: '2026-09-14' })
  b.contact({ student: ada, method: phone, date: '2026-10-02' })
  b.contact({ student: bo, method: phone, date: '2026-09-20' })
  // Ada in the other class, which must not show up in this one's reading of the log.
  b.contact({ student: ada, method: theirPhone, date: '2026-11-30' })
  return { gb: b.build(), section, other, ada, bo, phone }
}

describe('reading a class contact log', () => {
  it('finds a class’s contacts through their method, and no others', () => {
    const { gb, section } = setup()
    expect(contactRecordsForSection(gb, section.id)).toHaveLength(3)
  })

  it('keeps the methods in the order the teacher put them in', () => {
    const { gb, section } = setup()
    expect(contactMethodsForSection(gb, section.id).map((m) => m.name)).toEqual(['Phone call'])
  })

  it('counts what holds a method, which is what setup shows in place of a delete', () => {
    const { gb, phone } = setup()
    expect(contactMethodUseCount(gb, phone.id)).toBe(3)
  })
})

describe('the grid model', () => {
  it('buckets a term by student and day in one pass', () => {
    const { gb, section, ada } = setup()
    const cells = bucketContactsByStudentDay(gb, section.id, (d) => d <= calendarDate('2026-09-30'))
    // The October contact is outside the window and the other class's is not this class's.
    expect(cells.get(`${ada.id}:2026-09-14`)).toBe(1)
    expect(cells.get(`${ada.id}:2026-10-02`)).toBeUndefined()
    expect([...cells.values()].reduce((n, c) => n + c, 0)).toBe(2)
  })

  it('reads the last contact across the whole year, not the window being shown', () => {
    const { gb, section, ada, bo } = setup()
    const last = lastContactByStudent(gb, section.id)
    // October, not September: the most recent one wins even though a grid showing
    // September would count only the earlier one.
    expect(last.get(ada.id)).toBe('2026-10-02')
    expect(last.get(bo.id)).toBe('2026-09-20')
  })

  it('says nothing about a student nobody has contacted', () => {
    const b = new GradebookBuilder('u', '2026-27', 'oneClassManySubjects')
    const section = b.section('Room 1', 2, { tabs: { contacts: true } })
    const cy = b.student('Cy', 'Twombly')
    b.enroll(section, [cy])
    const last = lastContactByStudent(b.build(), section.id)
    // Absent rather than a sentinel date, so the grid can say "Never" in words rather than
    // printing a day nothing happened on.
    expect(last.has(cy.id)).toBe(false)
  })
})

describe('the sample class', () => {
  it('parses with its contact log intact', () => {
    const parsed = parseGradebook(buildElementaryGradebook())
    expect(parsed.isOk()).toBe(true)
  })

  it('leaves most of the class uncontacted, which is what the Last column is for', () => {
    const gb = buildElementaryGradebook()
    const section = Object.values(gb.sections)[0]
    if (section === undefined) throw new Error('no class')
    const last = lastContactByStudent(gb, section.id)
    const roster = Object.values(gb.enrollments).filter((e) => e.sectionId === section.id)
    expect(last.size).toBeGreaterThan(0)
    expect(last.size).toBeLessThan(roster.length)
  })
})
