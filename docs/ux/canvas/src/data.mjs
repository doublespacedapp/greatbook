// Sample class used by every mockup artboard. All names are fictional.
// Dates fall in the first quarter of the 2026-27 school year.

export const subjects = [
  { id: 'math', name: 'Math', symbol: '➗', color: '#2a78d6', tint: 'rgba(42,120,214,0.12)' },
  { id: 'reading', name: 'Reading', symbol: '📖', color: '#eb6834', tint: 'rgba(235,104,52,0.12)' },
  { id: 'writing', name: 'Writing', symbol: '✏️', color: '#1baf7a', tint: 'rgba(27,175,122,0.12)' },
  { id: 'science', name: 'Science', symbol: '🔬', color: '#eda100', tint: 'rgba(237,161,0,0.14)' },
]

export const subjectById = Object.fromEntries(subjects.map((s) => [s.id, s]))

export const standards = [
  { code: '4.NBT.A.1', label: 'Place value to 1,000,000', subject: 'math', parent: '4.NBT' },
  { code: '4.NBT.B.5', label: 'Multiply multi-digit numbers', subject: 'math', parent: '4.NBT' },
  { code: '4.OA.A.3', label: 'Multi-step word problems', subject: 'math', parent: '4.OA' },
  { code: '4.NF.A.1', label: 'Equivalent fractions', subject: 'math', parent: '4.NF' },
  { code: 'RL.4.1', label: 'Details and inferences', subject: 'reading', parent: 'RL' },
  { code: 'RI.4.2', label: 'Main idea and summary', subject: 'reading', parent: 'RI' },
  { code: 'W.4.1', label: 'Opinion writing', subject: 'writing', parent: 'W' },
  { code: 'W.4.3', label: 'Narrative writing', subject: 'writing', parent: 'W' },
  { code: '4-PS3-2', label: 'Energy transfer', subject: 'science', parent: '4-PS' },
]

export const standardByCode = Object.fromEntries(standards.map((s) => [s.code, s]))

export const standardGroups = [
  { code: '4.NBT', label: 'Number and operations in base ten', subject: 'math' },
  { code: '4.OA', label: 'Operations and algebraic thinking', subject: 'math' },
  { code: '4.NF', label: 'Fractions', subject: 'math' },
  { code: 'RL', label: 'Reading literature', subject: 'reading' },
  { code: 'RI', label: 'Reading informational text', subject: 'reading' },
  { code: 'W', label: 'Writing', subject: 'writing' },
  { code: '4-PS', label: 'Physical science', subject: 'science' },
]

// title, short date, ISO date, points, category, subject, standards
export const assignments = [
  a('Place value check', 'Sep 10', '2026-09-10', 10, 'Quiz', 'math', ['4.NBT.A.1']),
  a('Reading log wk 1', 'Sep 11', '2026-09-11', 5, 'Homework', 'reading', ['RL.4.1']),
  a('Multiplication set A', 'Sep 15', '2026-09-15', 20, 'Homework', 'math', ['4.NBT.B.5']),
  a('Opinion paragraph', 'Sep 17', '2026-09-17', 12, 'Project', 'writing', ['W.4.1']),
  a('Exit ticket 9/18', 'Sep 18', '2026-09-18', 4, 'Quiz', 'math', ['4.NBT.B.5', '4.OA.A.3']),
  a('Energy stations lab', 'Sep 22', '2026-09-22', 15, 'Project', 'science', ['4-PS3-2']),
  a('Main idea quiz', 'Sep 24', '2026-09-24', 10, 'Quiz', 'reading', ['RI.4.2']),
  a('Word problems set B', 'Sep 29', '2026-09-29', 16, 'Homework', 'math', ['4.OA.A.3']),
  a('Unit 1 math test', 'Oct 2', '2026-10-02', 40, 'Test', 'math', [
    '4.NBT.A.1',
    '4.NBT.B.5',
    '4.OA.A.3',
  ]),
  a('Personal narrative', 'Oct 6', '2026-10-06', 20, 'Project', 'writing', ['W.4.3']),
  a('Reading log wk 5', 'Oct 8', '2026-10-08', 5, 'Homework', 'reading', ['RL.4.1']),
  a('Fractions quiz 1', 'Oct 9', '2026-10-09', 12, 'Quiz', 'math', ['4.NF.A.1']),
  a('Inference check', 'Oct 13', '2026-10-13', 8, 'Quiz', 'reading', ['RL.4.1', 'RI.4.2']),
  a('Multiplication set C', 'Oct 15', '2026-10-15', 20, 'Homework', 'math', ['4.NBT.B.5']),
]

function a(title, date, iso, points, category, subject, standardCodes) {
  return { title, date, iso, points, category, subject, standardCodes }
}

