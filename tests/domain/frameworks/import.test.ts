import { produce } from 'immer'
import { describe, expect, it } from 'vitest'

import { instant } from '@/domain/dates'
import { buildElementaryGradebook } from '@/domain/fixtures'
import { applyImport, fromCase, fromCsv, parseGradeLevels, planImport } from '@/domain/frameworks'
import { parseGradebook } from '@/domain/parse'

const at = instant('2026-10-20T09:00:00.000Z')

const csv = `code,label,description,parent,grade
4.NBT,Number and operations in base ten,,,4
4.NBT.B.5,Multiply multi-digit numbers,"Multiply a whole number of up to four digits by a one-digit whole number, and multiply two two-digit numbers.",4.NBT,4
4.NBT.B.6,Divide multi-digit numbers,Find whole-number quotients and remainders.,4.NBT,4
5.NBT.B.5,Fluently multiply,Fluently multiply multi-digit whole numbers.,,5
`

const casePackage = {
  CFDocument: {
    identifier: 'doc-1',
    title: 'Sample Math Framework',
    publisher: 'Sample State',
    version: '2024',
  },
  CFItems: [
    {
      identifier: 'i-1',
      humanCodingScheme: '4.OA',
      fullStatement: 'Operations and algebraic thinking',
      educationLevel: ['04'],
    },
    {
      identifier: 'i-2',
      humanCodingScheme: '4.OA.A.3',
      fullStatement: 'Solve multistep word problems posed with whole numbers.',
      educationLevel: ['04'],
    },
    {
      identifier: 'i-3',
      humanCodingScheme: '5.OA.A.1',
      fullStatement: 'Use parentheses, brackets, or braces in numerical expressions.',
      educationLevel: ['05'],
    },
  ],
  CFAssociations: [
    {
      associationType: 'isChildOf',
      originNodeURI: { identifier: 'i-1' },
      destinationNodeURI: { identifier: 'doc-1' },
    },
    {
      associationType: 'isChildOf',
      originNodeURI: { identifier: 'i-2' },
      destinationNodeURI: { identifier: 'i-1' },
    },
    {
      associationType: 'isChildOf',
      originNodeURI: { identifier: 'i-3' },
      destinationNodeURI: { identifier: 'doc-1' },
    },
    {
      associationType: 'exemplar',
      originNodeURI: { identifier: 'i-2' },
      destinationNodeURI: { identifier: 'i-3' },
    },
  ],
}

describe('grade level parsing', () => {
  it('reads single grades, padded grades, ranges, and lists', () => {
    expect(parseGradeLevels('4')).toEqual([4])
    expect(parseGradeLevels('04')).toEqual([4])
    expect(parseGradeLevels('3-5')).toEqual([3, 4, 5])
    expect(parseGradeLevels('K, 1, 2')).toEqual(['K', 1, 2])
    expect(parseGradeLevels('K-2')).toEqual(['K', 1, 2])
    expect(parseGradeLevels('9-12')).toEqual([9, 10, 11, 12])
    expect(parseGradeLevels('')).toBeUndefined()
  })
})

describe('fromCsv', () => {
  it('reads codes, labels, descriptions, parents, and grades', () => {
    const doc = fromCsv(csv, 'My standards')._unsafeUnwrap()
    expect(doc.nodes).toHaveLength(4)
    expect(doc.nodes[1]).toMatchObject({
      code: '4.NBT.B.5',
      parentExternalId: '4.NBT',
      gradeLevels: [4],
    })
    expect(doc.nodes[1]?.description).toContain('four digits')
  })

  // A code used to be required. A list of names is a list of standards now; see
  // standards-without-a-code.test.ts for what is made of it.
  it('reads a file without a code column', () => {
    const doc = fromCsv('name,notes\nfoo,bar', 'x')._unsafeUnwrap()
    expect(doc.nodes).toEqual([expect.objectContaining({ externalId: 'foo', label: 'foo' })])
    expect(doc.nodes[0]).not.toHaveProperty('code')
  })
})

describe('fromCase', () => {
  it('reads items and child-of associations', () => {
    const doc = fromCase(casePackage, 'fallback')._unsafeUnwrap()
    expect(doc.name).toBe('Sample Math Framework')
    expect(doc.publisher).toBe('Sample State')
    expect(doc.nodes.map((n) => n.code)).toEqual(['4.OA', '4.OA.A.3', '5.OA.A.1'])
    expect(doc.nodes[1]?.parentExternalId).toBe('i-1')
    expect(doc.nodes[0]?.parentExternalId).toBeUndefined()
  })

  it('rejects something that is not a package', () => {
    expect(fromCase({ hello: 'world' }, 'x').isErr()).toBe(true)
    expect(fromCase(null, 'x').isErr()).toBe(true)
  })
})

describe('planImport and applyImport', () => {
  const gb = buildElementaryGradebook()
  const math = Object.values(gb.subjects).find((s) => s.name === 'Math')
  const section = Object.values(gb.sections)[0]
  if (math === undefined || section === undefined) throw new Error('fixture changed')

  it('matches codes already in the subject instead of duplicating them', () => {
    const doc = fromCsv(csv, 'CSV import')._unsafeUnwrap()
    const plan = planImport(
      gb,
      doc,
      { sectionId: section.id, subjectId: math.id, gradeLevels: [4] },
      at,
    )
    // 4.NBT and 4.NBT.B.5 exist in the fixture, 4.NBT.B.6 is new, 5.NBT.B.5 is filtered out.
    expect(plan.create.map((s) => s.code)).toEqual(['4.NBT.B.6'])
    expect(plan.update.map((s) => s.code).sort()).toEqual(['4.NBT', '4.NBT.B.5'])
    const next = produce(gb, (d) => {
      applyImport(d, plan)
    })
    expect(parseGradebook(next).isOk()).toBe(true)
    const b6 = Object.values(next.standards).find((s) => s.code === '4.NBT.B.6')
    const nbt = Object.values(next.standards).find((s) => s.code === '4.NBT')
    expect(b6?.parentStandardId).toBe(nbt?.id)
    expect(b6?.source?.frameworkId).toBe(plan.framework.id)
  })

  it('is idempotent on a second import of the same framework', () => {
    const doc = fromCsv(csv, 'CSV import')._unsafeUnwrap()
    const first = planImport(gb, doc, { sectionId: section.id, subjectId: math.id }, at)
    const once = produce(gb, (d) => {
      applyImport(d, first)
    })
    const second = planImport(
      once,
      doc,
      { sectionId: section.id, subjectId: math.id, existingFrameworkId: first.framework.id },
      at,
    )
    expect(second.create).toHaveLength(0)
    expect(second.update).toHaveLength(0)
    expect(second.unchangedCount).toBe(4)
  })

  it('keeps group ancestors when filtering by grade', () => {
    const doc = fromCase(casePackage, 'x')._unsafeUnwrap()
    const plan = planImport(
      gb,
      doc,
      { sectionId: section.id, subjectId: math.id, gradeLevels: [4] },
      at,
    )
    expect(plan.create.map((s) => s.code).sort()).toEqual([])
    // 4.OA and 4.OA.A.3 already exist in the fixture; the grade 5 item is dropped.
    expect([...plan.create, ...plan.update].map((s) => s.code).sort()).toEqual(['4.OA', '4.OA.A.3'])
  })
})
