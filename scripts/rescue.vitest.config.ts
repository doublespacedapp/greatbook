import { fileURLToPath } from 'node:url'

import { defineConfig } from 'vitest/config'

// Lets the rescue script be run with the app's own module resolution.
//
// scripts/rescue-gradebook.test.ts folds rows out of a teacher's backups back into their
// gradebook, and the whole point of it is that it reads and validates through the same
// code the app does: deserializeGradebook, the migrations, parseGradebook. Those import
// each other through the '@' alias, so the script cannot be run by node alone.
//
// Its own config rather than the app's, because the app's `include` deliberately covers
// only tests/ and src/. A rescue is run by hand at somebody's request and must never be
// part of `pnpm test`: it reads a folder that exists on one person's computer.
//
//   pnpm vitest run --config scripts/rescue.vitest.config.ts
//
// with GREATBOOK_FOLDER and GREATBOOK_OUT set. See the script for what they mean.
export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['scripts/rescue-gradebook.test.ts'],
  },
})
