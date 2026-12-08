// Builds src-tauri/icons from the rasters scripts/make-icons.mjs leaves in brand/build.
//
//   node scripts/make-icons.mjs && node scripts/make-desktop-icons.mjs
//
// Two passes, because `tauri icon` makes the whole set from one file and macOS wants a
// different file from everything else. Apple's grid puts the body of an icon at 824 of
// 1024 and leaves the rest transparent; the dock draws every icon at the same box, so a
// tile that fills its canvas comes out looking a quarter larger than its neighbours. A
// Windows .ico and the Store tiles are meant to go edge to edge, so they keep the
// full-bleed raster.
//
// The second pass writes to a scratch directory and only its .icns is kept. Doing this
// by hand is two commands and a copy, which is the kind of step that gets half done.
import { cpSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const build = join(root, 'brand', 'build')
const icons = join(root, 'src-tauri', 'icons')

// Through pnpm rather than a resolved binary: `tauri` is a workspace dev dependency and
// pnpm is what knows where it is. shell on Windows, where pnpm is a .cmd -- and the whole
// command as one string, because passing an args array alongside shell:true is what node
// warns about. The paths are this script's own, not anything a caller supplies.
function tauriIcon(source, output) {
  const done = spawnSync(`pnpm tauri icon "${source}" -o "${output}"`, {
    cwd: root,
    stdio: 'inherit',
    shell: true,
  })
  if (done.status !== 0) {
    throw new Error(`tauri icon failed for ${source} (exit ${String(done.status)})`)
  }
  // tauri icon makes a mobile set too, whether or not there is a mobile app to put it in.
  // This one ships desktop only, so the folders go rather than sitting in the tree as
  // artwork nothing reads.
  for (const platform of ['android', 'ios']) {
    rmSync(join(output, platform), { recursive: true, force: true })
  }
}

// Everything, from the full-bleed raster: the .ico, the Windows Store set, and the PNGs
// Linux and the tray read.
tauriIcon(join(build, 'icon-1024.png'), icons)

// And the .icns alone, from the inset one.
const scratch = mkdtempSync(join(tmpdir(), 'greatbook-icns-'))
try {
  tauriIcon(join(build, 'icon-1024-macos.png'), scratch)
  cpSync(join(scratch, 'icon.icns'), join(icons, 'icon.icns'))
  console.log('\nicon.icns taken from the inset raster; everything else from the full-bleed one')
} finally {
  rmSync(scratch, { recursive: true, force: true })
}
