import { t, page, topBar, field, select, checkbox, dot, esc } from './chrome.mjs'
import {
  students,
  standards,
  assignments,
  scores,
  standardRollup,
  classAverage,
  fmtPct,
} from './data.mjs'

const STUDENT = 0
const student = students[STUDENT]
const seriesColors = ['#2a78d6', '#eb6834', '#1baf7a']
const classColor = '#6b6b6b'
const selectedCodes = ['4.NBT.A.1', '4.NBT.B.5', '4.OA.A.3']

const START = Date.parse('2026-09-08')
const END = Date.parse('2026-10-30')

// Main column is 1366 - 260 controls - 40 padding; panel padding 20 each side and a 1px border.
const W = 1024
const CONTROLS_W = 260

function xFor(iso, x0, x1) {
  return x0 + ((Date.parse(iso) - START) / (END - START)) * (x1 - x0)
}

function panel(title, right, body) {
  return `<div style="position: relative; background: ${t.card}; border: 1px solid ${t.border}; border-radius: ${t.radius}px; padding: 14px 20px 8px; display: flex; flex-direction: column; gap: 8px; flex: none;">
    <div style="display: flex; align-items: center; justify-content: space-between;"><div style="font-size: 14px; font-weight: 600;">${title}</div>${right}</div>
    ${body}
  </div>`
}

