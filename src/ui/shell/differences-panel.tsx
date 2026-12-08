import { Fragment, useState } from 'react'

import { storage } from '@/copy'
import type { Side } from '@/domain/bring-together'
import type { Disagreement } from '@/store'

import { useDestinations, useGradebook } from '../app-context'
import { Button } from '../components/ui/button'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog'
import { answerSaid, differenceShown } from '../lib/what-differs'

// The few differences two copies could not be brought together over, one row each.
//
// A panel rather than a run of notices under the top bar. There can be four or five of
// these and each needs two lines and two buttons, which is more than a bar can hold without
// pushing the gradebook off the screen -- and they are read together: a teacher settling
// the second one wants to see that the first is already answered.
//
// Everything here is about one difference. The old notice offered a choice between two
// whole years of work, which was the only thing the app could say when it could not tell
// one copy from the other; it can now, so what it offers is the three or four things that
// genuinely differ, with everything else already added up.
//
// Nothing is applied until the last of them is answered. That is said at the top rather
// than left to be discovered, because it is what makes the list safe to work through
// slowly -- and a teacher who closes the panel half way through loses nothing.

const said = storage.broughtTogether

export function DifferencesPanel({
  disagreement,
  open,
  onClose,
}: {
  disagreement: Disagreement
  open: boolean
  onClose: () => void
}) {
  const answerDifference = useDestinations((s) => s.answerDifference)
  const settleDifferences = useDestinations((s) => s.settleDifferences)
  const here = useGradebook()
  const differences = disagreement.differences
  const [busy, setBusy] = useState(false)
  // Nothing to go through, which is the whole-document choice rather than this panel. The
  // notice does not offer to open it in that case, so this is the belt to that brace.
  if (differences === undefined) return null
  const left = differences.questions.filter((one) => !disagreement.answered.has(one.key)).length

  return (
    <Dialog
      open={open}
      onOpenChange={(nowOpen) => {
        if (!nowOpen) onClose()
      }}
    >
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{said.title}</DialogTitle>
          {/* How many, said here as well as on the notice. A teacher who opened the panel
              may have to scroll it, and a list that does not say how long it is looks
              finished at whatever the window happens to cut it off at. */}
          <DialogDescription>
            {said.howMany(differences.questions.length)} {said.nothingYet}
          </DialogDescription>
        </DialogHeader>
        {/* The dialog's own scrolling middle rather than a height written here, so the
            panel grows to the window and stops there, and the last difference is not cut
            off at a line this file guessed at. */}
        <DialogBody>
          {differences.questions.map((question) => (
            <OneDifference
              key={question.key}
              shown={differenceShown(question, here, differences.asItIsThere)}
              answered={disagreement.answered.get(question.key)}
              onAnswer={(side) => {
                answerDifference(question.key, side)
              }}
            />
          ))}
        </DialogBody>
        {/* One press applies the set, and nothing before it does.
            The last answer used to apply it, which put a teacher choosing the third of
            three in front of a panel that closed under them and a gradebook that changed --
            with no moment in between to look at what they had chosen, and no way to answer
            the last one first and then think again about the first. */}
        <DialogFooter className="items-center sm:justify-between">
          <span className="text-muted-foreground text-sm">
            {left > 0 ? said.stillToAnswer(left) : ''}
          </span>
          <Button
            disabled={left > 0 || busy}
            onClick={() => {
              setBusy(true)
              void settleDifferences().finally(() => {
                setBusy(false)
              })
            }}
          >
            {said.combine}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// One difference: what it is about, what each copy holds for it, and the way out.
//
// The two copies are shown side by side rather than as one sentence naming both, because
// the choice is between two values and a teacher reading four of these in a row should be
// able to compare them down a column.
function OneDifference({
  shown,
  answered,
  onAnswer,
}: {
  shown: ReturnType<typeof differenceShown>
  answered: Side | undefined
  onAnswer: (side: Side) => void
}) {
  const named = shown.rows.some((row) => row.name !== '')
  return (
    <div className="rounded-lg border p-3">
      <p className="text-sm font-medium">{shown.sentence}</p>
      {/* A row the sentence has already named carries no name of its own, and then the two
          values stand on their own. Anything else is named: a row reading "9" against "Not
          there", under a sentence about a child, said nothing about what the 9 was. */}
      {shown.rows.length > 0 && !named && (
        <div className="mt-2 grid grid-cols-2 gap-3">
          <OneSide title={said.onThisComputer} values={shown.rows.map((row) => row.here)} />
          <OneSide title={said.onTheOther} values={shown.rows.map((row) => row.there)} />
        </div>
      )}
      {named && (
        <div className="mt-2 grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] gap-3">
          <span />
          <span className="text-muted-foreground text-xs">{said.onThisComputer}</span>
          <span className="text-muted-foreground text-xs">{said.onTheOther}</span>
          {shown.rows.map((row) => (
            <Fragment key={`${row.cell.map}:${row.cell.id}`}>
              <span className="text-sm break-words">{row.name}</span>
              <OneValue value={row.here} />
              <OneValue value={row.there} />
            </Fragment>
          ))}
        </div>
      )}
      {/* Both ways stay on screen and the chosen one is lit, rather than the choice
          collapsing into a sentence about what was picked. A teacher going down a list of
          four wants to see which way each one went and to change any of them by pressing
          the other, which is one press rather than three.

          Both start unlit, so nothing is nominated: a filled button beside an outline one
          before anything is chosen would read as the app's own recommendation, and neither
          of these is. Lit means chosen, and aria-pressed says so to a screen reader, which
          a color cannot. */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {shown.answers.map((side) => (
          <Button
            key={side}
            variant={answered === side ? 'default' : 'outline'}
            size="sm"
            // No fade. The button carries a color transition for hover, and lighting one of
            // these swaps its background at once while the text color crossed over it,
            // which read as a flicker rather than as a choice being recorded.
            className="transition-none"
            aria-pressed={answered === side}
            onClick={() => {
              onAnswer(side)
            }}
          >
            {answerSaid(side)}
          </Button>
        ))}
      </div>
    </div>
  )
}

// What one copy holds, as a column. A row the copy does not have at all says so in words
// rather than being left blank, because a blank in a table of two columns reads as a value
// the app failed to find rather than as a row that is not there.
function OneSide({ title, values }: { title: string; values: readonly (string | undefined)[] }) {
  return (
    <div>
      <div className="text-muted-foreground text-xs">{title}</div>
      {values.map((value, i) => (
        <OneValue key={i} value={value} />
      ))}
    </div>
  )
}

function OneValue({ value }: { value: string | undefined }) {
  return (
    <span className="text-sm break-words">
      {value ?? <span className="text-muted-foreground italic">{said.notThere}</span>}
    </span>
  )
}
