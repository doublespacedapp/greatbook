// The Calendar tab: a repeating week, the students who are out of class, and the
// stretches when all of them are in class.
//
// The all-in-class track is computed here rather than drawn by hand, by the same rule
// the app will use: take the stretches the whole class is here for, subtract every
// stretch anybody is away for, keep what is left. A hand-drawn track would agree with
// nothing and would be the one part of the picture worth arguing about.
import { t, button, control, esc, icon, page, segmented, symbol, topBar } from './chrome.mjs'
import { subjectById } from './data.mjs'

// ---------------------------------------------------------------------------- times

const mins = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

const clock = (m) => {
  const h24 = Math.floor(m / 60)
  const mm = String(m % 60).padStart(2, '0')
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12
  return `${h12}:${mm}`
}

const clockFull = (m) => `${clock(m)} ${Math.floor(m / 60) < 12 ? 'AM' : 'PM'}`

const span = (m) =>
  m >= 60 ? `${Math.floor(m / 60)}h ${m % 60 ? `${m % 60}m` : ''}`.trim() : `${m} min`

// The visible day, and how tall a minute is.
const DAY_START = mins('8:30')
const DAY_END = mins('15:00')
const PX = 1.55
const top = (m) => (m - DAY_START) * PX
const height = (a, b) => (b - a) * PX

// ---------------------------------------------------------------------------- the week

// place: 'here' means these people are in the room. A whole-class block that is away is
// the class walking to Art; a some-students block that is here is a group on the rug.
const b = (start, end, topic, extra = {}) => ({
  start: mins(start),
  end: mins(end),
  topic,
  audience: extra.who ? { kind: 'theseStudents', names: extra.who } : { kind: 'wholeClass' },
  place: extra.place ?? 'here',
  note: extra.note,
})

const subject = (id) => ({ kind: 'subject', id })
const named = (label) => ({ kind: 'named', label })
const service = (name, color) => ({ kind: 'service', name, color })

const SPEECH = service('Speech', '#7b5ea8')
const RESOURCE = service('Resource room', '#b0762a')
const OT = service('OT', '#2f8f8a')
const EARLY = service('Early dismissal', '#8a8a8a')

// The afternoon is the only part of this week that differs by day, which is the ordinary
// elementary shape: specials land on two afternoons and the subject they displace moves.
const afternoon = {
  Mon: [b('12:45', '13:30', subject('science')), b('13:30', '14:20', subject('reading'))],
  Tue: [
    b('12:45', '13:30', named('Art'), { place: 'away', note: 'Rm 4' }),
    b('13:30', '14:20', subject('science')),
  ],
  Wed: [b('12:45', '13:30', subject('science')), b('13:30', '14:20', subject('reading'))],
  Thu: [
    b('12:45', '13:30', named('Music'), { place: 'away', note: 'Rm 9' }),
    b('13:30', '14:20', subject('science')),
  ],
  Fri: [b('12:45', '13:30', subject('science')), b('13:30', '14:20', subject('reading'))],
}

const groups = {
  Mon: [
    b('10:20', '11:05', named('Reading group'), {
      who: ['Maya', 'Theo', 'Sam'],
      note: 'with Mrs. Diaz',
    }),
  ],
  Fri: [
    b('10:20', '11:05', named('Reading group'), {
      who: ['Maya', 'Theo', 'Sam'],
      note: 'with Mrs. Diaz',
    }),
  ],
}

const out = {
  Mon: [b('9:05', '9:50', RESOURCE, { who: ['Elias'], place: 'away' })],
  Tue: [
    b('9:05', '9:50', RESOURCE, { who: ['Elias'], place: 'away' }),
    b('10:20', '10:50', SPEECH, { who: ['Maya', 'Theo'], place: 'away' }),
  ],
  Wed: [
    b('9:05', '9:50', RESOURCE, { who: ['Elias'], place: 'away' }),
    b('12:05', '12:35', OT, { who: ['Sofia'], place: 'away' }),
  ],
  Thu: [
    b('9:05', '9:50', RESOURCE, { who: ['Elias'], place: 'away' }),
    b('10:20', '10:50', SPEECH, { who: ['Maya', 'Theo'], place: 'away' }),
  ],
  Fri: [
    b('9:05', '9:50', RESOURCE, { who: ['Elias'], place: 'away' }),
    b('14:00', '14:45', EARLY, { who: ['Priya'], place: 'away' }),
  ],
}

