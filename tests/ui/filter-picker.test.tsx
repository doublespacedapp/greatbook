import { useState } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { common } from '@/copy'
import { FilterPicker, type FilterOption } from '@/ui/components/filter-picker'
import { TooltipProvider } from '@/ui/components/ui/tooltip'

const subjects: FilterOption[] = [
  { value: 'sub-math', label: 'Math' },
  { value: 'sub-reading', label: 'Reading' },
  { value: 'sub-science', label: 'Science' },
]

// Controlled from outside, as every call site is: the store holds the choice and the
// picker is handed it back.
function setup(options: FilterOption[] = subjects, start: readonly string[] = []) {
  const seen: (readonly string[])[] = []
  function Harness() {
    const [chosen, setChosen] = useState(start)
    return (
      <FilterPicker
        label={common.subject}
        forms={common.counted.subjects}
        chosen={chosen}
        onChange={(next) => {
          seen.push(next)
          setChosen(next)
        }}
        options={options}
      />
    )
  }
  render(
    <TooltipProvider>
      <Harness />
    </TooltipProvider>,
  )
  return { seen, trigger: () => screen.getByRole('button', { name: common.subject }) }
}

describe('a filter several things can be chosen in', () => {
  it('keeps the list open while a second thing is ticked, and says how many', async () => {
    const user = userEvent.setup()
    const { seen, trigger } = setup()
    expect(trigger()).toHaveTextContent(common.all)

    await user.click(trigger())
    await user.click(await screen.findByRole('option', { name: 'Math' }))
    // The one name, not a count, while one thing is chosen.
    expect(trigger()).toHaveTextContent('Math')

    // Still open, which is the whole point: a teacher comparing two things should not have
    // to reopen the picker to name the second.
    await user.click(screen.getByRole('option', { name: 'Reading' }))
    expect(seen).toEqual([['sub-math'], ['sub-math', 'sub-reading']])
    expect(trigger()).toHaveTextContent('2 subjects')
  })

  it('reads the choices back in the order the list offers them, not the order they were ticked', async () => {
    const user = userEvent.setup()
    const { seen, trigger } = setup()
    await user.click(trigger())
    await user.click(await screen.findByRole('option', { name: 'Science' }))
    await user.click(screen.getByRole('option', { name: 'Math' }))
    // One narrowing has one shape: the selectors are memoized on their arguments and the
    // choice is written to disk, so bottom-up and top-down must not be two of them.
    expect(seen.at(-1)).toEqual(['sub-math', 'sub-science'])
  })

  it('offers the way back to everything only once something is chosen', async () => {
    const user = userEvent.setup()
    const { seen, trigger } = setup()
    await user.click(trigger())
    expect(screen.queryByRole('option', { name: common.all })).not.toBeInTheDocument()

    await user.click(await screen.findByRole('option', { name: 'Math' }))
    await user.click(screen.getByRole('option', { name: common.all }))
    expect(seen.at(-1)).toEqual([])
    expect(trigger()).toHaveTextContent(common.all)
  })

  it('unticks what was ticked', async () => {
    const user = userEvent.setup()
    const { seen, trigger } = setup(subjects, ['sub-math', 'sub-reading'])
    expect(trigger()).toHaveTextContent('2 subjects')
    await user.click(trigger())
    await user.click(await screen.findByRole('option', { name: 'Math' }))
    expect(seen.at(-1)).toEqual(['sub-reading'])
    expect(trigger()).toHaveTextContent('Reading')
  })

  it('shows the short form on the trigger where an option has one', async () => {
    const user = userEvent.setup()
    const { trigger } = setup([
      { value: 'std-1', label: '3.NBT.1  Round whole numbers', short: '3.NBT.1' },
      { value: 'std-2', label: '3.NBT.2  Add and subtract', short: '3.NBT.2' },
    ])
    await user.click(trigger())
    await user.click(await screen.findByRole('option', { name: /Round whole numbers/ }))
    expect(trigger()).toHaveTextContent('3.NBT.1')
    expect(trigger()).not.toHaveTextContent('Round whole numbers')
  })

  it('keeps a choice the options no longer offer when another is ticked', async () => {
    const user = userEvent.setup()
    // A child who has since left the roster: their option is gone, their narrowing is not.
    const { seen } = setup(subjects, ['sub-departed'])
    await user.click(screen.getByRole('button', { name: common.subject }))
    await user.click(await screen.findByRole('option', { name: 'Math' }))
    expect(seen.at(-1)).toEqual(['sub-math', 'sub-departed'])
  })

  it('narrows the list by what is typed', async () => {
    const user = userEvent.setup()
    const { trigger } = setup()
    await user.click(trigger())
    await user.type(await screen.findByPlaceholderText(common.subject), 'rea')
    await waitFor(() => {
      expect(screen.queryByRole('option', { name: 'Math' })).not.toBeInTheDocument()
    })
    expect(screen.getByRole('option', { name: 'Reading' })).toBeInTheDocument()
  })

  it('reads as All when the one thing chosen is no longer in the gradebook', () => {
    const { trigger } = setup(subjects, ['sub-deleted'])
    // Not the raw identifier, which is what a fallback to the key would put on screen.
    expect(trigger()).toHaveTextContent(common.all)
  })
})
