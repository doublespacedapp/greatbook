import {
  t,
  page,
  topBar,
  icon,
  button,
  field,
  input,
  select,
  textarea,
  checkbox,
  symbol,
  esc,
} from './chrome.mjs'
import { subjects, standards, standardGroups, assignments } from './data.mjs'

const SELECTED = '4.NBT.B.5'
const SELECTED_SYMBOL = '✖️'
const symbolChoices = ['✖️', '➕', '🔢', '📐', '🧮', '📊', '🍕', '⏱️']

function usage(code) {
  return assignments.filter((a) => a.standardCodes.includes(code)).length
}

function setupNav() {
  const items = [
    'Class',
    'Students',
    'Subjects',
    'Standards',
    'Categories',
    'Grading',
    'Back up and restore',
  ]
  return `<div style="width: 200px; flex: none; box-sizing: border-box; border-right: 1px solid ${t.border}; background: ${t.card}; padding: 8px; display: flex; flex-direction: column; gap: 1px;">${items
    .map((label) => {
      const on = label === 'Standards'
      return `<div style="display: flex; align-items: center; height: 32px; padding: 0 10px; border-radius: ${t.radius}px; font-size: 13px; font-weight: ${on ? 600 : 400}; background: ${on ? t.selectionFill : 'transparent'}; color: ${on ? t.primary : t.fg};">${label}</div>`
    })
    .join('')}</div>`
}

function symbolChoice(emoji, selected) {
  const ring = selected ? `border-color: ${t.primary}; box-shadow: 0 0 0 1px ${t.primary};` : ''
  return `<span style="width: 32px; height: 32px; border-radius: ${t.radius}px; border: 1px solid ${t.rule}; background: ${t.card}; box-sizing: border-box; display: flex; align-items: center; justify-content: center; font-size: 16px; ${ring}">${emoji}</span>`
}

