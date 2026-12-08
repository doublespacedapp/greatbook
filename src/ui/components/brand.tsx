import { cn } from '@/lib/utils'

// The marks, for the handful of places the app names itself.
//
// The drawings are brand/assets, imported as text and put into the DOM as they stand.
// That is the whole reason this file exists rather than an <img> or a copy in public/:
// an SVG loaded through <img> is an isolated document, so currentColor and CSS custom
// properties from the page never reach it. There is no error when they do not -- the mark
// silently keeps whatever color was baked into the file, which on a dark background means
// a wordmark nobody can read. Inlined, the same file follows the theme tokens with no
// second asset and no JavaScript, the way every lucide icon in the app already does.
//
// brand/readme.md says which file belongs where, and brand/identity.html says why.
import studioLockupSvg from '../../../brand/assets/doublespaced-lockup.svg?raw'
import lockupSvg from '../../../brand/assets/greatbook-lockup-twotone-themed.svg?raw'
import markSvg from '../../../brand/assets/greatbook-mark.svg?raw'
import studioSvg from '../../../brand/assets/doublespaced-wordmark.svg?raw'

// Each file carries role="img" and its own <title>, so the mark is named to a screen
// reader without anything here adding a label. They have a viewBox and no width or height,
// which is what lets the wrapper decide the size: an SVG with neither would otherwise be
// drawn at the replaced-element default of 300 by 150.
const fill = '[&>svg]:size-full'
const byHeight = '[&>svg]:h-full [&>svg]:w-auto'
// For a drawing whose floor is a width rather than a height, which is the three-rule
// studio lockup: it is nearly as tall as it is wide, so sizing it by height puts it under
// the width the identity sets as its minimum without the caller ever seeing a number.
const byWidth = '[&>svg]:w-full [&>svg]:h-auto'

// The pencil that has just drawn a check, in one color. Square.
//
// A single color on purpose: the two-tone pencil that was tried -- blue pencil, graphite
// line -- stops reading as one check, and the line drops out entirely at small sizes. The
// caller says which color, usually text-primary.
//
// The identity sets 32px as the floor, below which the plus stops resolving as a cross.
// The top bar uses it at size-7, which is 35px at the app's 20px root size.
export function Mark({ className }: { className?: string }) {
  return (
    <span
      className={cn('inline-block flex-none', fill, className)}
      dangerouslySetInnerHTML={{ __html: markSvg }}
    />
  )
}

// The mark and the word, with "great" in the accent and "book" in the ink.
//
// greatbook is a compound and the seam is invisible in one color; coloring the halves
// shows a reader how to take it apart without the gap that would make it two words. The
// accent is on "great" because that is the half that is ours -- "book" is the generic
// noun, and accenting it would emphasise the part that is least distinctive.
//
// --gb-accent is what the drawing asks for. Pointing it at --primary is what makes the
// mark follow the light and dark palettes rather than carrying a baked blue that is only
// legible against one of them.
export function Lockup({ className }: { className?: string }) {
  return (
    <span
      className={cn('text-foreground inline-block flex-none', byHeight, className)}
      style={{ '--gb-accent': 'var(--primary)' } as React.CSSProperties}
      dangerouslySetInnerHTML={{ __html: lockupSvg }}
    />
  )
}

// Doublespaced, the studio. Black and white, never blue: the blue belongs to the product.
//
// The compact wordmark: one drawn rule between the words, at a size that fits beside a
// version number. For anywhere the studio has to be named on a single line. Where there
// is room to give the primary mark its head, that is StudioLockup below.
export function StudioWordmark({ className }: { className?: string }) {
  return (
    <span
      className={cn('inline-block flex-none', byHeight, className)}
      dangerouslySetInnerHTML={{ __html: studioSvg }}
    />
  )
}

// The same studio, as the primary mark: three rules with the middle one skipped where the
// words sit, which is the whole of the joke and the reason this is the mark the identity
// leads with.
//
// Sized by width, not height. The drawing is about 253 by 152 and its floor is 160px wide
// -- below that the rules gray out and the words come apart -- so a height that looked
// generous would still land it under the floor.
export function StudioLockup({ className }: { className?: string }) {
  return (
    <span
      className={cn('inline-block flex-none', byWidth, className)}
      dangerouslySetInnerHTML={{ __html: studioLockupSvg }}
    />
  )
}
