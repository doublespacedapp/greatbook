import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'

import { settings } from '@/copy'
import { createPolarAuthority } from '@/premium/authority'
import { reconfirm } from '@/premium/reconfirm'
import { startWriterSession, type WriterSessionStatus } from '@/store/writer-session'
import {
  createAppStores,
  fileStorageAvailable,
  finishBrowserSignIn,
  flushBeforeTheWindowCloses,
  askBeforeLeavingWithWorkUnsent,
  flushWhenThePageGoesAway,
  needsAPlace,
  requestPersistentStorage,
  startAutosave,
  startCopies,
  startEarlierCopies,
} from '@/store'

import {
  type AppStores,
  StoresContext,
  useGradebookState,
  useDestinations,
  usePrefs,
} from './app-context'
import { TooltipProvider } from './components/ui/tooltip'
import { Toaster } from './components/ui/sonner'
import { ChooseAPlace } from './first-run/choose-a-place'
import { WayIn } from './first-run/way-in'
import { forgetWayInStep } from './first-run/way-in-step'
import { DriveGate } from './shell/drive-gate'
import { LoadError, Loading } from './shell/loading'
import { NoCopyGate } from './shell/no-copy-gate'
import { ReplacementGate } from './shell/replacement-gate'
import { Shell } from './shell/shell'
import { needsDriveBroughtIn, useOnline } from './shell/use-drive-gate'
import { UnsupportedBrowser } from './shell/unsupported-browser'
import { TourProvider } from './tour/tour-context'
import { WriterGate } from './shell/writer-gate'

export function App() {
  const stores = useMemo<AppStores>(() => createAppStores(), [])
  const [writer, setWriter] = useState<WriterSessionStatus>('waiting')

  useEffect(() => {
    const stopSession = startWriterSession(() => {
      // Ask first: a browser that may evict this app's storage would take the gradebook
      // and, where there is no folder to keep them in, every earlier copy of it together.
      void requestPersistentStorage()
      // A browser coming back from Google's sign-in finishes it here, before anything
      // asks for a token, so that startup finds the refresh token and never parks Drive.
      // On every other load this answers at once. What went wrong is said once; the
      // screen asking for a sign-in comes back by itself, because nothing was kept.
      const opening = finishBrowserSignIn().then((finished) => {
        if (finished.isErr()) toast.error(finished.error.message)
        return stores.destinations.getState().start()
      })
      // Ask the shop whether a key this computer holds is still good. In the background and
      // never waited on: it does nothing at all for a teacher who has bought nothing, it
      // asks at most once a day, and it takes a license away only for an answer it
      // recognizes as a refusal. Reconfirm has the whole argument.
      void reconfirm(stores.premium, createPolarAuthority())
      // Where the earlier copies go was settled once and is only looked up again here.
      // Nothing about this can open a dialog.
      const openingBackups = stores.earlierCopies.getState().start()
      const stop = startAutosave(stores.gradebook)
      // Separate from autosave on purpose: see copies.ts.
      const stopCopies = startCopies(stores.gradebook, stores.copies)
      const stopEarlier = startEarlierCopies(stores.earlierCopies, stores.gradebook, {
        enabled: () => stores.prefs.getState().autoBackup,
      })
      // Said once, when the numbers on screen have just changed because the teacher's other
      // computer had newer work. Nothing was lost and there was nothing to choose, so this is
      // one line and not a dialog -- but it is the difference between a gradebook that
      // explains itself and one that changes for no visible reason.
      const stopSayingSo = stores.copies.subscribeTookUpWork((how) => {
        toast(
          how === 'broughtTogether'
            ? settings.copies.broughtTogether
            : settings.copies.broughtUpToDate,
        )
      })
      // Everything still waiting goes before the page or the window does. Two of them
      // because a browser and the desktop app end in entirely different ways: see both.
      const stopFlushOnLeaving = flushWhenThePageGoesAway(stores.gradebook)
      // And the browser's own question before it goes, where something has not got out yet.
      // It cannot wait for the upload -- nothing in a page can -- but it lets a teacher
      // choose to stay while it finishes, which is the only thing a browser offers that
      // comes close to what the desktop close does below.
      const stopAsking = askBeforeLeavingWithWorkUnsent(stores.gradebook, stores.copies)
      // The desktop window is the one place a write can actually be waited for, so closing
      // carries today's work out to the other copies rather than hoping a listener gets to
      // it. The word on screen is because the window stays up while that happens.
      const stopFlushOnClosing = flushBeforeTheWindowCloses(stores.gradebook, {
        copies: stores.copies,
        saying: (what) => {
          if (what === 'puttingItSomewhereElse') {
            toast.loading(settings.copies.puttingItSomewhereElse, { id: 'closing' })
          } else toast.dismiss('closing')
        },
      })
      return async () => {
        stopFlushOnLeaving()
        stopAsking()
        stopSayingSo()
        await Promise.allSettled([
          opening,
          openingBackups,
          stopFlushOnClosing(),
          stopEarlier(),
          stopCopies(),
          stop(),
        ])
        // Startup may have completed after the first cleanup flush began.
        await stores.gradebook.getState().flush()
      }
    }, setWriter)
    return () => {
      void stopSession()
    }
  }, [stores])

  return (
    <StoresContext.Provider value={stores}>
      <TooltipProvider delayDuration={300}>
        <TourProvider>
          {writer === 'active' ? <Root /> : <WriterGate status={writer} />}
          {/* Beside Root rather than one of its screens, because a replacement can wait on
              it from any of them, the one for a gradebook that would not open included. */}
          {writer === 'active' && <NoCopyGate />}
          {writer === 'active' && <ReplacementGate />}
        </TourProvider>
        <Toaster />
      </TooltipProvider>
    </StoresContext.Provider>
  )
}

