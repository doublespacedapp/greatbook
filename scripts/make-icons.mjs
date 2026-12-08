// Renders the app icon to PNG at the sizes a web app manifest and an installer want.
//
//   node scripts/make-icons.mjs
//
// The tiles it renders are brand/assets/greatbook-icon-tile.svg and its maskable twin,
// which are also what public/icon.svg is a copy of. There is one drawing and everything
// here comes out of it.
//
// This used to redraw the mark procedurally in JavaScript rather than rasterize the SVG,
// with a hand-rolled PNG encoder underneath it. That is how the two came to disagree: the
// SVG filled #1f4e79 and the encoder filled #0b57d0, so the desktop icons shipped navy
// and the web icons shipped blue and nothing compared them. The pencil's curve and its
// round caps could not be re-implemented that way in any case.
//
// Playwright does the rasterizing because it is already a dependency and already drives
// scripts/site-shots.mjs. A Chromium that renders the app is a Chromium that renders the
// app's icon exactly as a browser tab will.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const assets = join(root, 'brand', 'assets')
const publicDir = join(root, 'public')
// Sizes nothing ships as a file of its own, but that `pnpm tauri icon` reads to make the
// .ico, the .icns and the Windows Store set. Gitignored.
const buildDir = join(root, 'brand', 'build')

// The tiles are drawn square, and the rounding is put on here rather than into the
// drawing, because whether a rounded corner is right depends entirely on who is showing
// the icon.
//
// Rounded, because nothing masks these: the browser tab, the PWA icons a launcher shows
// as given, and the macOS .icns -- macOS has never rounded an app icon for you, so a flat
// square there is the one that looks wrong.
//
// Rounding is not the whole of what macOS wants, though, and for a long time this file
// treated it as if it were. See INSET below.
//
// Square, because these are masked and a corner drawn underneath the mask shows: the
// maskable icon, which Android crops to a circle and backs with its own tile, and
// apple-touch-icon, which iOS rounds itself. Pre-rounding that one notches its corners.
const TILE = readFileSync(join(assets, 'greatbook-icon-tile.svg'), 'utf8')
// More padding, not the same file smaller. A maskable icon may be cropped to a circle of
// 80% diameter, and on the standard tile both the plus and the drawn line's tail cross it.
const MASKABLE = readFileSync(join(assets, 'greatbook-icon-maskable.svg'), 'utf8')

// 12 of 64, which is the radius the app wore before this mark and close enough to the
// platforms' own: iOS is a touch rounder, Windows 11 a touch squarer.
const RADIUS = 12 / 64

// What macOS asks for and nothing else does. Apple's icon grid puts the body of an app
// icon at 824 of 1024 and leaves the rest transparent, and the dock draws every icon at
// the same box: a tile that fills its canvas is not a bigger canvas, it is an app that
// looks a quarter larger than everything beside it. That is what a teacher testing the
// build saw. Windows is untouched by this -- a .ico and the Store tiles are meant to go
// edge to edge -- so the inset raster exists only to make the .icns.
const MACOS_BODY = 824 / 1024
// Of the body, not of the canvas: Apple's corner is about 22.4% of the icon's width,
// rounder than the 18.75% the other platforms get here.
const MACOS_RADIUS = 0.224

const wanted = [
  { dir: publicDir, name: 'icon-192.png', size: 192, svg: TILE, rounded: true },
  { dir: publicDir, name: 'icon-512.png', size: 512, svg: TILE, rounded: true },
  { dir: publicDir, name: 'icon-maskable-512.png', size: 512, svg: MASKABLE, rounded: false },
  { dir: publicDir, name: 'apple-touch-icon.png', size: 180, svg: TILE, rounded: false },
  // What `pnpm tauri icon` reads for the .ico and the Windows Store set. Rounded, which
  // on a Windows taskbar is unremarkable.
  { dir: buildDir, name: 'icon-1024.png', size: 1024, svg: TILE, rounded: true },
  // And what it reads for the .icns alone. Same drawing, inset to Apple's grid.
  { dir: buildDir, name: 'icon-1024-macos.png', size: 1024, svg: TILE, rounded: true, inset: true },
]

mkdirSync(buildDir, { recursive: true })

const browser = await chromium.launch()
// deviceScaleFactor 1 and a viewport the exact size of the icon: the screenshot is then
// the icon and not a scaled copy of it, whatever the machine this runs on is set to.
const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } })

for (const { dir, name, size, svg, rounded, inset } of wanted) {
  await page.setViewportSize({ width: size, height: size })
  // The drawing's own size, which is the canvas everywhere but macOS, and the margin that
  // centres it when it is smaller than the canvas.
  const body = Math.round(size * (inset === true ? MACOS_BODY : 1))
  const margin = Math.round((size - body) / 2)
  const radius = rounded ? Math.round(body * (inset === true ? MACOS_RADIUS : RADIUS)) : 0
  // The SVG inline in a page with no margin and no background of its own, and the corners
  // taken off in CSS so the drawing itself stays square. The page stays the size of the
  // icon and the drawing is placed within it, so the margin ends up as transparency in
  // the file rather than as a smaller file.
  await page.setContent(
    `<style>html,body{margin:0;padding:0;background:transparent}` +
      `svg{display:block;width:${body}px;height:${body}px;margin:${margin}px;` +
      `border-radius:${radius}px}</style>${svg}`,
  )
  await page.screenshot({
    path: join(dir, name),
    omitBackground: true,
    clip: { x: 0, y: 0, width: size, height: size },
  })
  console.log(`wrote ${name} at ${size}${inset === true ? ` (body ${body})` : ''}`)
}

await browser.close()

// The favicon, which is the tile with its corners taken off and is therefore generated
// here rather than copied. A browser tab masks nothing, so the rounding has to be in the
// file; and it is a clip rather than a rounded <rect> so that the blue ground and the
// white mark are both cut by the same curve.
const favicon = TILE.replace(
  '<rect width="64" height="64"',
  `<clipPath id="tile"><rect width="64" height="64" rx="${(RADIUS * 64).toFixed(0)}"/></clipPath>` +
    '<g clip-path="url(#tile)"><rect width="64" height="64"',
).replace('</svg>', '</g>\n</svg>')
writeFileSync(join(publicDir, 'icon.svg'), favicon)
console.log('wrote icon.svg')

console.log('\nNext, if the desktop icons need it too:')
console.log('  node scripts/make-desktop-icons.mjs')
