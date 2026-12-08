// Other classes, in all three spans.
//
// The week drew borrowed blocks correctly and the other two did not: the day drew them full
// width and behind its own, so two classes at the same hour landed in the same pixels; the
// month passed no classes to the resolver at all, so the button was enabled there and
// changed nothing. This walks the sample -- which is two classes -- turns the second on,
// and reports what each span draws.
//
//   pnpm dev                    (in another terminal)
//   node scripts/calendar-others-spans.mjs [url] [outDir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? 'screens/others-spans'
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
const problems = []
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))
const inSample = (a) => page.locator(`[data-sandbox] [data-tour="${a}"]`)

await page.goto(url, { waitUntil: 'networkidle' })
await page.getByText('Try a sample').click()
await page.waitForTimeout(900)
await inSample('tab-calendar').click()
await page.waitForTimeout(700)

// How many borrowed blocks a span draws, and how wide they are. Width matters: a block
// behind an opaque one is in the document and cannot be read, which was the day's fault.
// Divs, not buttons: pressing one used to switch the whole app to that class and now does
// nothing, so they are no longer announced as something to press.
const borrowedIn = () =>
  page.evaluate(() => {
    const names = [...document.querySelectorAll('[data-sandbox] div')].filter(
      (b) => b.className.includes?.('border-dashed') && b.className.includes('absolute'),
    )
    return names.map((b) => {
      const box = b.getBoundingClientRect()
      return { text: (b.textContent ?? '').slice(0, 30), w: Math.round(box.width) }
    })
  })

const span = async (name) => {
  await page.getByRole('button', { name, exact: true }).first().click()
  await page.waitForTimeout(700)
}

// Before turning anything on, so a count afterwards means something.
const before = {}
for (const name of ['Day', 'Week', 'Month']) {
  await span(name)
  before[name] = (await borrowedIn()).length
}
console.log(`borrowed before asking: ${JSON.stringify(before)}`)

await span('Week')
await inSample('calendar-other-classes').click()
await page.waitForTimeout(400)
const other = page.locator('[role="dialog"] label').first()
if ((await other.count()) === 0) {
  problems.push('no other class offered')
} else {
  await other.click()
  await page.waitForTimeout(500)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
}

for (const name of ['Day', 'Week', 'Month']) {
  await span(name)
  await page.screenshot({ path: join(outDir, `${name.toLowerCase()}.png`) })
  const drawn = await borrowedIn()
  console.log(`${name}: ${drawn.length} borrowed — ${JSON.stringify(drawn.slice(0, 4))}`)
  if (name !== 'Month') {
    if (drawn.length === 0) problems.push(`${name} drew no borrowed block`)
    else if (drawn.some((b) => b.w < 20))
      problems.push(`${name} drew a borrowed block too narrow to read`)
    if (drawn.length === before[name])
      problems.push(`${name} drew the same count before and after asking — the button did nothing`)
  }
}

// The month says it in a strip rather than a named block, so it is counted its own way.
await span('Month')
const strips = await page.evaluate(
  () => document.querySelectorAll('[data-sandbox] [aria-label^="20"] [data-elsewhere]').length,
)
console.log(`month cells carrying another class: ${String(strips)}`)
if (strips === 0) problems.push('the month drew no borrowed blocks')

console.log(problems.length === 0 ? 'no problems' : `PROBLEMS:\n${problems.join('\n')}`)
await browser.close()
process.exit(problems.length === 0 ? 0 : 1)
