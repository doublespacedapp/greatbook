import type { GradeLevel } from '../schema'

// The neutral shape every standards import is read into before it becomes
// standards in a gradebook. CSV and CASE both map onto this; anything new (a state
// portal export, a spreadsheet from a colleague) only needs a reader to this shape.
export type FrameworkNode = {
  // Stable id within the source: a CASE identifier, or the code for CSV.
  externalId: string
  // Absent where the source gives none; the standard is then known by its label.
  code?: string | undefined
  label: string
  description?: string | undefined
  parentExternalId?: string | undefined
  gradeLevels?: GradeLevel[] | undefined
}

export type FrameworkDocument = {
  name: string
  publisher?: string | undefined
  version?: string | undefined
  attribution?: string | undefined
  nodes: FrameworkNode[]
}

export class FrameworkImportError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'FrameworkImportError'
  }
}

const gradeTokens: Record<string, GradeLevel> = {
  K: 'K',
  KG: 'K',
  KINDERGARTEN: 'K',
  '0': 'K',
  '00': 'K',
}
for (let g = 1; g <= 12; g += 1) {
  gradeTokens[String(g)] = g as GradeLevel
  gradeTokens[String(g).padStart(2, '0')] = g as GradeLevel
}

// "3", "03", "3-5", "K, 1, 2", "K-2", "9-12" and the like.
export function parseGradeLevels(text: string | undefined): GradeLevel[] | undefined {
  if (text === undefined || text.trim() === '') return undefined
  const out = new Set<GradeLevel>()
  for (const part of text.split(/[,;\s]+/).filter((p) => p !== '')) {
    const range = /^(K|\d{1,2})-(\d{1,2})$/i.exec(part)
    if (range !== null) {
      const lo = range[1]?.toUpperCase() === 'K' ? 0 : Number(range[1])
      const hi = Number(range[2])
      for (let g = lo; g <= hi; g += 1) {
        const level = gradeTokens[String(g)]
        if (level !== undefined) out.add(level)
        else out.add('other')
      }
      continue
    }
    const level = gradeTokens[part.toUpperCase()]
    if (level !== undefined) out.add(level)
    else out.add('other')
  }
  return out.size === 0 ? undefined : [...out]
}
