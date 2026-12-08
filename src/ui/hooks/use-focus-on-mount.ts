import { useEffect, useRef } from 'react'

// Puts the keyboard on an element when the screen it heads appears.
//
// For a panel that swaps one screen for another without closing. The button that was
// pressed to make the swap is gone with the old screen, so the keyboard would be left on
// nothing; and a panel that opens on a list would otherwise put it on the first button in
// that list, which shows that button's tooltip to a teacher who has not gone near it.
// A heading takes it instead: it says where the teacher now is, and has no tooltip.
//
// The element needs tabIndex={-1} to be able to hold it.
export function useFocusOnMount<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  useEffect(() => {
    ref.current?.focus()
  }, [])
  return ref
}
