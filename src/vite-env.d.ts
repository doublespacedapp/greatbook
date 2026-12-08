/// <reference types="vite/client" />

// What this build was told, beyond what Vite tells every build.
interface ImportMetaEnv {
  // Which shop sells the premium version and answers for the keys it sold.
  //
  // Unset in an ordinary build, which is every build that has not gone out of its way,
  // and unset means there is nothing to buy at all: no offer, no field to paste a key
  // into, and no code path that reaches the shop. So forgetting to think about it leaves
  // teachers exactly where they were rather than showing them a broken purchase.
  readonly VITE_LICENSE_SHOP_ID?: string

  // Where the shop is asked. Defaults to the live shop; set to the sandbox to walk a
  // purchase end to end with a test card and no money.
  //
  // This is the one setting that exists so a build can be tested rather than sold, and
  // it is deliberately not a switch that turns the paid features on: a build pointed at
  // the sandbox still has to buy a key and still has to redeem it, which is the whole
  // point of testing it.
  readonly VITE_LICENSE_API_BASE?: string

  // The shop's hosted checkout, where "Get the premium version" goes. Unset means the offer
  // is not drawn, so a teacher is never shown a button that goes nowhere.
  readonly VITE_LICENSE_BUY_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

// The version in package.json, stated at build time by vite.config.ts.
//
// Only the browser build reads this. The desktop app asks Tauri for the version of the
// binary it is running in, which is the one that matters when deciding whether a release
// is newer than what is installed.
declare const __APP_VERSION__: string
