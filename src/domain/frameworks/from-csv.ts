import { type Result, err, ok } from 'neverthrow'

import { imports } from '@/copy'

import {
  type FrameworkDocument,
  FrameworkImportError,
  type FrameworkNode,
  parseGradeLevels,
} from './node'

// A hand-made standards list. Columns are matched by header name, case-insensitive:
//   code                  the short code, e.g. 4.NBT.B.5; optional
//   label or name         the short label (required; falls back to description)
//   description           optional long text
//   parent or parentCode  the code, or the name, of the standard this belongs under
//   grade or gradeLevels  "4" or "3-5"
// Comma or tab separated, quotes allowed, first row is the header.

export function fromCsv(
  text: string,
  name: string,
): Result<FrameworkDocument, FrameworkImportError> {
  const rows = parseDelimited(text)
  const header = rows[0]
  if (header === undefined || rows.length < 2)
    return err(new FrameworkImportError(imports.standards.noRows))
  const col = (names: string[]) => {
    const idx = header.findIndex((h) =>
      names.includes(
        h
          .trim()
          .toLowerCase()
          .replace(/[\s_-]+/g, ''),
      ),
    )
    return idx === -1 ? undefined : idx
  }
  const codeIdx = col(['code', 'standard', 'standardcode', 'id'])
  const labelIdx = col(['label', 'name', 'title', 'shortname'])
  const descIdx = col(['description', 'text', 'statement', 'fulltext'])
  const parentIdx = col(['parent', 'parentcode', 'group', 'cluster', 'domain'])
  const gradeIdx = col(['grade', 'grades', 'gradelevel', 'gradelevels'])
  if (labelIdx === undefined && descIdx === undefined)
    return err(new FrameworkImportError(imports.standards.needsLabel))

  const nodes: FrameworkNode[] = []
  // What each row says it sits under, as written, to be matched once every row is read: a
  // parent may be listed after its children.
  const parentAsWritten = new Map<FrameworkNode, string>()
  for (const row of rows.slice(1)) {
    const code = codeIdx === undefined ? '' : (row[codeIdx]?.trim() ?? '')
    const label =
      (labelIdx === undefined ? '' : (row[labelIdx]?.trim() ?? '')) ||
      (descIdx === undefined ? '' : (row[descIdx]?.trim() ?? ''))
    if (label === '') continue
    const description = descIdx === undefined ? undefined : nonEmpty(row[descIdx])
    const parent = parentIdx === undefined ? undefined : nonEmpty(row[parentIdx])
    const node: FrameworkNode = {
      // The code where the row has one, and otherwise its name, which is then the only
      // thing a later import of the same file has to recognize it by.
      externalId: code !== '' ? code : label,
      ...(code === '' ? {} : { code }),
      label: label.length > 120 ? `${label.slice(0, 117)}...` : label,
      description,
      gradeLevels: parseGradeLevels(gradeIdx === undefined ? undefined : row[gradeIdx]),
    }
    if (parent !== undefined) parentAsWritten.set(node, parent)
    nodes.push(node)
  }
  if (nodes.length === 0) return err(new FrameworkImportError(imports.standards.noneFound))

  // A parent is named by its code, or by its name where it has no code. Codes are looked
  // at first, so a list that has them reads exactly as it did when a code was required.
  const byCode = new Map(nodes.flatMap((n) => (n.code === undefined ? [] : [[n.code, n]])))
  const byName = new Map(nodes.map((n) => [n.label.toLowerCase(), n]))
  for (const [node, parent] of parentAsWritten) {
    const found = byCode.get(parent) ?? byName.get(parent.toLowerCase())
    // Left as written when nothing matches, as it always was: planImport drops a parent it
    // cannot find and the standard lands at the top level.
    node.parentExternalId = found === undefined || found === node ? parent : found.externalId
    if (found === node) delete node.parentExternalId
  }
  return ok({ name, nodes })
}

// Minimal delimited-text reader: detects comma or tab from the header, handles
// double-quoted fields with escaped quotes and embedded newlines.
export function parseDelimited(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? ''
  const delimiter = firstLine.includes('\t') ? '\t' : ','
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charAt(i)
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i += 1
        } else quoted = false
      } else field += ch
      continue
    }
    if (ch === '"') quoted = true
    else if (ch === delimiter) {
      row.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1
      row.push(field)
      field = ''
      if (row.some((f) => f.trim() !== '')) rows.push(row)
      row = []
    } else field += ch
  }
  row.push(field)
  if (row.some((f) => f.trim() !== '')) rows.push(row)
  return rows
}

function nonEmpty(s: string | undefined): string | undefined {
  const t = s?.trim()
  return t === undefined || t === '' ? undefined : t
}
