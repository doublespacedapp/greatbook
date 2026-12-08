// Generates the mockup screens in this directory from the sample data, plus an
// index.html that shows them all. Open index.html in any browser.
// Run with: node docs/ux/canvas/generate.mjs
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { gridScreen } from './src/grid.mjs'
import { firstRun1, firstRun2, firstRun3 } from './src/firstrun.mjs'
import { reportCardScreen } from './src/reportcard.mjs'
import { trendsScreen } from './src/trends.mjs'
import { standardsScreen } from './src/standards.mjs'
import {
  calendarBlockPanelScreen,
  calendarDayScreen,
  calendarMonthScreen,
  calendarWeekScreen,
} from './src/calendar.mjs'
import { planDayScreen, planLessonScreen, planMonthScreen, planWeekScreen } from './src/plan.mjs'

const here = dirname(fileURLToPath(import.meta.url))

const screens = [
  {
    file: 'FirstRun1.dc.html',
    title: 'First run, step 1: how do you teach',
    note: 'Sets defaults only. Everything is changeable later in Setup.',
    html: firstRun1(),
  },
  {
    file: 'FirstRun2.dc.html',
    title: 'First run, step 2: set up your class',
    note: 'Roster is pasted from a spreadsheet. Both "First Last" and "Last, First" are recognized.',
    html: firstRun2(),
  },
  {
    file: 'FirstRun3.dc.html',
    title: 'First run, step 3: grading periods',
    note: 'Four quarters prefilled. Grading defaults are shown so nothing is hidden.',
    html: firstRun3(),
  },
  {
    file: 'Main.dc.html',
    title: 'Grid, colored by subject, new assignment panel open',
    note: 'Type a number, Enter moves down, Tab moves right. M, X, L mark missing, excused, late. Missing shows a red M, not only a tint. Late is the corner triangle. Subject color is a stripe and light tint on the header, with the subject emoji and standard codes underneath.',
    html: gridScreen({ colorMode: 'subject', panelOpen: true, selected: { si: 4, ai: 6 } }),
  },
  {
    file: 'GridByPerformance.dc.html',
    title: 'Grid, one standard, colored by performance, editing a cell',
    note: 'With a standard filter on, the grade column shows the level for that standard. Deleting shows an undo toast instead of a confirmation dialog.',
    html: gridScreen({
      colorMode: 'performance',
      filterSubject: 'math',
      filterStandard: '4.NBT.B.5',
      showToast: true,
      editing: { si: 6, ai: 8 },
    }),
  },
  {
    file: 'CalendarWeek.dc.html',
    title: 'Calendar, the usual week',
    note: 'Three tracks in every day: the blue rail on the left is the stretches when no student is out of class, with how long each one is; the wide middle is what the class is doing; the narrow right-hand rail is the students who are pulled out. One speech block names both students rather than stacking two slivers. Hatched blocks are time the class is away, so the teacher has nobody. Tuesday and Thursday differ from the rest because Art and Music land there, and the blue rail differs with them.',
    html: calendarWeekScreen(),
  },
  {
    file: 'CalendarDraw.dc.html',
    title: 'Calendar, drawing a block across the week',
    note: 'Dragging down a column draws a block and dragging across columns draws it on every day at once, which is the difference between building a week in five gestures and in twenty-five. The readout on the drag is what makes it precise enough to trust. Releasing opens the panel with the times already filled in and the cursor in the name, so the drag says when and the typing says what. The day checkboxes are the same thing reached from the keyboard.',
    html: calendarBlockPanelScreen(),
  },
  {
    file: 'CalendarDay.dc.html',
    title: 'Calendar, one day',
    note: 'The strip under the toolbar is what a teacher wants at 10:35: what is on, what is next, and who is out of class right now. The red line is the time. The right-hand column lists the stretches when all are in class, and underneath, how many minutes of each subject each student is missing this week, which is the number an IEP meeting asks for.',
    html: calendarDayScreen(),
  },
  {
    file: 'CalendarMonth.dc.html',
    title: 'Calendar, the month',
    note: 'The month is the school calendar. Each date carries a strip of its blocks in subject color, each one as wide a share as it is of the day, so a day that is different is visible without opening it. Dragging across dates selects a run of days and offers No school, which is how winter break is entered in one gesture; the class chooser beside it is how the same break reaches five classes, exactly as an assignment is kept in several classes today.',
    html: calendarMonthScreen(),
  },
  {
    file: 'PlanWeek.dc.html',
    title: 'Calendar, Show: Plan, the week',
    note: 'Plan is a second way of reading the Calendar rather than a tab of its own, chosen from the Show dropdown beside Day / Week / Month. A labeled dropdown rather than a second segmented switch, because the span and the mode are not the same kind of question and two segmented controls in one bar is the near-miss this project has rejected before. Schedule draws time to scale, so a block is as tall as it is long; Plan draws a table, so a card is as tall as its writing. Anything the class is out of the room for is left out: recess, lunch and the walk to Art stay on the Schedule, and so do the students who are pulled out. The strip across the top of each day is the Calendar’s own day note, not a second field.',
    html: planWeekScreen(),
  },
  {
    file: 'PlanLesson.dc.html',
    title: 'Calendar, Show: Plan, one lesson open',
    note: 'The blue band under the heading is what makes one tab safe for both modes. The Calendar’s block editor changes Math on every Tuesday of the year; this panel changes one Tuesday. Those are opposite scopes over the same box on screen, so the panel says which one it is and offers the other by name rather than letting a teacher find out after they have typed. Objective, activities and homework are three boxes because those are the three a lesson-plan template asks for; standards and assignments sit apart from them because the app can compute with those and cannot compute with prose. Add assignment opens the assignment panel already filled in, due at the next Math.',
    html: planLessonScreen(),
  },
  {
    file: 'PlanDay.dc.html',
    title: 'Calendar, Show: Plan, one day',
    note: 'What a teacher has open while they are teaching it: the writing is not truncated, and the rail answers what the morning asks rather than what the week does. Print for a substitute is this page without the rail.',
    html: planDayScreen(),
  },
  {
    file: 'PlanMonth.dc.html',
    title: 'Calendar, Show: Plan, the month',
    note: 'The mode has to work across all three spans or the Show dropdown is lying. The month answers one question the week cannot: how far ahead the planning actually goes. A date carries its note and the objective of each block, colored by subject, and the days past the 18th say Add a plan because nothing has been written in them yet.',
    html: planMonthScreen(),
  },
  {
    file: 'ReportCard.dc.html',
    title: 'Report card, draft',
    note: 'Arrows step through the class. Levels weight the most recent work on each standard most heavily; clicking a level will show which scores produced it.',
    html: reportCardScreen({ finalized: false }),
  },
  {
    file: 'ReportCardFinalized.dc.html',
    title: 'Report card, finalized',
    note: 'Finalize freezes the numbers and text. Reopen unfreezes.',
    html: reportCardScreen({ finalized: true }),
  },
  {
    file: 'Trends.dc.html',
    title: 'Trends, one student compared with the class',
    note: 'Running level per standard over the quarter, class average in gray, and how the class did on one assignment.',
    html: trendsScreen(),
  },
  {
    file: 'StandardsEditor.dc.html',
    title: 'Setup: standards, import menu open',
    note: 'Standards are grouped under their parent code. Symbols are emoji. Import accepts a CSV or a CASE file, which is the format Common Core and most state frameworks publish in.',
    html: standardsScreen(),
  },
]