function lineChart() {
  const H = 360
  const m = { l: 44, r: 130, t: 18, b: 34 }
  const x0 = m.l
  const x1 = W - m.r
  const y0 = H - m.b
  const y1 = m.t
  const yFor = (p) => y0 - p * (y0 - y1)

  const grid = [0, 0.25, 0.5, 0.75, 1]
    .map(
      (p) =>
        `<line x1="${x0}" x2="${x1}" y1="${yFor(p)}" y2="${yFor(p)}" stroke="${t.border}" stroke-width="1"/><text x="${x0 - 8}" y="${yFor(p) + 4}" text-anchor="end" font-size="11" fill="${t.mutedFg}">${Math.round(p * 100)}%</text>`,
    )
    .join('')

  const ticks = [
    ['2026-09-08', 'Sep 8'],
    ['2026-09-22', 'Sep 22'],
    ['2026-10-06', 'Oct 6'],
    ['2026-10-20', 'Oct 20'],
  ]
  const xAxis = ticks
    .map(
      ([iso, label]) =>
        `<text x="${xFor(iso, x0, x1)}" y="${y0 + 22}" text-anchor="middle" font-size="11" fill="${t.mutedFg}">${label}</text>`,
    )
    .join('')

  const classPts = assignments
    .map((asg, ai) => ({ asg, ai }))
    .filter(({ asg }) => asg.subject === 'math')
    .map(({ asg, ai }) => ({ iso: asg.iso, pct: classAverage(ai) }))
    .filter((p) => p.pct !== null)
  const classPath = classPts
    .map(
      (p, i) => `${i === 0 ? 'M' : 'L'}${xFor(p.iso, x0, x1).toFixed(1)} ${yFor(p.pct).toFixed(1)}`,
    )
    .join(' ')
  const classLast = classPts[classPts.length - 1]

  const lines = selectedCodes
    .map((code, i) => {
      const r = standardRollup(STUDENT, code)
      if (!r) return ''
      const pts = r.series.map((p) => [xFor(p.iso, x0, x1), yFor(p.running)])
      const d = pts
        .map(([x, y], j) => `${j === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`)
        .join(' ')
      const [lx, ly] = pts[pts.length - 1]
      const color = seriesColors[i]
      const markers = pts
        .map(
          ([x, y]) =>
            `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="${color}" stroke="${t.card}" stroke-width="2"/>`,
        )
        .join('')
      return `<path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>${markers}<text x="${(lx + 12).toFixed(1)}" y="${(ly + 4).toFixed(1)}" font-size="12" font-weight="600" fill="${t.fg}">${code} ${fmtPct(r.pct)}</text>`
    })
    .join('')

  // Static hover state on the Unit 1 math test.
  const hoverAsg = assignments.find((a) => a.title === 'Unit 1 math test')
  const hoverIso = hoverAsg.iso
  const hx = xFor(hoverIso, x0, x1)
  const hoverRows = selectedCodes
    .map((code, i) => {
      const r = standardRollup(STUDENT, code)
      const pt = r && r.series.find((p) => p.iso === hoverIso)
      return pt
        ? `<div style="display: flex; align-items: center; justify-content: space-between; gap: 16px;"><span style="display: inline-flex; align-items: center; gap: 6px;">${dot(seriesColors[i], 8)}${code}</span><span class="num" style="font-weight: 600;">${fmtPct(pt.running)}</span></div>`
        : ''
    })
    .join('')
  const classAtHover = classPts.find((p) => p.iso === hoverIso)
  const tooltip = `<div style="position: absolute; left: ${(hx + 34).toFixed(0)}px; top: 44px; width: 200px; padding: 8px 10px; border-radius: ${t.radius}px; background: ${t.card}; border: 1px solid ${t.rule}; box-shadow: 0 4px 16px rgba(0,0,0,0.12); font-size: 12px; display: flex; flex-direction: column; gap: 5px;"><div style="font-weight: 600;">${esc(hoverAsg.title)}</div><div style="color: ${t.mutedFg}; margin-top: -3px;">${hoverAsg.date} &middot; level after this assignment</div>${hoverRows}${classAtHover ? `<div style="display: flex; align-items: center; justify-content: space-between; gap: 16px; border-top: 1px solid ${t.border}; padding-top: 5px;"><span style="display: inline-flex; align-items: center; gap: 6px;">${dot(classColor, 8)}Class average</span><span class="num" style="font-weight: 600;">${fmtPct(classAtHover.pct)}</span></div>` : ''}</div>`

  const svg = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="display: block;" aria-label="Math standards over time for ${esc(student.name)}">
    ${grid}
    ${xAxis}
    <line x1="${hx}" x2="${hx}" y1="${y1}" y2="${y0}" stroke="${t.rule}" stroke-width="1"/>
    <path d="${classPath}" fill="none" stroke="${classColor}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    <text x="${(xFor(classLast.iso, x0, x1) + 12).toFixed(1)}" y="${(yFor(classLast.pct) + 4).toFixed(1)}" font-size="12" fill="${t.mutedFg}">Class ${fmtPct(classLast.pct)}</text>
    ${lines}
  </svg>`

  const legend = `<div style="display: flex; align-items: center; gap: 14px; font-size: 12px;">${selectedCodes.map((c, i) => `<span style="display: inline-flex; align-items: center; gap: 6px;"><span style="width: 14px; height: 2px; background: ${seriesColors[i]};"></span>${c}</span>`).join('')}<span style="display: inline-flex; align-items: center; gap: 6px;"><span style="width: 14px; height: 2px; background: ${classColor};"></span>Class average</span></div>`

  return panel(`${esc(student.name)} &middot; Math &middot; Quarter 1`, legend, `${svg}${tooltip}`)
}

function histogram() {
  const ai = assignments.findIndex((a) => a.title === 'Unit 1 math test')
  const asg = assignments[ai]
  const bins = [
    { label: 'Below 60%', lo: 0, hi: 0.6 },
    { label: '60 to 69%', lo: 0.6, hi: 0.7 },
    { label: '70 to 79%', lo: 0.7, hi: 0.8 },
    { label: '80 to 89%', lo: 0.8, hi: 0.9 },
    { label: '90 to 100%', lo: 0.9, hi: 1.01 },
  ]
  const counts = bins.map(() => 0)
  let studentBin = -1
  students.forEach((_, si) => {
    const s = scores[si][ai]
    if (s.kind !== 'scored') return
    const pct = Math.min(s.value / asg.points, 1)
    const b = bins.findIndex((bin) => pct >= bin.lo && pct < bin.hi)
    counts[b] += 1
    if (si === STUDENT) studentBin = b
  })
  const max = Math.max(...counts)
  const H = 150
  const m = { l: 44, r: 20, t: 22, b: 28 }
  const slot = (W - m.l - m.r) / bins.length
  const bars = bins
    .map((bin, i) => {
      const h = (counts[i] / max) * (H - m.t - m.b)
      const x = m.l + i * slot + slot / 2 - 12
      const y = H - m.b - h
      const fill = i === studentBin ? '#2a78d6' : '#9ec5f4'
      const marker =
        i === studentBin
          ? `<text x="${x + 12}" y="${y - 8}" text-anchor="middle" font-size="11" font-weight="600" fill="${t.fg}">${esc(student.first)}</text>`
          : ''
      return `<path d="M${x} ${H - m.b} V${y + 4} a4 4 0 0 1 4 -4 h16 a4 4 0 0 1 4 4 V${H - m.b} Z" fill="${fill}"/><text x="${x + 12}" y="${H - m.b + 18}" text-anchor="middle" font-size="11" fill="${t.mutedFg}">${bin.label}</text><text x="${x + 40}" y="${Math.min(y + 14, H - m.b - 4)}" font-size="11" fill="${t.mutedFg}">${counts[i]}</text>${marker}`
    })
    .join('')
  const scored = counts.reduce((a, b) => a + b, 0)
  return panel(
    `${esc(asg.title)} &middot; Class results`,
    `<span class="label">${scored} scored &middot; ${asg.points} points</span>`,
    `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="display: block;" aria-label="Score distribution">${bars}</svg>`,
  )
}

export function trendsScreen() {
  const stdList = standards
    .filter((s) => s.subject === 'math')
    .map((s) => {
      const on = selectedCodes.includes(s.code)
      const color = on ? seriesColors[selectedCodes.indexOf(s.code)] : t.border
      return `<div style="display: flex; align-items: center; gap: 8px;">${checkbox(on, '')}<span style="width: 12px; height: 2px; background: ${color}; margin-left: -8px;"></span><span class="num" style="color: ${t.mutedFg}; font-size: 12px; width: 70px;">${s.code}</span><span style="font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${esc(s.label)}</span></div>`
    })
    .join('')

  const controls = `<div style="width: ${CONTROLS_W}px; flex: none; box-sizing: border-box; border-right: 1px solid ${t.border}; background: ${t.card}; padding: 14px 16px; display: flex; flex-direction: column; gap: 14px;">
    ${field('View', select('One student'))}
    ${field('Student', select(`${student.last}, ${student.first}`))}
    ${field('Subject', select('Math'))}
    ${field('Standards', `<div style="display: flex; flex-direction: column;">${stdList}</div>`)}
    ${checkbox(true, 'Compare with class average')}
    ${field('Time period', select('Quarter 1'))}
  </div>`

  const main = `<div style="flex: 1; min-width: 0; padding: 16px 20px; display: flex; flex-direction: column; gap: 12px; overflow: hidden;">${lineChart()}${histogram()}</div>`

  return page(
    `${topBar('trends')}<div style="flex: 1; display: flex; min-height: 0;">${controls}${main}</div>`,
  )
}
