import { runningInDesktopApp } from '@/persistence'

// Which shell is running, for the one screen that has to draw itself differently rather
// than merely behave differently. Re-exported here so that asking the question does not
// oblige a view to reach into persistence, which is the layer that happens to know.
export { runningInDesktopApp }

// The two things a browser does for itself that the desktop window does not.
//
// Both are answered the same way every other difference between the shells is answered,
// which is from what the window holds rather than by importing something out of the
// desktop packages to decide it -- see update/index.ts. The Tauri import is inside the
// branch for the same reason it is there: a browser build must not pull it in at all.
//
// A module of its own rather than something under ui, because the ui layer reaches
// persistence only through store actions and answering which shell is running means
// asking persistence. update is the same shape and is there for the same reason.
//
// Neither takes a stand-in for a test. What is worth testing about them is that the
// browser path is the one a browser takes, and that is what the branch says.

// Opens an address away from the app, in the teacher's own browser.
//
// A desktop window has no handler for target="_blank", so a link in the app opened
// nothing at all -- which is what "Get the premium version" did in 0.9.0. The Rust side
// hands it to the browser; see src-tauri/src/shell.rs for why it is a command of ours
// rather than a plugin.
export async function openInBrowser(url: string): Promise<void> {
  if (!runningInDesktopApp()) {
    globalThis.open(url, '_blank', 'noreferrer')
    return
  }
  const { invoke } = await import('@tauri-apps/api/core')
  await invoke('open_in_browser', { url })
}

// Prints what is on screen.
//
// WebKit does not implement window.print() in the window the Mac app runs in, so the
// print button did nothing there. The shell answers with whether it printed: Windows says
// no, because its own printing works and is what should be used, and then this falls back
// to it. A shell that fails outright falls back too -- the teacher pressed print, and the
// worst outcome of trying twice is a print dialog they can cancel.
export async function printThisPage(): Promise<void> {
  if (runningInDesktopApp()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core')
      if (await invoke<boolean>('print_document')) return
    } catch {
      // Falls through to the window's own printing, below.
    }
  }
  globalThis.print()
}
