import { describe, expect, it } from 'vitest'

import pkg from '../../package.json'
// Read as text rather than parsed, because a TOML parser would be a dependency bought
// for one line.
import cargoToml from '../../src-tauri/Cargo.toml?raw'
import tauriConf from '../../src-tauri/tauri.conf.json'

// The version is written down in three places and there is no way to make two of them
// derive from the third: npm reads package.json, cargo reads Cargo.toml, and Tauri reads
// tauri.conf.json to name the installer and to answer getVersion(). So they are asserted
// to agree instead.
//
// This is not tidiness. The updater compares the version in the published manifest with
// the version in the running binary, and the manifest's download URLs are built from the
// installer filenames. If tauri.conf.json says 0.1.2 while package.json says 0.1.1, the
// manifest offers a version whose file is not there, and every installed copy asks for a
// download that answers 404 -- silently, because an update nobody sees failing is still
// an update nobody gets.
//
// It runs in vitest rather than as a script because `pnpm check` is already what every
// CI job gates on, so this fails before anything is built.

// The [package] table is first in the file and `version` appears once inside it.
const cargoVersion = /^\[package\][^[]*?^version = "([^"]+)"/m.exec(cargoToml)?.[1]

describe('the version', () => {
  it('is the same in package.json, tauri.conf.json and Cargo.toml', () => {
    expect(tauriConf.version).toBe(pkg.version)
    expect(cargoVersion).toBe(pkg.version)
  })

  it('is a bare semver, with no leading v', () => {
    // The manifest carries this verbatim and Tauri parses it with the semver crate,
    // which rejects a leading v. Catching it here is cheaper than catching it in a
    // release that no client will take.
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/)
  })
})
