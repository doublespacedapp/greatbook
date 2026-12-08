// Opens the running app in a real browser and reports what the page actually does:
// console errors, control geometry, what sits on top of each control, and whether
// each dropdown opens. jsdom has no layout, so this is the only way to catch
// overlap, clipping, and stuck pointer-events.
//
//   pnpm dev                       (in another terminal)
//   node scripts/inspect-app.mjs [url] [width] [height] [screenshot.png]
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const width = Number(process.argv[3] ?? 1366)
const height = Number(process.argv[4] ?? 768)
const shot = process.argv[5] ?? 'app.png'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width, height } })
const problems = []
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`)
})
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))

await page.goto(url, { waitUntil: 'networkidle' })

// First run: take the sample class if it is offered.
const sample = page.getByText('Try a sample')
if (await sample.count()) {
  await sample.click()
  await page.waitForTimeout(700)
}
await page.waitForTimeout(400)

const report = { url, viewport: `${width}x${height}`, problems }

report.page = await page.evaluate(() => ({
  bodyPointerEvents: getComputedStyle(document.body).pointerEvents,
  rootFontSize: getComputedStyle(document.documentElement).fontSize,
  horizontalOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
}))

// For every control: where it is, and what the browser would actually hit there.
report.controls = await page.evaluate(() => {
  const nodes = [...document.querySelectorAll('[role="combobox"], button, [role="checkbox"]')]
  return nodes.slice(0, 40).map((el) => {
    const r = el.getBoundingClientRect()
    const cx = Math.round(r.left + r.width / 2)
    const cy = Math.round(r.top + r.height / 2)
    const top =
      cx >= 0 && cy >= 0 && cx < innerWidth && cy < innerHeight
        ? document.elementFromPoint(cx, cy)
        : null
    const name = el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 28) ?? ''
    return {
      name,
      rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
      offscreen: r.bottom > innerHeight || r.right > innerWidth || r.top < 0,
      covered:
        top === null
          ? 'outside the window'
          : el.contains(top) || top.contains(el)
            ? false
            : `${top.tagName}.${String(top.className).slice(0, 50)}`,
    }
  })
})

report.opens = []
for (const name of ['Quarter', 'Subject', 'Standard', 'Category', 'Header color']) {
  // A combobox or a button: the filters a teacher can choose several things in open a
  // popover from a plain button, since the searchable list inside it is the combobox.
  const combobox = page.getByRole('combobox', { name, exact: true })
  const trigger =
    (await combobox.count()) > 0 ? combobox : page.getByRole('button', { name, exact: true })
  if ((await trigger.count()) === 0) {
    report.opens.push({ name, result: 'no such control' })
    continue
  }
  try {
    await trigger.first().click({ timeout: 3000 })
    await page.waitForTimeout(250)
    const options = await page.locator('[role="option"]').count()
    report.opens.push({
      name,
      result: options > 0 ? `opened, ${options} options` : 'clicked, nothing opened',
    })
    await page.keyboard.press('Escape')
    await page.waitForTimeout(150)
  } catch (e) {
    report.opens.push({ name, result: `click failed: ${String(e).split('\n')[0]}` })
  }
}

await page.screenshot({ path: shot })
report.screenshot = shot
console.log(JSON.stringify(report, null, 2))
await browser.close()
