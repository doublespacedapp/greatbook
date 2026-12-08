// Draws the Doublespaced square, which the delivered package does not contain.
//
//   node scripts/make-studio-tile.mjs
//
// The studio has a lockup and a compact wordmark and no icon, and a favicon needs one.
// A site that serves the product's blue pencil at the company's own root says the company
// is the product, which is the one thing the two-level structure exists to deny.
//
// So: the d of "double" and the s of "spaced", on two ruled lines with a line skipped
// between them. That is the lockup's joke compressed to two glyphs, the way the compact
// wordmark compresses it to one rule -- and two hairlines survive a 32px tile where the
// lockup's three do not.
//
// The letters are cut out of brand/assets/doublespaced-wordmark.svg rather than drawn.
// Nothing here invents a letterform, which is the rule the whole package is built on.
//
// The cutting is the awkward part. The export arrives with every glyph of a word merged
// into one <path>, so a letter is not addressable: it has to be found. Each path is split
// at its move commands into contours, every contour is measured by the browser's own
// getBBox -- which is exact, where parsing the numbers out of the curve would only be
// close -- and contours whose horizontal spans overlap are gathered back into a glyph.
// That is what puts the bowl of the d back together with its stem, and the counter back
// inside the bowl.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const here = dirname(fileURLToPath(import.meta.url))
const assets = join(here, '..', 'brand', 'assets')

const wordmark = readFileSync(join(assets, 'doublespaced-wordmark.svg'), 'utf8')

