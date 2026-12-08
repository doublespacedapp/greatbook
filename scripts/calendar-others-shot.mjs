// Two classes, then one shown behind the other's week.
//
// Built through the app rather than read off a fixture, because the whole feature is a
// preference and a control: what has to be checked is that a teacher with two classes can
// turn one on, see it labeled, and get to it -- and that the figures on the screen do not
// move when they do.
//
// Built here rather than read off the sample even though the sample is two classes now: what
// this walks is making the second class, which is where a teacher meets the control for the
// first time.
//
//   pnpm dev                    (in another terminal)
//   node scripts/calendar-others-shot.mjs [url] [outDir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? 'screens/others'
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
const problems = []
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))

const shot = async (name) => {
  await page.waitForTimeout(400)
  await page.screenshot({ path: join(outDir, `${name}.png`) })
}
const step = async (what, run) => {
  try {
    await run()
  } catch (e) {
    await page.screenshot({ path: join(outDir, 'stuck.png') })
    console.log(`FAILED at ${what}: ${String(e).split('\n')[0]}`)
    await browser.close()
    process.exit(1)
  }
}

await page.goto(url, { waitUntil: 'networkidle' })

await step('first run', async () => {
  await page.getByRole('button', { name: 'Start a new gradebook' }).click()
  await page.getByText('One class, several subjects').first().click()
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByLabel('Class name').fill('Period 3')
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByRole('button', { name: 'Open gradebook' }).click()
  await page.waitForTimeout(1000)
})

await step('past the place question', async () => {
  const save = page.getByRole('button', { name: 'Save gradebook' })
  if ((await save.count()) === 0) return
  for (let i = 0; i < 2; i += 1) {
    await save.first().click()
    await page.waitForTimeout(500)
  }
  await page.getByRole('button', { name: /Continue without a file/ }).click()
  await page.waitForTimeout(800)
})

await step('wave the offer away', async () => {
  const notNow = page.getByRole('button', { name: 'Not now' })
  if ((await notNow.count()) > 0) {
    await notNow.first().click()
    await page.waitForTimeout(400)
  }
})

// A second class, through the button a teacher would use.
await step('a second class', async () => {
  await page.locator('[data-tour="tab-setup"]').first().click()
  await page.waitForTimeout(400)
  await page.getByRole('button', { name: 'Add class' }).first().click()
  await page.waitForTimeout(600)
  await page.getByLabel('Class name').fill('Period 5')
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  // The wizard's last button, which has the same name as the Setup button that opened
  // the wizard. Setup is not drawn while the wizard is.
  await page.getByRole('button', { name: 'Add class', exact: true }).click()
  await page.waitForTimeout(1000)
})

// The Schedule tab on, and one block, in each class. The class picker is the way between.
const switchTo = async (name) => {
  await page.locator('[data-tour="class-picker"]').first().click()
  await page.waitForTimeout(300)
  await page
    .getByRole('option', { name: new RegExp(name) })
    .first()
    .click()
  await page.waitForTimeout(600)
}

const setUpClass = async (name, label) => {
  await switchTo(name)
  await page.locator('[data-tour="tab-setup"]').first().click()
  await page.getByRole('button', { name: 'Class', exact: true }).first().click()
  await page.waitForTimeout(400)
  const on = await page.locator('#tab-calendar').getAttribute('data-state')
  if (on !== 'checked') await page.locator('#tab-calendar').click()
  await page.waitForTimeout(400)
  await page.locator('[data-tour="tab-calendar"]').first().click()
  await page.waitForTimeout(600)
  await page.locator('[data-tour="calendar-add"]').first().click()
  await page.waitForTimeout(500)
  await page
    .getByRole('combobox')
    .filter({ hasText: /Subject|Time out of class|Something else/ })
    .first()
    .click()
  await page.getByRole('option', { name: 'Something else' }).click()
  await page.waitForTimeout(300)
  await page.locator('#block-name').fill(label)
  await page.getByRole('button', { name: 'Add block', exact: true }).last().click()
  await page.waitForTimeout(700)
}

await step('a block in each class', async () => {
  await setUpClass('Period 5', 'Period 5 lesson')
  await setUpClass('Period 3', 'Period 3 lesson')
})

// Period 3 is showing. Its own block is there and the other class's is not.
const grid = () => page.locator('[data-tour="calendar-week"]').first()
await step('the control', async () => {
  await shot('01-one-class')
  if ((await grid().getByText('Period 5 lesson').count()) > 0)
    problems.push('another class showed without being asked for')

  await page.locator('[data-tour="calendar-other-classes"]').first().click()
  await page.waitForTimeout(400)
  await shot('02-the-control')
  await page.getByText('Period 5', { exact: true }).last().click()
  await page.keyboard.press('Escape')
  await page.waitForTimeout(700)
  await shot('03-both')
})

// The other class's block, labeled with its class, and this class's untouched.
const otherShowing = await grid().getByText('Period 5 lesson').count()
const ownShowing = await grid().getByText('Period 3 lesson').count()
if (otherShowing === 0) problems.push('the other class was chosen but nothing was drawn')
if (ownShowing === 0) problems.push('this class own block went missing')
// Named, because an unlabeled block in another class's color reads as your own.
if ((await grid().getByText('Period 5', { exact: true }).count()) === 0)
  problems.push('the borrowed block does not name its class')

// Pressing it does nothing. It used to switch the whole app to that class, which threw away
// the week the teacher was reading and was reachable by mis-aiming at a block they only
// wanted to look at. The class picker is the way between classes. See Elsewhere.
await step('pressing it leaves the class alone', async () => {
  await grid().getByText('Period 5 lesson').first().click()
  await page.waitForTimeout(800)
  await shot('04-still-here')
})
const picker = await page.locator('[data-tour="class-picker"]').first().innerText()
if (!picker.includes('Period 3')) {
  problems.push(`pressing another class's block moved the picker to ${JSON.stringify(picker)}`)
}

console.log(`other drawn: ${String(otherShowing > 0)}, own kept: ${String(ownShowing > 0)}`)
console.log(`picker after pressing it: ${JSON.stringify(picker.replace(/\s+/g, ' ').trim())}`)
console.log(problems.length === 0 ? 'no problems' : `PROBLEMS:\n${problems.join('\n')}`)
await browser.close()
process.exit(problems.length === 0 ? 0 : 1)
