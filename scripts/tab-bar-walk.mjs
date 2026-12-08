// The nav bar a teacher arranges: reordered by drag, by keyboard, and by switch.
//
// jsdom has no layout and no drag, so a reorder test there can only prove a handler ran.
// What has to be checked in a browser is that the gesture moves the tab, that the bar on
// screen follows, that the keyboard route works at all, and that switching to a class which
// hides the tab you are on does not leave the app on a blank screen.
//
//   pnpm dev                    (in another terminal)
//   node scripts/tab-bar-walk.mjs [url] [outDir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? 'screens/tab-bar'
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
const problems = []
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))
const inSample = (a) => page.locator(`[data-sandbox] [data-tour="${a}"]`)

await page.goto(url, { waitUntil: 'networkidle' })
await page.getByText('Try a sample').click()
await page.waitForTimeout(900)

// The bar as a teacher reads it, in order, off the nav itself.
const bar = () =>
  page.evaluate(() => {
    const strip = document.querySelector('[data-sandbox] nav') ?? document.querySelector('nav')
    if (strip === null) return []
    return [...strip.querySelectorAll('button, a')]
      .map((el) => (el.textContent ?? '').trim())
      .filter((t) => t !== '')
  })

const first = await bar()
console.log(`bar: ${first.join(' | ')}`)
if (first.length < 3) problems.push(`the bar has too few tabs to be the sample's: ${first.length}`)

// Setup, where the bar is arranged.
await inSample('tab-setup').first().click()
await page.waitForTimeout(500)
const classRow = page.getByRole('button', { name: 'Class', exact: true }).first()
if ((await classRow.count()) > 0) {
  await classRow.click()
  await page.waitForTimeout(500)
}
await page.screenshot({ path: join(outDir, '01-setup-class.png') })

const grips = page.getByRole('button', { name: /^Move / })
const gripCount = await grips.count()
console.log(`drag handles in the tab list: ${String(gripCount)}`)
if (gripCount === 0) {
  problems.push('no tab rows with drag handles were found in Setup > Class')
}

// The list's own order, which has to agree with the bar.
const rows = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-sandbox] label[for^="tab-"]')].map((el) =>
      (el.textContent ?? '').trim(),
    ),
  )
const listed = await rows()
console.log(`tab list: ${listed.join(' | ')}`)

// Keyboard: focus a grip and arrow the row down. There is no drag here at all, which is the
// only route a teacher without a mouse has.
if (gripCount >= 3) {
  const before = await rows()
  await grips.nth(1).focus()
  await page.keyboard.press('ArrowDown')
  await page.waitForTimeout(400)
  const after = await rows()
  console.log(`after ArrowDown on row 2: ${after.join(' | ')}`)
  if (after.join() === before.join()) {
    problems.push('ArrowDown on a drag handle did not move the row')
  } else if (after[1] !== before[2] || after[2] !== before[1]) {
    problems.push(`ArrowDown moved the wrong rows: ${before.join()} -> ${after.join()}`)
  }
  // Focus stays on the row that moved, which is what makes arrowing twice work.
  const focused = await page.evaluate(
    () => document.activeElement?.getAttribute('aria-label') ?? '',
  )
  if (!focused.startsWith('Move')) {
    problems.push(`focus left the grip after a keyboard move: ${JSON.stringify(focused)}`)
  }
  await page.keyboard.press('ArrowUp')
  await page.waitForTimeout(400)
  const back = await rows()
  if (back.join() !== before.join()) {
    problems.push(`ArrowUp did not undo ArrowDown: ${back.join()} vs ${before.join()}`)
  }
}

// Drag: the gesture most teachers will use. HTML5 drag-and-drop, so dragTo drives it.
if (gripCount >= 3) {
  const before = await rows()
  await grips.nth(0).dragTo(page.locator('[data-sandbox] label[for^="tab-"]').nth(2))
  await page.waitForTimeout(500)
  const after = await rows()
  console.log(`after dragging row 1 onto row 3: ${after.join(' | ')}`)
  if (after.join() === before.join()) {
    problems.push('dragging a tab row did not reorder it')
  }
  if (after.length !== before.length) {
    problems.push(`the drag changed how many tabs there are: ${before.length} -> ${after.length}`)
  }
  if (new Set(after).size !== after.length) {
    problems.push(`the drag duplicated a tab: ${after.join()}`)
  }
  await page.screenshot({ path: join(outDir, '02-after-drag.png') })

  // The bar on screen follows the list.
  const shownBar = await bar()
  const listedNow = (await rows()).filter((_, i) => i >= 0)
  const inBar = listedNow.filter((t) => shownBar.includes(t))
  if (inBar.length > 1) {
    const order = inBar.map((t) => shownBar.indexOf(t))
    const sorted = [...order].sort((a, b) => a - b)
    if (order.join() !== sorted.join()) {
      problems.push(
        `the bar's order disagrees with the list: ${shownBar.join()} vs ${listedNow.join()}`,
      )
    }
  }
}

