import { type Result, err, ok } from 'neverthrow'
import { z } from 'zod'

import { imports } from '@/copy'

import {
  type FrameworkDocument,
  type FrameworkNode,
  FrameworkImportError,
  parseGradeLevels,
} from './node'

// CASE (Competencies and Academic Standards Exchange, from 1EdTech) is the JSON
// format Common Core and most state frameworks are published in. This reads the
// "CFPackage" shape: one document, a list of items, and a list of associations
// whose "isChildOf" links give the hierarchy. Only the fields we use are validated;
// everything else passes through untouched.

const CaseItem = z.object({
  identifier: z.string(),
  humanCodingScheme: z.string().optional(),
  fullStatement: z.string().optional(),
  abbreviatedStatement: z.string().optional(),
  notes: z.string().optional(),
  CFItemType: z.string().optional(),
  educationLevel: z.array(z.string()).optional(),
})

const CaseAssociation = z.object({
  associationType: z.string(),
  originNodeURI: z.object({ identifier: z.string() }),
  destinationNodeURI: z.object({ identifier: z.string() }),
})

const CasePackage = z.object({
  CFDocument: z
    .object({
      title: z.string().optional(),
      creator: z.string().optional(),
      publisher: z.string().optional(),
      version: z.string().optional(),
      identifier: z.string().optional(),
    })
    .optional(),
  CFItems: z.array(CaseItem).default([]),
  CFAssociations: z.array(CaseAssociation).default([]),
})

export function fromCase(
  json: unknown,
  fallbackName: string,
): Result<FrameworkDocument, FrameworkImportError> {
  const parsed = CasePackage.safeParse(json)
  if (!parsed.success) return err(new FrameworkImportError(imports.standards.notCase))
  const pkg = parsed.data
  const doc = pkg.CFDocument

  const parentOf = new Map<string, string>()
  for (const a of pkg.CFAssociations) {
    if (a.associationType !== 'isChildOf') continue
    // The document itself is the root; items whose parent is the document have none.
    if (doc?.identifier !== undefined && a.destinationNodeURI.identifier === doc.identifier)
      continue
    parentOf.set(a.originNodeURI.identifier, a.destinationNodeURI.identifier)
  }

  const nodes: FrameworkNode[] = []
  for (const item of pkg.CFItems) {
    const statement = item.fullStatement?.trim() ?? ''
    const code = item.humanCodingScheme?.trim() ?? ''
    if (code === '' && statement === '') continue
    const short = item.abbreviatedStatement?.trim() ?? ''
    const label =
      short !== '' ? short : statement.length > 120 ? `${statement.slice(0, 117)}...` : statement
    nodes.push({
      externalId: item.identifier,
      code: code !== '' ? code : undefined,
      label: label !== '' ? label : code,
      description: statement === '' ? undefined : statement,
      parentExternalId: parentOf.get(item.identifier),
      gradeLevels: parseGradeLevels(item.educationLevel?.join(' ')),
    })
  }
  if (nodes.length === 0) return err(new FrameworkImportError(imports.standards.packageEmpty))

  return ok({
    name: nonEmpty(doc?.title) ?? fallbackName,
    publisher: doc?.publisher ?? doc?.creator,
    version: doc?.version,
    nodes,
  })
}

function nonEmpty(s: string | undefined): string | undefined {
  const t = s?.trim()
  return t === undefined || t === '' ? undefined : t
}
