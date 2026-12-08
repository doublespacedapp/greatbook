import { createContext, useContext } from 'react'

// Where a popup opened from inside a tab is put in the page.
//
// A menu, a panel or a hint is drawn outside the thing that opened it, so that nothing it
// sits inside can clip it. Left to itself that means the end of the page, which was fine
// while a tab left the page when the teacher left the tab. Now a tab is kept and taken off
// the screen instead, and taking it off the screen does not reach the end of the page: the
// hint for a chosen cell stayed where it was, over the tab the teacher had gone to, and at
// the top left corner once the cell it pointed at was gone.
//
// So a kept tab says where its popups go -- inside its own box -- and they leave the
// screen with it and come back with it. Anything opened from outside a tab, the top bar
// and the tour among them, is told nothing and goes to the end of the page as before.
const PortalHomeContext = createContext<HTMLElement | null>(null)

export const PortalHome = PortalHomeContext.Provider

// Shaped for a portal's `container`, which takes an element or nothing.
export function usePortalHome(): HTMLElement | undefined {
  return useContext(PortalHomeContext) ?? undefined
}
