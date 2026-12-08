import { useState } from 'react'

import { firstRun } from '@/copy'

import { gradebookName } from '@/store'

import { useDestinations, useGradebook, usePrefs, useStores } from '../app-context'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'

// Where the gradebook is going to be kept, asked once, before any marking happens.
//
// This is the one screen in the app that stops a teacher, and it is deliberate. Why the
// question is worth stopping for, and why each sentence says what it says, is recorded
// with the words in copy/first-run.
//
// It comes after the wizard rather than before it. Nothing is written until the wizard's
// last step, so backing out of that costs nothing, and a teacher who has not yet seen
// what this app is should not be asked to name a file for it.
//
// It is recoverable two ways, and it needs both. A browser opens its file dialog only
// from a click, so the button is always here to click again, and closing the dialog leaves
// this screen as it was rather than reopening it. That alone was not enough: where the
// dialog is forbidden by policy the button can be clicked for ever and never succeed, so
// after two goes there is a way through as well. See carriedOnWithoutAFile.
export function ChooseAPlace() {
  const turnOn = useDestinations((s) => s.turnOn)
  const offered = useDestinations((s) => s.offered)
  const problem = useDestinations((s) => s.problem)
  const carryOn = usePrefs((p) => p.setCarriedOnWithoutAFile)
  const { gradebook } = useStores()
  const gb = useGradebook()

  // The gradebook's own name, which is what the file will be called. Prefilled rather
  // than left empty: a teacher who does not care presses the button and gets the name the
  // app would have chosen anyway, and one who does types over it.
  const [name, setName] = useState(() => gradebookName(gb))
  // Attempts that came back with nothing. This screen unmounts the moment one succeeds,
  // so every attempt counted here is one that did not.
  const [refused, setRefused] = useState(0)
  const [busy, setBusy] = useState(false)

  // The name goes on the gradebook, then the file is made.
  //
  // That order is what seeds the save dialog with the teacher's own words, so the dialog
  // is something to accept rather than fill in again.
  //
  // A teacher who types a different name into the dialog does not end up with a gradebook
  // and a file called different things: destinations.ts follows meta.name onto every copy
  // whenever it changes, so the file is brought to the name typed here. That direction is
  // deliberate and is not this screen's to reverse -- making a file's name authoritative
  // would propagate a rename made in Google Drive back onto every other copy, which
  // places.ts forbids. So this box is the name, and the dialog only settles where the
  // file sits.
  const save = () => {
    setBusy(true)
    // Only the gradebook, never the files: there are none yet, and destinations.rename
    // would open a dialog of its own on the way past.
    //
    // An emptied box is not a way to unname a gradebook, so it keeps the name it had --
    // the same guard destinations.rename applies for the same reason.
    const wanted = name.trim()
    if (wanted !== '') gradebook.getState().rename(wanted)

    void turnOn('deviceFile').finally(() => {
      setBusy(false)
      setRefused((was) => was + 1)
    })
  }

  // Two goes is enough to tell an accident from a wall.
  //
  // A school can forbid the file dialog by policy on a device where the dialog exists, so
  // the app lets the teacher in and then nothing they do can work: no file, no way
  // forward, and no way to Settings, which is inside the app they cannot reach.
  const walled = refused >= 2

  return (
    <div className="bg-background text-foreground h-full overflow-y-auto">
      <div className="flex min-h-full items-center justify-center p-6">
        <div className="bg-card w-full max-w-2xl rounded border p-7">
          <h1 className="text-lg font-medium">{firstRun.place.title}</h1>
          <p className="text-muted-foreground mt-3 text-sm">{firstRun.place.body}</p>

          {/* Google Drive used to sit here beside the file, switched off, on the argument
              that this is where a teacher settles where their work will live and so the
              one place not knowing Drive exists would cost them something.

              That argument expired when Drive became something to buy. A teacher on this
              screen has no gradebook yet and cannot reach Drive without buying a key,
              redeeming it and reopening the app -- so it was an option nobody could take,
              on the one screen in the app that stops them. Settings still lists it
              switched off with the paid line beside it, which is where a teacher meets it
              at a moment they can act on. */}
          {offered.includes('deviceFile') && (
            <div className="mt-6">
              <label className="block text-sm font-medium" htmlFor="gradebook-name">
                {firstRun.place.nameLabel}
              </label>
              <Input
                id="gradebook-name"
                // Not the width of the card. A gradebook name is a few words, and a box
                // four times longer than anything typed into it reads as a field somebody
                // forgot to size.
                className="mt-2 max-w-sm"
                value={name}
                disabled={busy}
                onChange={(event) => {
                  setName(event.target.value)
                }}
                // Enter saves, because the field and the button are one action and a
                // teacher who has just typed a name should not have to reach for a mouse.
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !busy) save()
                }}
              />
              <p className="text-muted-foreground mt-2 text-sm">{firstRun.place.nameHint}</p>
              <Button className="mt-4" disabled={busy} onClick={save}>
                {firstRun.place.choose('deviceFile')}
              </Button>
            </div>
          )}

          {problem !== undefined && (
            <p className="text-muted-foreground mt-4 text-sm">{problem.message}</p>
          )}

          {refused > 0 && problem === undefined && (
            <p className="text-muted-foreground mt-4 text-sm">{firstRun.place.nothingChosen}</p>
          )}

          {walled && (
            <div className="mt-4 border-t pt-4">
              <p className="text-muted-foreground text-sm">{firstRun.place.walled}</p>
              <Button
                variant="outline"
                className="mt-3"
                onClick={() => {
                  carryOn(true)
                }}
              >
                {firstRun.place.carryOn}
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
