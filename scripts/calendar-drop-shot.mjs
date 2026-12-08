// Takes one occurrence off a biweekly block each of the three ways, and checks the
// week afterwards.
//
// This is the control a wrong guess is most expensive on: "remove this" means three things
// to a teacher looking at one Wednesday of two weeks, and two of the three are invisible
// on the day they press it -- the effect is weeks away. So each is pressed and the weeks
// either side are read back.
//
//   pnpm dev                    (in another terminal)
//   node scripts/calendar-drop-shot.mjs [url] [outDir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? 'screens/drop'
mkdirSync(outDir, { recursive: true })

const problems = []
const browser = await chromium.launch()

// The fixture's Band lesson is every other Wednesday from the 9th of September, so the
// 23rd is a turn and the 30th is not.
const BAND = 'Band'

// One run of the app per answer, because each one changes the document and the three
// cannot be told apart afterwards from a single walk.
const walk = async (how, label) => {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  page.on('pageerror', (e) => problems.push(`${how}: pageerror: ${e.message}`))
  const inSample = (a) => page.locator(`[data-sandbox] [data-tour="${a}"]`)

  await page.goto(url, { waitUntil: 'networkidle' })
  await page.getByText('Try a sample').click()
  await page.waitForTimeout(900)
  await inSample('tab-calendar').click()
  await page.waitForTimeout(700)

  // Forward to the week holding the 23rd, which is a turn.
  await page.getByRole('button', { name: 'Next week' }).click()
  await page.waitForTimeout(600)
  const band = page.getByRole('button').filter({ hasText: BAND }).first()
  if ((await band.count()) === 0) {
    problems.push(`${how}: no Band block on the week of the 21st`)
    await page.close()
    return
  }
  await band.click()
  await page.waitForTimeout(500)

  // The choice, which must be offered rather than assumed.
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await page.waitForTimeout(400)
  if (how === 'skipIt') await page.screenshot({ path: join(outDir, '01-the-choice.png') })
  const choice = page.getByRole('button', { name: label, exact: true })
  if ((await choice.count()) === 0) {
    problems.push(`${how}: the panel does not offer "${label}"`)
    await page.close()
    return
  }
  await choice.click()
  await page.waitForTimeout(700)

  // This week, then the two after it.
  // Inside the grid, not the page: the toast that confirms the removal says the block's
  // name too, so a query over the whole page reported it present every time and the walk
  // proved nothing.
  const here = async () =>
    (await page.locator('[data-tour="calendar-week"]').getByText(BAND).count()) > 0
  const seen = [await here()]
  for (let i = 0; i < 2; i += 1) {
    await page.getByRole('button', { name: 'Next week' }).click()
    await page.waitForTimeout(600)
    seen.push(await here())
  }
  await page.screenshot({ path: join(outDir, `${how}.png`) })
  await page.close()
  return seen
}

// Just this one: the 23rd goes and the rhythm is unmoved, so the 7th of October has it.
const skipped = await walk('skipIt', 'Just this one')
// Move the rest on: the 30th has it, and every one after moves with it.
const moved = await walk('moveTheRest', 'Move this and the rest on a week')
// Stop it from here: nothing after.
const ended = await walk('endItHere', 'Stop it from here on')

const say = (name, got, want) => {
  if (got === undefined) return
  if (JSON.stringify(got) !== JSON.stringify(want))
    problems.push(`${name}: weeks read ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`)
}
// [the week of the 21st, the 28th, the 5th of October]
say('skipIt', skipped, [false, false, true])
say('moveTheRest', moved, [false, true, false])
say('endItHere', ended, [false, false, false])

console.log(`skipIt ${JSON.stringify(skipped)}`)
console.log(`moveTheRest ${JSON.stringify(moved)}`)
console.log(`endItHere ${JSON.stringify(ended)}`)
console.log(problems.length === 0 ? 'no problems' : `PROBLEMS:\n${problems.join('\n')}`)
await browser.close()
process.exit(problems.length === 0 ? 0 : 1)
