import { cn } from 'cn'
import { useEffect, useMemo, useState } from 'react'

import { license as words } from '@/copy'
import { type LicenseAuthority, createPolarAuthority } from '@/premium/authority'
import { bindingSatisfied, isBound } from '@/premium/binding'
import { licenseBuyUrl } from '@/premium/config'
import { type IdentitySource, createIdentitySource } from '@/premium/identity'
import {
  type Entitlement,
  type GoogleAccount,
  type LicenseProblem,
  readKey,
} from '@/premium/license'
import { heldLicense } from '@/premium/mode'
import { standingOf } from '@/premium/reconfirm'
import { openInBrowser, runningInDesktopApp } from '@/shell'

import { usePremium, useStores } from '../app-context'
import { Block } from '../components/frames'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'

// Buying the premium version, and redeeming a key for it.
//
// The one place in the app where a purchase can be reached. The switched-off controls
// elsewhere stay inert and say only that a feature is part of the premium version: a teacher
// who wants to know more comes here, which is where a teacher goes to look rather than to
// be told, and it means there is one purchase flow rather than one beside every feature.
//
// Renders nothing at all when the build has no shop, which is every build until the paid
// version goes on sale. A teacher is never shown a button that goes nowhere.

// Which of the steps of redeeming a key this teacher is on.
//
// A union rather than a handful of booleans, because several of these are exclusive and
// half the pairs are nonsense: checking while refused, signed in while asking to be. The
// compiler refusing them is cheaper than remembering not to write them.
type Step =
  // Nothing has been asked for yet. What a teacher who has not bought anything sees.
  | { kind: 'offer' }
  // Signed in, with a field to paste into.
  | { kind: 'ready'; who: GoogleAccount }
  | { kind: 'checking'; who: GoogleAccount }
  | { kind: 'refused'; who: GoogleAccount | undefined; why: LicenseProblem }
  // Redeemed just now. Distinct from a license that was already held, because the app has
  // to be reopened before the paid features actually come on.
  | { kind: 'justUnlocked' }

// Long enough to read "your key worked", short enough not to feel stuck.
const REOPENING_AFTER = 1_500

// What this panel is for where it is being shown.
//
// 'full' is Settings: its own card, its own heading, and the offer to buy. A teacher
// there has a working gradebook, so buying leads somewhere -- they turn Drive on and
// their gradebook goes into it.
//
// 'redeemOnly' is the first-run way in, and the difference is not decoration. A teacher
// who has never bought cannot have a gradebook in Drive to open, because getting one
// there takes a license on the computer the gradebook is already on. So buying from that
// screen would be paying to look in an empty Drive: they would unlock, press Open from
// Google Drive, find nothing, and be given no hint that the four steps which would fix it
// all happen on the other computer. What belongs there is redeeming a key that already
// exists, which is exactly what a teacher arriving on a second computer has.
export type LicenseMode = 'full' | 'redeemOnly'

function sentenceFor(why: LicenseProblem): string {
  switch (why.kind) {
    case 'unreadable':
      return words.problem.unreadable
    case 'unknown':
      return words.problem.unknown
    case 'withdrawn':
      return words.problem.withdrawn
    case 'allUsedUp':
      return words.problem.allUsedUp(why.limit)
    case 'notSignedIn':
      return words.problem.notSignedIn
    case 'unreachable':
      return words.problem.unreachable
    case 'notOffered':
      return words.problem.notOffered
    default: {
      const never: never = why
      throw new Error(`Unhandled license problem ${String(never)}`)
    }
  }
}

