import { relaunch } from '@tauri-apps/plugin-process'
import { check } from '@tauri-apps/plugin-updater'

import { setUpdateState, updateState } from './channel'
import type { Updater } from './state'

// Updating the Windows and macOS app, which is the half that has to be built rather than
// switched on.
//
// The app is unsigned, and the usual conclusion from that -- that it therefore cannot
// update itself -- is wrong. Tauri does not lean on Authenticode or on Gatekeeper for
// this. Each release is signed with a key of the project's own and the matching public
// key is compiled into every binary, so an installed copy will only run an update it can
// prove came from this project. SmartScreen and Gatekeeper are about whether a human
// double-clicking a downloaded file is warned; this is about whether the app trusts what
// it fetched, and they are separate questions with separate answers.
//
// The Windows path is quieter than the first install for the same reason it is quieter
// than most installers: the app installs per user, so replacing it needs no
// administrator, and the file is fetched by the app rather than by a browser, so it
// carries no mark of the web for SmartScreen to react to.

export const desktopUpdater: Updater = {
  check: async () => {
    // Polling must never discard an installed update or interrupt a download.
    if (['checking', 'available', 'downloading', 'ready'].includes(updateState().kind)) return
    setUpdateState({ kind: 'checking' })
    try {
      const update = await check()
      if (update === null) {
        setUpdateState({ kind: 'upToDate', checkedAt: Date.now() })
        return
      }
      setUpdateState({ kind: 'available', version: update.version })
    } catch (error) {
      // Both the ordinary case and the real faults arrive here as one rejection, so they
      // are told apart by what the machine can see rather than by the message, which is
      // a Rust string this has no business matching on.
      setUpdateState({
        kind: 'failed',
        reason: navigator.onLine ? 'blocked' : 'offline',
      })
      // Kept for the console rather than for the teacher: a signature that will not
      // verify and a proxy that will not connect look identical on screen and need to
      // look different to whoever is asked about it afterwards.
      console.warn('[update] check failed', error)
    }
  },

  // Two moments behind one button, told apart by where the state has got to.
  //
  // Downloading can happen while a teacher carries on working. On macOS installing can
  // too, and restarting is asked for separately rather than tacked onto the end of the
  // install, so the gradebook on screen decides when: closing it is not this function's
  // call. On Windows it is not anyone's call. The installer ends the app as it starts, so
  // the install is the moment the screen goes and nothing after it runs.
  proceed: async (beforeLeaving) => {
    if (updateState().kind === 'ready') {
      await beforeLeaving()
      await relaunch()
      return
    }

    try {
      const update = await check()
      if (update === null) {
        setUpdateState({ kind: 'upToDate', checkedAt: Date.now() })
        return
      }

      // Progress arrives in chunks against a total that only comes with the first event,
      // so the total is kept here rather than recomputed.
      let total = 0
      let soFar = 0
      setUpdateState({ kind: 'downloading', version: update.version, percent: 0 })

      await update.download((event) => {
        if (event.event === 'Started') {
          total = event.data.contentLength ?? 0
          return
        }
        if (event.event === 'Progress') {
          soFar += event.data.chunkLength
          setUpdateState({
            kind: 'downloading',
            version: update.version,
            // A server that sends no length leaves nothing to divide by. Reporting 0
            // throughout is honest, and the banner still shows that something is
            // happening without claiming to know how much of it is left.
            percent: total > 0 ? Math.min(100, Math.round((soFar / total) * 100)) : 0,
          })
        }
      })

      // Written after the download rather than before it, so whatever the teacher did
      // while it came down goes too. On Windows install() does not return: the installer
      // closes the app, raising no close request, so this is the last line that runs.
      await beforeLeaving()
      await update.install()

      // Only macOS gets here. What is left is the restart, which is what the next press of
      // the same button does.
      setUpdateState({ kind: 'ready', version: update.version })
    } catch (error) {
      setUpdateState({ kind: 'failed', reason: navigator.onLine ? 'blocked' : 'offline' })
      console.warn('[update] install failed', error)
    }
  },
}
