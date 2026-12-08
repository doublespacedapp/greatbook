import { dataDir, join } from '@tauri-apps/api/path'

// Where the desktop app keeps everything of its own: its settings, the token that holds a
// Google sign-in, the gradebook it makes when a teacher does not name one, and the folder
// of dated backups under that.
//
// Named here rather than taken from Tauri's appDataDir, which joins the platform's data
// folder with the bundle identifier and so gave `app.doublespaced.greatbook`. One
// identifier-shaped folder per app is fine until there are several of them, at which point
// what a person opening AppData wants to find is the studio, and the apps inside it.
//
// The identifier itself does not change. It is the installed app's identity and what the
// updater matches on, so it stays exactly as it is; this only stops asking Tauri for a
// folder named after it.
//
// Windows       %APPDATA%\Doublespaced\Greatbook
// macOS         ~/Library/Application Support/Doublespaced/Greatbook
//
// Desktop only. Nothing here exists in a browser, and the web build must not reach this
// module: backups there are a directory handle the teacher granted, kept in IndexedDB.
const STUDIO = 'Doublespaced'
const APP = 'Greatbook'

export async function appFolder(): Promise<string> {
  return await join(await dataDir(), STUDIO, APP)
}

// The folder for a named thing inside it, which is only ever `backups` so far.
export async function appFolderFor(name: string): Promise<string> {
  return await join(await appFolder(), name)
}