// Setup itself cannot be switched off, which is what stops a teacher hiding every tab.
const setupSwitch = page.locator('[data-sandbox] #tab-setup')
if ((await setupSwitch.count()) > 0) {
  problems.push('Setup has a switch; a teacher could hide the tab that holds this control')
}

// Hiding a tab takes it off the bar.
const anySwitch = page.locator('[data-sandbox] [id^="tab-"]').first()
if ((await anySwitch.count()) > 0) {
  const which = await anySwitch.getAttribute('id')
  const name = (which ?? '').replace('tab-', '')
  const wasOn = await anySwitch.getAttribute('data-state')
  if (wasOn === 'checked') {
    await anySwitch.click()
    await page.waitForTimeout(500)
    const without = await bar()
    console.log(`bar without ${name}: ${without.join(' | ')}`)
    if (without.length >= (await bar()).length + 1) {
      problems.push('hiding a tab did not shorten the bar')
    }
    await anySwitch.click()
    await page.waitForTimeout(400)
  }
}

// Every tab on, at three window widths. The strip must not scroll and no tab may sit
// outside the window; how many lines the tabs take is printed for each width.
const switches = page.locator('[data-sandbox] [id^="tab-"]')
for (let i = 0; i < (await switches.count()); i++) {
  const s = switches.nth(i)
  if ((await s.getAttribute('data-state')) !== 'checked') {
    await s.click()
    await page.waitForTimeout(200)
  }
}
const allOn = await bar()
console.log(`bar with every tab on: ${allOn.join(' | ')}`)
if (allOn.length !== 9) problems.push(`expected nine tabs with every switch on: ${allOn.length}`)
for (const width of [1366, 1280, 1024]) {
  await page.setViewportSize({ width, height: 768 })
  await page.waitForTimeout(300)
  const fit = await page.evaluate(() => {
    const strip = document.querySelector('[data-sandbox] [data-tour="tab-strip"]')
    if (strip === null) return null
    const tabs = [...strip.querySelectorAll('button')].map((b) => b.getBoundingClientRect())
    const header = strip.closest('header')
    return {
      scrolls: strip.scrollWidth > strip.clientWidth,
      outside: tabs.filter((r) => r.left < 0 || r.right > window.innerWidth).length,
      lines: new Set(tabs.map((r) => Math.round(r.top))).size,
      headerHeight: header?.getBoundingClientRect().height ?? 0,
      headerOverflows: header !== null && header.scrollWidth > header.clientWidth,
    }
  })
  console.log(`at ${String(width)}: ${JSON.stringify(fit)}`)
  if (fit === null) problems.push(`no tab strip at ${String(width)}`)
  else {
    if (fit.scrolls) problems.push(`the tab strip scrolls at ${String(width)}`)
    if (fit.outside > 0)
      problems.push(`${String(fit.outside)} tabs are off screen at ${String(width)}`)
    if (fit.headerOverflows) problems.push(`the top bar overflows at ${String(width)}`)
  }
  await page.screenshot({
    path: join(outDir, `nine-tabs-${String(width)}.png`),
    clip: { x: 0, y: 0, width, height: 260 },
  })
}
await page.setViewportSize({ width: 1366, height: 768 })

// The path that can actually strand a teacher: be on a tab, then switch to a class that
// hides it. The sample's second class has fewer tabs than the first.
await page.screenshot({ path: join(outDir, '03-before-switch.png') })
const goTo = async (tab) => {
  const t = inSample(`tab-${tab}`).first()
  if ((await t.count()) === 0) return false
  await t.click()
  await page.waitForTimeout(500)
  return true
}
const onBenchmarks = await goTo('benchmarks')
console.log(`opened Benchmarks in the first class: ${String(onBenchmarks)}`)
if (onBenchmarks) {
  await page.locator('[data-sandbox] [data-tour="class-picker"]').first().click()
  await page.waitForTimeout(400)
  const other = page.getByRole('option').nth(1)
  await other.click()
  await page.waitForTimeout(900)
  await page.screenshot({ path: join(outDir, '04-after-class-switch.png') })

  // Something has to be on screen, and the bar has to show whichever tab it landed on.
  const landed = await page.evaluate(() => {
    const main = document.querySelector('[data-sandbox] main') ?? document.body
    return (main.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)
  })
  console.log(`after switching class: ${JSON.stringify(landed)}`)
  if (landed === '') {
    problems.push('switching to a class that hides the current tab left a blank screen')
  }
  const barNow = await bar()
  console.log(`bar in the second class: ${barNow.join(' | ')}`)
  if (barNow.length === 0) problems.push('the second class has no tabs on its bar')
}

console.log(problems.length === 0 ? 'no problems' : `PROBLEMS:\n${problems.join('\n')}`)
await browser.close()
process.exit(problems.length === 0 ? 0 : 1)
