import { useEffect, useState } from 'react'

import { settings } from '@/copy'
import {
  type CopyState,
  type Destination,
  type FileLocation,
  type PlaceKind,
  type RenameOutcome,
  gradebookName,
  whereItIs,
} from '@/store'

import { useDestinations, useGradebook } from '../app-context'
import { Block } from '../components/frames'
import { HoverHint } from '../components/hover-hint'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Label } from '../components/ui/label'
import { Switch } from '../components/ui/switch'
import { PaidOnly } from '../components/paid-only'
import { InstallButton } from '../shell/install-button'
import { useInstallState } from '../shell/use-install'

// Where copies of the gradebook are kept.
//
// There is one gradebook, and it is in this browser's own storage. This is not a choice
// between places: it is a list of the other places a copy of it is kept, each on or off.
// Nothing here asks a teacher which copy to use, because copies are the same gradebook.
//
// One name at the top rather than one per place, for the same reason: they are copies of
// one gradebook, so calling it Room 14 means Room 14 wherever it is kept. The name is the
// gradebook's own, and each file is named after it -- which is why a copy that could not
// take the name says so on its row rather than the name quietly being wrong everywhere.

function howItIsGoing(status: CopyState): string {
  switch (status.kind) {
    case 'upToDate':
      return settings.copies.status.upToDate
    case 'behind':
      return status.why === 'offline'
        ? settings.copies.status.offline
        : settings.copies.status.behind
    case 'needsYou':
      return status.problem.message
    default: {
      const never: never = status
      throw new Error(`Unhandled status ${String(never)}`)
    }
  }
}

// Why this copy is not called what the gradebook is called. Nothing at all when it is:
// a copy that took the name needs no sentence, and saying "renamed" under every row
// would be the app congratulating itself.
function whatTheRenameDid(outcome: RenameOutcome | undefined): string | undefined {
  if (outcome === undefined || outcome.kind === 'renamed') return undefined
  // Renamed the only way a browser allows: written to a new file of that name. Worth
  // saying because the file they had is still sitting there under the old name.
  if (outcome.kind === 'newFile') return settings.copies.nowInNewFile(outcome.name)
  if (outcome.kind === 'unsupported') return settings.copies.cannotBeRenamed
  return outcome.why
}

// What one row is showing, worked out once from the three lists the store keeps.
//
// It was four conditions read as a chain in the markup and then two of them tested again
// by hand further down, so adding a fifth state meant finding every place that had assumed
// there were four. Each case carries what it needs, which is also what stops the waiting
// branch from having to guess at a location it is holding.
type RowState =
  | { kind: 'locked' }
  // A file this app was given and may no longer write to. Not off: the file is chosen and
  // the gradebook is in it, and saying "Off" here is what sent teachers to the switch,
  // which opens a dialog and makes a second file.
  | { kind: 'lapsed'; location: FileLocation }
  | { kind: 'kept'; copy: Destination }
  | { kind: 'off' }

function rowState(
  where: PlaceKind,
  paidOnly: readonly PlaceKind[],
  keptAt: ReadonlyMap<PlaceKind, Destination>,
  lapsedAt: ReadonlyMap<PlaceKind, FileLocation>,
): RowState {
  if (paidOnly.includes(where)) return { kind: 'locked' }
  const location = lapsedAt.get(where)
  if (location !== undefined) return { kind: 'lapsed', location }
  const copy = keptAt.get(where)
  return copy === undefined ? { kind: 'off' } : { kind: 'kept', copy }
}

