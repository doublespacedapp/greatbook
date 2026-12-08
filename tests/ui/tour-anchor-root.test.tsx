import { afterEach, describe, expect, it } from 'vitest'

import { anchorRoot, findAnchors } from '@/ui/tour/anchors'

// Which shell a tour stop is pointing into, when two of them are on screen.
//
// A tour that opens the sample class puts a second shell over the teacher's own, and the
// teacher's own stays mounted underneath -- both carrying every anchor name. Searching the
// whole document therefore found each name twice, and in document order the hidden one
// came first.
//
// Both symptoms of that were visible at once and neither looked like the same bug: the
// ring was drawn around the union of the pair, which is a box tall enough to span two
// shells, and the scroll brought the hidden copy into view while the sample class stayed
// exactly where it was.

const NAME = 'settings-copies'

function shell(inSandbox: boolean): HTMLElement {
  const host = document.createElement('div')
  if (inSandbox) host.setAttribute('data-sandbox', '')
  const anchored = document.createElement('section')
  anchored.setAttribute('data-tour', NAME)
  host.append(anchored)
  document.body.append(host)
  return host
}

afterEach(() => {
  document.body.replaceChildren()
})

describe('where a stop looks for what it points at', () => {
  it('is the whole document when only one shell is mounted', () => {
    shell(false)

    expect(anchorRoot()).toBe(document)
    expect(findAnchors(NAME, anchorRoot())).toHaveLength(1)
  })

  // The bug. Two shells, the same name in both, and the one that matters is on top.
  it('is the sample class alone while one is covering the screen', () => {
    shell(false)
    const sandbox = shell(true)

    expect(anchorRoot()).toBe(sandbox)
    const found = findAnchors(NAME, anchorRoot())
    expect(found).toHaveLength(1)
    expect(sandbox.contains(found[0] ?? null)).toBe(true)
  })

  // What the ring is drawn around. Two elements meant a rectangle spanning both, which is
  // why the boxes were too tall.
  it('never points at two shells at once', () => {
    shell(false)
    shell(true)

    expect(findAnchors(NAME, anchorRoot())).toHaveLength(1)
    // And the unscoped search is what it used to do, so this stays a real difference.
    expect(findAnchors(NAME)).toHaveLength(2)
  })

  it('goes back to the whole document once the sample class closes', () => {
    shell(false)
    const sandbox = shell(true)
    sandbox.remove()

    expect(anchorRoot()).toBe(document)
    expect(findAnchors(NAME, anchorRoot())).toHaveLength(1)
  })
})
