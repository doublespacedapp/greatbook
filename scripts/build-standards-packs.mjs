// Builds the bundled standards packs under public/frameworks from Achievement
// Standards Network (ASN) full JSON downloads. See docs/notes/standards/sources.md
// for where the inputs come from and the license terms that travel with them.
//
//   node scripts/build-standards-packs.mjs <dir with the ASN json files>
//
// Output shape is the app's FrameworkDocument (src/domain/frameworks/node.ts) plus
// attribution, so the import dialog can show it.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const outDir = join(here, '..', 'public', 'frameworks')
const inDir = process.argv[2]
if (inDir === undefined) {
  console.error('usage: node scripts/build-standards-packs.mjs <source dir>')
  process.exit(1)
}

const P = {
  type: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type',
  title: 'http://purl.org/dc/elements/1.1/title',
  desc: 'http://purl.org/dc/terms/description',
  comment: 'http://purl.org/ASN/schema/core/comment',
  label: 'http://purl.org/ASN/schema/core/statementLabel',
  notation: 'http://purl.org/ASN/schema/core/statementNotation',
  alt: 'http://purl.org/ASN/schema/core/altStatementNotation',
  parent: 'http://purl.org/gem/qualifiers/isChildOf',
  level: 'http://purl.org/dc/terms/educationLevel',
  publisher: 'http://purl.org/dc/elements/1.1/publisher',
  rights: 'http://purl.org/dc/terms/rights',
}
const values = (node, p) => (node[p] ?? []).map((x) => x.value)
const first = (node, p) => values(node, p)[0]
const idOf = (uri) => uri.split('/').pop()

const packs = [
  {
    file: 'ccss-math.json',
    match: (name) => /D10003FB/.test(name),
    name: 'Common Core: Math',
    publisher:
      'National Governors Association Center for Best Practices, Council of Chief State School Officers',
    attribution:
      '© Copyright 2010. National Governors Association Center for Best Practices and Council of Chief State School Officers. All rights reserved. Used under the Common Core public license.',
    shortCode: (code) => code.replace(/^CCSS\.Math\.(Content|Practice)\./, ''),
    keep: () => true,
  },
  {
    file: 'ccss-ela.json',
    match: (name) => /D10003FC/.test(name),
    name: 'Common Core: English Language Arts',
    publisher:
      'National Governors Association Center for Best Practices, Council of Chief State School Officers',
    attribution:
      '© Copyright 2010. National Governors Association Center for Best Practices and Council of Chief State School Officers. All rights reserved. Used under the Common Core public license.',
    shortCode: (code) => code.replace(/^CCSS\.ELA-Literacy\./, ''),
    keep: () => true,
  },
  {
    file: 'ngss.json',
    match: (name) => /D2454348/.test(name),
    name: 'Next Generation Science Standards',
    publisher: 'NGSS Lead States (Achieve, Inc.)',
    attribution:
      'NGSS Lead States. 2013. Next Generation Science Standards: For States, By States. Washington, DC: The National Academies Press. Reproduced for classroom use as permitted by the NGSS copyright terms.',
    shortCode: (code) => code,
    // Only the topic arrangements and performance expectations; the foundation boxes
    // and the "Students who demonstrate understanding can:" wrapper are dropped.
    keep: (node) =>
      ['Disciplinary Core Idea', 'Performance Expectation'].includes(first(node, P.label) ?? ''),
  },
]

function gradeOf(uri) {
  const g = uri.split('/').pop()
  if (g === 'K') return 'K'
  const n = Number(g)
  return Number.isInteger(n) && n >= 1 && n <= 12 ? n : undefined
}

function initials(label) {
  return label
    .split(/[\s&/-]+/)
    .filter(
      (w) =>
        /^[A-Za-z]/.test(w) && !['and', 'of', 'for', 'the', 'to', 'in'].includes(w.toLowerCase()),
    )
    .map((w) => w[0].toUpperCase())
    .join('')
    .slice(0, 5)
}

