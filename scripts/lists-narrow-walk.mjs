// Walks the Lists grid's search and category filter, and the grouped view opening on the
// list last edited on the grid, in a real browser over the sample class.
//
// The unit tests cover each rule. What this adds is that a teacher reaches them by clicking:
// the toolbar draws both controls beside the layout switch, the windowed grid redraws its
// headers when the columns narrow, and the List dropdown reads the list the teacher last
// worked in once the switch is pressed.
//
//   pnpm dev                                (in another terminal)
//   node scripts/lists-narrow-walk.mjs [url] [prefix]
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const prefix = process.argv[3] ?? 'lists-narrow'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } })
const problems = []
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console error: ${m.text()}`)
})
page.on('pageerror', (e) => {
  problems.push(`pageerror: ${e.message}`)
})
const say = (what) => {
  console.log(what)
}

await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 })
const sample = page.getByText('Try a sample')
await sample.first().waitFor({ timeout: 30000 })
await sample.first().click()
await page.waitForTimeout(900)

await page.getByRole('button', { name: 'Lists', exact: true }).first().click()
await page.locator('[data-lists-scroller]').waitFor({ state: 'attached', timeout: 20000 })
await page.locator('[role="rowheader"]').first().waitFor({ state: 'attached', timeout: 20000 })

const headings = async () =>
  page.locator('[data-lists-scroller] [role="columnheader"]').evaluateAll((cells) =>
    cells
      .slice(1)
      .map((c) => (c.textContent ?? '').replace(/\s+/g, ' ').trim())
      .filter((t) => t !== ''),
  )
const expectColumns = async (what, wanted) => {
  await page.waitForTimeout(300)
  const seen = await headings()
  const names = wanted.filter((w) => seen.some((s) => s.includes(w)))
  say(`${what}: ${seen.join(' | ')}`)
  if (names.length !== wanted.length || seen.length !== wanted.length)
    problems.push(`${what}: wanted ${wanted.join(', ')}, saw ${seen.join(', ')}`)
}

await expectColumns('every list', [
  'Table group',
  'Permission slip',
  'Star student turns',
  'Reading buddy',
])

// ---------------------------------------------------------------------------- the search
const search = page.getByLabel('Search', { exact: true })
await search.fill('slip')
await expectColumns('searching "slip"', ['Permission slip'])
await page.screenshot({ path: `${prefix}-search.png` })
await search.fill('')

// ------------------------------------------------------------------- the category filter
await page.getByRole('button', { name: 'Category' }).click()
await page.getByRole('option', { name: 'Seating charts' }).click()
await page.keyboard.press('Escape')
await expectColumns('filed under Seating charts', ['Table group'])
await page.screenshot({ path: `${prefix}-category.png` })

// Back to every list, through the picker's own way back.
await page.getByRole('button', { name: 'Category' }).click()
await page.getByRole('option', { name: 'All' }).click()
await page.keyboard.press('Escape')
await expectColumns('every list again', [
  'Table group',
  'Permission slip',
  'Star student turns',
  'Reading buddy',
])

// ------------------------------------------------- the grouped view follows the last edit
const showAs = page.getByRole('group', { name: 'Show lists as' })
const whichList = async () =>
  ((await page.getByRole('combobox', { name: 'List' }).textContent()) ?? '').trim()

// An answer in Star student turns, typed through the cell's own editor.
const pencil = page.getByRole('button', { name: /^Edit Star student turns/ }).first()
await pencil.click()
await page.keyboard.type('2')
await page.keyboard.press('Enter')
await page.waitForTimeout(200)
await showAs.getByRole('button', { name: 'List' }).click()
await page.getByRole('combobox', { name: 'List' }).waitFor({ timeout: 10000 })
say(`after typing in Star student turns, the grouped view shows: ${await whichList()}`)
if (!(await whichList()).includes('Star student turns'))
  problems.push('the grouped view did not open on the list just answered')
await page.screenshot({ path: `${prefix}-grouped.png` })

// And a column header, which opens the list's settings.
await showAs.getByRole('button', { name: 'Grid' }).click()
await page.locator('[role="rowheader"]').first().waitFor({ state: 'attached', timeout: 20000 })
const header = page.locator('[role="columnheader"]').filter({ hasText: 'Reading buddy' }).first()
const heading = header.getByRole('button').filter({ hasText: 'Reading buddy' }).first()
await heading.click()
await page.waitForTimeout(300)
await page.keyboard.press('Escape')
await showAs.getByRole('button', { name: 'List' }).click()
await page.getByRole('combobox', { name: 'List' }).waitFor({ timeout: 10000 })
say(`after opening Reading buddy's settings, the grouped view shows: ${await whichList()}`)
if (!(await whichList()).includes('Reading buddy'))
  problems.push('the grouped view did not open on the list whose settings were opened')

// The grouped view draws neither control.
if ((await page.getByLabel('Search', { exact: true }).count()) > 0)
  problems.push('the search box is on the grouped view')

await browser.close()
if (problems.length > 0) {
  console.log('\nPROBLEMS')
  for (const p of problems) console.log(`  ${p}`)
  process.exit(1)
}
console.log('\nno problems')