function Root() {
  const loadStatus = useGradebookState((s) => s.loadStatus)
  const ready = useDestinations((s) => s.ready)
  const desktop = useDestinations((s) => s.desktop)
  const hasSections = useGradebookState(
    (s) => s.gradebook !== null && Object.keys(s.gradebook.sections).length > 0,
  )
  const kept = useDestinations((s) => s.kept)
  const waiting = useDestinations((s) => s.needsPermission)
  const carriedOnWithoutAFile = usePrefs((p) => p.carriedOnWithoutAFile)
  const askWhereItGoes = needsAPlace({
    desktop,
    kept: kept.map((one) => one.where),
    needsPermission: waiting.map((one) => one.where),
    carriedOnWithoutAFile,
  })
  const online = useOnline()
  // The way past the screen below, for as long as the app stays open.
  const [usingThisCopy, setUsingThisCopy] = useState(false)
  const bringDriveIn = needsDriveBroughtIn({
    waiting: waiting.map((one) => one.where),
    online,
    passed: usingThisCopy,
  })

  // Before anything else, and before the app has looked at anything: a browser that
  // cannot be given a file to write to cannot keep a gradebook, and saying so on the way
  // in is the only honest answer. The desktop app has its own file and never asks.
  if (!desktop && !fileStorageAvailable()) return <UnsupportedBrowser />

  // Nothing is shown until the app has worked out what is kept where.
  if (!ready) return <Loading />

  switch (loadStatus.kind) {
    case 'idle':
    case 'loading':
      return <Loading />
    case 'error':
      return <LoadError error={loadStatus.error} />
    case 'ready':
      if (!hasSections) return <WayIn />
      // Past the way in, so where the teacher had got to on it is no longer anything to
      // come back to. Kept for the reload that redeeming a key does: see way-in-step.ts.
      forgetWayInStep()
      // Asked once, and only of a teacher whose own gradebook has nowhere to live: not on
      // the desktop app, which has its own file already, and not while a lapsed
      // permission is waiting to be given back, because that is one click in a banner
      // rather than a screen. The sample class never gets here at all -- it runs on its
      // own in-memory stores and is never the open gradebook.
      if (askWhereItGoes) return <ChooseAPlace />
      // Before any editing, while the copy in Google Drive has not been brought in: a
      // teacher marking into this computer's copy believing it the latest is how an
      // afternoon ends up in the wrong one. See DriveGate.
      if (bringDriveIn)
        return (
          <DriveGate
            onUseThisCopy={() => {
              setUsingThisCopy(true)
            }}
          />
        )
      return <Shell />
    default: {
      const never: never = loadStatus
      throw new Error(`Unhandled status ${String(never)}`)
    }
  }
}
