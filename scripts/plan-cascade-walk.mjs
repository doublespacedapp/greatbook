// Walks the removals that used to leave a plan naming something the document no longer had.
//
// The suite already proves the cascades over the actions. What it cannot prove is the thing
// that made these worth finding: checkReferences refuses an orphaned lesson, so a missed
// cleanup is a gradebook that saves and then will not open -- and the only guard while the
// app runs, assertValid, is DEV-only. So this runs against the dev server on purpose. In
// DEV an action that produces a document the schema would reject throws, which reaches the
// page as an error and is caught here; in a release build the same action would write the
// bad document silently and the teacher would meet it the next morning.
//
// What it checks, in the app rather than over the actions:
//
//   a lesson can name work belonging to a different subject, which is what the picker
//     offers and what makes the subject case reachable at all
//   deleting that subject leaves a document the store's own gate accepts
//
// Run it against `pnpm dev` and not against a preview. In a production build assertValid
// returns at its first line, so the walk passes whether or not the cascade is there -- the
// document is written either way and only the next morning tells the difference. That is
// the bug, not a shortcoming of the walk, but it does mean a green run against a preview
// says nothing at all.
//
//   pnpm dev                          (in another terminal)
//   node scripts/plan-cascade-walk.mjs [url] [outDir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? 'screens/plan-cascade'
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })

const problems = []
// Every one of these matters here rather than being noise: the failure this walk is about
// announces itself as a throw out of the store's commit, and nothing else in the app is
// expected to be shouting.
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console: ${m.text()}`)
})
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))

const shot = async (name) => {
  await page.waitForTimeout(400)
  await page.screenshot({ path: join(outDir, `${name}.png`) })
}

// The integrity throw, said in the app's own words. Kept apart from the general error
// count so the report can say which kind of failure happened.
const integrity = () => problems.filter((p) => /would be invalid|refers to|integrity/i.test(p))

await page.goto(url, { waitUntil: 'networkidle' })
await page.getByText('Try a sample').click()
await page.waitForTimeout(900)

const inSample = (a) => page.locator(`[data-sandbox] [data-tour="${a}"]`)
const sandbox = page.locator('[data-sandbox]')

// ------------------------------------------------------- a lesson that names another subject

await inSample('tab-calendar').click()
// The tab is lazily loaded, so the chunk has to arrive before anything on it is asked for.
await sandbox.getByLabel('Show the calendar by').waitFor()

await sandbox.getByRole('button', { name: 'Plan', exact: true }).click()
await page.waitForTimeout(600)
await sandbox.getByRole('button', { name: 'Week', exact: true }).click()
await page.waitForTimeout(600)
await shot('01-plan-week')

const firstCard = sandbox.getByText('Add a plan').first()
await firstCard.waitFor()
await firstCard.click()
await page.waitForTimeout(500)

const written = 'Long division with remainders'
await sandbox.getByLabel('Objective').fill(written)
await sandbox.getByRole('button', { name: 'Save', exact: true }).click()
await page.waitForTimeout(700)

// The work the class already has, which is the whole class's and not this block's subject.
// That crossing is the point: removeBlocksForSubject only reaches plans on the deleted
// subject's own blocks, so a lesson that names another subject's quiz is the one the
// subject's removal has to be asked about.
await sandbox.getByText(written).first().click()
await page.waitForTimeout(500)
const choose = sandbox.getByRole('button', { name: 'Choose assignment' }).first()
await choose.waitFor()
await choose.click()
await page.waitForTimeout(500)
await shot('02-work-picker')

const options = page.locator('[role="option"]')
await options.first().waitFor()
const pickedWork = ((await options.first().textContent()) ?? '').trim()
await options.first().click()
await page.waitForTimeout(700)
await shot('03-work-named')

if (pickedWork === '') problems.push('the picker offered no existing work to name')
await page.keyboard.press('Escape')
await page.waitForTimeout(400)

// ------------------------------------------------------------------- delete every subject

// Every one of them rather than a guess at which owns the work above. The lesson names one
// piece of work and one block; whichever subject owns that work, deleting the subjects in
// turn reaches it, and the run only proves anything if the one that matters is included.
await inSample('tab-setup').click()
await page.waitForTimeout(700)
// The setup rail is plain buttons rather than tabs, which is what screens.mjs uses too.
await sandbox.getByRole('button', { name: 'Subjects', exact: true }).click()
await page.waitForTimeout(600)
await shot('04-subjects')

const before = problems.length
let deleted = 0
for (let i = 0; i < 12; i += 1) {
  const removes = sandbox.getByRole('button', { name: /^Remove / })
  if ((await removes.count()) === 0) break
  const name = (await removes.first().getAttribute('aria-label')) ?? '(unnamed)'
  await removes.first().click()
  await page.waitForTimeout(500)
  // A subject holding work asks first, and the answer says what it takes with it.
  const confirm = page.getByRole('button', { name: 'Remove all', exact: true })
  if ((await confirm.count()) > 0) {
    await confirm.last().click()
    await page.waitForTimeout(700)
  }
  deleted += 1
  if (problems.length > before) {
    problems.push(`the document was refused after deleting ${name}`)
    break
  }
}
await shot('05-subjects-gone')

if (deleted === 0) problems.push('no subject could be deleted, so nothing was exercised')

// ------------------------------------------------------------------------ what it reloads

// Not a test of reopening, and it is worth saying why rather than leaving it looking like
// one. The sample is a sandbox -- it says "nothing you see here is saved" along the top --
// so it is never written to storage and a reload builds a fresh one. An assertion here
// that the gradebook still opens would pass against a document that was never read back,
// which is the shape of a test that proves nothing.
//
// So this only checks that the reload itself is clean. That the orphaned document is one
// the schema refuses is proved where it can be proved honestly: tests/domain/plan-cascades
// runs each removal over a fixture and asks parseGradebook. What this walk adds is the
// half that suite cannot reach -- that a teacher gets there by clicking, and that the
// store's own gate fires when they do.
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(1500)
await shot('06-reloaded')

console.log(`deleted ${deleted} subject(s); named work: ${pickedWork || '(none)'}`)
console.log(`integrity complaints: ${integrity().length}`)
for (const p of problems) console.log(`  ${p}`)
console.log(problems.length === 0 ? 'WALK OK' : `WALK FOUND ${problems.length} PROBLEM(S)`)

await browser.close()
process.exit(problems.length === 0 ? 0 : 1)