export function standardsScreen() {
  const mathGroups = standardGroups.filter((g) => g.subject === 'math')
  const tree = mathGroups
    .map((g) => {
      const children = standards.filter((s) => s.parent === g.code)
      const rows = children
        .map((s) => {
          const on = s.code === SELECTED
          const n = usage(s.code)
          const sym = on ? SELECTED_SYMBOL : '➗'
          return `<div style="display: flex; align-items: center; gap: 10px; height: 32px; padding: 0 10px 0 36px; border-radius: ${t.radius}px; background: ${on ? t.selectionFill : 'transparent'}; box-shadow: ${on ? `inset 0 0 0 1px ${t.primary}` : 'none'};">${icon('drag', 16, t.border)}${symbol(sym, 13)}<span class="num" style="width: 84px; font-size: 12px; color: ${t.mutedFg};">${s.code}</span><span style="flex: 1; font-size: 13px;">${esc(s.label)}</span><span style="font-size: 12px; color: ${t.mutedFg};">${n === 0 ? 'Not used yet' : `${n} assignment${n === 1 ? '' : 's'}`}</span></div>`
        })
        .join('')
      return `<div style="display: flex; flex-direction: column; gap: 1px;"><div style="display: flex; align-items: center; gap: 10px; height: 34px; padding: 0 10px;">${icon('drag', 16, t.border)}${icon('chevron', 16, t.mutedFg)}<span class="num" style="width: 84px; font-size: 12px; font-weight: 600;">${g.code}</span><span style="flex: 1; font-size: 13px; font-weight: 600;">${esc(g.label)}</span><span style="font-size: 12px; color: ${t.mutedFg};">${children.length} standards</span></div>${rows}</div>`
    })
    .join('')

  const subjectTabs = subjects
    .map((s) => {
      const on = s.id === 'math'
      return `<div style="display: flex; align-items: center; gap: 6px; height: 34px; padding: 0 2px; margin-right: 20px; border-bottom: 2px solid ${on ? t.primary : 'transparent'}; font-size: 13px; font-weight: ${on ? 600 : 400}; color: ${on ? t.fg : t.mutedFg};">${symbol(s.symbol, 13)}<span>${s.name}</span><span style="font-size: 12px; color: ${t.mutedFg};">${standards.filter((x) => x.subject === s.id).length}</span></div>`
    })
    .join('')

  const menuItem = (label, note, on = false) =>
    `<div style="display: flex; align-items: center; justify-content: space-between; height: 32px; padding: 0 10px; border-radius: 3px; font-size: 13px; background: ${on ? t.hover : 'transparent'};"><span>${label}</span>${note ? `<span style="font-size: 12px; color: ${t.mutedFg};">${note}</span>` : ''}</div>`
  const importMenu = `<div style="position: absolute; right: 0; top: 36px; width: 300px; padding: 4px; border-radius: ${t.radius}px; background: ${t.card}; border: 1px solid ${t.rule}; box-shadow: 0 6px 20px rgba(0,0,0,0.12); display: flex; flex-direction: column; z-index: 3;">
    ${menuItem('From a file', 'CSV or CASE', true)}
    <div style="height: 1px; background: ${t.border}; margin: 4px 6px;"></div>
    <div class="label" style="padding: 4px 10px 2px;">Built-in sets</div>
    ${menuItem('Common Core: Math')}
    ${menuItem('Common Core: English language arts')}
    ${menuItem('Next Generation Science Standards')}
    <div class="label" style="padding: 6px 10px 6px;">You choose grade levels and a subject on the next step. Importing the same set again updates names without creating duplicates.</div>
  </div>`

  const header = `<div style="display: flex; align-items: center; justify-content: space-between; height: 56px; padding: 0 20px; flex: none;">
    <h1 style="margin: 0; font-size: 18px; font-weight: 600;">Standards</h1>
    <div style="display: flex; gap: 8px; position: relative;">${button('Import', { kind: 'secondary', size: 'sm' })}${button('Add standard', { kind: 'primary', size: 'sm' })}${importMenu}</div>
  </div>`

  const list = `<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; overflow: hidden;">${header}<div style="display: flex; padding: 0 20px; border-bottom: 1px solid ${t.border}; flex: none;">${subjectTabs}</div><div style="flex: 1; overflow: hidden; padding: 10px 12px 12px 20px; display: flex; flex-direction: column; gap: 8px;">${tree}</div></div>`

  const selected = standards.find((s) => s.code === SELECTED)
  const details = `<div style="width: 320px; flex: none; box-sizing: border-box; border-left: 1px solid ${t.border}; background: ${t.card}; display: flex; flex-direction: column;">
    <div style="height: 48px; flex: none; display: flex; align-items: center; justify-content: space-between; padding: 0 12px 0 16px; border-bottom: 1px solid ${t.border};"><span style="font-size: 14px; font-weight: 600;">Edit standard</span>${icon('close', 18, t.mutedFg)}</div>
    <div style="flex: 1; overflow: hidden; padding: 14px 16px; display: flex; flex-direction: column; gap: 14px;">
      <div style="display: grid; grid-template-columns: 110px 1fr; gap: 12px;">${field('Code', input(selected.code))}${field('Group', select('4.NBT'))}</div>
      ${field('Name', input(selected.label))}
      ${field('Description', textarea('Multiply a whole number of up to four digits by a one-digit whole number, and multiply two two-digit numbers, using strategies based on place value.', { height: 84 }))}
      ${field('Subject', select('Math'))}
      <div style="display: flex; flex-direction: column; gap: 4px;"><span class="label">Color</span>${checkbox(true, 'Use subject color')}</div>
      ${field(
        'Symbol',
        `<div style="display: flex; gap: 6px; align-items: center; flex-wrap: wrap;">${symbolChoices.map((e) => symbolChoice(e, e === SELECTED_SYMBOL)).join('')}${button('More', { kind: 'ghost', size: 'sm' })}</div>`,
        { hint: 'Any emoji. Shown next to the code in the grid and on report cards.' },
      )}
      <div class="label">Used in ${usage(SELECTED)} assignments. <a href="#">Show in grid</a></div>
    </div>
    <div style="flex: none; display: flex; align-items: center; justify-content: space-between; padding: 12px 16px; border-top: 1px solid ${t.border};">${button('Save', { kind: 'primary' })}${button('Delete', { kind: 'danger' })}</div>
  </div>`

  return page(
    `${topBar('setup')}<div style="flex: 1; display: flex; min-height: 0;">${setupNav()}${list}${details}</div>`,
  )
}
