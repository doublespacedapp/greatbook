import { type Result, err, ok } from 'neverthrow'
import { z } from 'zod'

import { imports } from '@/copy'

import { GradeLevel } from '../schema'
import { type FrameworkDocument, FrameworkImportError } from './node'

// The bundled packs under public/frameworks, written by scripts/build-standards-packs.mjs.
// Each node in those files also says whether it is a standard or a group, from when the
// two were different things. It is not listed here, so it is dropped as the pack is read.
const PackNode = z.object({
  externalId: z.string().min(1),
  code: z.string().min(1),
  label: z.string().min(1),
  description: z.string().optional(),
  parentExternalId: z.string().optional(),
  gradeLevels: z.array(GradeLevel).optional(),
})

const Pack = z.object({
  name: z.string().min(1),
  publisher: z.string().optional(),
  version: z.string().optional(),
  attribution: z.string().optional(),
  nodes: z.array(PackNode).min(1),
})

export const PackIndexEntry = z.object({
  file: z.string().min(1),
  name: z.string().min(1),
  publisher: z.string().optional(),
  standards: z.number().int(),
  groups: z.number().int(),
  attribution: z.string().optional(),
})
export type PackIndexEntry = z.infer<typeof PackIndexEntry>
export const PackIndex = z.array(PackIndexEntry)

export function fromPack(json: unknown): Result<FrameworkDocument, FrameworkImportError> {
  const parsed = Pack.safeParse(json)
  if (!parsed.success) return err(new FrameworkImportError(imports.standards.notBuiltIn))
  const p = parsed.data
  return ok({
    name: p.name,
    publisher: p.publisher,
    version: p.version,
    attribution: p.attribution,
    nodes: p.nodes,
  })
}
