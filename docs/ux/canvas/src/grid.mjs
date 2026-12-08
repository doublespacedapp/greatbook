import {
  t,
  page,
  topBar,
  icon,
  button,
  control,
  segmented,
  dot,
  toast,
  field,
  input,
  select,
  checkbox,
  tag,
  symbol,
  esc,
} from './chrome.mjs'
import {
  students,
  assignments,
  scores,
  subjectById,
  courseGrade,
  classAverage,
  standardRollup,
  levelFor,
  masteryLevels,
  fmtPct,
} from './data.mjs'

const NAME_W = 176
const GRADE_W = 84
const COL_W = 92
const ROW_H = 32
const HEAD_H = 76
const FILTER_H = 44
const PANEL_W = 340

const shortLevel = { Beginning: 'Beg', Developing: 'Dev', Proficient: 'Prof', Advanced: 'Adv' }

const cellBase = `width: ${COL_W}px; height: ${ROW_H}px; flex: none; box-sizing: border-box; border-right: 1px solid ${t.border}; border-bottom: 1px solid ${t.border}; display: flex; align-items: center; justify-content: flex-end; padding: 0 10px; position: relative; font-size: 13px;`

function lateMark() {
  return `<span style="position: absolute; top: 0; right: 0; width: 0; height: 0; border-top: 8px solid ${t.rule}; border-left: 8px solid transparent;"></span>`
}

function scoreCell(score, asg, { colorMode, selected = false, editing = false }) {
  let bg = t.card
  let content = ''
  if (score.kind === 'scored') {
    const pct = score.value / asg.points
    if (colorMode === 'performance') bg = levelFor(pct).fill
    content = `<span class="num">${score.value}</span>${score.late ? lateMark() : ''}`
  } else if (score.kind === 'missing') {
    bg = t.criticalTint
    content = `<span style="color: ${t.critical}; font-weight: 600;">M</span>`
  } else if (score.kind === 'excused') {
    content = `<span style="color: ${t.mutedFg};">Ex</span>`
  }
  let ring = ''
  if (selected || editing) {
    ring = `box-shadow: inset 0 0 0 2px ${t.selection}; z-index: 1;`
  }
  if (editing) {
    bg = t.card
    content = `<span class="num" style="display: inline-flex; align-items: center;">8<span style="display: inline-block; width: 1.5px; height: 15px; background: ${t.fg}; margin-left: 1px;"></span></span>`
  }
  return `<div class="num" style="${cellBase} background: ${bg}; ${ring}">${content}</div>`
}

function headerCell(asg, colorMode) {
  const subj = subjectById[asg.subject]
  const tint = colorMode === 'subject' ? subj.tint : t.card
  const stripe = colorMode === 'subject' ? subj.color : t.border
  const codes = asg.standardCodes.join(', ')
  return `<div style="width: ${COL_W}px; flex: none; height: ${HEAD_H}px; box-sizing: border-box; border-right: 1px solid ${t.border}; border-bottom: 1px solid ${t.rule}; border-top: 3px solid ${stripe}; background: ${tint}; padding: 5px 8px 4px; display: flex; flex-direction: column; gap: 2px;">
    <div style="font-size: 12px; font-weight: 600; line-height: 1.25; height: 30px; overflow: hidden;">${esc(asg.title)}</div>
    <div class="num" style="font-size: 11px; color: ${t.mutedFg};">${asg.date} &middot; ${asg.points} pts</div>
    <div style="display: flex; gap: 5px; align-items: center; min-width: 0;">${symbol(subj.symbol, 12)}<span style="font-size: 11px; color: ${t.mutedFg}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${esc(codes)}</span></div>
  </div>`
}

function frozenHeader(label, width, extra = '') {
  return `<div style="width: ${width}px; flex: none; height: ${HEAD_H}px; box-sizing: border-box; border-right: 1px solid ${t.border}; border-bottom: 1px solid ${t.rule}; border-top: 3px solid transparent; padding: 8px 10px; display: flex; flex-direction: column; justify-content: flex-end; gap: 2px; background: ${t.card};"><div style="font-size: 12px; font-weight: 600;">${label}</div>${extra}</div>`
}

