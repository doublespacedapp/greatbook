import { runningInDesktopApp } from '@/persistence'

import { browserUpdater, registerServiceWorker } from './browser'
import { desktopUpdater } from './desktop'

export { subscribeToUpdateState, updateState } from './channel'
export type { UpdateOffer, UpdateState, Updater } from './state'

// Which of the two ways of updating this build has, answered the same way every other
// difference between the shells is answered: from what the window holds, rather than by
// importing something out of the desktop packages to decide it.
export function updater() {
  return runningInDesktopApp() ? desktopUpdater : browserUpdater
}

export { registerServiceWorker }

// The version running, which is not the same question in the two shells.
//
// The browser build is told at build time, because a bundle cannot read package.json. The
// desktop app asks Tauri, which answers with the version stamped into the binary -- and
// that is the one that matters, because a teacher who has not restarted since taking an
// update is running an older binary than the tree it was built from, and a version read
// off the web assets would not know.
export async function runningVersion(): Promise<string> {
  if (!runningInDesktopApp()) return __APP_VERSION__
  const { getVersion } = await import('@tauri-apps/api/app')
  return getVersion()
}
