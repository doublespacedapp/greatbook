import type { Instant } from '../dates'
import { type FrameworkId, type SectionId, type StandardId, type SubjectId, newId } from '../ids'
import type { Framework, GradeLevel, Gradebook, Standard } from '../schema'
import type { FrameworkDocument, FrameworkNode } from './node'

export type ImportOptions = {
  // The class the standards are imported into, and the subject they file under.
  sectionId: SectionId
  subjectId: SubjectId
  // Keep only nodes tagged with one of these grades (nodes without grades are kept).
  gradeLevels?: GradeLevel[] | undefined
  // Re-importing a framework already in the gradebook updates it in place.
  existingFrameworkId?: FrameworkId | undefined
}

export type ImportPlan = {
  framework: Framework
  create: Standard[]
  update: Standard[]
  unchangedCount: number
}

// Turns a framework document into the standards to create and update, without
// touching the gradebook. Idempotent: a standard already imported from the same
// framework with the same external id is updated, never duplicated. Codes already
// present under the subject from another source are also treated as the same
// standard, so a teacher who typed a few codes by hand does not end up with twins.
export function planImport(
  gb: Gradebook,
  doc: FrameworkDocument,
  opts: ImportOptions,
  at: Instant,
): ImportPlan {
  const frameworkId = opts.existingFrameworkId ?? newId.framework()
  const framework: Framework = {
    id: frameworkId,
    name: doc.name,
    importedAt: at,
    ...(doc.publisher === undefined ? {} : { publisher: doc.publisher }),
    ...(doc.version === undefined ? {} : { version: doc.version }),
  }

  const wanted = opts.gradeLevels === undefined ? new Set<GradeLevel>() : new Set(opts.gradeLevels)
  const keep = (n: FrameworkNode) =>
    wanted.size === 0 || n.gradeLevels === undefined || n.gradeLevels.some((g) => wanted.has(g))

  // Keep a node's ancestors too, so what a standard sits under survives a grade filter.
  const byExternal = new Map(doc.nodes.map((n) => [n.externalId, n]))
  const kept = new Set<string>()
  for (const n of doc.nodes) {
    if (!keep(n)) continue
    let cur: FrameworkNode | undefined = n
    while (cur !== undefined && !kept.has(cur.externalId)) {
      kept.add(cur.externalId)
      cur = cur.parentExternalId === undefined ? undefined : byExternal.get(cur.parentExternalId)
    }
  }

  const existingBySource = new Map<string, Standard>()
  const existingByCode = new Map<string, Standard>()
  // Only this class's standards can be updated in place; another class importing the
  // same framework gets its own copy.
  for (const s of Object.values(gb.standards)) {
    if (s.sectionId !== opts.sectionId) continue
    if (s.source?.frameworkId === frameworkId) existingBySource.set(s.source.externalId, s)
    if (s.subjectId === opts.subjectId && s.code !== undefined)
      existingByCode.set(s.code.toLowerCase(), s)
  }

  const idFor = new Map<string, StandardId>()
  const nodes = doc.nodes.filter((n) => kept.has(n.externalId))
  for (const n of nodes) {
    const existing =
      existingBySource.get(n.externalId) ??
      (n.code === undefined ? undefined : existingByCode.get(n.code.toLowerCase()))
    idFor.set(n.externalId, existing?.id ?? newId.standard())
  }

  const create: Standard[] = []
  const update: Standard[] = []
  let unchangedCount = 0
  let sortOrder = Object.values(gb.standards)
    .filter((s) => s.sectionId === opts.sectionId)
    .reduce((m, s) => Math.max(m, s.sortOrder + 1), 0)
  for (const n of nodes) {
    const id = idFor.get(n.externalId)
    if (id === undefined) continue
    const parentId = n.parentExternalId === undefined ? undefined : idFor.get(n.parentExternalId)
    const existing = gb.standards[id]
    const next: Standard = {
      id,
      sectionId: opts.sectionId,
      ...(n.code === undefined ? {} : { code: n.code }),
      label: n.label,
      subjectId: opts.subjectId,
      sortOrder: existing?.sortOrder ?? sortOrder++,
      source: { frameworkId, externalId: n.externalId },
      ...(n.description === undefined ? {} : { description: n.description }),
      ...(parentId === undefined ? {} : { parentStandardId: parentId }),
      ...(n.gradeLevels === undefined ? {} : { gradeLevels: n.gradeLevels }),
      ...(existing?.color === undefined ? {} : { color: existing.color }),
      ...(existing?.symbol === undefined ? {} : { symbol: existing.symbol }),
    }
    if (existing === undefined) create.push(next)
    else if (sameStandard(existing, next)) unchangedCount += 1
    else update.push(next)
  }
  return { framework, create, update, unchangedCount }
}

function sameStandard(a: Standard, b: Standard): boolean {
  return (
    a.code === b.code &&
    a.label === b.label &&
    a.description === b.description &&
    a.parentStandardId === b.parentStandardId &&
    a.subjectId === b.subjectId &&
    JSON.stringify(a.gradeLevels ?? []) === JSON.stringify(b.gradeLevels ?? []) &&
    a.source?.frameworkId === b.source?.frameworkId &&
    a.source?.externalId === b.source?.externalId
  )
}

// Applies a plan to an immer draft. Lives here rather than in the store so the two
// halves of an import stay together and testable.
export function applyImport(gb: Gradebook, plan: ImportPlan): void {
  gb.frameworks[plan.framework.id] = plan.framework
  for (const s of [...plan.create, ...plan.update]) gb.standards[s.id] = s
}
