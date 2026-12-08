// Reads every user-facing string in the app and reports on it.
//
//   node scripts/copy-audit.mjs extract --out <file.jsonl>
//   node scripts/copy-audit.mjs terms  --in  <file.jsonl>
//   node scripts/copy-audit.mjs diff --before <a.jsonl> --after <b.jsonl>
//
// Three jobs. `extract` walks the TypeScript program described by tsconfig.json and
// emits one JSON object per candidate copy site. `terms` groups those by value to show
// which words are said in more than one place, which is what a consolidation pass acts
// on. `diff` compares two extractions as multisets, so a migration that was meant to
// move words without changing them can prove it.
//
// The program comes from tsconfig.json rather than a directory walk. That is deliberate:
// tsconfig `include` is ["src", "tests"], so local worktrees (whole copies of this
// repository, used for parallel work) is unreachable by construction rather than by an
// ignore list somebody has to remember.
//
// The one subtle thing here is JSX whitespace. React collapses the text between tags, so
// a paragraph written across three indented source lines renders as one line with single
// spaces. A catalog entry holds the rendered form, so comparing raw source bytes would
// report differences that do not exist. normalizeJsxText below is Babel's
// cleanJSXElementLiteralChild, which is the rule React actually applies.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

import ts from 'typescript'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')

// Attributes whose string value a teacher reads, hears, or sees on hover. `title` is
// both a tooltip and an SVG child element name; both are user-facing, so both count.
const copyAttributes = new Set([
  'alt',
  'aria-description',
  'aria-label',
  'aria-placeholder',
  'aria-roledescription',
  'aria-valuetext',
  'label',
  'placeholder',
  'title',
])

// Call targets whose string arguments are shown to a teacher.
const copyCalls = new Set([
  'toast',
  'toast.success',
  'toast.error',
  'toast.warning',
  'toast.info',
  'toast.message',
  'undoToast',
])

// Files whose strings are data rather than copy, per docs/architecture.md: seeds written
// into a teacher's saved gradebook, sample classes, and vendored components kept
// identical to upstream.
const notCopy = [
  'src/domain/defaults.ts',
  'src/domain/fixtures/',
  'src/ui/components/ui/',
  'src/main.tsx',
  'src/vite-env.d.ts',
  // The emoji picker's own vocabulary: names and search words, already one curated table.
  // See docs/copy.md.
  'src/ui/lib/emoji.ts',
  // Colors and a mime type, which are neither words nor read as any.
  'src/ui/lib/palette.ts',
  'src/ui/lib/files.ts',
]

const isNotCopy = (file) => notCopy.some((p) => file.startsWith(p))

// Babel's cleanJSXElementLiteralChild. Lines are joined with single spaces, interior
// indentation goes, and a run of whitespace containing a newline at either end vanishes.
function normalizeJsxText(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  let lastNonEmpty = 0
  for (let i = 0; i < lines.length; i += 1) {
    if (/[^ \t]/.test(lines[i])) lastNonEmpty = i
  }
  let out = ''
  for (let i = 0; i < lines.length; i += 1) {
    let line = lines[i].replace(/\t/g, ' ')
    if (i !== 0) line = line.replace(/^ +/, '')
    if (i !== lines.length - 1) line = line.replace(/ +$/, '')
    if (line !== '') {
      if (i !== lastNonEmpty) line += ' '
      out += line
    }
  }
  return out
}

// Calls whose string arguments are class names rather than words.
const classCalls = new Set(['cn', 'clsx', 'cva', 'tv', 'twMerge', 'classNames'])

// Tailwind utilities look like words to a naive filter: they are letters with spaces
// between them. They are not. Every token of a class string is lowercase and punctuated,
// and at least one carries a dash or a variant colon, which prose does not.
function looksLikeClasses(value) {
  const tokens = value.trim().split(/\s+/)
  if (tokens.length === 0) return false
  const tokenish = tokens.every((t) => /^[a-z0-9:./[\](),_@%!*&-]+$/.test(t))
  return tokenish && tokens.some((t) => t.includes('-') || t.includes(':'))
}