const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']
const dayName = { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday' }

function classBlocks(day) {
  return [
    b('8:40', '9:00', named('Homeroom')),
    b('9:00', '10:05', subject('math')),
    b('10:05', '10:20', named('Recess'), { place: 'away' }),
    b('10:20', '11:25', subject('reading')),
    b('11:25', '12:05', named('Lunch'), { place: 'away' }),
    b('12:05', '12:45', subject('writing')),
    ...afternoon[day],
    b('14:20', '14:45', named('Pack up')),
  ]
}

// ------------------------------------------------------ when all are in class

function merge(spans) {
  const sorted = [...spans].sort((x, y) => x.start - y.start)
  const kept = []
  for (const s of sorted) {
    const last = kept[kept.length - 1]
    if (last && s.start <= last.end) last.end = Math.max(last.end, s.end)
    else kept.push({ start: s.start, end: s.end })
  }
  return kept
}

function subtract(base, holes) {
  let left = base
  for (const hole of holes) {
    const next = []
    for (const s of left) {
      if (hole.end <= s.start || hole.start >= s.end) {
        next.push(s)
        continue
      }
      if (hole.start > s.start) next.push({ start: s.start, end: hole.start })
      if (hole.end < s.end) next.push({ start: hole.end, end: s.end })
    }
    left = next
  }
  return left
}

// The whole rule, in four lines. A block for some students that is *here* -- the reading
// group, a therapist who comes in rather than taking the student out -- is deliberately not
// a hole: all are still in the room.
function allInClass(day) {
  const blocks = classBlocks(day)
  const base = merge(blocks.filter((x) => x.audience.kind === 'wholeClass' && x.place === 'here'))
  const holes = merge([...blocks, ...(out[day] ?? [])].filter((x) => x.place === 'away'))
  return subtract(base, holes)
}

// ---------------------------------------------------------------------------- drawing

function blockFill(topic) {
  if (topic.kind === 'subject')
    return { line: subjectById[topic.id].color, fill: subjectById[topic.id].tint }
  if (topic.kind === 'service') return { line: topic.color, fill: 'rgba(0,0,0,0.035)' }
  return { line: '#c2c2c2', fill: 'rgba(0,0,0,0.03)' }
}

function blockLabel(topic) {
  if (topic.kind === 'subject')
    return `${symbol(subjectById[topic.id].symbol, 12)} ${esc(subjectById[topic.id].name)}`
  if (topic.kind === 'service') return esc(topic.name)
  return esc(topic.label)
}

// A group of students working in the room happens *inside* a block rather than instead of
// one, so the two share the width the way two overlapping appointments do in any calendar:
// the class block gives up its right half and the group takes it, on a dashed edge. What
// it must not look like is a third column of the day, because the rest of the class has
// not gone anywhere.
function classBlock(x, { half = false } = {}) {
  const { line, fill } = blockFill(x.topic)
  const h = height(x.start, x.end)
  const away = x.place === 'away'
  const group = x.audience.kind === 'theseStudents'
  const side = group ? 'left: 50%; right: 0;' : half ? 'left: 0; right: 50%;' : 'left: 0; right: 0;'
  return `<div style="position: absolute; ${side} top: ${top(x.start)}px; height: ${h - 2}px; box-sizing: border-box; border-radius: 3px; border: 1px solid ${t.border}; ${group ? `border-left: 1px dashed ${t.rule};` : `border-left: 3px solid ${line};`} background: ${group ? t.card : away ? 'repeating-linear-gradient(135deg, rgba(0,0,0,0.03) 0 5px, rgba(0,0,0,0.055) 5px 10px)' : fill}; padding: 2px 4px; overflow: hidden;">
  <div style="font-size: ${group ? 10 : 12}px; font-weight: ${group ? 600 : 500}; line-height: 1.2; ${group ? '' : 'white-space: nowrap;'} overflow: hidden; text-overflow: ellipsis; color: ${away ? t.mutedFg : t.fg};">${blockLabel(x.topic)}</div>
  ${!group && h >= 34 ? `<div style="font-size: 10px; color: ${t.mutedFg}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${clock(x.start)}&ndash;${clock(x.end)}${x.note ? ` &middot; ${esc(x.note)}` : ''}</div>` : ''}
  ${group && h >= 34 ? `<div style="font-size: 10px; color: ${t.mutedFg}; line-height: 1.25; overflow: hidden;">${esc(x.audience.names.join(', '))}</div>` : ''}
</div>`
}

// Which whole-class blocks have to give up half their width, worked out once per day
// rather than guessed at each block.
function halved(blocks) {
  const gs = blocks.filter((x) => x.audience.kind === 'theseStudents')
  return (x) =>
    x.audience.kind === 'wholeClass' && gs.some((g) => g.start < x.end && g.end > x.start)
}

function outBlock(x, width) {
  const h = height(x.start, x.end)
  return `<div style="position: absolute; left: 0; right: 0; top: ${top(x.start)}px; height: ${h - 2}px; box-sizing: border-box; border-radius: 3px; border: 1px solid ${t.border}; border-left: 3px solid ${x.topic.color}; background: ${t.card}; padding: 2px 4px; overflow: hidden;">
  <div style="font-size: 10px; font-weight: 600; line-height: 1.15; overflow: hidden;">${esc(x.topic.name)}</div>
  ${h >= 34 ? `<div style="font-size: 10px; color: ${t.mutedFg}; line-height: 1.2; overflow: hidden;">${esc(x.audience.names.join(', '))}</div>` : ''}
  ${h >= 58 ? `<div style="font-size: 10px; color: ${t.mutedFg}; white-space: nowrap;">${clock(x.start)}&ndash;${clock(x.end)}</div>` : ''}
</div>`
}

// The track. Narrow, so the minutes are set on their side inside it rather than beside
// it: a number outside the bar would cost a column of width on every day of the week.
function hereTrack(day) {
  return allInClass(day)
    .map((s) => {
      const h = height(s.start, s.end)
      return `<div style="position: absolute; left: 0; right: 0; top: ${top(s.start)}px; height: ${h - 2}px; box-sizing: border-box; background: rgba(11,87,208,0.13); border-left: 2px solid ${t.primary}; border-radius: 2px; overflow: hidden; display: flex; align-items: center; justify-content: center;">${h >= 40 ? `<span style="writing-mode: vertical-rl; font-size: 9px; color: ${t.primary}; font-variant-numeric: tabular-nums; letter-spacing: 0.2px;">${s.end - s.start} min</span>` : ''}</div>`
    })
    .join('')
}

// The whole hours inside the visible day. The day starts at half past, so the lines and
// the labels sit on the hours rather than on the top edge -- a rule at 8:30 labeled
// 8:30 AM is a rule nobody was looking for.
const hours = (() => {
  const list = []
  for (let m = Math.ceil(DAY_START / 60) * 60; m <= DAY_END; m += 60) list.push(m)
  return list
})()

function timeAxis() {
  const rows = hours.map(
    (m) =>
      `<div style="position: absolute; top: ${top(m) - 6}px; right: 6px; font-size: 10px; color: ${t.mutedFg}; font-variant-numeric: tabular-nums;">${clockFull(m)}</div>`,
  )
  return `<div style="position: relative; width: 52px; flex: none; height: ${height(DAY_START, DAY_END)}px;">${rows.join('')}</div>`
}

function hourLines() {
  return hours
    .map(
      (m) =>
        `<div style="position: absolute; left: 0; right: 0; top: ${top(m)}px; border-top: 1px solid ${t.border};"></div>`,
    )
    .join('')
}

// A step through the weeks or the days. Not chrome's button(), which escapes its label
// and would print the arrow's markup instead of drawing it.
function navArrow(which) {
  return `<div style="display: inline-flex; align-items: center; justify-content: center; width: 26px; height: 26px; border-radius: ${t.radius}px; border: 1px solid ${t.rule}; background: ${t.card};">${icon(which === 'back' ? 'chevronLeft' : 'chevronRight', 16, t.mutedFg)}</div>`
}

// What each subject gets in a week, added up from the blocks rather than written down, so
// the figure on the screen is the one the rule produces.
function weeklyMinutes() {
  const total = new Map()
  for (const day of days) {
    for (const x of classBlocks(day)) {
      if (x.topic.kind !== 'subject' || x.place !== 'here') continue
      total.set(x.topic.id, (total.get(x.topic.id) ?? 0) + (x.end - x.start))
    }
  }
  return [...total.entries()]
    .sort((a, c) => c[1] - a[1])
    .map(([id, m]) => `${subjectById[id].name} ${span(m)}`)
    .join(' &middot; ')
}

function dayColumn(day, { outWidth = 78, drawing } = {}) {
  const blocks = [...classBlocks(day), ...(groups[day] ?? [])]
  const isHalf = halved(blocks)
  return `<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; border-left: 1px solid ${t.border};">
  <div style="height: 26px; flex: none; display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 600; border-bottom: 1px solid ${t.border}; background: ${t.muted};">${esc(dayName[day])}</div>
  <div style="flex: 1; display: flex; gap: 2px; padding: 0 2px; background: ${t.card};">
    <div style="position: relative; width: 16px; flex: none; height: ${height(DAY_START, DAY_END)}px;">${hereTrack(day)}</div>
    <div style="position: relative; flex: 1; min-width: 0; height: ${height(DAY_START, DAY_END)}px;">
      ${hourLines()}
      ${blocks.map((x) => classBlock(x, { half: isHalf(x) })).join('')}
      ${drawing ? drawGhost(drawing) : ''}
    </div>
    <div style="position: relative; width: ${outWidth}px; flex: none; height: ${height(DAY_START, DAY_END)}px; background: rgba(0,0,0,0.04); border-left: 1px dashed ${t.rule};">
      ${(out[day] ?? []).map((x) => outBlock(x)).join('')}
    </div>
  </div>
</div>`
}

// What a drag looks like while it is happening: the span being drawn, with how long it is
// so far. The readout is the whole reason a drag is precise enough to trust.
function drawGhost({ start, end, readout = false }) {
  const h = height(mins(start), mins(end))
  // One readout, on the column the pointer is in. Five would be five cursors.
  const badge = readout
    ? `<span style="position: absolute; right: 0; bottom: calc(100% + 3px); white-space: nowrap; font-size: 11px; font-weight: 600; color: ${t.primary}; background: ${t.card}; padding: 2px 6px; border-radius: 3px; border: 1px solid ${t.primary};">${clock(mins(start))}&ndash;${clock(mins(end))} &middot; ${span(mins(end) - mins(start))} &middot; 5 days</span>`
    : ''
  return `<div style="position: absolute; left: 0; right: 0; top: ${top(mins(start))}px; height: ${h}px; box-sizing: border-box; border: 2px solid ${t.primary}; border-radius: 3px; background: rgba(11,87,208,0.12);">${badge}</div>`
}

function toolbar(active, when, { student = 'All', extra = '' } = {}) {
  return `<div style="height: 44px; flex: none; display: flex; align-items: center; gap: 10px; padding: 0 12px; background: ${t.card}; border-bottom: 1px solid ${t.border};">
  <div style="display: inline-flex; align-items: center; gap: 6px;">
    ${navArrow('back')}
    <span style="font-size: 13px; font-weight: 600; min-width: 150px; text-align: center;">${when}</span>
    ${navArrow('forward')}
  </div>
  ${segmented(['Day', 'Week', 'Month'], active)}
  ${control('Student', student)}
  <div style="flex: 1;"></div>
  ${extra}
  ${button('+ Add block', { kind: 'primary', size: 'sm' })}
</div>`
}

function legend() {
  return `<div style="height: 24px; flex: none; display: flex; align-items: center; gap: 16px; padding: 0 12px; font-size: 11px; color: ${t.mutedFg}; border-top: 1px solid ${t.border}; background: ${t.card};">
  <span style="display: inline-flex; align-items: center; gap: 5px;"><span style="width: 10px; height: 10px; background: rgba(11,87,208,0.13); border-left: 2px solid ${t.primary};"></span>All in class</span>
  <span style="display: inline-flex; align-items: center; gap: 5px;"><span style="width: 10px; height: 10px; border: 1px solid ${t.border}; background: repeating-linear-gradient(135deg, rgba(0,0,0,0.03) 0 4px, rgba(0,0,0,0.055) 4px 8px);"></span>Class is away</span>
  <span style="display: inline-flex; align-items: center; gap: 5px;"><span style="width: 10px; height: 10px; border: 1px solid ${t.border}; border-left: 3px solid ${SPEECH.color}; background: ${t.card};"></span>Out of class</span>
  <div style="flex: 1;"></div>
  <span>Each week: ${weeklyMinutes()}</span>
</div>`
}

export function calendarWeekScreen() {
  return page(`
${topBar('calendar')}
${toolbar(1, 'Sep 14 &ndash; 18, 2026')}
<div style="flex: 1; min-height: 0; display: flex; background: ${t.card};">
  <div style="flex: 1; display: flex; flex-direction: column; min-width: 0;">
    <div style="flex: 1; display: flex; padding: 8px 12px 0; min-height: 0;">
      <div style="display: flex; flex-direction: column;">
        <div style="height: 26px; flex: none;"></div>
        ${timeAxis()}
      </div>
      ${days.map((d) => dayColumn(d, { outWidth: 72 })).join('')}
    </div>
    ${legend()}
  </div>
</div>
`)
}

// ---------------------------------------------------------------------------- the panel

function panelRow(label, body) {
  return `<div style="display: flex; flex-direction: column; gap: 4px; margin-bottom: 12px;"><div class="label">${esc(label)}</div>${body}</div>`
}

function dayChecks(on) {
  return `<div style="display: flex; gap: 4px;">${days
    .map(
      (d) =>
        `<div style="width: 34px; height: 28px; display: flex; align-items: center; justify-content: center; font-size: 11px; box-sizing: border-box; border: 1px solid ${on.includes(d) ? t.primary : t.rule}; background: ${on.includes(d) ? 'rgba(11,87,208,0.08)' : t.card}; color: ${on.includes(d) ? t.primary : t.fg}; font-weight: ${on.includes(d) ? 600 : 400}; border-radius: ${t.radius}px;">${d}</div>`,
    )
    .join('')}</div>`
}

function timeBoxes(start, end) {
  const box = (v) =>
    `<div style="display: inline-flex; align-items: center; height: 30px; padding: 0 8px; border: 1px solid ${t.rule}; border-radius: ${t.radius}px; background: ${t.card}; font-size: 13px; font-variant-numeric: tabular-nums;">${v}</div>`
  const ampm = (v) =>
    `<div style="display: inline-flex; border: 1px solid ${t.rule}; border-radius: ${t.radius}px; overflow: hidden; height: 30px;">${[
      'AM',
      'PM',
    ]
      .map(
        (x) =>
          `<div style="padding: 0 7px; display: flex; align-items: center; font-size: 11px; background: ${x === v ? t.fg : t.card}; color: ${x === v ? t.card : t.mutedFg};">${x}</div>`,
      )
      .join('')}</div>`
  return `<div style="display: flex; align-items: center; gap: 6px;">${box(start.t)}${ampm(start.m)}<span style="color: ${t.mutedFg};">to</span>${box(end.t)}${ampm(end.m)}</div>`
}

export function calendarBlockPanelScreen() {
  return page(`
${topBar('calendar')}
${toolbar(1, 'Sep 14 &ndash; 18, 2026')}
<div style="flex: 1; min-height: 0; display: flex; background: ${t.card};">
  <div style="flex: 1; display: flex; flex-direction: column; min-width: 0;">
    <div style="flex: 1; display: flex; padding: 8px 12px 0; min-height: 0;">
      <div style="display: flex; flex-direction: column;">
        <div style="height: 26px; flex: none;"></div>
        ${timeAxis()}
      </div>
      ${days
        .map((d) =>
          dayColumn(d, {
            outWidth: 56,
            drawing: { start: '14:45', end: '15:00', readout: d === 'Fri' },
          }),
        )
        .join('')}
    </div>
    ${legend()}
  </div>
  <div style="width: 300px; flex: none; border-left: 1px solid ${t.border}; background: ${t.card}; display: flex; flex-direction: column;">
    <div style="height: 44px; flex: none; display: flex; align-items: center; justify-content: space-between; padding: 0 8px 0 14px; border-bottom: 1px solid ${t.border};">
      <span style="font-weight: 600; font-size: 13px;">New block</span>
      ${icon('close', 16, t.mutedFg)}
    </div>
    <div style="flex: 1; padding: 14px; overflow: hidden;">
      ${panelRow('Days', dayChecks(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']))}
      ${panelRow('Time', timeBoxes({ t: '2:45', m: 'PM' }, { t: '3:00', m: 'PM' }))}
      ${panelRow(
        'This is',
        `<div style="display: flex; flex-direction: column; gap: 5px;">
        ${['A subject', 'A service', 'Something else'].map((x, i) => `<div style="display: flex; align-items: center; gap: 8px; font-size: 13px;"><span style="width: 15px; height: 15px; border-radius: 50%; box-sizing: border-box; border: ${i === 2 ? `5px solid ${t.primary}` : `1px solid ${t.rule}`}; background: #fff; flex: none;"></span>${esc(x)}</div>`).join('')}
      </div>`,
      )}
      ${panelRow(
        'Name',
        `<div style="display: flex; align-items: center; height: 32px; padding: 0 8px; border: 1px solid ${t.primary}; border-radius: ${t.radius}px; background: ${t.card}; font-size: 13px;">Read aloud<span style="width: 1px; height: 15px; background: ${t.fg}; margin-left: 1px;"></span></div>`,
      )}
      ${panelRow(
        'Who',
        `<div style="display: flex; flex-direction: column; gap: 5px;">
        ${['The whole class', 'Some students'].map((x, i) => `<div style="display: flex; align-items: center; gap: 8px; font-size: 13px;"><span style="width: 15px; height: 15px; border-radius: 50%; box-sizing: border-box; border: ${i === 0 ? `5px solid ${t.primary}` : `1px solid ${t.rule}`}; background: #fff; flex: none;"></span>${esc(x)}</div>`).join('')}
      </div>`,
      )}
      ${panelRow(
        'Where',
        `<div style="display: inline-flex; border: 1px solid ${t.rule}; border-radius: ${t.radius}px; overflow: hidden;">${[
          'In the room',
          'Away',
        ]
          .map(
            (x, i) =>
              `<div style="height: 28px; padding: 0 10px; display: flex; align-items: center; font-size: 12px; background: ${i === 0 ? t.fg : t.card}; color: ${i === 0 ? t.card : t.fg}; border-right: ${i === 0 ? `1px solid ${t.rule}` : 'none'};">${esc(x)}</div>`,
          )
          .join('')}</div>`,
      )}
      ${panelRow(
        'Note',
        `<div style="display: flex; align-items: center; height: 32px; padding: 0 8px; border: 1px solid ${t.rule}; border-radius: ${t.radius}px; background: ${t.card}; font-size: 13px; color: ${t.mutedFg};"></div>`,
      )}
    </div>
    <div style="flex: none; padding: 12px 14px; border-top: 1px solid ${t.border}; display: flex; gap: 8px;">
      ${button('Add block', { kind: 'primary' })}
      ${button('Cancel', { kind: 'secondary' })}
    </div>
  </div>
</div>
`)
}

// ---------------------------------------------------------------------------- one day

export function calendarDayScreen() {
  const day = 'Tue'
  const blocks = [...classBlocks(day), ...(groups[day] ?? [])]
  const isHalf = halved(blocks)
  const now = mins('10:35')
  const current = blocks.find((x) => x.start <= now && x.end > now)
  const next = blocks.find((x) => x.start > now)
  const outNow = (out[day] ?? []).filter((x) => x.start <= now && x.end > now)
  const here = allInClass(day)

  return page(`
${topBar('calendar')}
${toolbar(0, 'Tuesday, September 15', {
  extra: `${button('No school', { kind: 'secondary', size: 'sm' })}${button('Print for a substitute', { kind: 'secondary', size: 'sm' })}`,
})}
<div style="height: 34px; flex: none; display: flex; align-items: center; gap: 18px; padding: 0 12px; background: ${t.hover}; border-bottom: 1px solid ${t.border}; font-size: 12px;">
  <span><span style="color: ${t.mutedFg};">Now</span> <strong>${blockLabel(current.topic)}</strong>, until ${clock(current.end)}</span>
  <span><span style="color: ${t.mutedFg};">Next</span> ${blockLabel(next.topic)} at ${clock(next.start)}</span>
  <span><span style="color: ${t.mutedFg};">Out of class</span> ${outNow
    .map(
      (x) =>
        `${esc(x.audience.names.join(' and '))} (${esc(x.topic.name)}, back at ${clock(x.end)})`,
    )
    .join('; ')}</span>
</div>
<div style="flex: 1; min-height: 0; display: flex; background: ${t.card};">
  <div style="flex: 1; display: flex; padding: 26px 12px 0; min-height: 0; position: relative;">
    <div style="position: absolute; top: 6px; right: 12px; width: 176px; font-size: 11px; font-weight: 600; color: ${t.mutedFg}; padding-left: 6px;">Out of class</div>
    <div style="position: absolute; top: 6px; left: 96px; font-size: 11px; font-weight: 600; color: ${t.mutedFg};">Room 14</div>
    <div style="position: relative; width: 62px; flex: none; height: ${height(DAY_START, DAY_END)}px;">
      ${(() => {
        const rows = []
        for (let m = DAY_START; m <= DAY_END; m += 30) {
          rows.push(
            `<div style="position: absolute; top: ${top(m) - 6}px; right: 8px; font-size: ${m % 60 === 0 ? 11 : 10}px; color: ${m % 60 === 0 ? t.fg : t.mutedFg}; font-variant-numeric: tabular-nums;">${m % 60 === 0 ? clockFull(m) : clock(m)}</div>`,
          )
        }
        return rows.join('')
      })()}
    </div>
    <div style="position: relative; width: 22px; flex: none; height: ${height(DAY_START, DAY_END)}px;">${hereTrack(day)}</div>
    <div style="position: relative; flex: 1; min-width: 0; margin: 0 6px; height: ${height(DAY_START, DAY_END)}px;">
      ${hourLines()}
      ${blocks.map((x) => classBlock(x, { half: isHalf(x) })).join('')}
      <div style="position: absolute; left: -2px; right: 0; top: ${top(now)}px; border-top: 2px solid ${t.critical};"><span style="position: absolute; left: -6px; top: -4px; width: 7px; height: 7px; border-radius: 50%; background: ${t.critical};"></span></div>
    </div>
    <div style="position: relative; width: 176px; flex: none; height: ${height(DAY_START, DAY_END)}px; background: rgba(0,0,0,0.04); border-left: 1px dashed ${t.rule};">
      ${(out[day] ?? []).map((x) => outBlock(x)).join('')}
    </div>
  </div>
  <div style="width: 236px; flex: none; border-left: 1px solid ${t.border}; padding: 12px 14px; background: ${t.card};">
    <div style="font-size: 13px; font-weight: 600; margin-bottom: 2px;">All in class</div>
    <div class="label" style="margin-bottom: 8px;">When no student is out of class</div>
    ${here
      .map(
        (s) =>
          `<div style="display: flex; justify-content: space-between; font-size: 12px; padding: 3px 0; border-bottom: 1px solid ${t.border}; font-variant-numeric: tabular-nums;"><span>${clock(s.start)}&ndash;${clock(s.end)}</span><span style="color: ${t.mutedFg};">${s.end - s.start} min</span></div>`,
      )
      .join('')}
    <div style="font-size: 13px; font-weight: 600; margin: 18px 0 2px;">Out of class today</div>
    <div class="label" style="margin-bottom: 8px;">Minutes missed this week</div>
    ${[
      ['Elias', 'Resource room', 'Math', '225 min'],
      ['Maya', 'Speech', 'Reading', '60 min'],
      ['Theo', 'Speech', 'Reading', '60 min'],
    ]
      .map(
        ([who, svc, subj, m]) =>
          `<div style="font-size: 12px; padding: 4px 0; border-bottom: 1px solid ${t.border};"><div style="display: flex; justify-content: space-between;"><span style="font-weight: 500;">${esc(who)}</span><span style="color: ${t.mutedFg}; font-variant-numeric: tabular-nums;">${esc(m)}</span></div><div style="color: ${t.mutedFg};">${esc(svc)} &middot; misses ${esc(subj)}</div></div>`,
      )
      .join('')}
  </div>
</div>
`)
}

// ---------------------------------------------------------------------------- the month

// September 2026, with the calendar the rest of the sample class already implies: the
// quarter starts on the 8th, so the days before it are outside the school year and the
// Monday before it is Labor Day.
const monthNotes = {
  '2026-09-07': { shape: 'closed', note: 'Labor Day' },
  '2026-09-08': { note: 'Quarter 1 begins' },
  '2026-09-18': { shape: 'changed', note: 'Assembly' },
  '2026-09-23': { note: 'Picture day' },
  '2026-09-25': { shape: 'changed', note: 'Early release' },
  '2026-10-01': { note: '' },
}

function monthCell(date, { inMonth }) {
  const iso = date.toISOString().slice(0, 10)
  const dow = date.getUTCDay()
  const weekend = dow === 0 || dow === 6
  const day = date.getUTCDate()
  const entry = monthNotes[iso] ?? {}
  const beforeTerm = iso < '2026-09-08'
  const closed = entry.shape === 'closed' || weekend || beforeTerm
  const changed = entry.shape === 'changed'
  const key = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dow]
  // The run of days a drag across the calendar has picked up.
  const chosen = inMonth && day >= 21 && day <= 25

  // The shape of the day: one strip across the cell, each block as wide a share of it as
  // the block is of the day, in its own color, with gray where the class is away. No
  // labels and no second dimension -- at this size the only thing worth reading is the
  // silhouette, and a stack of bars per day turns a month into a barcode.
  const strip =
    closed || !inMonth
      ? ''
      : `<div style="display: flex; height: 7px; margin-top: auto; border-radius: 2px; overflow: hidden; background: ${t.muted};">${classBlocks(
          key,
        )
          .map((x) => {
            const { line } = blockFill(x.topic)
            return `<div style="flex: ${x.end - x.start}; background: ${x.place === 'away' ? 'rgba(0,0,0,0.13)' : line}; opacity: ${x.place === 'away' ? 1 : 0.7};"></div>`
          })
          .join('')}</div>`

  const outCount =
    closed || !inMonth ? 0 : (out[key] ?? []).reduce((n, x) => n + x.audience.names.length, 0)

  return `<div style="flex: 1; min-width: 0; border-right: 1px solid ${t.border}; border-bottom: 1px solid ${t.border}; ${chosen ? `box-shadow: inset 0 0 0 2px ${t.primary};` : ''} padding: 4px 5px; box-sizing: border-box; background: ${chosen ? 'rgba(11,87,208,0.07)' : !inMonth ? '#fafafa' : closed ? t.muted : t.card}; display: flex; flex-direction: column; overflow: hidden;">
  <div style="display: flex; align-items: baseline; justify-content: space-between;">
    <span style="font-size: 11px; font-variant-numeric: tabular-nums; font-weight: ${inMonth ? 600 : 400}; color: ${inMonth ? (closed ? t.mutedFg : t.fg) : '#bbb'};">${day}</span>
    ${changed ? `<span style="font-size: 9px; color: ${t.primary}; border: 1px solid ${t.primary}; border-radius: 2px; padding: 0 3px;">Changed</span>` : ''}
    ${outCount ? `<span style="font-size: 9px; color: ${t.mutedFg};">${outCount} out</span>` : ''}
  </div>
  ${entry.note ? `<div style="font-size: 10px; color: ${closed ? t.mutedFg : t.fg}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 1px;">${esc(entry.note)}</div>` : ''}
  ${entry.shape === 'closed' ? `<div style="font-size: 10px; color: ${t.mutedFg};">No school</div>` : ''}
  ${strip}
</div>`
}

export function calendarMonthScreen() {
  // The grid starts on the Sunday on or before the first of the month.
  const first = new Date(Date.UTC(2026, 8, 1))
  const start = new Date(first)
  start.setUTCDate(1 - first.getUTCDay())

  const weeks = []
  const cursor = new Date(start)
  for (let w = 0; w < 5; w += 1) {
    const cells = []
    for (let d = 0; d < 7; d += 1) {
      cells.push(monthCell(new Date(cursor), { inMonth: cursor.getUTCMonth() === 8 }))
      cursor.setUTCDate(cursor.getUTCDate() + 1)
    }
    weeks.push(`<div style="flex: 1; display: flex; min-height: 0;">${cells.join('')}</div>`)
  }

  const heads = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
    .map(
      (h) =>
        `<div style="flex: 1; min-width: 0; text-align: center; font-size: 11px; font-weight: 600; padding: 5px 0; border-right: 1px solid ${t.border}; border-bottom: 1px solid ${t.border}; background: ${t.muted};">${h}</div>`,
    )
    .join('')

  return page(`
${topBar('calendar')}
${toolbar(2, 'September 2026')}
<div style="height: 32px; flex: none; display: flex; align-items: center; gap: 10px; padding: 0 12px; background: ${t.selectionFill}; border-bottom: 1px solid ${t.border}; font-size: 12px;">
  <strong>Sep 21 &ndash; 25 chosen</strong>
  <span style="color: ${t.mutedFg};">5 school days</span>
  ${button('No school', { kind: 'primary', size: 'sm' })}
  ${button('Class not meeting', { kind: 'secondary', size: 'sm' })}
  ${button('Add a note', { kind: 'secondary', size: 'sm' })}
  <div style="flex: 1;"></div>
  ${control('Classes', 'Room 14')}
</div>
<div style="flex: 1; min-height: 0; display: flex; flex-direction: column; background: ${t.card}; border-top: 1px solid ${t.border};">
  <div style="display: flex; flex: none;">${heads}</div>
  ${weeks.join('')}
</div>
<div style="height: 26px; flex: none; display: flex; align-items: center; gap: 16px; padding: 0 12px; font-size: 11px; color: ${t.mutedFg}; border-top: 1px solid ${t.border}; background: ${t.card};">
  <span>The strip across each day is its blocks, each as wide a share as it is of the day. Gray is time the class is away.</span>
  <div style="flex: 1;"></div>
  <span>18 school days in September</span>
</div>
`)
}
