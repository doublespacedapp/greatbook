import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { HoverHint } from '@/ui/components/hover-hint'
import { Button } from '@/ui/components/ui/button'
import { TooltipProvider } from '@/ui/components/ui/tooltip'

// The one surface everything the app says on hover goes through, so what it does with
// nothing, with one sentence, and with several lines is worth pinning down.
//
// The provider is mounted with no delay here, which is the wrapper's own default; the app
// mounts it at 300ms. Nothing in these assertions is about the wait.

function show(node: React.ReactNode) {
  render(<TooltipProvider>{node}</TooltipProvider>)
}

describe('a hover hint', () => {
  it('says one sentence', async () => {
    const user = userEvent.setup()
    show(
      <HoverHint hint="A to Z by last name">
        <button type="button">Sort</button>
      </HoverHint>,
    )
    await user.hover(screen.getByRole('button', { name: 'Sort' }))

    expect(await screen.findByRole('tooltip')).toHaveTextContent('A to Z by last name')
  })

  // Lines rather than one string with separators in it. This is the whole reason the
  // component exists rather than a title attribute.
  it('gives each line its own element', async () => {
    const user = userEvent.setup()
    show(
      <HoverHint hint={['Unit 1 math test', 'Due 12 Sep · 40 pts', 'M.1 Add within 20']}>
        <span>M.1</span>
      </HoverHint>,
    )
    await user.hover(screen.getByText('M.1'))

    const tip = await screen.findByRole('tooltip')
    for (const line of ['Unit 1 math test', 'Due 12 Sep · 40 pts', 'M.1 Add within 20'])
      expect(screen.getByText(line)).toBeInTheDocument()
    // Three separate nodes, not one string that happens to contain all three.
    expect(tip.querySelectorAll('span')).toHaveLength(3)
  })

  // Most of these are conditional -- a cell with no comment, an assignment with no
  // standards -- and a card holding nothing is worse than no card.
  it('renders the child alone when there is nothing to say', () => {
    show(
      <HoverHint hint={undefined}>
        <button type="button">Sort</button>
      </HoverHint>,
    )

    const button = screen.getByRole('button', { name: 'Sort' })
    expect(button).toBeInTheDocument()
    // No trigger wrapper and no state attribute: the child is rendered as it was written.
    expect(button.getAttribute('data-slot')).not.toBe('tooltip-trigger')
  })

  it('says nothing for an empty list of lines', () => {
    show(
      <HoverHint hint={[]}>
        <button type="button">Sort</button>
      </HoverHint>,
    )
    expect(screen.getByRole('button', { name: 'Sort' }).getAttribute('data-slot')).not.toBe(
      'tooltip-trigger',
    )
  })

  // A disabled control has `disabled:pointer-events-none`, so it reports no hover of its
  // own. The wrapper is what catches the pointer instead.
  it('still opens over a control that is switched off', async () => {
    const user = userEvent.setup()
    show(
      <HoverHint hint="Undo" wrapper>
        <Button disabled aria-label="Undo">
          U
        </Button>
      </HoverHint>,
    )

    const wrapper = screen.getByRole('button', { name: 'Undo' }).parentElement
    if (wrapper === null) throw new Error('no wrapper')
    await user.hover(wrapper)

    expect(await screen.findByRole('tooltip')).toHaveTextContent('Undo')
  })

  // A file path is one token with no spaces in it, and the card is capped at max-w-xs.
  // Without something telling it to break, the path ran out through the border -- which
  // is what a teacher saw on the backups folder in settings.
  it('lets a path with nothing to wrap at break anyway', async () => {
    const user = userEvent.setup()
    const path = 'C:\\Users\\Someone\\AppData\\Roaming\\Doublespaced\\Greatbook\\backups'
    show(
      <HoverHint hint={path}>
        <span>Where backups go</span>
      </HoverHint>,
    )
    await user.hover(screen.getByText('Where backups go'))

    const card = await screen.findByRole('tooltip')
    expect(card).toHaveTextContent(path)
    const lines = card.querySelector('div')
    expect(lines).toHaveClass('break-words')
  })

  it('adds no element of its own without the wrapper', () => {
    show(
      <HoverHint hint="Remove Quarter 1">
        <button type="button" aria-label="Remove Quarter 1" />
      </HoverHint>,
    )
    // asChild, so the trigger is the button itself: a th or a table cell stays where the
    // table put it.
    expect(screen.getByRole('button', { name: 'Remove Quarter 1' })).toHaveAttribute(
      'data-slot',
      'tooltip-trigger',
    )
  })
})