function build(pack, data) {
  const docUri = Object.keys(data).find((k) =>
    values(data[k], P.type).includes('http://purl.org/ASN/schema/core/StandardDocument'),
  )
  const doc = data[docUri]
  // The graph also holds non-statement nodes (the source XML file, for one). Only
  // ASN Statements become standards.
  const statements = Object.keys(data).filter(
    (k) =>
      k !== docUri && values(data[k], P.type).includes('http://purl.org/ASN/schema/core/Statement'),
  )

  // Collapse nodes we do not keep: their children attach to the nearest kept ancestor.
  const isKept = (uri) => pack.keep(data[uri])
  const keptParent = (uri) => {
    let cur = first(data[uri], P.parent)
    while (cur !== undefined && cur !== docUri && !isKept(cur)) cur = first(data[cur], P.parent)
    return cur === undefined || cur === docUri ? undefined : cur
  }

  const nodes = []
  for (const uri of statements) {
    const n = data[uri]
    if (!isKept(uri)) continue
    const notation = first(n, P.notation)
    const statement = (first(n, P.desc) ?? '').replace(/\s+/g, ' ').trim()
    const comments = values(n, P.comment)
    const parent = keptParent(uri)
    const levels = values(n, P.level)
      .map(gradeOf)
      .filter((g) => g !== undefined)
    nodes.push({
      externalId: idOf(uri),
      uri,
      rawCode: notation === undefined ? undefined : pack.shortCode(notation),
      label: statement,
      description: comments.filter((c) => c.trim() !== '').join('\n\n'),
      parentExternalId: parent === undefined ? undefined : idOf(parent),
      gradeLevels: levels.length === 0 ? undefined : levels,
      asnLabel: first(n, P.label),
    })
  }

  // Groups are nodes with children. Codeless groups get a code from the codes under
  // them (their common prefix) or from their label's initials.
  const children = new Map()
  for (const n of nodes) {
    if (n.parentExternalId === undefined) continue
    const list = children.get(n.parentExternalId) ?? []
    list.push(n)
    children.set(n.parentExternalId, list)
  }
  const byId = new Map(nodes.map((n) => [n.externalId, n]))
  const descendantCodes = (id) => {
    const out = []
    const queue = [...(children.get(id) ?? [])]
    while (queue.length > 0) {
      const c = queue.shift()
      if (c.rawCode !== undefined) out.push(c.rawCode)
      queue.push(...(children.get(c.externalId) ?? []))
    }
    return out
  }
  // The code segments every descendant shares, in the order they appear: clusters
  // K.OA.A, 1.OA.B, ... share OA; a strand's standards RL.K.1 ... RL.12.9 share RL.
  const commonPrefix = (codes) => {
    if (codes.length === 0) return undefined
    const split = codes.map((c) => c.split(/[.-]/))
    const firstParts = split[0]
    const shared = firstParts.filter((seg) => split.every((p) => p.includes(seg)))
    return shared.length === 0 ? undefined : shared.join('.')
  }
  for (const n of nodes) {
    // Standards with components stay standards (a teacher can tag W.4.1 itself); only
    // headers such as domains, clusters, and strands become groups.
    const taggable = n.asnLabel === 'Standard' || n.asnLabel === 'Performance Expectation'
    n.kind = children.has(n.externalId) && !taggable ? 'group' : 'standard'
    if (n.rawCode !== undefined) {
      n.code = n.rawCode
      continue
    }
    const parent = n.parentExternalId === undefined ? undefined : byId.get(n.parentExternalId)
    const prefix = commonPrefix(descendantCodes(n.externalId))
    n.code =
      prefix !== undefined && prefix !== parent?.code ? prefix : initials(n.label) || n.externalId
  }
  const out = {
    name: pack.name,
    publisher: pack.publisher,
    version: `ASN ${idOf(docUri)}`,
    source: docUri,
    license: first(doc, P.rights),
    attribution: pack.attribution,
    nodes: nodes.map(
      ({ externalId, code, label, description, parentExternalId, gradeLevels, kind }) => ({
        externalId,
        code,
        label,
        ...(description === '' ? {} : { description }),
        ...(parentExternalId === undefined ? {} : { parentExternalId }),
        ...(gradeLevels === undefined ? {} : { gradeLevels }),
        kind,
      }),
    ),
  }
  return out
}

const files = readdirSync(inDir, { recursive: true }).map(String)
const index = []
for (const pack of packs) {
  const rel = files.find((f) => pack.match(f) && f.endsWith('-full.json'))
  if (rel === undefined) {
    console.error(`no source file for ${pack.name}`)
    continue
  }
  const data = JSON.parse(readFileSync(join(inDir, rel), 'utf8'))
  const out = build(pack, data)
  writeFileSync(join(outDir, pack.file), JSON.stringify(out))
  const standards = out.nodes.filter((n) => n.kind === 'standard').length
  const groups = out.nodes.length - standards
  index.push({
    file: pack.file,
    name: out.name,
    publisher: out.publisher,
    standards,
    groups,
    attribution: out.attribution,
  })
  console.log(`${pack.file}: ${standards} standards, ${groups} groups`)
}
writeFileSync(join(outDir, 'index.json'), JSON.stringify(index, null, 2))
console.log('wrote index.json')
