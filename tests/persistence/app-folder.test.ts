import { describe, expect, it, vi } from 'vitest'

// Where the desktop app keeps everything of its own.
//
// Tauri's own appDataDir joins the platform's data folder with the bundle identifier,
// which gave a folder called `app.doublespaced.greatbook`. The app names its folder
// itself instead, so that several Doublespaced apps sit together under the studio. The
// identifier is untouched -- it is the installed app's identity and what the updater
// matches on -- so nothing here may go looking for it.
//
// The platform's data folder and the joining are Tauri's, stood in for here: what is
// being pinned is the shape of the path, not that Tauri can build one.
vi.mock('@tauri-apps/api/path', () => ({
  dataDir: () => Promise.resolve('C:\\Users\\Someone\\AppData\\Roaming'),
  join: (...parts: string[]) => Promise.resolve(parts.join('\\')),
}))

const { appFolder, appFolderFor } = await import('@/persistence/app-folder')

describe('the app-s own folder', () => {
  it('is the studio, then the app, under the platform-s data folder', async () => {
    expect(await appFolder()).toBe('C:\\Users\\Someone\\AppData\\Roaming\\Doublespaced\\Greatbook')
  })

  // The bundle identifier stays what it is, and is not what names this folder. A test
  // that only checked the tail would pass on the folder this replaced.
  it('is not named after the bundle identifier', async () => {
    expect(await appFolder()).not.toContain('app.doublespaced.greatbook')
  })

  it('puts backups inside it', async () => {
    expect(await appFolderFor('backups')).toBe(
      'C:\\Users\\Someone\\AppData\\Roaming\\Doublespaced\\Greatbook\\backups',
    )
  })
})