function gradeCell(si, { filterStandard }) {
  const base = `width: ${GRADE_W}px; height: ${ROW_H}px; flex: none; box-sizing: border-box; border-right: 1px solid ${t.rule}; border-bottom: 1px solid ${t.border}; display: flex; align-items: center; justify-content: flex-end; gap: 6px; padding: 0 10px; background: ${t.card};`
  if (filterStandard) {
    const r = standardRollup(si, filterStandard)
    const inner = r
      ? `${dot(r.level.swatch, 9)}<span style="font-size: 12px; font-weight: 600;">${shortLevel[r.level.label]}</span><span class="num" style="font-size: 12px; color: ${t.mutedFg};">${fmtPct(r.pct)}</span>`
      : `<span style="color: ${t.mutedFg};">&ndash;</span>`
    return `<div style="${base}">${inner}</div>`
  }
  const g = courseGrade(si)
  return `<div style="${base} align-items: baseline;"><span class="num" style="font-size: 13px; font-weight: 600;">${fmtPct(g.pct)}</span><span style="font-size: 12px; color: ${t.mutedFg};">${g.letter}</span></div>`
}

export function gridScreen({
  colorMode = 'subject',
  filterStandard = null,
  filterSubject = null,
  panelOpen = false,
  showToast = false,
  editing = null,
  selected = null,
} = {}) {
  const cols = assignments
    .map((asg, ai) => ({ asg, ai }))
    .filter(({ asg }) => !filterStandard || asg.standardCodes.includes(filterStandard))
    .filter(({ asg }) => !filterSubject || asg.subject === filterSubject)

  const header = `<div style="display: flex; flex: none; background: ${t.card};">${frozenHeader('Student', NAME_W, `<div style="font-size: 11px; color: ${t.mutedFg};">${students.length} students</div>`)}${frozenHeader(filterStandard ? 'Level' : 'Grade', GRADE_W, `<div style="font-size: 11px; color: ${t.mutedFg};">${filterStandard ? esc(filterStandard) : 'Quarter 1'}</div>`)}${cols.map(({ asg }) => headerCell(asg, colorMode)).join('')}</div>`

  const rows = students
    .map((stu, si) => {
      const nameCell = `<div style="width: ${NAME_W}px; height: ${ROW_H}px; flex: none; box-sizing: border-box; border-right: 1px solid ${t.border}; border-bottom: 1px solid ${t.border}; display: flex; align-items: center; padding: 0 10px; font-size: 13px; background: ${t.card}; white-space: nowrap; overflow: hidden;">${esc(stu.last)}, ${esc(stu.first)}</div>`
      const cells = cols
        .map(({ asg, ai }) =>
          scoreCell(scores[si][ai], asg, {
            colorMode,
            selected: selected && selected.si === si && selected.ai === ai,
            editing: editing && editing.si === si && editing.ai === ai,
          }),
        )
        .join('')
      return `<div style="display: flex; flex: none;">${nameCell}${gradeCell(si, { filterStandard })}${cells}</div>`
    })
    .join('')

  const summaryCells = cols
    .map(({ asg, ai }) => {
      const avg = classAverage(ai)
      const txt = avg === null ? '&ndash;' : (avg * asg.points).toFixed(1)
      return `<div class="num" style="${cellBase} border-bottom: none; background: ${t.muted}; color: ${t.mutedFg}; font-weight: 600;">${txt}</div>`
    })
    .join('')
  const summary = `<div style="display: flex; flex: none; border-top: 1px solid ${t.rule};"><div style="width: ${NAME_W}px; height: ${ROW_H}px; flex: none; box-sizing: border-box; border-right: 1px solid ${t.border}; display: flex; align-items: center; padding: 0 10px; font-weight: 600; color: ${t.mutedFg}; font-size: 12px; background: ${t.muted};">Class average</div><div style="width: ${GRADE_W}px; height: ${ROW_H}px; flex: none; box-sizing: border-box; border-right: 1px solid ${t.rule}; background: ${t.muted};"></div>${summaryCells}</div>`

  let editHint = ''
  if (editing) {
    const colIndex = cols.findIndex(({ ai }) => ai === editing.ai)
    const left = NAME_W + GRADE_W + colIndex * COL_W - 60
    const top = HEAD_H + (editing.si + 1) * ROW_H + 6
    editHint = `<div style="position: absolute; left: ${left}px; top: ${top}px; display: flex; align-items: center; gap: 12px; height: 28px; padding: 0 10px; border-radius: ${t.radius}px; background: #2b2b2b; color: #fff; font-size: 12px; white-space: nowrap; box-shadow: 0 4px 12px rgba(0,0,0,0.2); z-index: 2;"><span><b>Enter</b> next student</span><span><b>Tab</b> next assignment</span><span style="opacity: 0.5;">|</span><span><b>M</b> missing</span><span><b>X</b> excused</span><span><b>L</b> late</span></div>`
  }

  const grid = `<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; overflow: hidden; position: relative; background: ${t.card};">${header}<div style="flex: 1; overflow: hidden; display: flex; flex-direction: column;">${rows}</div>${summary}${editHint}</div>`

  const legend =
    colorMode === 'performance'
      ? `<div style="display: flex; align-items: center; gap: 12px; font-size: 12px; color: ${t.mutedFg}; margin-left: 6px;">${masteryLevels.map((l) => `<span style="display: inline-flex; align-items: center; gap: 5px;"><span style="width: 12px; height: 12px; border-radius: 2px; background: ${l.fill}; border: 1px solid ${t.border};"></span>${l.label}</span>`).join('')}</div>`
      : ''

  const colorLabel = {
    none: 'None',
    subject: 'Subject',
    standard: 'Standard',
    performance: 'Performance',
  }[colorMode]
  const filterBar = `<div style="height: ${FILTER_H}px; flex: none; display: flex; align-items: center; gap: 8px; padding: 0 16px; border-bottom: 1px solid ${t.border}; background: ${t.card};">
    ${control('Quarter', 'Q1')}
    ${control('Subject', filterSubject ? esc(subjectById[filterSubject].name) : 'All')}
    ${control('Standard', filterStandard ? esc(filterStandard) : 'All')}
    ${control('Category', 'All')}
    <span style="width: 1px; height: 20px; background: ${t.border}; margin: 0 4px;"></span>
    ${control('Color by', colorLabel)}
    ${legend}
    <div style="flex: 1;"></div>
    <div style="width: 28px; height: 28px; border-radius: ${t.radius}px; border: 1px solid ${t.rule}; background: ${t.card}; display: flex; align-items: center; justify-content: center; color: ${t.mutedFg};">${icon('search', 16)}</div>
    ${button('Add assignment', { kind: 'primary', size: 'sm' })}
  </div>`

  const panel = panelOpen ? assignmentPanel() : ''
  const body = `<div style="flex: 1; display: flex; min-height: 0;">${grid}${panel}</div>`
  const removed = assignments[4]
  const scored = scores.filter((row) => row[4].kind !== 'none').length
  const toastHtml = showToast ? toast(`Deleted "${removed.title}" and ${scored} scores.`) : ''

  return page(`${topBar('grid')}${filterBar}${body}${toastHtml}`)
}