// A string is worth cataloguing if a teacher could read it as words. Class names, ids,
// urls, single punctuation marks and format codes are not words.
function looksLikeCopy(value) {
  const v = value.trim()
  if (v.length < 2) return false
  if (!/[A-Za-z]/.test(v)) return false
  if (looksLikeClasses(v)) return false
  if (/^[a-z0-9-]+$/.test(v) && !/ /.test(v)) return false // slugs, ids, css tokens
  if (/^(?:https?:|mailto:|\/|#|\.|@)/.test(v)) return false
  if (/^[A-Za-z]+([A-Z][a-z]*)+$/.test(v) && !/ /.test(v)) return false // camelCase
  if (/^[\w-]+\.(?:ts|tsx|json|png|svg|css|mjs)$/.test(v)) return false
  return true
}

// The dotted name of a call target, so `toast.error(...)` is recognizable.
function calleeName(node) {
  if (ts.isIdentifier(node)) return node.text
  if (ts.isPropertyAccessExpression(node)) {
    return `${calleeName(node.expression)}.${node.name.text}`
  }
  return ''
}

// A template literal has no single value, so it is recorded as its shape: the static
// words with each interpolation written as a hole. Two templates with the same shape say
// the same thing about different data.
function templateShape(node) {
  if (ts.isNoSubstitutionTemplateLiteral(node)) return node.text
  let shape = node.head.text
  node.templateSpans.forEach((span, i) => {
    shape += `{${String(i)}}${span.literal.text}`
  })
  return shape
}

function loadProgram() {
  const configPath = join(root, 'tsconfig.json')
  const config = ts.readConfigFile(configPath, ts.sys.readFile)
  if (config.error) {
    throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'))
  }
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
  return ts.createProgram(parsed.fileNames, parsed.options)
}

function extract() {
  const program = loadProgram()
  const sites = []

  for (const source of program.getSourceFiles()) {
    if (source.isDeclarationFile) continue
    const file = relative(root, source.fileName).replace(/\\/g, '/')
    if (!file.startsWith('src/')) continue
    if (isNotCopy(file)) continue

    const at = (node) => {
      const { line, character } = source.getLineAndCharacterOfPosition(node.getStart(source))
      return { line: line + 1, col: character + 1 }
    }
    const record = (node, kind, value, raw) => {
      if (!looksLikeCopy(value)) return
      sites.push({ file, ...at(node), kind, value, raw: raw ?? value })
    }
    // Literals recorded as part of a larger construct, so the generic string-literal
    // branch below does not record them a second time when the walk descends into them.
    const handled = new Set()

    // Every string inside this subtree is not copy: a class attribute, a module
    // specifier, a cn() argument. Marking them as a group is what lets the generic
    // string-literal branch stay broad without drowning in Tailwind.
    const skipSubtree = (node) => {
      const mark = (n) => {
        if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) handled.add(n)
        ts.forEachChild(n, mark)
      }
      mark(node)
    }

    const visit = (node) => {
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
        if (node.moduleSpecifier !== undefined) handled.add(node.moduleSpecifier)
      } else if (ts.isCallExpression(node) && classCalls.has(calleeName(node.expression))) {
        for (const arg of node.arguments) skipSubtree(arg)
      }

      if (ts.isJsxText(node)) {
        const value = normalizeJsxText(node.text)
        if (value.trim() !== '') record(node, 'jsx-text', value, node.text)
      } else if (ts.isJsxAttribute(node) && node.initializer !== undefined) {
        const name = node.name.getText(source)
        if (copyAttributes.has(name)) {
          const init = node.initializer
          if (ts.isStringLiteral(init)) {
            handled.add(init)
            record(node, `attr:${name}`, init.text)
          } else if (
            ts.isJsxExpression(init) &&
            init.expression !== undefined &&
            (ts.isTemplateExpression(init.expression) ||
              ts.isNoSubstitutionTemplateLiteral(init.expression))
          ) {
            record(node, `attr:${name}:template`, templateShape(init.expression))
          }
        }
      } else if (ts.isCallExpression(node) && copyCalls.has(calleeName(node.expression))) {
        for (const arg of node.arguments) {
          if (ts.isStringLiteral(arg)) {
            handled.add(arg)
            record(arg, 'toast', arg.text)
          } else if (ts.isTemplateExpression(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) {
            record(arg, 'toast:template', templateShape(arg))
          }
        }
      } else if (ts.isTemplateExpression(node)) {
        record(node, 'template', templateShape(node))
      } else if (ts.isStringLiteral(node) && !handled.has(node)) {
        // A bare string literal anywhere else: a prop, an argument, an object value.
        // looksLikeCopy does the filtering; a human reads the result. Literals already
        // recorded as an attribute or a toast argument are in `handled`, because parent
        // pointers are not set on a program's nodes and the walk reaches them twice.
        record(node, 'string', node.text)
      }
      ts.forEachChild(node, visit)
    }
    ts.forEachChild(source, visit)
  }

  sites.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.col - b.col)
  return sites
}

