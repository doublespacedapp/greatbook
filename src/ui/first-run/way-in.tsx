import { useState } from 'react'

import { firstRun } from '@/copy'
import type { LicenseAuthority } from '@/premium/authority'
import { premiumOn } from '@/premium/mode'
import { type SandboxStores, createSandboxStores } from '@/store'

import { useDestinations, usePremium, useStores } from '../app-context'
import { Lockup } from '../components/brand'
import { Button } from '../components/ui/button'
import { TourSandbox } from '../tour/sandbox'
import { FirstRun } from './first-run'
import { readWayInStep, writeWayInStep } from './way-in-step'
import { LicenseSection } from '../settings/license-section'

// The first thing a teacher sees, and the question the app never used to ask: is this a
// new gradebook or one you already have?
//
// Everyone was treated as new. A teacher opening the app on a second computer was walked
// through the wizard and made to build a gradebook they already had, with no way to say
// otherwise -- and no way to reach Settings either, because Settings lives inside an app
// that does not open until a gradebook exists. For a teacher whose gradebook was in Drive
// that was the paid feature failing at the only moment it was for.
//
// The fork is here rather than inside the wizard because it is not a wizard step. It asks
// which of two different things is happening, and the wizard is one of the answers.

type Step =
  // The fork itself.
  | { kind: 'asking' }
  // Building a new one: the wizard, exactly as it was.
  | { kind: 'fresh' }
  // Opening one that exists, and where it is being looked for.
  | { kind: 'already' }
  | { kind: 'opening'; where: 'deviceFile' | 'drive' }
  // Looked and found nothing, which is its own answer and not a failure.
  | { kind: 'nothingFound'; where: 'deviceFile' | 'drive' }

// Where the teacher had got to, across the reload that redeeming a key does. See
// way-in-step.ts, which says why that reload exists and why this has to outlive it.
function rememberedStep(): Step {
  const kept = readWayInStep()
  return kept === undefined ? { kind: 'asking' } : { kind: kept }
}

function rememberStep(step: Step): void {
  if (step.kind === 'fresh' || step.kind === 'already') writeWayInStep(step.kind)
  else if (step.kind === 'asking') writeWayInStep(undefined)
  // opening and nothingFound leave whatever was there, which is 'already': the place the
  // teacher came from, and the one to put them back on rather than a state claiming
  // something is still under way.
}

