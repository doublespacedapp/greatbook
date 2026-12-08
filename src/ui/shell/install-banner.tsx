import { useState } from 'react'

import { shell } from '@/copy'

import { usePrefs } from '../app-context'
import { Button } from '../components/ui/button'
import { InstallTutorial } from '../install/install-tutorial'
import type { InstallOffer } from './use-install-offer'

// Offered once, near the top, with a button that opens the browser's own install
// dialog. A teacher should never have to know that an icon lives at the end of the
// address bar. Dismissing it is remembered, and the small button in the top bar stays
// for anyone who changes their mind.
export function InstallBanner({ state }: { state: InstallOffer }) {
  const setDismissed = usePrefs((p) => p.setInstallOfferDismissed)
  const [showing, setShowing] = useState(false)

  return (
    <div className="bg-card flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-2 text-sm">
      <span className="font-medium">{shell.install.heading}</span>
      <span className="text-muted-foreground">{shell.install.what}</span>
      <div className="flex-1" />
      {state.kind === 'canPrompt' ? (
        <Button
          size="sm"
          onClick={() => {
            void state.install().then((outcome) => {
              // Saying no once is an answer; the top bar keeps the offer available.
              if (outcome === 'dismissed') setDismissed(true)
            })
          }}
        >
          {shell.install.install}
        </Button>
      ) : (
        // The browser will not open its dialog for us, so the only thing left is showing
        // the teacher where to click. A sentence naming a menu path was not enough.
        <Button
          size="sm"
          onClick={() => {
            setShowing(true)
          }}
        >
          {shell.install.showMeHow}
        </Button>
      )}
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          setDismissed(true)
        }}
      >
        {shell.install.notNow}
      </Button>
      <InstallTutorial
        open={showing}
        onClose={() => {
          setShowing(false)
        }}
      />
    </div>
  )
}
