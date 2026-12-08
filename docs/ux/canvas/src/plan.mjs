// Plan: what the class is doing in each block, and the work that comes out of it.
//
// Not a tab of its own. It is a second way of reading the Calendar, chosen from a "Show"
// dropdown beside the Day / Week / Month switch, because the two are the same blocks on
// the same dates and a teacher should not have to decide which tab Tuesday is in.
//
// Schedule answers *when* and draws time to scale, so a block is as tall as it is long.
// Plan answers *what* and draws a table, so a card is as tall as its writing. That is the
// whole reason the same week needs two drawings: to scale, Homeroom gets twenty minutes
// of height and Math gets sixty-five, which puts the space where the time is rather than
// where the writing is.
//
// Two rules about what Plan leaves out, both deliberate:
//
//   Anything the class is out of the room for is not here. Recess, lunch, and the walk
//   down to Art are on the Schedule, where the question is where everybody is. Plan shows
//   the blocks this teacher is teaching, and nothing else.
//
//   Students being pulled out is not here either, for the same reason. Who is in speech
//   on Tuesday is a fact about the schedule, and the Schedule mode already has a rail for
//   it.
//
// The note across the top of a day is not a planbook note. It is the Calendar's own day
// note -- the same row, the same field -- shown here because a day's note is as much a
// part of planning it as any block's. Writing it in either mode is the same edit.
import { t, button, control, esc, icon, page, segmented, symbol, tag, topBar } from './chrome.mjs'
import { subjectById } from './data.mjs'

// ---------------------------------------------------------------------------- the week

// The same week the Schedule mockups draw, Sep 14-18 2026, so the two modes agree about
// which blocks exist and which afternoons Art and Music land on.
const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']

const dayHead = {
  Mon: ['Monday', '14'],
  Tue: ['Tuesday', '15'],
  Wed: ['Wednesday', '16'],
  Thu: ['Thursday', '17'],
  Fri: ['Friday', '18'],
}

// A block this teacher teaches. `due` and `gave` are not typed here -- they are the
// assignments the app already holds, shown against the day they land on.
const lesson = (subject, time, o) => ({ kind: 'lesson', subject, time, ...o })

// A block with nothing to plan that the teacher is still in the room for. One line, so
// the day keeps its shape without giving space to a block nobody writes about.
const line = (label, time) => ({ kind: 'line', label, time })

const HOMEROOM = line('Homeroom', '8:40')
const PACKUP = line('Pack up', '14:20')

