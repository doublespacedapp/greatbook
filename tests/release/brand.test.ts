import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { firstRun } from '@/copy'

import indexHtml from '../../index.html?raw'
import pkg from '../../package.json'
// Read as text rather than parsed, for the reason version.test.ts gives: a TOML parser
// would be a dependency bought for one line.
import cargoToml from '../../src-tauri/Cargo.toml?raw'
import tauriConf from '../../src-tauri/tauri.conf.json'
import viteConfig from '../../vite.config.ts?raw'

// The name is written down in seven places and, like the version, no two of them can be
// made to derive from a third: npm reads package.json, cargo reads Cargo.toml, Tauri
// reads tauri.conf.json to name the installed application, the browser reads the title in
// index.html, a Chromebook reads the manifest built in vite.config.ts, and the app itself
// reads src/copy. So they are asserted to agree instead.
//
// This exists because of what the rename from Gradebook found: version.test.ts pinned the
// version across three files and nothing pinned the name across any, so a rename that
// reached the interface and missed the packaging -- or the reverse -- passed `pnpm check`
// in silence and would have been discovered by a teacher, in an installer named for an
// application that no longer calls itself that.
//
// The updater endpoint is here for the same reason and a sharper one. It is compiled into
// every copy and read by copies already installed, so a wrong repository is not a build
// failure but a silent 404 answered to people who have already got the app.

const PRODUCT = 'Greatbook'

// Where releases are published, which is not where the site lives. The workflow sends the
// release to one repository and the rebuild request to the other; this is the first half.
const RELEASES_REPO = 'doublespacedapp/greatbook'

describe('the product name', () => {
  it('is the same in every file that states it', () => {
    expect(tauriConf.productName).toBe(PRODUCT)
    expect(tauriConf.app.windows[0]?.title).toBe(PRODUCT)
    expect(firstRun.appName).toBe(PRODUCT)
    expect(indexHtml).toContain(`<title>${PRODUCT}</title>`)
    expect(viteConfig).toContain(`name: '${PRODUCT}'`)
    expect(viteConfig).toContain(`short_name: '${PRODUCT}'`)
  })

  it('is the lower-cased name in the two package files', () => {
    // Lower case because both ecosystems want it that way, and separately from the
    // display name above so that changing one without the other is caught rather than
    // papered over by a case-insensitive comparison.
    expect(pkg.name).toBe(PRODUCT.toLowerCase())
    expect(/^\[package\][^[]*?^name = "([^"]+)"/m.exec(cargoToml)?.[1]).toBe(PRODUCT.toLowerCase())
  })
})

describe('the desktop identity', () => {
  it('is reverse-DNS of the domain the app ships from', () => {
    // Tauri derives the data directory from this, so it is also where a teacher's file
    // is kept by default. Changing it moves that, which is why it is worth pinning.
    expect(tauriConf.identifier).toBe('app.doublespaced.greatbook')
  })

  it('says who publishes it, which is not the same as what it is called', () => {
    expect(tauriConf.bundle.publisher).toBe('Doublespaced')
  })

  it('looks for updates in the repository the releases are published to', () => {
    const endpoints = tauriConf.plugins.updater.endpoints
    expect(endpoints).toHaveLength(1)
    expect(endpoints[0]).toBe(
      `https://github.com/${RELEASES_REPO}/releases/latest/download/latest.json`,
    )
  })
})

// The blue, and the files that carry it.
//
// This is the same argument as the name above, one layer down. The mark is drawn once in
// brand/assets and everything that ships is rendered from it, but nothing in the build
// checks that, and the last arrangement drifted in exactly the way an unchecked one does:
// public/icon.svg was filled #1f4e79 while the script that made the PNGs beside it filled
// #0b57d0, so the desktop icons were navy and the web icons were blue and the two were
// never seen together.
//
// #1f4e79 was not a token. It matched neither --primary nor anything else in the app, and
// it is asserted absent rather than merely different so that a file copied back in from
// wherever it survives is caught here.
const PRIMARY = '#0b57d0'
const RETIRED = '#1f4e79'

// Read off the disk rather than imported. `?raw` works for the files above and does not
// work for these two: the stylesheet goes through Tailwind, which in the test build hands
// back an empty string, and an empty string satisfies every assertion below in silence.
const read = (...where: string[]) => readFileSync(join(process.cwd(), ...where), 'utf8')
const appCss = read('src', 'index.css')
const appIcon = read('public', 'icon.svg')

// Taken out of the stylesheet rather than written down again, because the point is that
// they agree and a second literal here could only agree with itself.
const primaryToken = /^\s*--primary:\s*(#[0-9a-f]{6});/m.exec(appCss)?.[1]

describe('the blue', () => {
  it('is the app\u2019s own, in the stylesheet and in the icon', () => {
    expect(primaryToken).toBe(PRIMARY)
    expect(appIcon).toContain(PRIMARY)
  })

  it('is what the browser is told to paint the window furniture', () => {
    expect(indexHtml).toContain(`<meta name="theme-color" content="${PRIMARY}" />`)
    expect(viteConfig).toContain(`theme_color: '${PRIMARY}'`)
  })

  it('has no trace of the color that was never a token', () => {
    expect(appIcon).not.toContain(RETIRED)
    expect(indexHtml).not.toContain(RETIRED)
    expect(appCss).not.toContain(RETIRED)
  })
})

// Every icon the manifest promises. A missing one is not a build failure: the manifest is
// written from a literal in vite.config.ts and the browser simply skips what it cannot
// fetch, so a Chromebook would install the app with no icon and nothing would have said so.
describe('the icons the manifest names', () => {
  const shipped = [
    'icon.svg',
    'icon-192.png',
    'icon-512.png',
    'icon-maskable-512.png',
    'apple-touch-icon.png',
  ]

  it.each(shipped)('public/%s exists', (name) => {
    expect(existsSync(join(process.cwd(), 'public', name))).toBe(true)
  })

  it('are all listed in the manifest or the assets it precaches', () => {
    for (const name of shipped) expect(viteConfig).toContain(name)
  })
})
