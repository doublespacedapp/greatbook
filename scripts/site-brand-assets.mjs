// Renders the brand assets the website needs and cannot make for itself, straight into
// the site's own brand folder.
//
//   node scripts/site-brand-assets.mjs [outDir]
//
// The website has no image tooling at all -- site/build.mjs is marked, one pass, no
// framework -- and these are rasters. They are made here because this is where the
// drawings live and where Playwright already is, the same arrangement site-shots.mjs
// already uses for the screenshots.
//
// Three kinds of thing, two identities each:
//
//   the share card   what a link looks like pasted into a staff room chat. Until now
//                    every page on the site unfurled the same screenshot of the product's
//                    grid -- including the company's own page, which advertised its
//                    product when someone shared the company.
//   apple-touch      what a home screen shows when someone saves the page to it. There
//                    was none, so iOS took a blurry screenshot of the page instead.
//   favicon-32       for anything that will not take the SVG.
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const here = dirname(fileURLToPath(import.meta.url))
const assets = join(here, '..', 'brand', 'assets')
const outDir = process.argv[2] ?? join(here, '..', '..', 'doublespaced', 'website', 'site', 'brand')

const read = (name) => readFileSync(join(assets, name), 'utf8')

// What every service that unfurls a link expects. Anything else is letterboxed or cropped
// by whoever is showing it, and they do not agree with each other about which.
const CARD = { width: 1200, height: 630 }

// The paper the identity is drawn on, and the app's own background. Not pure white: a card
// is shown against a chat window that is usually white already, and an edge is worth
// having.
const PAPER = '#faf9f7'
const INK = '#1a1a1a'
const QUIET = '#5a5a5a'

// The rules, which are the studio's device and the one thing in this identity that does
// more work on a page than it can inside a logo. A card is a page.
const ruled = (top, count, gap) =>
  Array.from(
    { length: count },
    (_, i) =>
      `<div style="position:absolute;left:0;right:0;top:${top + i * gap}px;height:2px;background:${INK};opacity:.07"></div>`,
  ).join('')

const cards = [
  {
    name: 'card-greatbook.png',
    // The two-tone, because a card is exactly the place a coined name needs to teach
    // someone how to take it apart. The themed file falls back to the light blue when no
    // --gb-accent is set, which is what is wanted here: a card has no theme.
    body: `
      ${ruled(0, 14, 46)}
      <div style="position:relative;display:flex;flex-direction:column;align-items:center;gap:34px">
        <div style="width:620px">${read('greatbook-lockup-twotone.svg')}</div>
        <p style="margin:0;font:400 30px/1.4 ui-sans-serif,system-ui,'Segoe UI',sans-serif;color:${QUIET}">
          A gradebook for teachers, kindergarten through twelfth
        </p>
      </div>`,
  },
  {
    name: 'card-doublespaced.png',
    // The three-rule lockup, which is the primary studio mark and is almost never given
    // the room it needs: it is 253 by 152 units and its minimum is 160px wide. A card is
    // the one surface on the whole site where that is not a problem.
    body: `
      <div style="position:relative;display:flex;flex-direction:column;align-items:center;gap:40px">
        <div style="width:430px">${read('doublespaced-lockup.svg')}</div>
        <p style="margin:0;font:400 30px/1.4 ui-sans-serif,system-ui,'Segoe UI',sans-serif;color:${QUIET}">
          Software for teachers
        </p>
      </div>`,
  },
]

// The square marks, at the sizes a home screen and an old browser ask for. The company's
// tile is the d and the s on their rules; the product's is the pencil on its blue.
const squares = [
  { name: 'apple-touch-greatbook.png', size: 180, svg: 'greatbook-icon-tile.svg' },
  { name: 'apple-touch-doublespaced.png', size: 180, svg: 'doublespaced-icon.svg' },
  { name: 'favicon-greatbook.png', size: 32, svg: 'greatbook-icon-tile.svg' },
  { name: 'favicon-doublespaced.png', size: 32, svg: 'doublespaced-icon.svg' },
]

mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch()

for (const { name, body } of cards) {
  const page = await browser.newPage({ viewport: CARD })
  await page.setContent(
    `<style>
       html,body{margin:0;padding:0}
       body{width:${CARD.width}px;height:${CARD.height}px;background:${PAPER};color:${INK};
            display:grid;place-items:center;overflow:hidden;position:relative}
       svg{display:block;width:100%;height:auto}
     </style>${body}`,
  )
  await page.screenshot({ path: join(outDir, name) })
  await page.close()
  console.log(`wrote ${name} at ${CARD.width}x${CARD.height}`)
}

for (const { name, size, svg } of squares) {
  const page = await browser.newPage({ viewport: { width: size, height: size } })
  await page.setContent(
    `<style>html,body{margin:0;padding:0}svg{display:block;width:${size}px;height:${size}px}</style>` +
      read(svg),
  )
  await page.screenshot({ path: join(outDir, name) })
  await page.close()
  console.log(`wrote ${name} at ${size}`)
}

await browser.close()
