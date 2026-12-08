import { useState } from 'react'
import { toast } from 'sonner'

import { common, settings } from '@/copy'
import { restoreFromBackup, startOver } from '@/store'

import { useDestinations, useGradebook, useStores } from '../app-context'
import { Block, Page, PageHeader } from '../components/frames'
import { Button } from '../components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog'
import { pickFile, readTextFile } from '../lib/files'
import { TourHelp } from '../tour/tour-help'
import { AboutSection } from './about-section'
import { CopiesSection } from './copies-section'
import { EarlierCopiesSection } from './earlier-copies-section'
import { LicenseSection } from './license-section'
import { TourSection } from './tour-section'

export function SettingsView() {
  const gb = useGradebook()
  const { gradebook: store, earlierCopies } = useStores()
  const [pendingRestore, setPendingRestore] = useState<
    { text: string; fileName: string } | undefined
  >()
  const [restoreProblem, setRestoreProblem] = useState<string | undefined>()
  const [confirmReset, setConfirmReset] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [resetProblem, setResetProblem] = useState<string | undefined>()

  const reset = async () => {
    setResetting(true)
    setResetProblem(undefined)
    try {
      const result = await startOver(
        store,
        {
          startYear: new Date().getFullYear(),
          teachingShape: gb.teachingShape,
        },
        () => earlierCopies.getState().keepBeforeReplacing(),
      )
      if (result.isErr()) setResetProblem(result.error.message)
      else setConfirmReset(false)
    } finally {
      setResetting(false)
    }
  }

  const readCopyFrom = useDestinations((h) => h.readCopyFrom)

  // Restoring goes through the same dialogs as saving, so it starts in the folder
  // the last backup went to instead of wherever a file input happens to open. A
  // browser with no dialog falls back to a plain file input.
  const chooseRestore = async () => {
    const picked = await readCopyFrom()
    if (picked.kind === 'canceled') return
    if (picked.kind === 'failed') {
      setRestoreProblem(picked.message)
      return
    }
    if (picked.kind === 'read') {
      setRestoreProblem(undefined)
      setPendingRestore({ text: picked.text, fileName: picked.name })
      return
    }
    const file = await pickFile('.json,application/json')
    if (file === undefined) return
    setRestoreProblem(undefined)
    setPendingRestore({ text: await readTextFile(file), fileName: file.name })
  }

  const restore = async () => {
    if (pendingRestore === undefined) return
    const done = await restoreFromBackup(store, pendingRestore.text, () =>
      earlierCopies.getState().keepBeforeReplacing(),
    )
    done.match(
      () => {
        setPendingRestore(undefined)
        toast(settings.restore.done(pendingRestore.fileName))
      },
      (e) => {
        setRestoreProblem([e.message, ...e.details.slice(0, 3)].join(' '))
      },
    )
  }

  return (
    // Its own scrolling pane, the same one Setup gives its panels. This used to be a
    // panel inside Setup and inherited the width and padding from there, so standing on
    // its own it had none at all: the sections ran edge to edge across the window.
    <Page>
      <PageHeader
        title={settings.title}
        description={settings.description}
        actions={<TourHelp view="settings" label={common.whatThisTabIsFor} />}
      />

      <TourSection />

      <CopiesSection />

      {/* Directly under the copies, which is where the premium version is most visible: the
          Google Drive row above says it is part of the premium version, and this is the
          panel that answers what to do about that. The switched-off controls themselves
          stay inert, so there is one purchase in the app rather than one beside every
          feature it unlocks.

          Renders nothing where the build has no shop, so the sections around it are left
          as they were and no margin is left dangling. */}
      <LicenseSection />

      <AboutSection />

      <EarlierCopiesSection />

      <Block
        tourAnchor="settings-restore"
        title={settings.restore.title}
        description={settings.restore.description}
        action={
          <Button variant="outline" size="sm" onClick={() => void chooseRestore()}>
            {settings.restore.choose}
          </Button>
        }
      >
        {restoreProblem !== undefined && (
          <p className="text-destructive mt-3 text-sm">{restoreProblem}</p>
        )}
      </Block>

      <Block
        last
        title={settings.startOver.title}
        description={settings.startOver.description}
        action={
          <Button
            variant="outline"
            size="sm"
            className="text-destructive"
            onClick={() => {
              setConfirmReset(true)
            }}
          >
            {settings.startOver.title}
          </Button>
        }
      />

      <Dialog
        open={pendingRestore !== undefined}
        onOpenChange={(open) => {
          if (!open) setPendingRestore(undefined)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {settings.restore.confirmTitle(pendingRestore?.fileName ?? '')}
            </DialogTitle>
            <DialogDescription>{settings.restore.confirmBody}</DialogDescription>
          </DialogHeader>
          {restoreProblem !== undefined && (
            <p className="text-destructive text-sm">{restoreProblem}</p>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setPendingRestore(undefined)
              }}
            >
              {common.cancel}
            </Button>
            <Button onClick={() => void restore()}>{settings.restore.confirm}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={confirmReset}
        onOpenChange={(open) => {
          if (!resetting) setConfirmReset(open)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{settings.startOver.confirmTitle}</DialogTitle>
            <DialogDescription>{settings.startOver.confirmBody}</DialogDescription>
          </DialogHeader>
          {resetProblem !== undefined && (
            <p role="alert" className="text-destructive text-sm">
              {resetProblem}
            </p>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              disabled={resetting}
              onClick={() => {
                setConfirmReset(false)
              }}
            >
              {common.cancel}
            </Button>
            <Button variant="destructive" disabled={resetting} onClick={() => void reset()}>
              {settings.startOver.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  )
}
