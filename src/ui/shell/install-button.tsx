import { useState } from 'react'

import { shell } from '@/copy'

import { useDestinations } from '../app-context'
import { Button } from '../components/ui/button'
import { InstallTutorial } from '../install/install-tutorial'
import { useInstallState } from './use-install'

// The small, permanent offer in the top bar.
//
// Where the browser will take the request it opens the browser's own install dialog, so
// nobody has to find the icon in the address bar. Where it will not, it opens the tutorial
// instead: this used to render nothing at all in that case, which left the one browser
// state that needs the most help with no way to ask for it.
export function InstallButton() {
  const state = useInstallState()
  const desktop = useDestinations((s) => s.desktop)
  const [showing, setShowing] = useState(false)

  // Nothing to install: this window is the app.
  if (desktop) return null
  if (state.kind === 'installed' || state.kind === 'unavailable') return null

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          if (state.kind === 'canPrompt') void state.install()
          else setShowing(true)
        }}
      >
        {shell.install.install}
      </Button>
      <InstallTutorial
        open={showing}
        onClose={() => {
          setShowing(false)
        }}
      />
    </>
  )
}
