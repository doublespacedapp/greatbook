import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'

import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

// One web application, two shells.
//
// The browser build is an installable offline web app: a service worker keeps it
// working with no network, and the manifest asks for its own window so a Chromebook
// gets a real icon in the launcher.
//
// The desktop build (`--mode desktop`) is the same application inside Tauri, where
// every file is already on the machine. A service worker there would cache local
// files against a network it never uses, and the install prompt is meaningless in a
// window that is already an app, so both are left out. The registration call is aliased
// to a no-op rather than branched on, which keeps the question of which shell is running
// out of the application. The desktop app updates itself by a different route: see
// src/update/desktop.ts.

// The version, read from the one file that is allowed to state it.
//
// The browser build has nowhere else to get this: package.json is not something a bundle
// can read at runtime. The desktop app does not use it and asks Tauri instead, which
// answers with the version stamped into the binary rather than whatever was in the tree
// when the web assets were built. A test asserts the two cannot disagree.
const { version } = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
) as { version: string }

export default defineConfig(({ mode }) => {
  const desktop = mode === 'desktop'

  // Two builds have no service worker, for unrelated reasons.
  //
  // The desktop app has its files on the machine already. Tests have no browser to
  // register one in, and vitest cannot resolve the plugin's virtual module at all, so a
  // test that renders anything reaching the update code fails on the import rather than
  // on anything it meant to assert.
  //
  // Both are served by the same no-op, which is why this is one flag and not two.
  const serviceWorker = !desktop && mode !== 'test'

  return {
    // A relative base so the built app runs from any folder it is served out of, not
    // only the root of a domain. Tauri serves it from its own protocol, which needs
    // the same thing.
    base: './',
    // Stated at build time because a bundle cannot read package.json. Only the browser
    // build reads it; the desktop app asks Tauri for the version of the binary it is
    // actually running in.
    define: { __APP_VERSION__: JSON.stringify(version) },
    plugins: [
      react(),
      tailwindcss(),
      ...(serviceWorker
        ? [
            VitePWA({
              // Prompt, not autoUpdate.
              //
              // autoUpdate reloads the page the moment a new build is parked, which for
              // a gradebook means a teacher halfway through a column of scores loses the
              // cell they were in and does not know why the screen moved. In prompt mode
              // the worker still fetches everything in the background and the reload
              // waits for a click. See src/update/browser.ts.
              registerType: 'prompt',
              includeAssets: ['icon.svg', 'apple-touch-icon.png'],
              manifest: {
                name: 'Greatbook',
                short_name: 'Greatbook',
                description:
                  'A gradebook for teachers that works offline and keeps your data yours.',
                theme_color: '#0b57d0',
                background_color: '#f4f4f4',
                // Its own window, with no browser chrome. The override is what Chrome
                // and Edge read; display is the fallback for everything else.
                display: 'standalone',
                display_override: ['standalone', 'minimal-ui'],
                start_url: '.',
                scope: '.',
                orientation: 'any',
                categories: ['education', 'productivity'],
                icons: [
                  { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
                  { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
                  {
                    src: 'icon-maskable-512.png',
                    sizes: '512x512',
                    type: 'image/png',
                    purpose: 'maskable',
                  },
                  { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' },
                ],
              },
              workbox: {
                // The accepted worker must control the open PWA before it reloads.
                clientsClaim: true,
                globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
                globIgnores: [
                  // Standards packs are fetched when a teacher imports one, not
                  // preinstalled.
                  'frameworks/**',
                  // Screenshots of browser menus, for the tutorial on installing the app.
                  // Every teacher would carry every browser's pictures otherwise, and a
                  // teacher reading how to install this is online by definition: they
                  // have just loaded the page they are being told to install.
                  'install/**',
                ],
              },
            }),
          ]
        : []),
    ],
    // A gradebook lives in the browser's storage, which is keyed to the exact address
    // it was saved under: 127.0.0.1 and localhost are different origins holding
    // different data. Pinning the address keeps a teacher's gradebook where they left
    // it across restarts. In the desktop app the gradebook is a file on disk, so this
    // only matters to the browser build.
    server: { host: '127.0.0.1', port: 5173, strictPort: true },
    preview: { host: '127.0.0.1', port: 5173, strictPort: true },
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
        // Without the plugin there is no such module to import, so this has to be
        // redirected rather than merely left uncalled.
        ...(serviceWorker
          ? {}
          : {
              'virtual:pwa-register': fileURLToPath(new URL('./src/pwa-noop.ts', import.meta.url)),
            }),
      },
    },
    test: {
      // The default of five seconds is passed by multi-step interface tests when every
      // core is busy with other test files, which reports a working test as a failure.
      testTimeout: 20_000,
      projects: [
        {
          extends: true,
          test: {
            name: 'domain',
            environment: 'node',
            include: ['tests/domain/**/*.test.ts'],
          },
        },
        {
          extends: true,
          test: {
            name: 'application',
            // happy-dom rather than jsdom: the same 164 files ran in 86 seconds against 134.
            // A file that needs jsdom says so in its first line with
            // `// @vitest-environment jsdom`, followed by the reason.
            environment: 'happy-dom',
            setupFiles: ['./tests/setup.ts'],
            include: ['tests/**/*.test.{ts,tsx}', 'src/**/*.test.{ts,tsx}'],
            exclude: ['tests/domain/**'],
          },
        },
      ],
      coverage: {
        provider: 'v8',
        include: ['src/**'],
        exclude: ['src/main.tsx', 'src/**/*.d.ts'],
      },
    },
  }
})