const week = {
  Mon: {
    note: 'Fire drill at 10:15.',
    blocks: [
      HOMEROOM,
      lesson('math', '9:00', {
        objective: 'Multiply 2-digit by 2-digit with the area model',
        activities: 'Warm-up ×10. Area model on the board. Partner practice p. 38.',
        homework: 'Multiplication set A',
        standards: ['4.NBT.B.5'],
        gave: 'Multiplication set A',
      }),
      lesson('reading', '10:20', {
        objective: 'Support an inference with two details from the text',
        activities: 'Read ch. 3 aloud. Chart inferences together.',
        standards: ['RL.4.1'],
      }),
      lesson('writing', '12:05', {
        objective: 'Plan an opinion paragraph',
        activities: 'Pick a side, list three reasons.',
        standards: ['W.4.1'],
      }),
      lesson('science', '12:45', {
        objective: 'Energy moves when things collide',
        activities: 'Ramp and marble stations, groups of four.',
        standards: ['4-PS3-2'],
      }),
      lesson('reading', '13:30', {
        objective: 'Independent reading',
        activities: 'Reading logs out. Conference with Maya, Theo, Sam.',
      }),
      PACKUP,
    ],
  },
  Tue: {
    note: '',
    blocks: [
      HOMEROOM,
      lesson('math', '9:00', {
        objective: 'Area model with a regrouping step',
        activities: 'Go over set A together. Two worked examples.',
        standards: ['4.NBT.B.5'],
        due: 'Multiplication set A due today',
      }),
      lesson('reading', '10:20', {
        objective: 'Find the main idea of a paragraph',
        activities: 'Short informational passage, partner talk.',
        standards: ['RI.4.2'],
      }),
      lesson('writing', '12:05', {
        objective: 'Draft the opinion paragraph',
        activities: 'Twenty minutes of quiet drafting.',
        standards: ['W.4.1'],
      }),
      lesson('science', '13:30', {
        objective: 'Record what the ramps showed',
        activities: 'Finish station sheets. Share two findings.',
        standards: ['4-PS3-2'],
      }),
      PACKUP,
    ],
  },
  Wed: {
    note: 'Picture day — 9:30 in the gym.',
    blocks: [
      HOMEROOM,
      lesson('math', '9:00', {
        objective: 'Estimate before you multiply',
        activities: 'Number talk. Estimation ladder.',
        standards: ['4.NBT.B.5'],
      }),
      lesson('reading', '10:20', {
        objective: 'Summarize without retelling',
        activities: 'Model a summary, then one each.',
        standards: ['RI.4.2'],
      }),
      lesson('writing', '12:05', {
        objective: 'Revise for reasons that fit',
        activities: 'Partner read. Circle the weakest reason.',
        standards: ['W.4.1'],
      }),
      lesson('science', '12:45', {
        objective: 'Energy transfer in a collision',
        activities: 'Read p. 22. Diagram in notebooks.',
        standards: ['4-PS3-2'],
      }),
      lesson('reading', '13:30', {
        objective: 'Independent reading',
        activities: 'Conference with Sofia, Noah, Amara.',
      }),
      PACKUP,
    ],
  },
  Thu: {
    note: '',
    blocks: [
      HOMEROOM,
      lesson('math', '9:00', {
        objective: 'Word problems that need multiplication',
        activities: 'Three-read strategy on two problems.',
        standards: ['4.OA.A.3'],
      }),
      lesson('reading', '10:20', {
        objective: 'Main idea in a harder passage',
        activities: 'Small groups by reading level.',
        standards: ['RI.4.2'],
      }),
      lesson('writing', '12:05', {
        objective: 'Final copy of the opinion paragraph',
        activities: 'Publish and hand in.',
        standards: ['W.4.1'],
        due: 'Opinion paragraph due today',
      }),
      lesson('science', '13:30', {
        objective: 'Energy stations, part two',
        activities: 'Rotate through all four stations.',
        standards: ['4-PS3-2'],
      }),
      PACKUP,
    ],
  },
  Fri: {
    note: 'Progress reports go home.',
    blocks: [
      HOMEROOM,
      lesson('math', '9:00', {
        objective: 'Show what you know: multiply and estimate',
        activities: 'Review game. Exit ticket in the last ten minutes.',
        standards: ['4.NBT.B.5', '4.OA.A.3'],
        gave: 'Exit ticket 9/18',
      }),
      lesson('reading', '10:20', {
        objective: 'Reading logs and conferences',
        activities: 'Independent reading. Five conferences.',
      }),
      lesson('writing', '12:05', {
        objective: 'Start a narrative',
        activities: 'What makes a small moment. Brainstorm list.',
        standards: ['W.4.3'],
      }),
      lesson('science', '12:45', {
        objective: 'Write up the stations',
        activities: 'Conclusion paragraph in science notebooks.',
      }),
      lesson('reading', '13:30', {
        objective: 'Read-aloud, ch. 4',
      }),
      PACKUP,
    ],
  },
}

// ---------------------------------------------------------------------------- toolbar

function navArrow(dir) {
  return `<div style="width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; border: 1px solid ${t.rule}; border-radius: ${t.radius}px; background: ${t.card}; color: ${t.mutedFg};">${icon(dir === 'back' ? 'chevronLeft' : 'chevronRight', 16)}</div>`
}

// The Calendar's own toolbar with one control added: Show.
//
// A labeled dropdown rather than a second segmented switch, which is the shape the
// toolbar already uses for Student and for Classes. Two segmented controls side by side
// in one bar is the near-miss this project has already rejected once -- and the span
// (Day, Week, Month) and the mode (Schedule, Plan) are not the same kind of question, so
// they should not be the same kind of control.
function toolbar(span, when, { extra = '' } = {}) {
  return `<div style="height: 44px; flex: none; display: flex; align-items: center; gap: 10px; padding: 0 12px; background: ${t.card}; border-bottom: 1px solid ${t.border};">
  <div style="display: inline-flex; align-items: center; gap: 6px;">
    ${navArrow('back')}
    <span style="font-size: 13px; font-weight: 600; min-width: 150px; text-align: center;">${when}</span>
    ${navArrow('forward')}
  </div>
  ${segmented(['Day', 'Week', 'Month'], span)}
  ${control('Show', 'Plan')}
  <div style="flex: 1;"></div>
  ${extra}
  ${button('+ Add block', { kind: 'primary', size: 'sm' })}
</div>`
}

