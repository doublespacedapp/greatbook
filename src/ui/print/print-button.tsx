import { Printer } from 'lucide-react'

import { common } from '@/copy'

import { Button } from '../components/ui/button'

// The button every printable tab carries, in the toolbar beside the tab's other actions.
//
// A word as well as the symbol, unlike the report card's icon: that toolbar had to make
// room for two words that needed reading, and these have room. Off while a print is in
// progress, so a second press cannot ask for a second dialog over the first. Hidden on
// paper, as every toolbar is.
export function PrintButton({ printing, onPrint }: { printing: boolean; onPrint: () => void }) {
  return (
    <Button
      variant="outline"
      size="sm"
      className="print:hidden"
      disabled={printing}
      onClick={onPrint}
    >
      <Printer aria-hidden />
      {common.print}
    </Button>
  )
}
