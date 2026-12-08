import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it } from 'vitest'

import { VirtualGrid } from '@/ui/grid/shared/virtual-grid'

it('keeps footer summaries in the same column window as the header when scrolling', async () => {
  const columns = Array.from({ length: 200 }, (_, index) => `Column ${String(index)}`)
  render(
    <VirtualGrid
      label="Marks"
      scroller={{ 'data-testid': 'scroller' }}
      rows={['Student']}
      columns={columns}
      geometry={{ rowHeight: 40, columnWidth: 100, headerHeight: 40, leading: [200] }}
      rowKey={(row) => row}
      columnKey={(column) => column}
      renderLeadingHeader={() => 'Students'}
      renderColumnHeader={(column) => column}
      renderLeadingCell={(row) => row}
      renderCell={() => 'Mark'}
      renderFooter={({ columns: visible, gap }) => (
        <div data-testid="summaries" style={{ paddingLeft: gap }}>
          {visible.map((column) => (
            <span key={column}>{column}</span>
          ))}
        </div>
      )}
    />,
  )
  const footer = screen.getByTestId('summaries')
  const matchesHeader = () => {
    const headings = screen
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent)
      .filter((text) => text.startsWith('Column '))
    expect(Array.from(footer.children, (cell) => cell.textContent)).toEqual(headings)
    expect(headings.length).toBeGreaterThan(0)
    expect(headings.length).toBeLessThan(columns.length)
  }
  await waitFor(matchesHeader)
  const first = footer.firstElementChild?.textContent
  const scroller = screen.getByTestId('scroller')
  fireEvent.scroll(scroller, { target: { scrollLeft: 5000 } })
  await waitFor(() => {
    matchesHeader()
    expect(footer.firstElementChild?.textContent).not.toBe(first)
  })
})