for (const s of screens) {
  writeFileSync(join(here, s.file), s.html)
  console.log(`wrote ${s.file} (${(s.html.length / 1024).toFixed(1)} KB)`)
}

const esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;')
const index = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Greatbook screens</title>
<style>
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1a1a1a; background: #e9e9e9; font-size: 14px; }
  header { padding: 20px 24px 8px; }
  h1 { margin: 0 0 4px; font-size: 18px; }
  header p { margin: 0; color: #555; max-width: 900px; line-height: 1.45; }
  nav { padding: 0 24px 12px; display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 13px; }
  nav a { color: #0b57d0; text-decoration: none; } nav a:hover { text-decoration: underline; }
  section { padding: 12px 24px 20px; }
  h2 { margin: 0 0 2px; font-size: 15px; }
  section p { margin: 0 0 10px; color: #555; max-width: 900px; line-height: 1.45; }
  .frame { width: 1366px; height: 768px; transform-origin: top left; }
  .frame iframe { width: 1366px; height: 768px; border: 1px solid #bdbdbd; background: #fff; display: block; }
  .fit { height: calc(768px * var(--s)); }
</style>
</head>
<body>
<header>
  <h1>Greatbook screens</h1>
  <p>Sample class on every screen: Room 14, Grade 4, 24 fictional students, Quarter 1 of 2026-27. Every screen is 1366 by 768, the smallest Chromebook display. Screens are scaled to fit this window; open one in its own tab to see it at full size.</p>
</header>
<nav>${screens.map((s, i) => `<a href="#s${i}">${esc(s.title)}</a>`).join('')}</nav>
${screens
  .map(
    (s, i) => `<section id="s${i}">
  <h2>${esc(s.title)} <a href="${s.file}" target="_blank" style="font-size: 12px; font-weight: 400; color: #0b57d0; text-decoration: none; margin-left: 8px;">open full size</a></h2>
  <p>${esc(s.note)}</p>
  <div class="fit"><div class="frame"><iframe src="${s.file}" title="${esc(s.title)}" loading="lazy"></iframe></div></div>
</section>`,
  )
  .join('\n')}
<script>
  function fit() {
    var s = Math.min(1, (window.innerWidth - 48) / 1366)
    document.documentElement.style.setProperty('--s', s)
    document.querySelectorAll('.frame').forEach(function (f) { f.style.transform = 'scale(' + s + ')' })
  }
  fit()
  window.addEventListener('resize', fit)
</script>
</body>
</html>
`
writeFileSync(join(here, 'index.html'), index)
console.log('wrote index.html')
