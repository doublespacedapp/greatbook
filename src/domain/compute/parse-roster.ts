import { type Result, err, ok } from 'neverthrow'

import { imports } from '@/copy'

export type RosterName = { firstName: string; middleName?: string | undefined; lastName: string }

export class RosterParseError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RosterParseError'
  }
}

// Names pasted from a spreadsheet or typed one per line. Understands:
//   First Last                 last word is the last name
//   First Middle Last          words between are middle names
//   Last, First Middle         comma means last name first
//   First<tab>Last             columns from a spreadsheet: first, last; or first, middle, last
//   a header row such as "First, Last" or "Last name, First name" is skipped
// Blank lines are skipped.
export function parseRoster(text: string): Result<RosterName[], RosterParseError> {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== '')
  if (lines.length === 0) return err(new RosterParseError(imports.roster.empty))

  const names: RosterName[] = []
  for (const line of lines) {
    if (isHeader(line)) continue
    const parsed = parseLine(line)
    if (parsed !== undefined) names.push(parsed)
  }
  if (names.length === 0) return err(new RosterParseError(imports.roster.noNames))
  return ok(names)
}

const headerToken = '(first( name)?|middle( name)?|last( name)?|name|student( name)?)'
const headerPattern = new RegExp(`^${headerToken}(,${headerToken})*$`)

function isHeader(line: string): boolean {
  const lower = line
    .toLowerCase()
    .replace(/\t/g, ',')
    .replace(/[\s_-]+/g, ' ')
    .replace(/\s*,\s*/g, ',')
    .trim()
  return headerPattern.test(lower)
}

function fromWords(words: string[]): RosterName | undefined {
  const [first, ...rest] = words
  if (first === undefined) return undefined
  if (rest.length === 0) return { firstName: first, lastName: '' }
  const last = rest[rest.length - 1] ?? ''
  const middle = rest.slice(0, -1).join(' ')
  return middle === ''
    ? { firstName: first, lastName: last }
    : { firstName: first, middleName: middle, lastName: last }
}

function parseLine(line: string): RosterName | undefined {
  const tabbed = line
    .split('\t')
    .map((s) => s.trim())
    .filter((s) => s !== '')
  if (tabbed.length === 2) {
    const [first, last] = tabbed
    if (first !== undefined && last !== undefined) return { firstName: first, lastName: last }
  }
  if (tabbed.length >= 3) {
    const [first, middle, last] = tabbed
    if (first !== undefined && middle !== undefined && last !== undefined)
      return { firstName: first, middleName: middle, lastName: last }
  }
  if (line.includes(',')) {
    const [last, rest] = line.split(',').map((s) => s.trim())
    if (last === undefined || rest === undefined || last === '' || rest === '') return undefined
    const [first, ...middles] = rest.split(/\s+/).filter((w) => w !== '')
    if (first === undefined) return undefined
    const middle = middles.join(' ')
    return middle === ''
      ? { firstName: first, lastName: last }
      : { firstName: first, middleName: middle, lastName: last }
  }
  return fromWords(line.split(/\s+/).filter((w) => w !== ''))
}
