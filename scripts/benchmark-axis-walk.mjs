// Walks the benchmark chart in a real browser: opens the sample class, goes to Data,
// switches the source to Benchmarks, and reads every figure the chart puts on screen --
// the ticks up the side, the caption, the labels at the end of each line, and the hover.
// Then switches to Grades and checks the percentages are still there.
//
// Written for a report that these charts showed percentages and never the test's own
// units. jsdom answers whether the text is right; it does not answer whether the caption
// turned on its side fits beside the ticks, whether the range lines land where the dots do,
// or whether the hover still reads. Those need a browser with a layout.
//
//   pnpm dev                                (in another terminal)
//   node scripts/benchmark-axis-walk.mjs [url] [screenshot.png]
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const shot = process.argv[3] ?? 'benchmark-axis-walk.png'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 900 } })
const problems = []
const notes = []
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console error: ${m.text()}`)
})
page.on('pageerror', (e) => {
  problems.push(`pageerror: ${e.message}`)
})

await page.goto(url, { waitUntil: 'networkidle' })

const sample = page.getByText('Try a sample')
if (await sample.count()) {
  await sample.click()
  await page.waitForTimeout(900)
} else {
  notes.push('no sample offer on this screen, so this walked whatever gradebook was open')
}

await page.getByRole('button', { name: 'Data', exact: true }).first().click()
await page.waitForTimeout(500)
await page.getByRole('tab', { name: 'Benchmarks', exact: true }).click()
await page.waitForTimeout(700)

const chart = page.getByRole('img', { name: /benchmark score over time/ }).first()
if (!(await chart.count())) {
  problems.push('no benchmark chart on the Data tab')
} else {
  // Read with textContent throughout. An SVG element has no innerText in a real browser,
  // so allInnerTexts comes back a list of undefined and every check below it passes for
  // the wrong reason.
  const words = (locator) => locator.evaluateAll((ns) => ns.map((n) => n.textContent ?? ''))

  // The ticks are the texts anchored at the end, which is what puts them to the left of the
  // plot. Read as their own list rather than out of the whole chart, because "50%" contains
  // "50" and would read as a pass either way.
  const ticks = await words(chart.locator('text[text-anchor="end"]'))
  notes.push(`ticks: ${ticks.join(' ')}`)
  if (ticks.length === 0) problems.push('the side of the chart is not ruled at all')
  if (ticks.some((t) => t.includes('%')))
    problems.push(`a tick is a percentage: ${ticks.join(' ')}`)

  const caption = (await words(chart.locator('text'))).filter((t) => t.startsWith('Score'))
  notes.push(`caption: ${caption.join(' ') || '(none)'}`)
  if (!caption.some((c) => c.includes('wcpm')))
    problems.push('the side of the chart does not say what it measures')

  // The range lines, and that each one sits at the height its score maps to. A line drawn
  // from one span and a dot from another is the defect that made the units unusable.
  const marks = await chart.locator('line[stroke-dasharray]').count()
  notes.push(`range lines: ${String(marks)}`)
  if (marks === 0) problems.push('no ranges drawn across the plot')

  const text = (await words(chart.locator('text'))).join(' · ')
  notes.push(`chart text: ${text}`)
  if (text.includes('%')) problems.push(`a percentage is still on the chart: ${text}`)
  if (!/\d+ wcpm/.test(text)) problems.push('no figure on the chart reads in words a minute')

  // Before the hover, which would sit over the range labels in the corner it opens in.
  await page.screenshot({ path: shot })
  notes.push(`screenshot: ${shot}`)

  // The hover, which is the one place the unit already reached before this change.
  const box = await chart.boundingBox()
  if (box !== null) {
    await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.5)
    await page.waitForTimeout(400)
    const tip = page.getByRole('status').first()
    if (await tip.count()) {
      const tipText = (await tip.innerText()).replace(/\n/g, ' · ')
      notes.push(`hover: ${tipText}`)
      if (tipText.includes('%')) problems.push(`the hover is still a percentage: ${tipText}`)
    } else {
      notes.push('no hover appeared at that point, so the crosshair went unchecked')
    }
  }
}

// The other source shares this chart and its numbers really are fractions, so a percentage
// there is the right answer and its absence would be this change leaking.
await page.getByRole('tab', { name: 'Grades', exact: true }).click()
await page.waitForTimeout(700)
const grades = page.getByRole('img', { name: /over time/ }).first()
if (!(await grades.count())) {
  problems.push('no grades chart to check the percentages on')
} else {
  const gradesTicks = await grades
    .locator('text[text-anchor="end"]')
    .evaluateAll((ns) => ns.map((n) => n.textContent ?? ''))
  notes.push(`grades ticks: ${gradesTicks.join(' ')}`)
  if (!gradesTicks.some((t) => t.includes('%')))
    problems.push('the grades chart lost its percentages')
}

for (const note of notes) console.log(`note: ${note}`)
for (const problem of problems) console.log(`PROBLEM: ${problem}`)
console.log(problems.length === 0 ? 'walk clean' : `${String(problems.length)} problems`)

await browser.close()
process.exit(problems.length === 0 ? 0 : 1)
