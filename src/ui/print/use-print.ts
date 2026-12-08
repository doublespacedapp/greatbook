import { useEffect, useState } from 'react'

import { printThisPage } from '@/shell'

// Printing a sheet that is in the page only while it prints.
//
// The grids are windowed: only the rows and columns near the viewport are in the DOM, so
// what the browser would print from the screen is one screenful of a class. Each view
// instead mounts a plain sheet of its whole model -- see PrintSheet -- while `printing` is
// set. print() sets it; the effect runs once React has committed the sheet, asks the shell
// to print, and clears it when the browser says printing is over.
//
// afterprint is the browser's own signal, and in a browser window it fires whether the
// dialog printed or was cancelled. Whether it fires after the Mac app's webview.print()
// -- the path printThisPage takes there -- is unverified. The fallback below clears the
// flag a minute later either way, and a sheet left mounted that long costs nothing: it is
// hidden on screen and only a print would show it.
export function usePrint(): { printing: boolean; print: () => void } {
  const [printing, setPrinting] = useState(false)

  useEffect(() => {
    if (!printing) return
    const done = () => {
      setPrinting(false)
    }
    globalThis.addEventListener('afterprint', done)
    const fallback = setTimeout(done, FALLBACK_MS)
    void printThisPage()
    return () => {
      globalThis.removeEventListener('afterprint', done)
      clearTimeout(fallback)
    }
  }, [printing])

  return {
    printing,
    print: () => {
      setPrinting(true)
    },
  }
}

// How long a sheet stays mounted when no afterprint arrives.
const FALLBACK_MS = 60_000
