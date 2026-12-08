import { install } from '@/copy'

import type { Browser } from '../shell/which-browser'

// How to install the app, one browser at a time, as data.
//
// Data rather than components so that a browser added later is one more object in the list
// below and nothing else. The words themselves are in the install copy, and the argument
// for the order they put the icon and the menu in is there with them.

export type InstallStep = {
  // What the teacher does at this step, from the copy.
  text: string
  // The picture for this step, named as the file to drop into public/install. Left out
  // where words are enough. A missing file leaves the words: see the shot component.
  shot?: string
}

export type BrowserGuide = {
  // What the teacher would call this browser.
  name: string
  steps: readonly InstallStep[]
}

const chrome: BrowserGuide = {
  name: install.browser.chrome,
  steps: [
    { text: install.steps.findIcon, shot: 'chrome-address-bar.png' },
    { text: install.steps.clickInstallChrome, shot: 'chrome-install-dialog.png' },
    { text: install.steps.ownWindow },
  ],
}

const edge: BrowserGuide = {
  name: install.browser.edge,
  steps: [
    { text: install.steps.findIcon, shot: 'edge-address-bar.png' },
    { text: install.steps.clickInstallEdge, shot: 'edge-install-dialog.png' },
    { text: install.steps.ownWindow },
  ],
}

// Only the browsers the app runs in. Safari and Firefox never reach this: a browser that
// cannot be given a file to write to is turned away on the way in, because a gradebook
// kept in browser storage alone is not a gradebook that is being kept.
//
// A list rather than a lookup, so that adding a browser is adding one entry here and
// nothing anywhere else.
const guides: readonly { browser: Browser; guide: BrowserGuide }[] = [
  { browser: 'chrome', guide: chrome },
  { browser: 'edge', guide: edge },
]

export function guideFor(browser: Browser): BrowserGuide | undefined {
  return guides.find((one) => one.browser === browser)?.guide
}

// Every browser with a guide, so a teacher whose browser was guessed wrongly can pick
// their own. The guess comes from what the browser calls itself, which is not something to
// stake a teacher's afternoon on.
export function everyGuide(): readonly { browser: Browser; guide: BrowserGuide }[] {
  return guides
}
