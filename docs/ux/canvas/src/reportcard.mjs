import { t, page, topBar, icon, button, select, textarea, dot, symbol, esc } from './chrome.mjs'
import { students, subjects, standards, courseGrade, standardRollup, fmtPct } from './data.mjs'

const RAIL_W = 220
const STUDENT = 0
const FINALIZED_BEFORE = 12

function sparkline(series, color) {
  const w = 72
  const h = 20
  if (series.length === 1) {
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><circle cx="${w / 2}" cy="${h - 3 - series[0].running * (h - 6)}" r="3" fill="${color}" stroke="${t.card}" stroke-width="2"/></svg>`
  }
  const pts = series.map((p, i) => [
    4 + (i / (series.length - 1)) * (w - 8),
    h - 3 - p.running * (h - 6),
  ])
  const d = pts
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(' ')
  const [lx, ly] = pts[pts.length - 1]
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="3" fill="${color}" stroke="${t.card}" stroke-width="2"/></svg>`
}

function levelText(level) {
  return `<span style="display: inline-flex; align-items: center; gap: 6px; font-size: 13px;">${dot(level.swatch, 8)}${level.label}</span>`
}

function subjectSection(subj, { finalized, assigned, comment }) {
  const g = courseGrade(STUDENT, subj.id)
  const rows = standards
    .filter((s) => s.subject === subj.id)
    .map((s) => {
      const r = standardRollup(STUDENT, s.code)
      const level = r
        ? levelText(r.level)
        : `<span style="color: ${t.mutedFg};">No scores yet</span>`
      const evidence = r ? `${r.n}` : ''
      const spark = r ? sparkline(r.series, subj.color) : ''
      return `<div style="display: grid; grid-template-columns: 84px 1fr 120px 44px 72px; gap: 10px; align-items: center; height: 30px; border-bottom: 1px solid ${t.border}; font-size: 13px;"><span class="num" style="color: ${t.mutedFg}; font-size: 12px;">${esc(s.code)}</span><span style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${esc(s.label)}</span>${level}<span class="num" style="color: ${t.mutedFg}; font-size: 12px; text-align: right;">${evidence}</span>${spark}</div>`
    })
    .join('')

  const gradeBox = finalized
    ? `<div style="height: 32px; display: flex; align-items: center; font-size: 15px; font-weight: 600;">${esc(assigned || '–')}</div>`
    : `<div style="height: 32px; width: 72px; box-sizing: border-box; padding: 0 8px; display: flex; align-items: center; border: 1px solid ${t.rule}; border-radius: ${t.radius}px; background: ${t.card}; font-size: 14px; font-weight: 600;">${esc(assigned)}</div>`
  const commentBox = finalized
    ? `<div style="font-size: 13px; line-height: 1.45; padding-top: 2px;">${esc(comment)}</div>`
    : `<div style="display: flex; flex-direction: column; gap: 4px;">${textarea(comment, { height: 56 })}<a href="#" style="font-size: 12px; align-self: flex-start;">Comments bank</a></div>`

  return `<div style="display: flex; flex-direction: column; flex: none; padding-top: 14px;">
    <div style="display: flex; align-items: baseline; justify-content: space-between; padding-bottom: 6px; border-bottom: 2px solid ${subj.color};">
      <div style="display: flex; align-items: center; gap: 8px;">${symbol(subj.symbol, 15)}<span style="font-size: 15px; font-weight: 600;">${subj.name}</span></div>
      <div style="display: flex; align-items: baseline; gap: 8px;"><span class="num" style="font-size: 15px; font-weight: 600;">${fmtPct(g.pct)}</span><span style="font-size: 13px; font-weight: 600; color: ${t.mutedFg};">${g.letter}</span><span class="num" style="font-size: 12px; color: ${t.mutedFg};">${g.earned} / ${g.possible} points</span></div>
    </div>
    <div style="display: grid; grid-template-columns: minmax(0, 1fr) 380px; gap: 24px;">
      <div style="display: flex; flex-direction: column;">${rows}</div>
      <div style="display: grid; grid-template-columns: 84px 1fr; gap: 12px; padding-top: 8px;">
        <div style="display: flex; flex-direction: column; gap: 4px;"><span class="label">Report card grade</span>${gradeBox}</div>
        <div style="display: flex; flex-direction: column; gap: 4px;"><span class="label">Comment</span>${commentBox}</div>
      </div>
    </div>
  </div>`
}

export function reportCardScreen({ finalized = false } = {}) {
  const stu = students[STUDENT]
  const finalizedCount = FINALIZED_BEFORE + (finalized ? 1 : 0)
  const rail = `<div style="width: ${RAIL_W}px; flex: none; box-sizing: border-box; border-right: 1px solid ${t.border}; background: ${t.card}; display: flex; flex-direction: column;">
    <div style="padding: 12px; display: flex; flex-direction: column; gap: 8px; border-bottom: 1px solid ${t.border};">
      ${select('Quarter 1')}
      <div style="display: flex; align-items: center; gap: 6px; height: 32px; padding: 0 8px; border-radius: ${t.radius}px; border: 1px solid ${t.rule}; color: ${t.mutedFg}; font-size: 13px;">${icon('search', 15)}<span>Find a student</span></div>
    </div>
    <div style="display: flex; justify-content: space-between; padding: 8px 12px 2px;"><span class="label">${students.length} students</span><span class="label">${finalizedCount} finalized</span></div>
    <div style="flex: 1; overflow: hidden;">${students
      .map((s, i) => {
        const on = i === STUDENT
        const done = i < FINALIZED_BEFORE || (finalized && i === STUDENT)
        return `<div style="display: flex; align-items: center; justify-content: space-between; height: 30px; padding: 0 12px; font-size: 13px; background: ${on ? t.selectionFill : 'transparent'}; box-shadow: ${on ? `inset 2px 0 0 ${t.primary}` : 'none'};"><span>${esc(s.last)}, ${esc(s.first)}</span>${done ? icon('lock', 13, t.mutedFg) : ''}</div>`
      })
      .join('')}</div>
  </div>`

  const banner = finalized
    ? `<div style="display: flex; align-items: center; gap: 8px; padding: 8px 12px; background: ${t.muted}; border-radius: ${t.radius}px; font-size: 13px; flex: none; margin-bottom: 12px;">${icon('lock', 16, t.mutedFg)}<span>Finalized Oct 31, 2026. Grades and comments will not change as new scores are entered.</span></div>`
    : ''

  const arrows = `<div style="display: flex;"><span style="width: 28px; height: 28px; border: 1px solid ${t.rule}; border-radius: ${t.radius}px 0 0 ${t.radius}px; display: flex; align-items: center; justify-content: center; background: ${t.card};">${icon('chevronLeft', 16)}</span><span style="width: 28px; height: 28px; border: 1px solid ${t.rule}; border-left: none; border-radius: 0 ${t.radius}px ${t.radius}px 0; display: flex; align-items: center; justify-content: center; background: ${t.card};">${icon('chevronRight', 16)}</span></div>`

  const toolbar = `<div style="display: flex; align-items: center; gap: 12px; height: 44px; padding: 0 20px; flex: none; background: ${t.card}; border-bottom: 1px solid ${t.border};">
    ${arrows}
    <span class="label">${STUDENT + 1} of ${students.length}</span>
    <div style="flex: 1;"></div>
    ${button('Print', { kind: 'secondary', size: 'sm' })}
    ${finalized ? button('Reopen', { kind: 'secondary', size: 'sm' }) : button('Finalize', { kind: 'primary', size: 'sm' })}
  </div>`

  const sheetHeader = `<div style="display: flex; align-items: flex-end; justify-content: space-between; padding-bottom: 10px; border-bottom: 1px solid ${t.rule};">
    <h1 style="margin: 0; font-size: 22px; font-weight: 600;">${esc(stu.name)}</h1>
    <div style="display: flex; gap: 16px; font-size: 13px; color: ${t.mutedFg};"><span>Room 14 &middot; Grade 4</span><span>Quarter 1 &middot; Sep 8 to Oct 30, 2026</span><span>${finalized ? 'Finalized' : 'Draft'}</span></div>
  </div>`

  const sections = subjects
    .map((subj) =>
      subjectSection(subj, {
        finalized,
        assigned: subj.id === 'math' ? 'A-' : subj.id === 'reading' ? 'B+' : '',
        comment:
          subj.id === 'math'
            ? 'Avery multiplies multi-digit numbers accurately and is starting to explain her reasoning on word problems. Next step: checking whether an answer is reasonable.'
            : subj.id === 'reading'
              ? 'Makes strong inferences in fiction. Summaries of informational text are improving with the main idea organizer.'
              : '',
      }),
    )
    .join('')

  const sheet = `<div style="flex: 1; min-height: 0; margin: 16px 20px 0; padding: 20px 24px 0; background: ${t.card}; border: 1px solid ${t.border}; border-bottom: none; border-radius: ${t.radius}px ${t.radius}px 0 0; overflow: hidden; display: flex; flex-direction: column;">${banner}${sheetHeader}${sections}</div>`

  const main = `<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; overflow: hidden;">${toolbar}${sheet}</div>`

  return page(
    `${topBar('report')}<div style="flex: 1; display: flex; min-height: 0;">${rail}${main}</div>`,
  )
}