function assignmentPanel() {
  return `<div style="width: ${PANEL_W}px; flex: none; box-sizing: border-box; border-left: 1px solid ${t.border}; background: ${t.card}; display: flex; flex-direction: column;">
    <div style="height: 48px; flex: none; display: flex; align-items: center; justify-content: space-between; padding: 0 12px 0 16px; border-bottom: 1px solid ${t.border};"><span style="font-size: 14px; font-weight: 600;">New assignment</span>${icon('close', 18, t.mutedFg)}</div>
    <div style="flex: 1; overflow: hidden; padding: 14px 16px; display: flex; flex-direction: column; gap: 14px;">
      ${field('Title', input('Fractions quiz 2'))}
      <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px;">
        ${field('Due date', select('Oct 16, 2026'))}
        ${field('Quarter', select('Q1'))}
      </div>
      <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px;">
        ${field('Category', select('Quiz'))}
        ${field('Subject', select('Math'))}
      </div>
      ${field(
        'Standards',
        `<div style="display: flex; flex-wrap: wrap; gap: 6px; align-items: center;">${tag('4.NF.A.1', { removable: true, symbol: '🍕' })}${input('Search standards', { placeholder: true, width: '150px' })}</div>`,
      )}
      ${field(
        'Scoring',
        `<div style="display: flex; flex-direction: column; gap: 8px;">${segmented(['Points', 'Percent', 'Levels', 'Complete'], 0)}${input('12', { width: '120px', suffix: 'points' })}</div>`,
      )}
      <div style="display: flex; flex-direction: column; gap: 2px; padding-top: 2px;">
        ${checkbox(true, 'Counts toward grade')}
        ${checkbox(false, 'Extra credit')}
      </div>
    </div>
    <div style="flex: none; display: flex; align-items: center; gap: 8px; padding: 12px 16px; border-top: 1px solid ${t.border};">${button('Add assignment', { kind: 'primary' })}${button('Cancel', { kind: 'secondary' })}</div>
  </div>`
}
