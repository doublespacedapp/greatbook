import { useState } from 'react'
import { toast } from 'sonner'

import { shell } from '@/copy'
import { requireSavedWorkingCopy } from '@/store/document-coordinator'
import { updater } from '@/update'

import { useDestinations, useStores } from '../app-context'
import { Button } from '../components/ui/button'
import type { NotCurrentNotice } from './use-not-current'

// A copy kept somewhere else has stopped being current and will not catch up by itself.
//
// Louder than the other lines under the top bar, on purpose. It is the one that says a
// teacher's other computer is not getting their work, and the gray lines were not read:
// see use-not-current. It says where the work is first, because the fear it answers is
// that the work is gone.
//
// "Later" hides it until the app is next opened, and no longer. What it is about does not
// go away by being waved at.
export function NotCurrentBanner({ notice }: { notice: NotCurrentNotice }) {
  const signInAgain = useDestinations((s) => s.signInAgain)
  const allowAgain = useDestinations((s) => s.allowAgain)
  const tryAgain = useDestinations((s) => s.tryAgain)
  const stores = useStores()
  const [dismissed, setDismissed] = useState(false)
  const [busy, setBusy] = useState(false)

  if (dismissed) return null

  const run = (work: () => Promise<unknown>) => {
    setBusy(true)
    void work().finally(() => {
      setBusy(false)
    })
  }

  const button = (() => {
    switch (notice.action) {
      case 'signIn':
        return { label: shell.notCurrent.signInButton, act: () => signInAgain(notice.where) }
      case 'allowAgain':
        return { label: shell.notCurrent.signInButton, act: () => allowAgain(notice.where) }
      case 'tryAgain':
        return { label: shell.notCurrent.tryAgain, act: () => tryAgain(notice.where) }
      case 'update':
        return {
          label: shell.notCurrent.update,
          act: async () => {
            // Checked first, because a browser that has not looked for a new version has
            // nothing to reload into, and proceed would then do nothing at all.
            await updater().check()
            // What autosave is still holding goes before the page does, and the updater
            // says when that is: on Windows it is after the download, which can be long.
            // Nothing is sent to the copy this is about: a newer version wrote it, and this
            // one must not.
            //
            // A save that cannot finish stops the update and says so, rather than leaving a
            // button that looks as though it did nothing.
            await updater()
              .proceed(async () => {
                try {
                  await requireSavedWorkingCopy(stores.gradebook)
                } catch (error) {
                  toast.error(shell.topBar.couldNotSaveHere)
                  throw error
                }
              })
              .catch(() => undefined)
          },
        }
      case undefined:
        return undefined
      default: {
        const never: never = notice.action
        throw new Error(`Unhandled action ${String(never)}`)
      }
    }
  })()

  return (
    <div
      className="border-destructive/40 bg-destructive/10 text-foreground flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-2 text-sm print:hidden"
      role="alert"
    >
      <span className="font-medium">{notice.text}</span>
      {button !== undefined && (
        <Button
          size="xs"
          disabled={busy}
          onClick={() => {
            run(button.act)
          }}
        >
          {button.label}
        </Button>
      )}
      <Button
        size="xs"
        variant="ghost"
        onClick={() => {
          setDismissed(true)
        }}
      >
        {shell.later}
      </Button>
    </div>
  )
}
