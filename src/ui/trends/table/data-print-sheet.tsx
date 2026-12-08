import { type Table, textOf } from '@/domain/explore'

import { PrintSheet } from '../../print/print-sheet'

// The table on paper: every row, from the same Table the download is written from.
//
// The screen draws only the rows near the viewport, so what the browser would print from
// it is one screenful. This is the whole of what the teacher narrowed and ordered, in the
// columns they left on and the order they put them in -- which is the one definition
// they can check before they press, and the one the download already uses.
export function DataPrintSheet({ table, subtitle }: { table: Table; subtitle: string }) {
  return (
    <PrintSheet title={table.caption} subtitle={subtitle}>
      <table>
        <thead>
          <tr>
            {table.head.map((heading, at) => (
              <th
                key={`${heading}-${String(at)}`}
                scope="col"
                {...(table.numeric[at] === true ? { 'data-numeric': '' } : {})}
              >
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.body.map((cells, row) => (
            <tr key={row}>
              {cells.map((cell, at) => (
                <td key={at} {...(table.numeric[at] === true ? { 'data-numeric': '' } : {})}>
                  {textOf(cell)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </PrintSheet>
  )
}