export function WayIn({
  // The shop, handed in for the same reason LicenseSection takes one: without it the
  // redeem field below is drawn only when the build was given a shop id, so whether this
  // screen can be tested at all would depend on the environment the tests happen to run
  // in. It did: a developer with a .env.local passed and continuous integration, which has
  // no such file, failed on the one assertion about the key field.
  authority,
}: { authority?: LicenseAuthority } = {}) {
  const openExisting = useDestinations((s) => s.openExisting)
  const paid = usePremium((p) => premiumOn(p.premium))
  const { premium: premiumStore } = useStores()
  // Seeded from what was kept rather than always the fork, so the reload after a key is
  // redeemed puts the teacher back where they were. See rememberedStep.
  const [step, setStepState] = useState<Step>(rememberedStep)
  const setStep = (next: Step): void => {
    rememberStep(next)
    setStepState(next)
  }
  // Room 14 in memory, while a teacher is looking at it. Held here rather than in a store
  // because it dies with the look: nothing about it is written and nothing outside this
  // asks whether it is open.
  const [sampling, setSampling] = useState<SandboxStores | null>(null)

  // The sample, over everything, holding its own stores. Offered from this screen rather
  // than from inside the wizard, where it used to sit in the footer of the first step: a
  // teacher wondering whether this app is for them should not have to answer "new or
  // existing" before they may look, and that answer is the one thing a sample is meant to
  // help them give.
  if (sampling !== null)
    return (
      <TourSandbox
        stores={sampling}
        leaveLabel={firstRun.sample.leave}
        onLeave={() => {
          setSampling(null)
        }}
      />
    )

  // The wizard, with a way back to this screen from its first step. Without that,
  // answering "new gradebook" was a one-way door: the other answer and the sample both
  // sit here, and neither could be reached again.
  if (step.kind === 'fresh')
    return (
      <FirstRun
        onBack={() => {
          setStep({ kind: 'asking' })
        }}
      />
    )

  const open = (where: 'deviceFile' | 'drive') => () => {
    setStep({ kind: 'opening', where })
    void openExisting(where).then((found) => {
      // Found, and the app has the gradebook: this screen goes away on its own, because
      // the root stops rendering it the moment there are classes to show. Nothing else to
      // do here, and nothing to say.
      if (!found) setStep({ kind: 'nothingFound', where })
    })
  }

  const busy = step.kind === 'opening'

  return (
    <div className="bg-background text-foreground h-full overflow-y-auto">
      <div className="flex min-h-full items-center justify-center p-6">
        <div className="bg-card w-full max-w-2xl rounded border p-7">
          {/* The one screen with room for the whole lockup, and the one moment it is
              worth the room: a teacher who has just been sent a link is meeting the name
              here for the first time. The two-tone is what shows them where to cut the
              compound -- great, then book -- which a single color cannot. */}
          <Lockup className="mb-5 h-7" />
          <h1 className="text-lg font-medium">{firstRun.wayIn.title}</h1>
          <p className="text-muted-foreground mt-3 text-sm">{firstRun.wayIn.body}</p>

          {step.kind === 'asking' ? (
            <div className="mt-6 space-y-5">
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  onClick={() => {
                    setStep({ kind: 'fresh' })
                  }}
                >
                  {firstRun.wayIn.fresh}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setStep({ kind: 'already' })
                  }}
                >
                  {firstRun.wayIn.already}
                </Button>
              </div>

              {/* The third thing a teacher can do, and the only one that commits them to
                  nothing. It was a text link in the footer of the wizard's first step,
                  which put it behind the very question it exists to help answer: a
                  teacher deciding whether this app is for them had to say they were
                  starting a new gradebook before they were allowed to look at one. */}
              <div className="border-t pt-4">
                <Button
                  variant="outline"
                  onClick={() => {
                    setSampling(createSandboxStores(premiumStore))
                  }}
                >
                  {firstRun.sample.offer}
                </Button>
                <p className="text-muted-foreground mt-2 text-sm">{firstRun.sample.why}</p>
              </div>
            </div>
          ) : (
            <div className="mt-6 space-y-6">
              {/* The ways in that can actually be taken. The file is first and primary
                  because it is free and needs no sign-in, and because a teacher who is
                  unsure which they have can always try it.

                  Drive appears here only for a teacher who can press it. The rest of the
                  app draws a paid control switched off, and rightly: that is how a
                  teacher learns the feature is there at all. Here the paragraph below
                  does that job and does it better -- it names Drive, says it is a premium
                  feature and gives the three steps -- so a grayed button beside a live one
                  would teach nothing the text does not, while asking a teacher to weigh
                  two choices when only one can be taken. */}
              <div className="flex flex-wrap items-center gap-3">
                <Button disabled={busy} onClick={open('deviceFile')}>
                  {busy && step.where === 'deviceFile'
                    ? firstRun.wayIn.opening
                    : firstRun.wayIn.fromFile}
                </Button>
                {paid && (
                  <Button variant="outline" disabled={busy} onClick={open('drive')}>
                    {busy && step.where === 'drive'
                      ? firstRun.wayIn.opening
                      : firstRun.wayIn.fromDrive}
                  </Button>
                )}
              </div>

              {step.kind === 'nothingFound' && (
                <p className="text-sm" role="alert">
                  {step.where === 'drive' ? firstRun.wayIn.noneInDrive : firstRun.wayIn.noneInFile}
                </p>
              )}

              {/* What to do about Drive, in the order it happens and naming the computer
                  each step happens on.

                  The one-line paid notice used elsewhere is not enough here. It says a
                  feature costs money, which everywhere else is the whole truth because the
                  teacher can go and buy it. Here the important part is that buying on this
                  computer would not help: a gradebook only reaches Drive from the computer
                  it is already on, so the purchase and the switch both belong over there,
                  and only the key comes back here. Graying the button and saying nothing
                  else left both teachers stuck -- the one who has not bought with no idea
                  what to do, and the one who has with no idea that pasting is next. */}
              {/* space-y-4 between the two things below -- the explanation, and the field
                  -- against space-y-2 inside the explanation itself. Three sentences and a
                  labeled box all spaced about the same made one list of five items out of
                  what is two groups. */}
              {!paid && (
                <div className="space-y-4 border-t pt-5">
                  {/* space-y-2 rather than space-y-1. The middle sentence is two lines
                      long at this width, and at 5px apart the gap between the paragraphs
                      was smaller than the gap between that sentence's own two lines: three
                      separate things -- what it costs, what to do on the other computer,
                      what to do back here -- read as one block of text nobody could find
                      the steps in. */}
                  <div className="space-y-2 text-sm">
                    <p className="text-muted-foreground">{firstRun.wayIn.driveElsewhere}</p>
                    <p>{firstRun.wayIn.driveSteps}</p>
                    <p className="text-muted-foreground">{firstRun.wayIn.needsKey}</p>
                  </div>
                  {/* Spread rather than passed, because exactOptionalPropertyTypes draws a
                      distinction between a prop left out and a prop given undefined, and
                      LicenseSection wants the former: absent means it builds its own. */}
                  <LicenseSection
                    mode="redeemOnly"
                    {...(authority === undefined ? {} : { authority })}
                  />
                </div>
              )}

              {/* Outline, which is what Back is everywhere else: on all three steps of
                  the wizard and on the way out of the sample. It was ghost here, so the
                  same word carried two weights depending on which screen a teacher was
                  standing on. */}
              <div className="border-t pt-4">
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setStep({ kind: 'asking' })
                  }}
                >
                  {firstRun.wayIn.back}
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