export function LicenseSection({
  // All five are the platform or the build, handed in so this panel can be walked in a
  // test without a network, without Google opening a window, without the page reloading
  // and without a shop having been configured -- the same arrangement every other effect
  // in this app arrives by.
  authority,
  identity,
  reopen = () => {
    globalThis.location.reload()
  },
  clock = () => Date.now(),
  buyUrl = licenseBuyUrl(),
  reopenAfter = REOPENING_AFTER,
  mode = 'full',
}: {
  authority?: LicenseAuthority
  identity?: IdentitySource
  reopen?: () => void
  clock?: () => number
  buyUrl?: string
  // How long the teacher reads "your key worked" before the app reopens itself. Injected
  // for the same reason reopen is: a test should not have to wait out a pause, and one
  // that stood in for the global clock to avoid it would be testing the stand-in.
  reopenAfter?: number
  mode?: LicenseMode
} = {}) {
  const { premium } = useStores()
  const held = usePremium((p) => heldLicense(p.premium))

  // The shop is built once per render rather than held, because it has no state worth
  // keeping and is cheap: a URL and a fetch. The identity source is held, because the
  // effect below asks it something once and must not ask again on every render.
  const shop = authority ?? createPolarAuthority()
  const who = useMemo(() => identity ?? createIdentitySource(), [identity])

  // A browser sign-in that has just come back to this page, with the key the teacher had
  // pasted before it left. In a browser signing in leaves the page for Google's and
  // comes back to it, so this panel is drawn afresh afterwards: the key goes back in the
  // field, and the account is asked for again, which now completes silently.
  const [resumed] = useState(() => who.signInJustFinished())
  const [step, setStep] = useState<Step>({ kind: 'offer' })
  const [pasted, setPasted] = useState(resumed?.resume ?? '')

  useEffect(() => {
    if (resumed === undefined) return
    let live = true
    void who.askWho().then((answer) => {
      if (!live) return
      setStep(
        answer.isErr()
          ? { kind: 'refused', who: undefined, why: answer.error }
          : { kind: 'ready', who: answer.value },
      )
    })
    return () => {
      live = false
    }
  }, [resumed, who])

  // No shop means nothing to buy and nothing to redeem, so the panel is not drawn. The
  // sections around it close up as though this file did not exist.
  if (!shop.offered()) return null

  // The card and heading, or neither. In redeemOnly the screen around this has already
  // said what it is and drawn its own card, and repeating both reads as two panels
  // arguing with each other.
  //
  // A function that returns elements, deliberately, and not a component declared here. A
  // component defined inside a render is a new type on every render, so React unmounts and
  // remounts everything inside it -- which threw away the key field's contents on every
  // keystroke and left the box empty. The tests caught it; a teacher would have typed one
  // character and watched it vanish.
  const framed = (description: string, children: React.ReactNode) =>
    mode === 'full' ? (
      <Block title={words.title} description={description}>
        {children}
      </Block>
    ) : (
      <div>{children}</div>
    )

  // The pasted key goes with the sign-in, so that a browser leaving this page for Google
  // brings it back: see resumed above.
  const askForAccount = async (): Promise<void> => {
    const answer = await who.askWho(pasted === '' ? undefined : pasted)
    if (answer.isErr()) {
      setStep({ kind: 'refused', who: undefined, why: answer.error })
      return
    }
    setStep({ kind: 'ready', who: answer.value })
  }

  const redeem = async (account: GoogleAccount): Promise<void> => {
    const key = readKey(pasted)
    if (key.isErr()) {
      setStep({ kind: 'refused', who: account, why: key.error })
      return
    }

    setStep({ kind: 'checking', who: account })
    const answer = await shop.activate(key.value, account)
    if (answer.isErr()) {
      setStep({ kind: 'refused', who: account, why: answer.error })
      return
    }

    // Withdrawn the moment it was redeemed. Unlikely, and still answered, because the
    // alternative is recording a license the shop has already said no to.
    if (answer.value.status !== 'granted') {
      setStep({ kind: 'refused', who: account, why: { kind: 'withdrawn' } })
      return
    }

    const now = clock()
    const entitlement: Entitlement = {
      v: 1,
      key: key.value,
      activationId: answer.value.activationId,
      boundTo: account,
      activatedAt: now,
      // The shop has just agreed, so the grace period starts now rather than at zero.
      confirmedAt: now,
      ...(answer.value.expiresAt === undefined ? {} : { expiresAt: answer.value.expiresAt }),
    }
    premium.getState().setLicensed(entitlement)
    setPasted('')
    setStep({ kind: 'justUnlocked' })

    // Reopened for the teacher rather than asked for.
    //
    // Where a gradebook may be kept is worked out once when the app starts -- Google
    // Drive is not switched off for a free teacher, it is never built -- so the paid
    // features do not appear until it starts again. That is a fact about how the app is
    // put together, and a teacher who has just paid should not have to learn it, nor be
    // handed a button whose purpose they have to guess at.
    //
    // The wait is so the sentence above can be read first, so that the reload is
    // something the app announced rather than something that happened. Nothing is lost
    // either way: every edit is on this computer before this could run.
    globalThis.setTimeout(reopen, reopenAfter)
  }

  const handBack = async (entitlement: Entitlement): Promise<void> => {
    // The slot is asked for back first, but the license goes either way: a teacher who
    // is removing a key from a computer in front of them must not be stopped by the shop
    // being unreachable. The cost of the shop not hearing is one slot, which the owner
    // can free from the dashboard.
    await shop.deactivate(entitlement)
    premium.getState().clearLicense()
    setStep({ kind: 'offer' })
  }

  // A license already held, which is the ordinary state for a teacher who has bought the
  // app. Drawn before the steps below, because none of them apply.
  if (held !== undefined && step.kind !== 'justUnlocked') {
    const standing = standingOf({ kind: 'licensed', entitlement: held }, clock())
    return framed(
      isBound(held.boundTo) ? words.unlockedFor(held.boundTo.email) : words.unlockedHere,
      <>
        {/* The same top margin the other two branches carry, for the same reason: Block
            draws its description and hands over with no gap, so without it the Remove
            button sat flush against "The premium version is on". */}
        <div className={cn('space-y-3 text-sm', mode === 'full' && 'mt-4')}>
          {standing.kind === 'needsChecking' && (
            <p className="text-muted-foreground">
              {words.needsChecking.inDays(standing.daysLeft)} {words.needsChecking.willReconnect}
            </p>
          )}
          <div>
            <Button
              variant="outline"
              onClick={() => {
                void handBack(held)
              }}
            >
              {words.remove}
            </Button>
            {/* mt-4, matching the gap above the button rather than the mt-2 a hint under a
                control usually gets. The button here has a sentence on both sides of it --
                what the license is doing, then what removing it would do -- and with 20
                above and 10 below it sat nearer the line it is not about. */}
            <p className="text-muted-foreground mt-4">{words.removeHint}</p>
          </div>
        </div>
      </>,
    )
  }

  // The account the key would be tied to, whichever step carries one. Read once rather
  // than narrowed at each use: three of the steps hold an account and one holds one
  // optionally, and testing for that at every use is how a screen ends up disagreeing
  // with itself about whether somebody is signed in.
  // Falls back to what the binding policy says about having no account at all, so that
  // where binding is only preferred the field is simply there and no Google window is
  // ever opened. Under 'required' this is undefined until a teacher signs in, which is
  // what puts the sign-in on screen.
  const withoutOne = bindingSatisfied(undefined)
  const accountInHand: GoogleAccount | undefined =
    step.kind === 'ready' || step.kind === 'checking' || step.kind === 'refused'
      ? step.who
      : withoutOne.isOk()
        ? withoutOne.value
        : undefined
  const checking = step.kind === 'checking'

  return framed(
    words.whatItIs,
    <>
      {/* A top margin in full mode only. Block draws its heading and its description and
          then hands over with no gap of its own -- every other block on this page sets its
          own top margin the same way -- and without it the buy button sat flush against
          the sentence above it while every other line in the block had room.
          redeemOnly has no Block around it at all, so there is nothing to clear there and
          the screen it sits on spaces it along with everything else it is holding. */}
      {step.kind === 'justUnlocked' ? (
        <div className={cn('space-y-3 text-sm', mode === 'full' && 'mt-4')}>
          {/* The button stays, for the teacher whose browser blocked the timer and for
              anyone who would rather not wait. It does what the app is already about to
              do, so pressing it is never wrong. */}
          <p>{words.reopenToFinish}</p>
          <Button onClick={reopen}>{words.reopenNow}</Button>
        </div>
      ) : (
        <div className={cn('space-y-5 text-sm', mode === 'full' && 'mt-4')}>
          {/* Two steps of one thing, in order, rather than two buttons a teacher has to
              choose between.

              They were side by side and equal -- buy, or say you already have a key --
              which asked somebody who had just arrived to answer a question about which
              of two paths they were on before anything had told them there were two. The
              sequence is what was missing: buying sends a key, and the key goes in below.
              So the offer is the first step and always primary, redeeming is the second
              step under a heading of its own, and both are visible at once because they
              are consecutive rather than alternative. */}
          {/* Buying, which is only offered where buying leads somewhere. See LicenseMode:
              a teacher redeeming on a second computer cannot be sold anything useful,
              because a gradebook only reaches Drive from the computer it is already on. */}
          {mode === 'full' && buyUrl !== '' && (
            <div className="space-y-2">
              <Button asChild>
                {/* An anchor, still, because that is what this is and a browser should
                    get the middle click and the right-click menu that come with one. The
                    desktop window has no handler for a new one, so there it is stopped
                    and the address is handed to the teacher's own browser instead --
                    which is where a checkout belongs anyway. */}
                <a
                  href={buyUrl}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(event) => {
                    if (!runningInDesktopApp()) return
                    event.preventDefault()
                    void openInBrowser(buyUrl)
                  }}
                >
                  {words.buy}
                </a>
              </Button>
              <p className="text-muted-foreground">{words.keyComesByEmail}</p>
            </div>
          )}

          <div className={mode === 'full' ? 'space-y-2 border-t pt-4' : 'space-y-2'}>
            {mode === 'full' && <p className="font-medium">{words.alreadyBought}</p>}

            {step.kind === 'refused' && <p role="alert">{sentenceFor(step.why)}</p>}

            {/* Asking for the account, whenever there is not one yet. */}
            {accountInHand === undefined && (
              <>
                <p className="text-muted-foreground">{words.whyAccount}</p>
                <Button
                  variant="outline"
                  onClick={() => {
                    void askForAccount()
                  }}
                >
                  {words.signIn}
                </Button>
              </>
            )}

            {/* The field, with the account the key will be tied to named above it, so a
              teacher with a personal Google account and a school one notices before they
              paste rather than afterwards. */}
            {accountInHand !== undefined && (
              <div className="space-y-2">
                {isBound(accountInHand) && (
                  <p className="text-muted-foreground">{words.signedInAs(accountInHand.email)}</p>
                )}
                <label className="block" htmlFor="license-key">
                  {words.pasteKey}
                </label>
                {/* The field and its button on one line, as a row that says so.
                    An input is w-full but still inline, so the button was landing beside
                    it anyway -- with the two boxes touching, because the stack's spacing
                    only puts room above a line and there was nothing above. A row with a
                    gap is what was meant, and it is what the gradebook's own name field
                    does a block further up this page. */}
                <div className="flex max-w-md items-center gap-2">
                  <Input
                    id="license-key"
                    // Wide enough for a key and no wider. A box the width of the card
                    // reads as a field nobody sized.
                    className="min-w-0 flex-1"
                    value={pasted}
                    disabled={checking}
                    placeholder={words.pasteKeyHint}
                    onChange={(event) => {
                      setPasted(event.target.value)
                    }}
                    // Enter unlocks, which is what pressing it in a box with one button
                    // beside it means everywhere else in this app. A teacher who pastes a
                    // key and presses Enter was getting nothing at all.
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && !checking) void redeem(accountInHand)
                    }}
                  />
                  <Button
                    className="flex-none"
                    disabled={checking}
                    onClick={() => {
                      void redeem(accountInHand)
                    }}
                  >
                    {checking ? words.checking : words.unlock}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>,
  )
}
