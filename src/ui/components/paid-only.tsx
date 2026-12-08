import { common } from '@/copy'
import { cn } from '@/lib/utils'

// The line beside a control that is switched off because this is the free version.
//
// What is paid for is drawn for every teacher and works only for one who has bought it.
// Hiding it would mean a teacher never learns it is there, and a control they can see
// but cannot use says what buying gets them better than a list of features would.
//
// Everything a teacher needs in order to keep a gradebook is free, getting a class in
// included, and nothing that could cost somebody their work is ever behind this line.
// What it sits beside is the app saving a teacher time once they already have a class.
//
// Visible text rather than a tooltip on the control. A title attribute cannot be reached
// from a keyboard or a touchscreen, and a disabled control swallows the hover that would
// have shown it anyway, so the one way to be sure the sentence is read is to write it on
// the screen.
//
// It says nothing about how to buy, because there is nothing to buy yet: premium is a
// switch the owner flips while testing. When there is a purchase this is the piece that
// grows a way to reach it, in one place rather than in each screen that mentions it.
export function PaidOnly({ className }: { className?: string }) {
  return <span className={cn('text-muted-foreground text-sm', className)}>{common.paidOnly}</span>
}
