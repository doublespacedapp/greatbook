import { useEffect, useState } from 'react'

import { whichBrowser } from './which-browser'

// How a teacher gets the app out of the browser and into its own window.
//
// Chrome and Edge sometimes hand the page an object that opens their install dialog,
// which is the good case: a button inside the app does the whole thing. But they only
// hand it over once they judge that the teacher has engaged with the page, and that
// judgement is theirs and can take a while or never come. Waiting for it means a
// teacher who wants to install right now sees nothing at all, so the offer never
// depends on it: the app says how to install by hand until the button becomes real.

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export type InstallState =
  // Already running as an installed app, or just installed. Nothing to offer.
  | { kind: 'installed' }
  // The browser will open its install dialog when asked.
  | { kind: 'canPrompt'; install: () => Promise<'accepted' | 'dismissed'> }
  // Installing is possible, but only the teacher can start it.
  | { kind: 'manual' }
  // Installing is not possible here; the app still runs in a tab.
  | { kind: 'unavailable' }

function runningInstalled(): boolean {
  if (typeof window === 'undefined') return false
  // The DOM types promise matchMedia always exists. It does not: a page outside a
  // real browser has none, and calling it there throws before anything renders.
  const standalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches
  // Safari on a Mac reports it here instead.
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true
  return standalone || iosStandalone
}

// Whether the teacher can be walked through it, or whether there is nothing to offer at
// all. What the offer says is the banner's, and is the same either way.
function byHand(): InstallState {
  const browser = whichBrowser()
  switch (browser) {
    case 'chrome':
    case 'edge':
    case 'safari':
      return { kind: 'manual' }
    case 'firefox':
    case 'other':
      return { kind: 'unavailable' }
    default: {
      const never: never = browser
      throw new Error(`Unhandled browser ${String(never)}`)
    }
  }
}

export function useInstallState(): InstallState {
  const [prompt, setPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [installed, setInstalled] = useState(runningInstalled)

  useEffect(() => {
    const onPrompt = (e: Event) => {
      // Keeping the event is what lets the app open the dialog later, on a button
      // the teacher can actually see.
      e.preventDefault()
      setPrompt(e as BeforeInstallPromptEvent)
    }
    const onInstalled = () => {
      setPrompt(null)
      setInstalled(true)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  if (installed) return { kind: 'installed' }
  if (prompt !== null)
    return {
      kind: 'canPrompt',
      install: async () => {
        await prompt.prompt()
        const { outcome } = await prompt.userChoice
        // The event is good for one use; the browser sends another if it still applies.
        setPrompt(null)
        return outcome
      },
    }
  return byHand()
}
