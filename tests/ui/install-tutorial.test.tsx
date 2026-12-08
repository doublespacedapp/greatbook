import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { common, install } from '@/copy'
import { InstallTutorial } from '@/ui/install/install-tutorial'

// The tutorial ships without its pictures, and has to.
//
// Each step names a screenshot of a browser's own menus, which the app cannot draw and
// which go stale whenever a browser is redesigned, so they are dropped into public/install
// by hand. None of them exist yet: every release so far has gone out text-only, and the
// words were written to stand on their own for exactly that reason -- they say where the
// icon is, what it looks like, and which menu to use if it is not there.
//
// What makes that safe is the one behavior asserted here: a name with no file behind it
// leaves the words standing rather than showing a teacher a broken image. Nothing tested
// it until now, which meant the safety net under every screenshot-less release was itself
// unguarded, and would have failed silently -- a broken-image icon in a dialog whose whole
// job is to reassure somebody who is already stuck.

// jsdom is not Chrome or Edge, so the dialog cannot guess and opens on the chooser. That
// is the same screen a teacher on an unrecognized browser sees, so walking through it here
// is not a workaround.
async function openTutorialAtChrome() {
  const user = userEvent.setup()
  render(<InstallTutorial open onClose={() => undefined} />)

  await user.click(screen.getByRole('button', { name: install.browser.chrome }))
}

// From the document rather than from render's container, because the dialog is portaled to
// the body: the container holds the mount point and nothing that is actually on screen.
//
// Queried as an element rather than by role, because the screenshots are decorative and
// carry an empty alt, which is what keeps them out of the accessibility tree in the first
// place.
const shot = () => document.body.querySelector('img')

describe('the install tutorial', () => {
  it('shows the words for the first step', async () => {
    await openTutorialAtChrome()

    expect(screen.getByText(install.steps.findIcon)).toBeVisible()
  })

  it('removes a picture that cannot be loaded, and keeps the words', async () => {
    await openTutorialAtChrome()
    const picture = shot()
    // Thrown rather than asserted, because what follows needs the narrowing and neither a
    // cast nor a non-null assertion is allowed here.
    if (picture === null) throw new Error('the first step should carry a picture')

    // What a browser does when public/install holds no such file. jsdom never fetches, so
    // the failure is raised rather than waited for; the component cannot tell the
    // difference, because onError is all it ever sees.
    fireEvent.error(picture)

    expect(shot()).toBeNull()
    expect(screen.getByText(install.steps.findIcon)).toBeVisible()
  })

  it('carries no picture at all on the step that names none', async () => {
    const user = userEvent.setup()
    await openTutorialAtChrome()

    // The last step is about what happens after installing, so it has nothing to show.
    // Walked to rather than read off the list, because a step with no name reaching for
    // one would be a fault in the component and not in the data.
    while (screen.queryByText(install.steps.ownWindow) === null) {
      await user.click(screen.getByRole('button', { name: common.next }))
    }

    expect(shot()).toBeNull()
  })
})