// ---------------------------------------------------------------------------- pieces

function code(c) {
  return `<span style="font-size: 11px; color: ${t.mutedFg}; font-variant-numeric: tabular-nums;">${esc(c)}</span>`
}

function due(text) {
  return `<span style="font-size: 11px; color: ${t.critical};">${esc(text)}</span>`
}

function setHere(text) {
  return `<span style="font-size: 11px; color: ${t.mutedFg};">Set: ${esc(text)}</span>`
}

function planCard(b, { selected = false } = {}) {
  const s = subjectById[b.subject]

  const head = `<div style="display: flex; align-items: center; gap: 5px;">
    ${symbol(s.symbol, 12)}
    <span style="font-weight: 600; font-size: 12px;${b.objective === undefined ? ` color: ${t.mutedFg};` : ''}">${esc(s.name)}</span>
    <div style="flex: 1;"></div>
    <span style="font-size: 11px; color: ${t.mutedFg}; font-variant-numeric: tabular-nums;">${esc(b.time)}</span>
  </div>`

  // A meeting with nothing written in it yet still draws a card: the block is on the
  // timetable whether or not it has been planned, and a gap in the column would read as
  // a day that is shorter than it is.
  if (b.objective === undefined) {
    return `<div style="flex: none; display: flex; flex-direction: column; gap: 2px; padding: 6px 8px; box-sizing: border-box; border: 1px dashed ${t.rule}; border-left: 3px solid ${s.color}; border-radius: ${t.radius}px; background: ${t.card};">
  ${head}
  <div style="font-size: 11.5px; color: ${t.mutedFg};">Add a plan</div>
  ${b.due ? due(b.due) : ''}
</div>`
  }

  const foot = [
    ...(b.standards ?? []).map(code),
    b.gave ? setHere(b.gave) : '',
    b.due ? due(b.due) : '',
  ].filter(Boolean)

  // flex: none and no fixed height, so a card is exactly as tall as what is written in
  // it. Sharing the column height evenly looked tidier and quietly cut the last line off
  // every card on the busiest day, and a clipped card reads as a card with nothing more
  // in it -- the one thing a planbook must not do.
  return `<div style="flex: none; display: flex; flex-direction: column; gap: 2px; padding: 6px 8px; box-sizing: border-box; border: 1px solid ${selected ? t.selection : t.border}; ${selected ? `box-shadow: inset 0 0 0 1px ${t.selection};` : ''} border-left: 3px solid ${s.color}; border-radius: ${t.radius}px; background: ${selected ? t.selectionFill : t.card};">
  ${head}
  <div style="font-size: 12px; font-weight: 500; line-height: 1.3;">${esc(b.objective)}</div>
  ${b.activities ? `<div style="font-size: 11.5px; color: #444; line-height: 1.35;">${esc(b.activities)}</div>` : ''}
  ${b.homework ? `<div style="font-size: 11.5px; line-height: 1.3;"><span style="color: ${t.mutedFg};">HW</span> ${esc(b.homework)}</div>` : ''}
  ${foot.length ? `<div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 1px;">${foot.join('')}</div>` : ''}
</div>`
}

function planLine(b) {
  return `<div style="flex: none; height: 19px; display: flex; align-items: center; gap: 6px; padding: 0 8px; font-size: 11px; color: ${t.mutedFg};">
  <span>${esc(b.label)}</span>
  <div style="flex: 1;"></div>
  <span style="font-variant-numeric: tabular-nums;">${esc(b.time)}</span>
</div>`
}

// The Calendar's day note, drawn here the way the Calendar draws it. Not a second field:
// the same row, so a teacher who writes "picture day" on the month sees it here.
function dayNote(text) {
  const empty = text === ''
  return `<div style="flex: none; min-height: 25px; display: flex; align-items: center; padding: 4px 8px; box-sizing: border-box; background: ${empty ? t.card : t.hover}; border: 1px solid ${empty ? 'transparent' : t.border}; border-radius: ${t.radius}px; font-size: 11.5px; color: ${empty ? t.mutedFg : t.fg};">${empty ? 'A note about this day' : esc(text)}</div>`
}

function dayColumn(d, { selected = null } = {}) {
  const day = week[d]
  const [name, num] = dayHead[d]
  const body = day.blocks
    .map((b, i) =>
      b.kind === 'line' ? planLine(b) : planCard(b, { selected: selected === `${d}:${i}` }),
    )
    .join('')

  return `<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; border-left: 1px solid ${t.border};">
  <div style="height: 26px; flex: none; display: flex; align-items: center; justify-content: center; gap: 5px; font-size: 12px; font-weight: 600; border-bottom: 1px solid ${t.border}; background: ${t.muted};">${esc(name)} <span style="color: ${t.mutedFg}; font-weight: 400;">${esc(num)}</span></div>
  <div style="flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 4px; padding: 5px;">
    ${dayNote(day.note)}
    ${body}
  </div>
</div>`
}

// ---------------------------------------------------------------------------- the week

export function planWeekScreen() {
  return page(`
${topBar('calendar')}
${toolbar(1, 'Sep 14 &ndash; 18, 2026', {
  extra: button('Print the week', { kind: 'secondary', size: 'sm' }),
})}
<div style="flex: 1; min-height: 0; display: flex; background: ${t.card};">
  ${days.map((d) => dayColumn(d)).join('')}
</div>
<div style="height: 26px; flex: none; display: flex; align-items: center; gap: 16px; padding: 0 12px; font-size: 11px; color: ${t.mutedFg}; border-top: 1px solid ${t.border}; background: ${t.card};">
  <span>Plan shows the blocks you teach. Recess, lunch and the walk to Art are on the Schedule.</span>
</div>
`)
}

// ------------------------------------------------------------------------- one lesson

function panelSection(label, body) {
  return `<div style="display: flex; flex-direction: column; gap: 5px; margin-bottom: 13px;"><div class="label">${esc(label)}</div>${body}</div>`
}

function box(value, { height = 30, placeholder = false } = {}) {
  return `<div style="min-height: ${height}px; padding: 6px 8px; box-sizing: border-box; border: 1px solid ${t.rule}; border-radius: ${t.radius}px; background: ${t.card}; font-size: 12.5px; line-height: 1.4; color: ${placeholder ? t.mutedFg : t.fg};">${esc(value)}</div>`
}

function knownHere(rows) {
  return `<div style="border-top: 1px solid ${t.border}; padding-top: 10px; display: flex; flex-direction: column; gap: 6px;">
  ${rows
    .map(
      (r) =>
        `<div style="display: flex; gap: 8px; font-size: 12px; line-height: 1.35;"><span style="color: ${t.mutedFg}; flex: none; width: 88px;">${esc(r[0])}</span><span>${r[1]}</span></div>`,
    )
    .join('')}
</div>`
}

export function planLessonScreen() {
  return page(`
${topBar('calendar')}
${toolbar(1, 'Sep 14 &ndash; 18, 2026', {
  extra: button('Print the week', { kind: 'secondary', size: 'sm' }),
})}
<div style="flex: 1; min-height: 0; display: flex; background: ${t.card};">
  <div style="flex: 1; min-width: 0; display: flex;">
    ${days.map((d) => dayColumn(d, { selected: 'Tue:1' })).join('')}
  </div>
  <div style="width: 352px; flex: none; display: flex; flex-direction: column; border-left: 1px solid ${t.rule}; background: ${t.card};">
    <div style="flex: none; padding: 11px 14px 10px; border-bottom: 1px solid ${t.border};">
      <div style="display: flex; align-items: center; gap: 6px;">
        ${symbol('➗', 14)}
        <span style="font-weight: 600; font-size: 14px;">Math</span>
        <div style="flex: 1;"></div>
        ${icon('close', 16, t.mutedFg)}
      </div>
      <div style="font-size: 12px; color: ${t.mutedFg}; margin-top: 2px;">Tuesday, September 15 &middot; 9:00 &ndash; 10:05</div>
    </div>
    <!--
      The scope band, and the reason Plan can share a tab with Schedule safely. The
      Calendar's block editor changes Math on every Tuesday of the year; this changes one
      Tuesday. Those are opposite scopes over the same box on the screen, so the panel
      says which one it is and offers the other by name rather than leaving a teacher to
      find out after they have typed.
    -->
    <div style="flex: none; display: flex; align-items: center; gap: 8px; padding: 7px 14px; background: ${t.selectionFill}; border-bottom: 1px solid ${t.border}; font-size: 11.5px;">
      <span>This Tuesday only.</span>
      <a href="#">Edit Math on every Tuesday</a>
    </div>
    <div style="flex: 1; min-height: 0; overflow: hidden; padding: 12px 14px 0;">
      ${panelSection('Objective', box('Area model with a regrouping step'))}
      ${panelSection('Activities', box('Go over set A together. Two worked examples. Partner practice, odds only.', { height: 58 }))}
      ${panelSection('Homework', box('None — set A was due today', { placeholder: true }))}
      ${panelSection(
        'Standards',
        `<div style="display: flex; flex-wrap: wrap; gap: 5px; align-items: center;">${tag('4.NBT.B.5', { removable: true, symbol: '➗' })}${button('Add standard', { kind: 'ghost', size: 'sm' })}</div>`,
      )}
      ${panelSection(
        'Assignments set here',
        `<div style="display: flex; flex-wrap: wrap; gap: 5px; align-items: center;">${button('+ Add assignment', { kind: 'secondary', size: 'sm' })}</div>`,
      )}
      ${knownHere([
        ['Due today', 'Multiplication set A'],
        ['Next Math', 'Wednesday, September 16'],
        ['Grading period', 'Quarter 1'],
      ])}
    </div>
  </div>
</div>
`)
}

// ---------------------------------------------------------------------------- one day

function dayRow(b) {
  if (b.kind === 'line') {
    return `<div style="flex: none; display: flex; align-items: center; gap: 10px; padding: 6px 14px; font-size: 12px; color: ${t.mutedFg}; border-bottom: 1px solid ${t.border};">
    <span style="width: 52px; font-variant-numeric: tabular-nums;">${esc(b.time)}</span>
    <span>${esc(b.label)}</span></div>`
  }
  const s = subjectById[b.subject]
  return `<div style="flex: none; display: flex; gap: 10px; padding: 10px 14px; border-bottom: 1px solid ${t.border};">
  <div style="width: 52px; flex: none; font-size: 12px; color: ${t.mutedFg}; font-variant-numeric: tabular-nums; padding-top: 2px;">${esc(b.time)}</div>
  <div style="width: 3px; flex: none; background: ${s.color}; border-radius: 2px;"></div>
  <div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px;">
    <div style="display: flex; align-items: center; gap: 7px;">
      ${symbol(s.symbol, 13)}<span style="font-weight: 600; font-size: 13px;">${esc(s.name)}</span>
      ${(b.standards ?? []).map(code).join('')}
    </div>
    <div style="font-size: 13px; font-weight: 500;">${esc(b.objective)}</div>
    ${b.activities ? `<div style="font-size: 12.5px; color: #444; line-height: 1.45;">${esc(b.activities)}</div>` : ''}
    ${b.homework ? `<div style="font-size: 12.5px;"><span style="color: ${t.mutedFg};">HW</span> ${esc(b.homework)}</div>` : ''}
    ${b.due || b.gave ? `<div style="display: flex; gap: 14px;">${b.due ? due(b.due) : ''}${b.gave ? setHere(b.gave) : ''}</div>` : ''}
  </div>
</div>`
}

function railBlock(title, rows) {
  return `<div style="margin-bottom: 16px;">
  <div style="font-size: 12px; font-weight: 600; margin-bottom: 6px;">${esc(title)}</div>
  ${rows
    .map(
      (r) =>
        `<div style="display: flex; gap: 8px; font-size: 12px; line-height: 1.5;"><span style="color: ${t.mutedFg}; flex: none; width: 66px; font-variant-numeric: tabular-nums;">${esc(r[0])}</span><span style="flex: 1; min-width: 0;">${r[1]}</span></div>`,
    )
    .join('')}
</div>`
}

export function planDayScreen() {
  return page(`
${topBar('calendar')}
${toolbar(0, 'Tuesday, September 15', {
  extra: button('Print for a substitute', { kind: 'secondary', size: 'sm' }),
})}
<div style="flex: 1; min-height: 0; display: flex; background: ${t.card};">
  <div style="flex: 1; min-width: 0; display: flex; flex-direction: column; overflow: hidden;">
    <div style="flex: none; padding: 7px 14px; border-bottom: 1px solid ${t.border};">${dayNote('')}</div>
    ${week.Tue.blocks.map(dayRow).join('')}
  </div>
  <div style="width: 262px; flex: none; padding: 12px 14px; border-left: 1px solid ${t.rule}; background: ${t.card};">
    ${railBlock('Due today', [['Math', 'Multiplication set A<br><span style="color: #666;">18 of 24 scores in</span>']])}
    ${railBlock('Set today', [['', '<span style="color: #666;">Nothing set yet</span>']])}
    ${railBlock('Coming up', [
      ['Thu 17', 'Opinion paragraph due'],
      ['Fri 18', 'Exit ticket 9/18'],
    ])}
    ${railBlock('The day', [
      ['Period', 'Quarter 1, week 2 of 9'],
      ['Teaching', '4 blocks, 3h 20m'],
    ])}
  </div>
</div>
`)
}

// -------------------------------------------------------------------------- the month

// September, planned through the 18th and empty after it, which is what a teacher's month
// actually looks like in the second week of it. A date says its note and the objective of
// each block, which is as much as fits and exactly what the month is read for: whether a
// week is planned, and roughly what is in it.
const monthPlans = {
  1: ['Getting to know the room', 'Read-aloud and rules', 'Summer in six words'],
  2: ['Math routines and number talks', 'Choosing a just-right book', 'Writing folders'],
  3: ['Place value review', 'Reading survey', 'A sentence that sounds like you'],
  4: ['Rounding warm-ups', 'First reading log', 'Free write'],
  7: ['Place value to 1,000,000', 'Ask and answer about a text', 'What makes an opinion'],
  8: ['Compare numbers to 100,000', 'Details that support', 'Reasons and examples'],
  9: ['Round to any place', 'Read ch. 1 aloud', 'Opinion sentence starters'],
  10: ['Place value check', 'Reading log wk 1', 'Pick a topic'],
  11: ['Add and subtract to 1,000,000', 'Ch. 2 and discussion', 'Three reasons'],
  14: ['Multiply with the area model', 'Support an inference', 'Plan an opinion paragraph'],
  15: ['Area model with regrouping', 'Find the main idea', 'Draft the paragraph'],
  16: ['Estimate before you multiply', 'Summarize without retelling', 'Revise for fit'],
  17: ['Word problems', 'Main idea, harder passage', 'Final copy'],
  18: ['Show what you know', 'Logs and conferences', 'Start a narrative'],
}

const monthNotes = { 14: 'Fire drill 10:15', 16: 'Picture day', 18: 'Progress reports' }

const monthSubjects = ['math', 'reading', 'writing']

function monthCell(date, { inMonth }) {
  const num = date.getUTCDate()
  const weekend = date.getUTCDay() === 0 || date.getUTCDay() === 6
  const plans = inMonth && !weekend ? (monthPlans[num] ?? []) : []
  const note = inMonth ? monthNotes[num] : undefined

  const body = weekend
    ? ''
    : plans.length === 0 && inMonth
      ? `<div style="font-size: 10.5px; color: ${t.mutedFg};">Add a plan</div>`
      : plans
          .map(
            (p, i) =>
              `<div style="display: flex; align-items: center; gap: 4px; font-size: 10.5px; line-height: 1.35; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;"><span style="width: 5px; height: 5px; border-radius: 50%; flex: none; background: ${subjectById[monthSubjects[i]].color};"></span><span style="overflow: hidden; text-overflow: ellipsis;">${esc(p)}</span></div>`,
          )
          .join('')

  return `<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; padding: 3px 5px 4px; box-sizing: border-box; border-right: 1px solid ${t.border}; border-bottom: 1px solid ${t.border}; background: ${weekend || !inMonth ? t.muted : t.card}; overflow: hidden;">
  <div style="display: flex; align-items: baseline; gap: 5px;">
    <span style="font-size: 11px; font-weight: 600; color: ${inMonth ? t.fg : t.mutedFg};">${num}</span>
    ${note ? `<span style="font-size: 10px; color: ${t.fg}; background: ${t.hover}; border: 1px solid ${t.border}; border-radius: 2px; padding: 0 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${esc(note)}</span>` : ''}
  </div>
  ${body}
</div>`
}

export function planMonthScreen() {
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
${toolbar(2, 'September 2026', {
  extra: button('Print the month', { kind: 'secondary', size: 'sm' }),
})}
<div style="flex: 1; min-height: 0; display: flex; flex-direction: column; background: ${t.card};">
  <div style="display: flex; flex: none;">${heads}</div>
  ${weeks.join('')}
</div>
<div style="height: 26px; flex: none; display: flex; align-items: center; gap: 16px; padding: 0 12px; font-size: 11px; color: ${t.mutedFg}; border-top: 1px solid ${t.border}; background: ${t.card};">
  <span>A date shows its note and the objective of each block. Planned to the 18th.</span>
  <div style="flex: 1;"></div>
  <span>18 school days in September</span>
</div>
`)
}
