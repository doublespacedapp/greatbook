import './print.css'

// A document for paper, in the page only while the page prints.
//
// Hidden on screen and shown under print, which is the opposite of everything around it:
// the view puts print:hidden on its own body, so what the browser lays out on paper is
// this and nothing else. print-document picks up the page margin and the black ink the
// report card's print block sets; print-sheet is what print.css scopes its table rules to.
//
// A landscape sheet carries the page rule itself, so a grid prints sideways and the
// report card after it prints upright: an @page rule in a stylesheet would turn every
// print in the app, and this one is in the page only while this sheet is.
export function PrintSheet({
  title,
  subtitle,
  landscape = false,
  children,
}: {
  title: string
  subtitle?: string | undefined
  landscape?: boolean
  children: React.ReactNode
}) {
  return (
    <div className="print-document print-sheet hidden print:block">
      {landscape && <style>{'@page { size: landscape }'}</style>}
      <h1>{title}</h1>
      {subtitle !== undefined && <p className="print-subtitle">{subtitle}</p>}
      {children}
    </div>
  )
}
