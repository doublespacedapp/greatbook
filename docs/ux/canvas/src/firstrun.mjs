import { t, page, button, field, input, select, tag, radio, esc } from './chrome.mjs'
import { students, subjects } from './data.mjs'

function shell(step, heading, sub, content, footer) {
  return page(`
  <div style="height: 48px; flex: none; display: flex; align-items: center; padding: 0 16px; background: ${t.card}; border-bottom: 1px solid ${t.border};">
    <span style="font-weight: 600; font-size: 14px;">Greatbook</span>
  </div>
  <div style="flex: 1; display: flex; justify-content: center; padding-top: 48px; min-height: 0;">
    <div style="width: 680px; display: flex; flex-direction: column; gap: 20px; padding: 24px 28px; background: ${t.card}; border: 1px solid ${t.border}; border-radius: ${t.radius}px; align-self: flex-start;">
      <div style="display: flex; flex-direction: column; gap: 6px;">
        <div class="label">Step ${step} of 3</div>
        <h1 style="margin: 0; font-size: 20px; font-weight: 600;">${esc(heading)}</h1>
        <p style="margin: 0; font-size: 13px; color: ${t.mutedFg};">${esc(sub)}</p>
      </div>
      ${content}
      <div style="display: flex; align-items: center; justify-content: space-between; padding-top: 16px; border-top: 1px solid ${t.border};">${footer}</div>
    </div>
  </div>`)
}

function optionRow(title, body, selected) {
  return `<div style="display: flex; gap: 12px; padding: 12px 14px; border: 1px solid ${selected ? t.primary : t.rule}; border-radius: ${t.radius}px; background: ${selected ? t.selectionFill : t.card};">
    <div style="padding-top: 1px;">${radio(selected, '')}</div>
    <div style="display: flex; flex-direction: column; gap: 3px; margin-left: -8px;">
      <div style="font-size: 14px; font-weight: 600;">${esc(title)}</div>
      <div style="font-size: 13px; color: ${t.mutedFg};">${esc(body)}</div>
    </div>
  </div>`
}

export function firstRun1() {
  const content = `<div style="display: flex; flex-direction: column; gap: 8px;">
    ${optionRow('One class, several subjects', 'Elementary and homeroom. Math, reading, writing, and science in one grid.', true)}
    ${optionRow('Several classes, one subject', 'Middle and high school. Each class period has its own grid, and assignments can be copied between them.', false)}
  </div>`
  const footer = `<a href="#" style="font-size: 13px;">Try a sample class</a>${button('Next', { kind: 'primary' })}`
  return shell(
    1,
    'How do you teach?',
    'This sets the defaults. You can change everything later in Setup.',
    content,
    footer,
  )
}

export function firstRun2() {
  const pasted = students
    .slice(0, 8)
    .map((s, i) => (i === 1 ? `${s.last}, ${s.first}` : s.name))
    .join('\n')
  const preview = students
    .slice(0, 6)
    .map(
      (s) =>
        `<div style="display: flex; height: 28px; align-items: center; font-size: 13px; border-bottom: 1px solid ${t.border};">${esc(s.last)}, ${esc(s.first)}</div>`,
    )
    .join('')
  const content = `<div style="display: flex; flex-direction: column; gap: 16px;">
    <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px;">
      ${field('Class name', input('Room 14'))}
      ${field('Grade level', select('Grade 4'))}
    </div>
    ${field(
      'Subjects',
      `<div style="display: flex; flex-wrap: wrap; gap: 6px; align-items: center;">${subjects.map((s) => tag(s.name, { removable: true, symbol: s.symbol })).join('')}${button('Add subject', { kind: 'ghost', size: 'sm' })}</div>`,
    )}
    <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px;">
      ${field(
        'Students',
        `<div style="height: 200px; padding: 6px 8px; box-sizing: border-box; border-radius: ${t.radius}px; border: 1px solid ${t.rule}; background: ${t.card}; font-size: 13px; line-height: 23px; white-space: pre-line; overflow: hidden;">${esc(pasted)}</div>`,
        {
          hint: 'Paste a column from a spreadsheet or type one name per line. "Last, First" also works.',
        },
      )}
      <div style="display: flex; flex-direction: column; gap: 4px;">
        <div style="display: flex; justify-content: space-between;"><span class="label">Preview</span><span class="label">24 students</span></div>
        <div style="height: 200px; padding: 0 8px; box-sizing: border-box; border-radius: ${t.radius}px; border: 1px solid ${t.border}; background: ${t.bg}; overflow: hidden;">${preview}<div style="height: 28px; display: flex; align-items: center; font-size: 12px; color: ${t.mutedFg};">18 more</div></div>
      </div>
    </div>
  </div>`
  const footer = `${button('Back', { kind: 'secondary' })}${button('Next', { kind: 'primary' })}`
  return shell(
    2,
    'Set up your class',
    'Name the class, choose subjects, and add students.',
    content,
    footer,
  )
}

export function firstRun3() {
  const quarters = [
    ['Quarter 1', 'Sep 8, 2026', 'Oct 30, 2026'],
    ['Quarter 2', 'Nov 2, 2026', 'Jan 22, 2027'],
    ['Quarter 3', 'Jan 25, 2027', 'Mar 26, 2027'],
    ['Quarter 4', 'Mar 29, 2027', 'Jun 11, 2027'],
  ]
  const rows = quarters
    .map(
      ([name, a, b]) =>
        `<div style="display: grid; grid-template-columns: 140px 1fr 1fr; gap: 12px; align-items: center; height: 42px;"><span style="font-size: 13px; font-weight: 500;">${name}</span>${input(a)}${input(b)}</div>`,
    )
    .join('')
  const defaults = [
    ['Grading', 'Total points. Shown as a percent and a letter.'],
    ['Letter grades', 'A 93, A- 90, B+ 87, B 83, B- 80, C+ 77, C 73, C- 70, D 60'],
    ['Standard levels', 'Beginning, Developing, Proficient, Advanced'],
    ['Missing work', 'Counts as zero in the grade. Not counted in standard levels.'],
  ]
    .map(
      ([k, v]) =>
        `<div style="display: grid; grid-template-columns: 120px 1fr; gap: 12px; font-size: 13px; padding: 7px 0; border-top: 1px solid ${t.border};"><span style="color: ${t.mutedFg};">${k}</span><span>${v}</span></div>`,
    )
    .join('')
  const content = `<div style="display: flex; flex-direction: column; gap: 18px;">
    <div style="display: flex; flex-direction: column;">
      <div style="display: grid; grid-template-columns: 140px 1fr 1fr; gap: 12px; padding-bottom: 4px;"><span class="label">Grading period</span><span class="label">Start</span><span class="label">End</span></div>
      ${rows}
    </div>
    <div style="display: flex; flex-direction: column;">
      <div style="display: flex; align-items: baseline; justify-content: space-between; padding-bottom: 6px;"><span style="font-size: 13px; font-weight: 600;">Grading defaults</span><a href="#" style="font-size: 12px;">Change in Setup</a></div>
      ${defaults}
    </div>
  </div>`
  const footer = `${button('Back', { kind: 'secondary' })}${button('Open gradebook', { kind: 'primary' })}`
  return shell(
    3,
    'Grading periods',
    'Report cards and trends use these dates. Four quarters are filled in; adjust them to match your school calendar.',
    content,
    footer,
  )
}
