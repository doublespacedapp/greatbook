// Which step of the way in the teacher is on, kept across a reload of the page.
//
// This exists because of the one reload the app does on purpose. Redeeming a key has to
// reopen the app before the paid places exist at all -- the list of them is settled when
// the stores are built, from whether the teacher had paid at that moment -- and a reload
// throws away everything React is holding. A teacher who pressed "Open an existing
// gradebook", pasted their key and waited was then put back on the fork and had to press
// it a second time, which is what a teacher testing the build reported.
//
// sessionStorage, so it survives that reload and not the closing of the tab: a wizard
// position is about what someone is in the middle of, and there is no middle left the
// next time they open the app.
//
// Its own file rather than way-in.tsx so that the screen exports a component and nothing
// else, which is what lets a change to it refresh in place while the app is running.

// Only the two answers that are a place to stand. The fork itself is the absence of one,
// and the steps that describe an operation under way are not written at all: a reload
// interrupted them, so the teacher comes back to the screen that offers to try again.
export type KeptStep = 'fresh' | 'already'

const STEP_KEY = 'greatbook-way-in-step'

export function readWayInStep(): KeptStep | undefined {
  try {
    const raw = sessionStorage.getItem(STEP_KEY)
    return raw === 'fresh' || raw === 'already' ? raw : undefined
  } catch {
    // A browser refusing session storage, which costs the teacher one extra press after
    // redeeming a key and nothing else at all.
    return undefined
  }
}

export function writeWayInStep(step: KeptStep | undefined): void {
  try {
    if (step === undefined) sessionStorage.removeItem(STEP_KEY)
    else sessionStorage.setItem(STEP_KEY, step)
  } catch {
    // As above.
  }
}

// Once the teacher is through, so that opening the app again starts at the fork rather
// than halfway into a wizard they finished.
export function forgetWayInStep(): void {
  writeWayInStep(undefined)
}
