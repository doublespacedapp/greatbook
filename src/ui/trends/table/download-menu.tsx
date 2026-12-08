import { Download } from 'lucide-react'
import { toast } from 'sonner'

import { explore, storage } from '@/copy'
import { type Table, tableToRows, toCsv, toSheet } from '@/domain/explore'
import { todayLocal } from '@/domain/dates'
import { fileSlug } from '@/domain/transfer'

import { Button } from '../../components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../../components/ui/dropdown-menu'
import { downloadBlob } from '../../lib/files'
import { sheetBlob } from '../../lib/sheet-file'

// Taking the table away.
//
// What downloads is what is on screen: narrowed, ordered, and in whichever shape the
// teacher has it in. That is the only definition they can check before they press, and it
// is the only one that cannot drift from what they were looking at -- both files are
// written from the same Table the renderer drew.
//
// The two choices are named by where the file is going rather than by what it is. A
// teacher choosing between .xlsx and .csv is being asked a question about zip archives.
export function DownloadMenu({
  table,
  className,
  rows,
}: {
  table: Table
  className: string
  // How many rows are going out, said above the two choices so the scope is visible before
  // the press rather than discovered in the file.
  rows: number
}) {
  const name = (extension: string) =>
    storage.table.fileName(fileSlug(className), fileSlug(table.caption), todayLocal(), extension)

  const spreadsheet = () => {
    const fileName = name('xlsx')
    void sheetBlob(toSheet(table, table.caption)).then((blob) => {
      downloadBlob(fileName, blob)
      // The name, because a download lands somewhere the app cannot see and "Saved" is not
      // something a teacher can go and look for.
      toast.success(explore.saved(fileName))
    })
  }

  const plainText = () => {
    const fileName = name('csv')
    // The byte order mark, and it matters. Excel on Windows reads a comma-separated file
    // without one as the system code page, which mangles every name with an accent in it
    // -- a guarantee of at least one broken name in a real classroom. It is added here
    // rather than in toCsv so that what the writer produces stays plain assertable text.
    downloadBlob(
      fileName,
      new Blob(['﻿', toCsv(tableToRows(table))], { type: 'text/csv;charset=utf-8' }),
    )
    toast.success(explore.saved(fileName))
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm">
          <Download aria-hidden />
          {explore.download}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="text-muted-foreground font-normal">
          {explore.whatGoesOut(rows)}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={spreadsheet}>{explore.forSpreadsheet}</DropdownMenuItem>
        <DropdownMenuItem onSelect={plainText}>{explore.asPlainText}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