export function CopiesSection() {
  const gb = useGradebook()
  const offered = useDestinations((s) => s.offered)
  const paidOnly = useDestinations((s) => s.paidOnly)
  const kept = useDestinations((s) => s.kept)
  const waiting = useDestinations((s) => s.needsPermission)
  const problem = useDestinations((s) => s.problem)
  const desktop = useDestinations((s) => s.desktop)
  const turnOn = useDestinations((s) => s.turnOn)
  const signInAgain = useDestinations((s) => s.signInAgain)
  const turnOff = useDestinations((s) => s.turnOff)
  const change = useDestinations((s) => s.change)
  const rename = useDestinations((s) => s.rename)
  const allowAgain = useDestinations((s) => s.allowAgain)
  const signOutOf = useDestinations((s) => s.signOutOf)
  const canSignOutOf = useDestinations((s) => s.canSignOutOf)
  const settleLocations = useDestinations((s) => s.settleLocations)
  const install = useInstallState()
  const [busy, setBusy] = useState(false)
  // Which place was just signed out of, so the row can say what happened. Cleared when
  // anything else is done to that row, because the sentence is about the moment.
  const [signedOutOf, setSignedOutOf] = useState<PlaceKind | undefined>(undefined)
  // What the teacher has typed, once they start typing. Until then the box shows the name
  // the gradebook actually has, so what is on screen cannot drift from what is stored.
  const [typed, setTyped] = useState<string | undefined>(undefined)

  // Only Google Drive has anything to add, and only a folder chain. Asked once the screen
  // is up rather than before it: every row is already showing what its place could say
  // without going and asking, so this can be slow and can come to nothing.
  useEffect(() => {
    void settleLocations()
  }, [settleLocations])

  const keptAt = new Map<PlaceKind, Destination>(kept.map((one) => [one.where, one]))
  // One map rather than a set of names beside a map of locations: a place is waiting
  // exactly when there is a location here for it, so the two cannot fall out of step and
  // there is no missing-location case to paper over.
  const lapsedAt = new Map<PlaceKind, FileLocation>(waiting.map((one) => [one.where, one.location]))
  // The places that work here, then the ones held back as paid. Appended rather than
  // woven in because Google Drive is last in the list a paid teacher is offered anyway,
  // so the two orders are the same one; if a paid-only place is ever added above Drive
  // this is the line that has to decide again.
  const rows = [...offered, ...paidOnly]

  const nameNow = gradebookName(gb)
  const showing = typed ?? nameNow
  // Whether the teacher has changed the name, which is what decides the button. Compared
  // against the name the gradebook has rather than merely against having typed, so typing
  // and then putting it back is not a rename.
  const renaming = showing.trim() !== nameNow
  // The one copy there is anywhere else to put. Google Drive has no dialog, so with only
  // Drive kept there is nothing to move and the button says so by being unavailable.
  const movable = kept.find((one) => one.canBeChosen)?.where

  // How this app holds onto the teacher's file, which is not the same in all three of the
  // ways it runs. Said because the browser-tab case looks like a fault and is not: the
  // permission lapses on every reopening, and the fix is a button rather than a new file.
  const holding = desktop
    ? settings.copies.holding.desktopApp
    : install.kind === 'installed'
      ? settings.copies.holding.installed
      : settings.copies.holding.browserTab

  const run = (action: () => Promise<unknown>) => {
    setBusy(true)
    void action().finally(() => {
      setBusy(false)
    })
  }

  return (
    <Block
      tourAnchor="settings-copies"
      title={settings.copies.title}
      description={settings.copies.description}
    >
      {/* One name, every copy. Always shown: a gradebook has a name whether or not any
          copy of it can be renamed, and this used to appear only when one could. */}
      <form
        className="mt-4 flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          // The typing is held until the action has finished, so closing the dialog puts
          // the box back to the name the gradebook actually has. Clearing it first showed
          // the new name for a moment on a rename that never happened.
          run(async () => {
            if (renaming) await rename(showing)
            else if (movable !== undefined) await change(movable)
            setTyped(undefined)
          })
        }}
      >
        <div className="min-w-0 flex-1">
          <Label htmlFor="gradebook-name" className="text-sm">
            {settings.copies.nameLabel}
          </Label>
          <Input
            id="gradebook-name"
            className="mt-1 max-w-80"
            value={showing}
            onChange={(event) => {
              setTyped(event.target.value)
            }}
          />
        </div>
        {/* One button, saying what it will do. Typing means rename; leaving the name alone
            means keep the same gradebook somewhere else. */}
        <Button
          type="submit"
          variant="outline"
          disabled={busy || showing.trim() === '' || (!renaming && movable === undefined)}
        >
          {renaming ? settings.copies.rename : settings.copies.move}
        </Button>
      </form>
      <p className="text-muted-foreground mt-2 text-xs">{settings.copies.nameHint}</p>

      <ul className="mt-5 space-y-4">
        {rows.map((where) => {
          const state = rowState(where, paidOnly, keptAt, lapsedAt)
          const copy = state.kind === 'kept' ? state.copy : undefined
          return (
            <li key={where} className="flex items-start justify-between gap-6">
              <div className="min-w-0">
                {/* The place, and beside it how its copy is getting on. Together because
                    they are one sentence about one place -- Google Drive, up to date --
                    and because it puts the answer to "is my marking safe" on the same line
                    as the thing it is about, rather than three lines down. */}
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <Label htmlFor={`keep-${where}`} className="text-base">
                    {settings.copies.placeName(where)}
                  </Label>
                  {copy !== undefined && (
                    <span className="text-muted-foreground text-xs">
                      {howItIsGoing(copy.status)}
                    </span>
                  )}
                </div>
                {state.kind === 'locked' && <PaidOnly className="mt-1 block" />}
                {/* What just happened, in place of the row's usual "Off". */}
                {signedOutOf === where ? (
                  <p className="text-muted-foreground mt-1 text-sm">{settings.copies.signedOut}</p>
                ) : (
                  state.kind === 'off' && (
                    <p className="text-muted-foreground mt-1 text-sm">{settings.copies.off}</p>
                  )
                )}
                {state.kind === 'lapsed' && (
                  <>
                    <p className="text-foreground mt-1 font-mono text-xs break-all">
                      {whereItIs(state.location)}
                    </p>
                    <p className="text-muted-foreground mt-1 text-xs">
                      {settings.copies.needsPermission}
                    </p>
                  </>
                )}
                {copy !== undefined && (
                  <>
                    {/* A path has no spaces to wrap at, so it is cut off at the width
                        there is rather than pushing the page sideways, with the whole of
                        it on hover. It used to break anywhere instead, which showed all
                        of it down three or four lines and left the hover repeating what
                        was already on the screen. */}
                    <HoverHint hint={whereItIs(copy.location)}>
                      <p className="text-foreground mt-1 truncate font-mono text-xs">
                        {whereItIs(copy.location)}
                      </p>
                    </HoverHint>
                    {/* What a teacher may safely do to this file outside the app, which is
                        the opposite in the two places and is otherwise only learned by
                        breaking it. Under the path, because it is about that file. */}
                    <p className="text-muted-foreground mt-1 text-xs">
                      {settings.copies.movingItYourself(where)}
                    </p>
                    {/* Only when this copy is not called what the gradebook is called.
                        The name it kept is named, because the row above shows it and a
                        teacher comparing two rows should not have to work out which. */}
                    {whatTheRenameDid(copy.rename) !== undefined && (
                      <p className="text-muted-foreground mt-1 text-xs">
                        {whatTheRenameDid(copy.rename)}
                      </p>
                    )}
                  </>
                )}
              </div>
              <div className="flex flex-none items-center gap-3">
                {/* A copy that has stopped and can be started again by signing in.
                    Google Drive's token dies with the browser session, so this row asked
                    for a sign-in with nothing on it to press. Signing in again carries on with the same
                    file and the same record of what the two copies last agreed on. It
                    used to turn the place on afresh, which forgot that record, so any
                    marks not yet sent came back as a choice between two whole gradebooks. */}
                {copy?.status.kind === 'needsYou' && copy.canSignInAgain && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => {
                      run(() => signInAgain(where))
                    }}
                  >
                    {settings.copies.signIn}
                  </Button>
                )}
                {state.kind === 'lapsed' && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => {
                      run(() => allowAgain(where))
                    }}
                  >
                    {settings.copies.allowAgain}
                  </Button>
                )}
                {/* Leaving the Google account, which is the only way to change which one
                    the app uses: turning the copy off keeps the token, so switching it
                    back on went straight to the same account.

                    Only where the place has an account to leave, and not on a paid-only
                    row -- there is nothing signed in to on a place the teacher has never
                    been able to turn on. */}
                {state.kind !== 'locked' && canSignOutOf(where) && (
                  // The reassurance on hover rather than as a line in the row: what a
                  // teacher wants to know before pressing this is whether their gradebook
                  // goes with it, and that question is only asked while looking at the
                  // button. What happened is said afterwards, where the row can be read.
                  <HoverHint hint={settings.copies.signOutKeepsTheFile}>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => {
                        run(async () => {
                          if (await signOutOf(where)) setSignedOutOf(where)
                        })
                      }}
                    >
                      {settings.copies.signOut}
                    </Button>
                  </HoverHint>
                )}
                {/* No handler at all on a paid-only row rather than a guard inside one:
                    there is then no path to reach, whatever a later change does to the
                    disabled attribute. */}
                {state.kind === 'locked' ? (
                  <Switch id={`keep-${where}`} checked={false} disabled />
                ) : (
                  <Switch
                    id={`keep-${where}`}
                    checked={copy !== undefined}
                    disabled={busy}
                    onCheckedChange={(on) => {
                      // The sign-out notice is about a moment, and this row has moved on.
                      setSignedOutOf(undefined)
                      run(() => (on ? turnOn(where) : turnOff(where)))
                    }}
                  />
                )}
              </div>
            </li>
          )
        })}
      </ul>

      {kept.length === 0 && waiting.length === 0 && (
        <p className="text-muted-foreground mt-4 text-xs">{settings.copies.onlyCopy}</p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3 border-t pt-4">
        <p className="text-muted-foreground min-w-0 flex-1 text-xs">{holding}</p>
        {/* InstallButton decides for itself whether there is anything to offer -- it is
            null on the desktop app and on one already installed -- so gating it here would
            be a second, weaker copy of that rule. */}
        <InstallButton />
      </div>

      {problem !== undefined && <p className="text-destructive mt-3 text-sm">{problem.message}</p>}
    </Block>
  )
}