// Which words are said in more than one place. A consolidation pass wants the values
// that repeat across files, and the near-misses: same words, different capitalisation or
// trailing punctuation, which is usually an accident rather than a decision.
function terms(sites) {
  const byValue = new Map()
  for (const site of sites) {
    const key = site.value
    const seen = byValue.get(key) ?? []
    seen.push(site)
    byValue.set(key, seen)
  }

  const repeated = [...byValue.entries()]
    .filter(([, uses]) => uses.length > 1)
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))

  const fold = (v) =>
    v
      .toLowerCase()
      .replace(/[.…:!?]+$/, '')
      .trim()
  const byFold = new Map()
  for (const value of byValue.keys()) {
    const key = fold(value)
    const seen = byFold.get(key) ?? new Set()
    seen.add(value)
    byFold.set(key, seen)
  }
  const nearMisses = [...byFold.entries()]
    .filter(([, variants]) => variants.size > 1)
    .sort((a, b) => a[0].localeCompare(b[0]))

  return { repeated, nearMisses, total: sites.length, distinct: byValue.size }
}

function readJsonl(path) {
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter((l) => l.trim() !== '')
    .map((l) => JSON.parse(l))
}

function multiset(sites) {
  const counts = new Map()
  for (const site of sites) counts.set(site.value, (counts.get(site.value) ?? 0) + 1)
  return counts
}

function diff(beforePath, afterPath) {
  const before = multiset(readJsonl(beforePath))
  const after = multiset(readJsonl(afterPath))
  const changes = []
  for (const [value, n] of before) {
    const m = after.get(value) ?? 0
    if (m !== n) changes.push({ value, before: n, after: m })
  }
  for (const [value, m] of after) {
    if (!before.has(value)) changes.push({ value, before: 0, after: m })
  }
  return changes.sort((a, b) => a.value.localeCompare(b.value))
}

const argOf = (flag) => {
  const i = process.argv.indexOf(flag)
  return i === -1 ? undefined : process.argv[i + 1]
}

const mode = process.argv[2]

if (mode === 'extract') {
  const sites = extract()
  const out = argOf('--out')
  const jsonl = sites.map((s) => JSON.stringify(s)).join('\n')
  if (out === undefined) console.log(jsonl)
  else {
    writeFileSync(out, `${jsonl}\n`, 'utf8')
    console.log(`${String(sites.length)} sites -> ${out}`)
  }
} else if (mode === 'terms') {
  const input = argOf('--in')
  const sites = input === undefined ? extract() : readJsonl(input)
  const { repeated, nearMisses, total, distinct } = terms(sites)
  console.log(`${String(total)} sites, ${String(distinct)} distinct values\n`)
  console.log(`## Said in more than one place (${String(repeated.length)})\n`)
  for (const [value, uses] of repeated) {
    console.log(`${String(uses.length)}x  ${JSON.stringify(value)}`)
    for (const u of uses) console.log(`      ${u.file}:${String(u.line)}  ${u.kind}`)
  }
  console.log(`\n## Same words, different form (${String(nearMisses.length)})\n`)
  for (const [, variants] of nearMisses) {
    console.log([...variants].map((v) => JSON.stringify(v)).join('  |  '))
  }
} else if (mode === 'diff') {
  const changes = diff(argOf('--before'), argOf('--after'))
  if (changes.length === 0) {
    console.log('no change: every word is said exactly as often as before')
  } else {
    console.log(`${String(changes.length)} changed values\n`)
    for (const c of changes) {
      console.log(`${String(c.before)} -> ${String(c.after)}  ${JSON.stringify(c.value)}`)
    }
    process.exitCode = 1
  }
} else {
  console.error('usage: node scripts/copy-audit.mjs <extract|terms|diff> [flags]')
  process.exit(1)
}
