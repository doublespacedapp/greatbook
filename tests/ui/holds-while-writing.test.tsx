import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

// Which screens tell the app they are in the middle of something.
//
// The app goes and looks at the copies it keeps every minute or so and takes up work
// another computer did. A screen holding work the app has not been given yet -- a mark
// half typed, a panel half filled in -- has to say so, or that work is what gets replaced.
//
// Read from the source rather than driven through the interface, and that is the point: it
// is a roll call. The failure is silent -- a panel that does not hold looks exactly like
// one that does until the morning a copy lands underneath it -- so what is wanted is
// something that notices a screen nobody thought about.
//
// Derived rather than listed, which is the change that matters here. This was a list of
// the panels that had been found missing one at a time, by a teacher, and a list cannot
// notice the panel that is not on it: four editing surfaces were absent from it, including
// the assignment panel, which held through the grid that opened it and so did not hold at
// all through the two other screens that open the same editor.
//
// The rule: every editing surface that writes to the gradebook says so. An editing surface
// is a panel, an editor or a dialog -- the files named that way, which is the convention
// this app follows without exception -- and writing is useCommit. Anything else that holds
// a draft is named in EXTRA below, because a naming convention cannot find those.
const UI = 'src/ui'

function everyFileUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name).replaceAll('\\', '/')
    if (entry.isDirectory()) return everyFileUnder(path)
    return entry.isFile() && entry.name.endsWith('.tsx') ? [path] : []
  })
}

// The surfaces the convention finds: a file called a panel, an editor or a dialog that
// writes to the gradebook.
//
// One is exempt, and it has to say why here rather than quietly not matching: the
// standards panel writes, but every box it writes from belongs to the editor or the
// import dialog it opens, and both of those hold for themselves. What is left on the
// panel is which subject is showing and which groups are folded up, neither of which is
// work a teacher would lose.
const EXEMPT = ['src/ui/setup/standards-panel.tsx']

const editingSurfaces = everyFileUnder(UI)
  .filter((path) => /-(panel|editor|dialog)\.tsx$/.test(path))
  .filter((path) => readFileSync(path, 'utf8').includes('useCommit'))
  .filter((path) => !EXEMPT.includes(path))

// The ones the convention cannot find: a screen that holds a draft without being named
// like a panel. Each is here because it holds words that exist nowhere else until a blur.
const EXTRA = [
  'src/ui/calendar/day-marks.tsx',
  'src/ui/report-card/subject-section.tsx',
  'src/ui/lists/lists-grid.tsx',
  'src/ui/benchmarks/benchmark-grid.tsx',
  'src/ui/grid/score-grid.tsx',
]

describe('a screen holding work the app has not been given yet', () => {
  it('finds the editing surfaces rather than being told them', () => {
    // What makes the sweep worth anything: it really is looking at the panels. A glob that
    // matched nothing would pass every test below without reading a line.
    expect(editingSurfaces.length).toBeGreaterThan(10)
    expect(editingSurfaces).toContain('src/ui/grid/assignment-panel.tsx')
  })

  for (const path of [...editingSurfaces, ...EXTRA]) {
    it(`says so: ${path}`, () => {
      expect(readFileSync(path, 'utf8')).toContain('useHoldWhileBusy')
    })
  }
})