export const students = [
  ['Avery', 'Chen'],
  ['Jordan', 'Brooks'],
  ['Maya', 'Okafor'],
  ['Elias', 'Romero'],
  ['Priya', 'Natarajan'],
  ['Theo', 'Lindqvist'],
  ['Sofia', 'Alvarez'],
  ['Noah', 'Kim'],
  ['Amara', 'Diallo'],
  ['Lucas', 'Petrov'],
  ['Harper', 'Nguyen'],
  ['Mateo', 'Silva'],
  ['Zoe', 'Fitzgerald'],
  ['Ibrahim', 'Haddad'],
  ['Lily', 'Anand'],
  ['Caleb', 'Morrison'],
  ['Nora', 'Eriksen'],
  ['Daniel', 'Osei'],
  ['Ruby', 'Tanaka'],
  ['Omar', 'Farouk'],
  ['Grace', 'Whitaker'],
  ['Felix', 'Baptiste'],
  ['Isla', 'MacLeod'],
  ['Sam', 'Delgado'],
].map(([first, last], i) => ({ id: i, first, last, name: `${first} ${last}` }))

// Deterministic pseudo-random so every regeneration produces the same mockup.
function rng(seed) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

const ability = students.map((_, i) => 0.58 + ((i * 37) % 24) / 60) // 0.58 .. 0.96

// scores[studentIndex][assignmentIndex] = { kind: 'scored'|'missing'|'excused'|'none', value?, late? }
export const scores = students.map((_, si) => {
  const rand = rng(1000 + si * 7919)
  return assignments.map((asg, ai) => {
    const isLatest = ai === assignments.length - 1
    if (isLatest && si % 3 !== 0) return { kind: 'none' }
    const roll = rand()
    if (roll < 0.05) return { kind: 'missing' }
    if (roll < 0.075) return { kind: 'excused' }
    const noise = (rand() - 0.5) * 0.28
    const pct = Math.min(1, Math.max(0.3, ability[si] + noise))
    const value = Math.round(pct * asg.points)
    return { kind: 'scored', value, late: rand() < 0.1 }
  })
})

export function percentFor(score, asg) {
  if (score.kind === 'scored') return score.value / asg.points
  if (score.kind === 'missing') return 0
  return null
}

export function courseGrade(si, subjectFilter) {
  let earned = 0
  let possible = 0
  assignments.forEach((asg, ai) => {
    if (subjectFilter && asg.subject !== subjectFilter) return
    const s = scores[si][ai]
    if (s.kind === 'scored') {
      earned += s.value
      possible += asg.points
    } else if (s.kind === 'missing') {
      possible += asg.points
    }
  })
  if (possible === 0) return null
  const pct = earned / possible
  return { pct, earned, possible, letter: letterFor(pct) }
}

export function letterFor(pct) {
  const p = Math.round(pct * 1000) / 10
  if (p >= 93) return 'A'
  if (p >= 90) return 'A-'
  if (p >= 87) return 'B+'
  if (p >= 83) return 'B'
  if (p >= 80) return 'B-'
  if (p >= 77) return 'C+'
  if (p >= 73) return 'C'
  if (p >= 70) return 'C-'
  if (p >= 60) return 'D'
  return 'F'
}

export const masteryLevels = [
  { label: 'Beginning', min: 0, fill: 'rgba(134,182,239,0.28)', swatch: '#86b6ef' },
  { label: 'Developing', min: 0.6, fill: 'rgba(85,152,231,0.34)', swatch: '#5598e7' },
  { label: 'Proficient', min: 0.75, fill: 'rgba(42,120,214,0.36)', swatch: '#2a78d6' },
  { label: 'Advanced', min: 0.9, fill: 'rgba(24,79,149,0.42)', swatch: '#184f95' },
]

export function levelFor(pct) {
  let match = masteryLevels[0]
  for (const lvl of masteryLevels) if (pct >= lvl.min) match = lvl
  return match
}

// Decaying average (factor 0.65) over assignments tagging the standard, ordered by date.
// Missing scores are excluded (default standards policy). Returns null with no evidence.
export function standardRollup(si, code, factor = 0.65) {
  const series = []
  let r = null
  assignments.forEach((asg, ai) => {
    if (!asg.standardCodes.includes(code)) return
    const s = scores[si][ai]
    if (s.kind !== 'scored') return
    const pct = s.value / asg.points
    r = r === null ? pct : r * (1 - factor) + pct * factor
    series.push({ ai, pct, running: r, date: asg.date, iso: asg.iso, title: asg.title })
  })
  if (series.length === 0) return null
  return { pct: r, n: series.length, series, level: levelFor(r) }
}

export function classAverage(ai) {
  let sum = 0
  let n = 0
  students.forEach((_, si) => {
    const s = scores[si][ai]
    if (s.kind === 'scored') {
      sum += s.value / assignments[ai].points
      n += 1
    }
  })
  return n === 0 ? null : sum / n
}

export function classStandardSeries(code) {
  return assignments
    .map((asg, ai) => ({ asg, ai }))
    .filter(({ asg }) => asg.standardCodes.includes(code))
    .map(({ asg, ai }) => ({ ai, iso: asg.iso, date: asg.date, pct: classAverage(ai) }))
}

export function fmtPct(p) {
  return `${Math.round(p * 100)}%`
}
