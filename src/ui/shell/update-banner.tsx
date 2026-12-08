import { useState } from 'react'
import { toast } from 'sonner'

import { shell } from '@/copy'
import { requireSavedWorkingCopy } from '@/store/document-coordinator'
import { type UpdateOffer, updater } from '@/update'

import { useDestinations, useStores } from '../app-context'
import { Button } from '../components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '../components/ui/dialog'

export function UpdateBanner({ offer }: { offer: UpdateOffer }) {
  const { proceed } = updater()
  const desktop = useDestinations((s) => s.desktop)
  const stores = useStores()
  const [open, setOpen] = useState(true)
  const [busy, setBusy] = useState(false)

  // Everything still waiting goes before the screen does.
  //
  // Taking the update is the one exit the app has that raises none of the events the rest
  // of the saving hangs off. relaunch() ends the process from Rust without the window ever
  // asking to close, so flushBeforeTheWindowCloses never runs; a reload is a navigation,
  // which pagehide does see, but only just, and the copies elsewhere are not on that path
  // at all. Autosave holds a keystroke for half a second, so the work at risk is the
  // sentence the teacher just typed -- which is exactly the sentence they were typing when
  // they noticed the banner.
  //
  // Handed to the updater rather than run here, because which press takes the screen away
  // differs by shell: on Windows it is the install, since the installer closes the app,
  // and on macOS and in the browser it is the restart or the reload. The updater calls it
  // just before that step and not on the others.
  const saveEverythingFirst = async () => {
    await saveHereOrSaySo()
    // Waited for rather than fired off, for the reason the desktop close waits: this is
    // the last moment the other copies are given, and a write that cannot be done reports
    // so rather than hanging.
    await stores.destinations.getState().writeNow()
    // And this computer's copy once more. Sending to Drive can take seconds, and a mark
    // typed during them would otherwise be on screen only when the installer ends the app.
    await saveHereOrSaySo()
  }

  // A save that cannot finish stops the update, and says so. Without the word, pressing
  // Reload in the browser did nothing at all and the button looked broken.
  const saveHereOrSaySo = async () => {
    try {
      await requireSavedWorkingCopy(stores.gradebook)
    } catch (error) {
      toast.error(shell.topBar.couldNotSaveHere)
      throw error
    }
  }

  const heading =
    offer.kind === 'downloading'
      ? offer.percent > 0
        ? shell.update.downloadingPercent(offer.percent)
        : shell.update.downloading
      : offer.version === undefined
        ? shell.update.heading
        : shell.update.headingFor(offer.version)

  return (
    <>
      {!open && (
        <div
          role="status"
          className="bg-card flex items-center justify-between border-b px-4 py-2 text-sm"
        >
          <span>{heading}</span>
          <Button
            size="sm"
            onClick={() => {
              setOpen(true)
            }}
          >
            {shell.notCurrent.update}
          </Button>
        </div>
      )}
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!busy) setOpen(next)
        }}
      >
        <DialogContent showCloseButton={!busy}>
          <DialogTitle>{heading}</DialogTitle>
          <DialogDescription>
            {shell.update.why}
            {offer.kind === 'ready' && (
              <span className="mt-2 block">
                {desktop ? shell.update.restart : shell.update.reload}
              </span>
            )}
          </DialogDescription>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                setOpen(false)
              }}
            >
              {shell.update.later}
            </Button>
            {offer.kind !== 'downloading' && (
              <Button
                disabled={busy}
                onClick={() => {
                  if (busy) return
                  setBusy(true)
                  void proceed(saveEverythingFirst)
                    .catch(() => undefined)
                    .finally(() => {
                      setBusy(false)
                    })
                }}
              >
                {offer.kind === 'available'
                  ? shell.update.install
                  : desktop
                    ? shell.update.restartNow
                    : shell.update.reloadNow}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
