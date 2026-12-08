// A stored preference from the last release, opened by this one.
//
// Every existing teacher has a version 15 store on disk. The migration chain in
// ui-prefs-store.ts is meant to carry it forward, and a mistake there is the kind that only
// shows up on somebody else's machine: a fresh install never runs the migration at all, so
// no amount of local clicking exercises it. This seeds the old shape, reloads, and checks
// the app comes up with the new keys at their defaults and the old answers intact.
//
//   pnpm dev                    (in another terminal)
//   node scripts/prefs-upgrade-walk.mjs [url]
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const KEY = 'greatbook-ui'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
const problems = []
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))

await page.goto(url, { waitUntil: 'networkidle' })

// Version 15 as the last release wrote it: the keys that existed then, and none that did
// not. calendarSpan and calendarFilters are set to non-defaults so the check can tell a
// migration that kept them from one that quietly reset everything.
await page.evaluate(
  ([key, held]) => {
    localStorage.setItem(key, JSON.stringify(held))
  },
  [
    KEY,
    {
      version: 15,
      state: {
        view: 'calendar',
        sectionId: null,
        shared: {},
        calendarSpan: 'month',
        calendarFilters: { on: null, studentId: null, alsoSections: [] },
        listsLayout: 'grid',
        setupPanel: 'class',
        theme: 'dark',
        cellHints: false,
        backupReminderDays: 14,
      },
    },
  ],
)

await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(1500)

const after = await page.evaluate((key) => {
  const raw = localStorage.getItem(key)
  return raw === null ? null : JSON.parse(raw)
}, KEY)

if (after === null) {
  problems.push('the store was gone after the upgrade')
} else {
  console.log(`version after upgrade: ${String(after.version)}`)
  const s = after.state ?? {}
  console.log(`calendarHours: ${JSON.stringify(s.calendarHours)}`)
  console.log(
    `kept calendarSpan: ${JSON.stringify(s.calendarSpan)}, theme: ${JSON.stringify(s.theme)}`,
  )

  if (after.version !== 16) problems.push(`expected version 16, got ${String(after.version)}`)
  // The new key has to exist and be empty: empty means every class still takes its hours
  // from its blocks, which is what the grid did before this release.
  if (s.calendarHours === undefined) problems.push('calendarHours was not added by the migration')
  else if (Object.keys(s.calendarHours).length !== 0) {
    problems.push(`calendarHours should start empty, got ${JSON.stringify(s.calendarHours)}`)
  }
  // And the teacher's existing answers have to survive it.
  if (s.calendarSpan !== 'month')
    problems.push(`calendarSpan was reset to ${JSON.stringify(s.calendarSpan)}`)
  if (s.theme !== 'dark') problems.push(`theme was reset to ${JSON.stringify(s.theme)}`)
  if (s.cellHints !== false) problems.push(`cellHints was reset to ${JSON.stringify(s.cellHints)}`)
}

// And the app actually came up rather than throwing on the old shape.
const body = await page.evaluate(() => (document.body.textContent ?? '').trim().length)
if (body === 0) problems.push('the app rendered nothing after the upgrade')

console.log(problems.length === 0 ? 'no problems' : `PROBLEMS:\n${problems.join('\n')}`)
await browser.close()
process.exit(problems.length === 0 ? 0 : 1)
