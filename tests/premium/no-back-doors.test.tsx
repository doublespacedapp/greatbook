import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import releaseWorkflow from '../../.github/workflows/release.yml?raw'
import { PaidOnly } from '@/ui/components/paid-only'

// The two ways the premium version could stop being paid for, neither of which is visible
// in a type and both of which would be quiet failures.
//
// This is not tidiness. Before the app sold anything there was a switch the owner flipped
// to turn the paid features on, reachable by a query string, a build flag and a line in
// the desktop settings file, and the release workflow set that flag on every build with a
// comment reminding somebody to delete it before selling anything. Selling a key while
// shipping any of that would make the key pointless, and nothing else would ever fail.

describe('no way to have the paid features for nothing', () => {
  it('ships no build flag that turns the paid features on', () => {
    // The flag itself, by name, because that is what somebody restoring it would write.
    expect(releaseWorkflow).not.toContain('VITE_PREMIUM_TESTING')
    // And the shape of it, in case it comes back under another name.
    expect(releaseWorkflow).not.toMatch(/PREMIUM.*TESTING|premium=test/i)
  })
})

describe('the line beside a switched-off paid control', () => {
  // The rule the app follows everywhere: a paid feature is drawn for every teacher and
  // switched off, and the control itself is inert. The purchase lives in Settings, in one
  // place, rather than growing a button beside every feature it unlocks -- so this line
  // must stay a sentence and never become something to press.
  it('is a sentence, not a way to buy anything', () => {
    render(<PaidOnly />)

    expect(screen.getByText('A premium feature.')).toBeVisible()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })
})
