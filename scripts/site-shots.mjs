// Takes the screenshots the website publishes, straight into the site's own shots folder.
//
//   pnpm dev                    (in another terminal)
//   node scripts/site-shots.mjs [url] [outDir] [scale]
//
// This is scripts/screens.mjs pointed at a different job. That one walks every view to
// find what looks wrong and writes a report; this one takes a named, deliberate picture of
// each screen a page on the site talks about, and the filenames are what the prose links
// to, so renaming one here breaks an image there.
//
// Every shot is of the sample class, Room 14, which is the same invented class the guided
// tour runs against: the students and their work are made up, so nothing here can carry a
// real child's name onto a public page. That is a property worth keeping rather than
// rediscovering -- check the output before committing it.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const outDir = process.argv[3] ?? join('..', 'doublespaced', 'website', 'site', 'shots')

// Sharper than the page needs, because a screenshot is shown at most 52rem wide and a
// teacher reading it is as likely to be on a retina laptop as not. Two is the default
// rather than three: the file is published in a Pages artifact and the difference past
// this point is weight rather than detail.
const scale = Number(process.argv[4] ?? 2)

// A real laptop, and wide enough that the whole tab strip is on screen. At 1280 the tabs
// run into the tool buttons and Trends and Reports are simply not in the picture, which on
// a page describing those two tabs is the wrong picture to publish. Not the 1366x768 the
// QA script uses either: that is the window to find overflow in, and this is the window to
// be photographed in.
const width = 1600
const height = 900

mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({
  viewport: { width, height },
  deviceScaleFactor: scale,
})

const problems = []
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console: ${m.text()}`)
})
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))

await page.goto(url, { waitUntil: 'networkidle' })

// The sample class is offered on the first screen, beside the two answers to "is this a
// new gradebook or one you already have".
//
// It used to be a step further in, behind "Start a new gradebook", and this went that way
// too. When it was moved out to the way in -- so that someone deciding whether the app is
// for them is not made to say they are starting a gradebook first -- that click began
// navigating away from the one button this script needs, and the guard below stopped the
// whole run rather than photographing a wizard. Which is the guard working: the shots go
// on a public page and the alternative to stopping is publishing whatever was on screen.

const sample = page.getByRole('button', { name: 'Try a sample', exact: true })
if ((await sample.count()) === 0) {
  console.error('Nothing offered a sample class, so there is nothing safe to photograph.')
  console.error('Either the first run has been reworded, or this browser profile already')
  console.error('holds a gradebook -- in which case the shots would be of real students.')
  await browser.close()
  process.exit(1)
}
await sample.click()
await page.waitForTimeout(1200)

// Off with the sample class's own strip along the top.
//
// Not a tidying-up of something inconvenient: the strip is there to tell a teacher that
// this particular gradebook is a demonstration, and every screen under it is the ordinary
// app drawn from ordinary data. Leaving it in would put "nothing you see here is saved"
// across the top of a page selling a gradebook, which describes the sample class rather
// than the product. What is underneath is exactly what a teacher's own class looks like.
await page.addStyleTag({
  content: '[data-sandbox] > div:first-child { display: none !important; }',
})
await page.waitForTimeout(300)

const taken = []
const missed = []

// Named rather than numbered, because the name is what the site's prose asks for.
const shot = async (name) => {
  // The pointer is left wherever the last click put it, and the grid shows a tooltip for
  // whatever is under it -- so without this a shot of the whole class carries a stray
  // "Missing" bubble over somebody's row, from a cell nobody is pointing at.
  await page.mouse.move(width - 2, height - 2)
  await page.waitForTimeout(450)
  await page.screenshot({ path: join(outDir, `${name}.png`) })
  taken.push(name)
}

// Clicks something and takes a shot, or records that it could not and carries on. One
// control that has been renamed should cost one missing picture and a line in the report,
// not the other eleven.
const shotAfter = async (name, open) => {
  try {
    await open()
    await shot(name)
    return true
  } catch (error) {
    missed.push(`${name}: ${error.message.split('\n')[0]}`)
    return false
  }
}

const tab = (label) => page.getByRole('button', { name: label, exact: true }).click()

// The grid first, before any tab has been touched, because it is the screen the app opens
// on and the one the site leads with.
await shot('grid')

for (const [label, name] of [
  ['Benchmarks', 'benchmarks'],
  ['Behaviors', 'behaviors'],
  ['Contacts', 'contacts'],
  ['Trends', 'trends'],
  ['Reports', 'report-card'],
  ['Setup', 'setup'],
]) {
  await shotAfter(name, () => tab(label))
}

// The setup panels worth showing: what a class is graded on, and the standards tree that
// the grid filters by.
for (const [panel, name] of [
  ['Standards', 'standards'],
  ['Grading', 'grading'],
]) {
  await shotAfter(name, async () => {
    await tab('Setup')
    await page.getByRole('button', { name: panel, exact: true }).click()
  })
}

// The standards import, with a built-in set actually loaded rather than an empty dialog:
// the point being made on the site is that Common Core is already in there.
await shotAfter('standards-import', async () => {
  await tab('Setup')
  await page.getByRole('button', { name: 'Standards', exact: true }).click()
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await page.waitForTimeout(500)
  const set = page.getByText('Common Core: Math')
  if ((await set.count()) === 0) throw new Error('the built-in sets did not load')
  await set.first().click()
  await page.waitForTimeout(1400)
})
await page.keyboard.press('Escape')
await page.waitForTimeout(300)

// No shot of the Google Classroom import, deliberately.
//
// The part of it worth showing is the dry run -- the count of what would change, the
// students it could not match, the marks that disagree -- and none of that is on screen
// until a real CSV has been chosen. Before that it is an empty dialog over a dimmed page,
// which is a picture of nothing happening. The guide describes it in words instead.
// Adding it here means first inventing a Classroom export to feed it.

// Settings, which is where a key is pasted, so it belongs to the page that sells one.
await shotAfter('settings', async () => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.waitForTimeout(600)
})

console.log(`Wrote ${String(taken.length)} shots to ${outDir}`)
console.log(taken.map((name) => `  ${name}.png`).join('\n'))
if (missed.length > 0) {
  console.log('\nNot taken:')
  console.log(missed.map((line) => `  ${line}`).join('\n'))
}
if (problems.length > 0) {
  console.log('\nThe page complained while this ran:')
  console.log(
    problems
      .slice(0, 10)
      .map((line) => `  ${line}`)
      .join('\n'),
  )
}

await browser.close()
