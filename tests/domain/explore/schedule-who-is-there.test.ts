import { describe, expect, it } from 'vitest'

import { explore } from '@/copy'

import { everyDate } from '@/domain/dates'
import { buildScheduledBlocks } from '@/domain/explore/builders/schedule'
import { fieldId } from '@/domain/explore/field'
import { applyFilters } from '@/domain/explore/filter'
import { buildElementaryGradebook } from '@/domain/fixtures'

// Where the class was and where the teacher was, as two columns of the timetable table.
//
// The point of the pair is that neither answers the other, so what is checked here is that
// the table can tell apart two rows the week draws almost identically: recess, which is the
// class out of the room with their teacher, and a specialist period, which is the class out
// of the room without them. Read off `place` alone they are one row, and a teacher asking
// how much of their week is their own would be told the wrong number.

const PLACE = fieldId('place')
const TEACHER = fieldId('teacher')
const ADULTS = fieldId('adults')

function aClass() {
  const gb = buildElementaryGradebook()
  const [section] = Object.values(gb.sections)
  if (section === undefined) throw new Error('the elementary fixture has a class')
  return { gb, section }
}

function cellsOf(fieldOf: ReturnType<typeof fieldId>) {
  const { gb, section } = aClass()
  const dataset = buildScheduledBlocks(gb, {
    sectionId: section.id,
    range: everyDate,
    scope: { kind: 'class' },
  })
  expect(dataset.rows.length).toBeGreaterThan(0)
  return {
    dataset,
    said: dataset.rows.map((row) => {
      const cell = row.cells.get(fieldOf)
      return cell !== undefined && 'text' in cell ? cell.text : undefined
    }),
  }
}

describe('who was there, on the timetable table', () => {
  it('says where the teacher was, and both answers are in the week', () => {
    const { said } = cellsOf(TEACHER)

    // Both, or the column is a column of one word and the filter below proves nothing.
    expect(said).toContain('With class')
    expect(said).toContain('Elsewhere')
  })

  it('tells recess apart from a specialist period, which the place alone cannot', () => {
    const { dataset } = cellsOf(TEACHER)
    const outOfTheRoom = applyFilters(dataset, dataset.rows, [
      { kind: 'oneOf', fieldId: PLACE, keys: [explore.column.away] },
    ])
    const andWithoutYou = applyFilters(dataset, outOfTheRoom, [
      { kind: 'oneOf', fieldId: TEACHER, keys: [explore.column.notWithThem] },
    ])

    // The class is out of the room for both, so the second filter has to remove something
    // and must not remove everything: the first is the specials and the lunch, the rest is
    // recess, and a week with only one of the two would pass this while saying nothing.
    expect(outOfTheRoom.length).toBeGreaterThan(andWithoutYou.length)
    expect(andWithoutYou.length).toBeGreaterThan(0)
  })

  it('names the other adults on a block, and says so plainly where there are none', () => {
    const { said } = cellsOf(ADULTS)

    expect(said).toContain('None')
    // The aide who covers the room while the teacher is at a meeting. A whole-class block,
    // which is what this dataset holds: the therapist in the fixture is named on a pull-out,
    // and a pull-out is one child's row rather than the class's time -- see the grain of
    // this dataset, which walks the class's own blocks and nothing else.
    expect(said).toContain('Dana')
  })
})
