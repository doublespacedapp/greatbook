// Moves and resizes the mark inside every greatbook lockup, and refits the viewbox around
// the result.
//
//   node scripts/adjust-lockup-mark.mjs
//
// The delivered lockups set the mark to the height of the ascender and align it on the
// shared baseline, which is correct arithmetic and reads a shade small and a shade high
// against a word whose round letters overshoot that baseline at both ends. The three
// numbers below are the correction; they are the only thing here worth arguing with.
//
// The adjustment is a wrapper around the mark's existing group rather than an edit to its
// numbers. Growing a group by editing its scale also moves it, because scaling happens
// about the origin and the mark is nowhere near the origin -- so this scales about the
// mark's own center, which is what "a bit larger" means, and then moves it.
//
// The viewbox is then recomputed rather than left alone. It is the clear space: the
// identity fixes a 4-unit margin on every side, measured from the geometry box expanded by
// half of each stroke's width, because getBBox reports geometry and ignores stroke. Left
// as delivered, a mark grown and pushed down-left would have its round cap sheared flat by
// the edge of its own viewport.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const assets = join(dirname(fileURLToPath(import.meta.url)), '..', 'brand', 'assets')

// In units of the shared 46-unit em, where the ascender is 34.5. So a unit is about a
// thirtieth of the height of the word.
//
// Down, because the mark is set to the ascender and aligned on the shared baseline, and a
// word whose round letters overshoot that baseline at both ends makes a mark obeying it
// exactly sit high. Right, because the viewbox is refitted afterwards: the mark is the
// leftmost ink in every one of these, so moving it right does not move it within the
// finished file -- it closes the gap between the mark and the word, which is what a larger
// mark needs if the two are to read as one object.
//
// Overridable from the command line while the numbers are being settled:
//   node scripts/adjust-lockup-mark.mjs [grow] [right] [down]
const GROW = Number(process.argv[2] ?? 1.14)
const MOVE_RIGHT = Number(process.argv[3] ?? 3.4)
const MOVE_DOWN = Number(process.argv[4] ?? 3.0)

// The clear space the identity fixes, on all four sides.
const MARGIN = 4

const files = readdirSync(assets).filter((f) => /^greatbook-lockup.*\.svg$/.test(f))

const browser = await chromium.launch()
const page = await browser.newPage()

for (const file of files) {
  const path = join(assets, file)
  let svg = readFileSync(path, 'utf8')

  // The mark is the first group after the root, and the word follows it. Matched by its
  // exact delivered transform so that running this twice does not compound: once adjusted,
  // the string is no longer there to match.
  const DELIVERED = '<g transform="translate(-1.95 -5.99) scale(0.85)">'
  if (!svg.includes(DELIVERED)) {
    console.log(`${file}: already adjusted, or not the shape this expects -- skipped`)
    continue
  }

  // Where the mark sits now, so it can be grown about its own middle.
  const box = await page.evaluate(
    ([source]) => {
      document.body.innerHTML = source
      const svgEl = document.querySelector('svg')
      const mark = svgEl.querySelector('g')
      const b = mark.getBBox()
      return { x: b.x, y: b.y, width: b.width, height: b.height }
    },
    [svg],
  )
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2

  const wrapper =
    `<g transform="translate(${MOVE_RIGHT.toFixed(3)} ${MOVE_DOWN.toFixed(3)}) ` +
    `translate(${cx.toFixed(3)} ${cy.toFixed(3)}) scale(${GROW}) ` +
    `translate(${(-cx).toFixed(3)} ${(-cy).toFixed(3)})">`

  // Closed where the mark's group closes, not at the end of the document. The mark's group
  // is the only one opened on a line of its own, and the only one closed on a line of its
  // own -- every group inside it opens and closes within a single line, and the word that
  // follows does too. Closing at </svg> instead wraps the word as well, which scaled the
  // whole lockup by 1.14 and made the viewbox 313 wide against a word that had not moved.
  const CLOSE = '\n  </g>\n'
  const at = svg.indexOf(CLOSE, svg.indexOf(DELIVERED))
  if (at === -1) throw new Error(`${file}: cannot find where the mark's group closes`)

  svg =
    svg.slice(0, at + CLOSE.length).replace(DELIVERED, wrapper + DELIVERED) +
    '  </g>\n' +
    svg.slice(at + CLOSE.length)

  // Refit the viewbox around everything that is now drawn, stroke included. getBBox takes
  // the stroke into account only when asked, and the leftmost ink in every one of these is
  // the round cap of the drawn line -- exactly the thing that gets sheared if it is not.
  const fitted = await page.evaluate(
    ([source, margin]) => {
      document.body.innerHTML = source
      const svgEl = document.querySelector('svg')
      const all = svgEl.querySelectorAll('path, line')
      let x0 = Infinity
      let y0 = Infinity
      let x1 = -Infinity
      let y1 = -Infinity
      // Element user space to the root's own coordinate system, which is what a viewbox is
      // written in. getCTM would be the obvious call and is the wrong one: for a child it
      // already includes the root's viewbox transform, so the numbers come out multiplied
      // by whatever size the browser happened to lay the drawing out at. Going through the
      // screen and back out again cancels exactly that.
      const toRoot = svgEl.getScreenCTM().inverse()
      for (const el of all) {
        const b = el.getBBox({ stroke: true })
        const m = toRoot.multiply(el.getScreenCTM())
        for (const [px, py] of [
          [b.x, b.y],
          [b.x + b.width, b.y + b.height],
        ]) {
          const p = new DOMPoint(px, py).matrixTransform(m)
          x0 = Math.min(x0, p.x)
          y0 = Math.min(y0, p.y)
          x1 = Math.max(x1, p.x)
          y1 = Math.max(y1, p.y)
        }
      }
      return [x0 - margin, y0 - margin, x1 - x0 + margin * 2, y1 - y0 + margin * 2]
    },
    [svg, MARGIN],
  )

  const viewBox = fitted.map((n) => Number(n.toFixed(2))).join(' ')
  svg = svg.replace(/viewBox="[^"]*"/, `viewBox="${viewBox}"`)

  writeFileSync(path, svg)
  console.log(`${file}: viewBox ${viewBox}`)
}

await browser.close()
