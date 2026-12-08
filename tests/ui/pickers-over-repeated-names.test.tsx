import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { FilterPicker } from '@/ui/components/filter-picker'
import { NamePicker } from '@/ui/components/name-picker'
import { TooltipProvider } from '@/ui/components/ui/tooltip'

// Every list a teacher picks from, against names that repeat.
//
// The list underneath all of them tracks which row is highlighted by the row's value, so a
// row identified by what it says is a row that cannot be told from another saying the
// same. Two rows then carry the highlight at once and the keyboard acts on whichever comes
// first in the page, which is not the one the teacher arrowed onto.
//
// Names repeat in this app all the time and the code says so in its own comments: two
// children can share a last and first name, a class has three things called "Quiz 2" over
// a year, a framework re-imported brings codes it already had. Each picker is identified
// by an id now and searched by its words.
//
// Here as a pair of tests over the two shared pickers rather than one per call site,
// because what is being checked is the rule both follow.

const picked = (): void => undefined

function open(user: ReturnType<typeof userEvent.setup>, name: string) {
  return user.click(screen.getByRole('button', { name }))
}

describe('a picker over names that repeat', () => {
  it('highlights one row at a time, choosing from a list', async () => {
    const user = userEvent.setup()
    render(
      <TooltipProvider>
        <NamePicker
          options={[
            { id: 'a', name: 'Lovelace, Ada' },
            { id: 'b', name: 'Lovelace, Ada' },
          ]}
          value={undefined}
          placeholder="Choose one"
          label="Choose one"
          onPick={picked}
        />
      </TooltipProvider>,
    )

    await open(user, 'Choose one')
    const options = await screen.findAllByRole('option')
    expect(options).toHaveLength(2)
    expect(options.filter((o) => o.getAttribute('aria-selected') === 'true')).toHaveLength(1)
  })

  it('highlights one row at a time, narrowing a tab', async () => {
    const user = userEvent.setup()
    render(
      <TooltipProvider>
        <FilterPicker
          label="Student"
          forms={{ one: 'student', other: 'students' }}
          chosen={[]}
          onChange={picked}
          options={[
            { value: 'a', label: 'Lovelace, Ada' },
            { value: 'b', label: 'Lovelace, Ada' },
          ]}
        />
      </TooltipProvider>,
    )

    await open(user, 'Student')
    const options = await screen.findAllByRole('option')
    expect(options).toHaveLength(2)
    expect(options.filter((o) => o.getAttribute('aria-selected') === 'true')).toHaveLength(1)
  })

  // The other half of the rule everywhere: identifying a row by something other than its
  // words must not stop a teacher finding it by typing them.
  it('still finds a row by typing what it says', async () => {
    const user = userEvent.setup()
    render(
      <TooltipProvider>
        <NamePicker
          options={[
            { id: 'a', name: 'Lovelace, Ada' },
            { id: 'b', name: 'Diddley, Bo' },
          ]}
          value={undefined}
          placeholder="Choose one"
          label="Choose one"
          onPick={picked}
        />
      </TooltipProvider>,
    )

    await open(user, 'Choose one')
    await user.type(await screen.findByRole('combobox'), 'Diddley')
    const options = await screen.findAllByRole('option')
    expect(options.map((o) => o.textContent)).toEqual(['Diddley, Bo'])
  })
})