// The two words, in the order they are drawn: "double" first, then "spaced" under its own
// translate. The translate is kept because the second word's coordinates are relative to it.
const words = [
  ...wordmark.matchAll(/<g fill="currentColor"(?: transform="([^"]*)")?><path d="([^"]+)"/g),
]
if (words.length !== 2) throw new Error(`expected two words, found ${words.length}`)

const contoursOf = (d) =>
  d
    .split(/(?=M)/)
    .map((s) => s.trim())
    .filter(Boolean)

const browser = await chromium.launch()
const page = await browser.newPage()
await page.setContent('<svg id="s" xmlns="http://www.w3.org/2000/svg"></svg>')

// Measured in the path's own coordinates, with the word's transform deliberately left
// off, because what is emitted below is the path as it was written and not the transform
// around it. Applying the transform here and not there is what put the s ten units above
// its rule the first time this ran: the second word carries a translate of 19, so its
// measured box and its drawn box disagreed by exactly that.
const measure = async (contours) =>
  page.evaluate((paths) => {
    const svg = document.getElementById('s')
    return paths.map((d) => {
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path')
      p.setAttribute('d', d)
      svg.appendChild(p)
      const b = p.getBBox()
      return { d, x0: b.x, x1: b.x + b.width, y0: b.y, y1: b.y + b.height }
    })
  }, contours)

// Contours whose horizontal spans touch belong to the same letter. These are separated
// letters set in a monoline sans, so there is real space between one and the next and no
// kerning that makes two of them overlap.
const intoGlyphs = (boxes) => {
  const sorted = [...boxes].sort((a, b) => a.x0 - b.x0)
  const glyphs = []
  for (const box of sorted) {
    const last = glyphs.at(-1)
    if (last !== undefined && box.x0 <= last.x1 + 0.5) {
      last.parts.push(box)
      last.x1 = Math.max(last.x1, box.x1)
      last.y0 = Math.min(last.y0, box.y0)
      last.y1 = Math.max(last.y1, box.y1)
    } else {
      glyphs.push({ parts: [box], x0: box.x0, x1: box.x1, y0: box.y0, y1: box.y1 })
    }
  }
  return glyphs
}

const glyphs = []
for (const [, , d] of words) {
  const measured = await measure(contoursOf(d))
  // The first letter of each word: the d of double, the s of spaced.
  const first = intoGlyphs(measured)[0]
  if (first === undefined) throw new Error('no glyph found')
  glyphs.push({ first })
}
await browser.close()

const [dee, ess] = glyphs
console.log(
  `d: ${dee.first.x0.toFixed(2)}..${dee.first.x1.toFixed(2)} x ${dee.first.y0.toFixed(2)}..${dee.first.y1.toFixed(2)} (${dee.first.parts.length} contours)`,
)
console.log(
  `s: ${ess.first.x0.toFixed(2)}..${ess.first.x1.toFixed(2)} x ${ess.first.y0.toFixed(2)}..${ess.first.y1.toFixed(2)} (${ess.first.parts.length} contours)`,
)

// The square. 64 to match the product tile, and every measurement below is of that 64.
const CANVAS = 64
// Two rules, with the height of a skipped line between them. The d sits on the upper and
// the s on the lower, indented -- which is the lockup's arrangement with its empty middle
// rule implied by the gap rather than drawn.
//
// The two baselines are 28 apart against a 14 single spacing for letters this size, so
// the spacing is literally double and the empty line between them is the one the studio
// is named for. The weight is heavier than the ratio the lockup uses -- its rule is 6% of
// its ascender, which at this size would be a third of a unit and would vanish. A tile is
// not a logotype and 32px is where this has to survive.
const RULE_WEIGHT = 2.5
const BASELINE_1 = 28
const BASELINE_2 = 56
// The indent, as a share of the width. In the lockup it is set by standing the b of
// "double" over the p of "spaced"; there is no b and no p here, so it is the same
// proportion rather than the same construction: 1.15 em against a 4.33 em line.
const INDENT = 0.26

// How tall to draw the letters. The d is an ascender and the s is an x-height letter, so
// the d is what is scaled to and the s follows it at the ratio the typeface already has.
const ASCENDER = 20
const scale = ASCENDER / (dee.first.y1 - dee.first.y0)

const place = (glyph, baseline, left) => {
  // Moved so its own left edge lands on `left` and its own baseline -- its lowest ink, for
  // these two letters, neither of which descends -- lands on `baseline`.
  const dx = left - glyph.x0 * scale
  const dy = baseline - glyph.y1 * scale
  // One <path> holding every contour, not one path each. The counter of the d is cut out
  // of its bowl by the winding rule, and that only works while the two are subpaths of a
  // single shape: as separate elements the counter becomes its own filled blob painted
  // back over the hole, and the letter comes out solid.
  return (
    `<g transform="translate(${dx.toFixed(3)} ${dy.toFixed(3)}) scale(${scale.toFixed(5)})">` +
    `<path d="${glyph.parts.map((p) => p.d).join('')}"/>` +
    `</g>`
  )
}

const MARGIN = 6
const indent = MARGIN + (CANVAS - MARGIN * 2) * INDENT

const tile = (
  ink,
  paper,
) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CANVAS} ${CANVAS}" fill="none" role="img" aria-label="Doublespaced">
  <title>Doublespaced</title>
  <rect width="${CANVAS}" height="${CANVAS}" fill="${paper}"/>
  <g fill="none" stroke="${ink}" stroke-width="${RULE_WEIGHT}">
    <line x1="${MARGIN}" y1="${BASELINE_1}" x2="${CANVAS - MARGIN}" y2="${BASELINE_1}"/>
    <line x1="${MARGIN}" y1="${BASELINE_2}" x2="${CANVAS - MARGIN}" y2="${BASELINE_2}"/>
  </g>
  <g fill="${ink}">
${place(dee.first, BASELINE_1 - RULE_WEIGHT / 2, MARGIN + 1)}
${place(ess.first, BASELINE_2 - RULE_WEIGHT / 2, indent)}
  </g>
</svg>
`

// Black and white, because Doublespaced is. The dark twin is not a theme -- it is the same
// mark on the ground a browser in dark mode puts behind a favicon.
writeFileSync(join(assets, 'doublespaced-icon.svg'), tile('#1a1a1a', '#ffffff'))
writeFileSync(join(assets, 'doublespaced-icon-dark.svg'), tile('#ededed', '#1a1a1a'))
console.log('wrote doublespaced-icon.svg and doublespaced-icon-dark.svg')
