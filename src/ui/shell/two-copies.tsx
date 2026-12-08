import { Suspense, lazy, useState } from 'react'

import { shell, storage } from '@/copy'
import { type Disagreement, whereItIs } from '@/store'

import { useDestinations } from '../app-context'
import { Button } from '../components/ui/button'
import { differencesSaid, howManyDifferences } from './differences-said'

// Fetched only when a teacher opens it, which is the same treatment the tabs get and for a
// stronger reason: two copies that both moved on is a thing that happens to a teacher a
// handful of times a year, and the panel carries a dialog and the whole of the naming that
// turns a difference into a sentence. Loaded with the shell, every gradebook opened all year
// would pay for it.
const DifferencesPanel = lazy(() =>
  import('./differences-panel').then((m) => ({ default: m.DifferencesPanel })),
)

// The one difference between copies the app will not settle by itself.
//
// It is a banner rather than a screen. The gradebook a teacher is looking at is the
// working copy on this computer, it is safe, and they can keep marking while they decide.
// Only the one copy waits.
//
// Why the sentences hand the choice back rather than making it lives with them, in
// shell.twoCopies. Which of the two the banner is showing is a `place` the copy owns the
// phrasing of, so the phrase that names Google Drive or the file is never assembled here.

export function TwoCopiesBanner({ disagreement }: { disagreement: Disagreement }) {
  const keepWhatIsHere = useDestinations((s) => s.keepWhatIsHere)
  const takeWhatIsThere = useDestinations((s) => s.takeWhatIsThere)
  const [busy, setBusy] = useState(false)
  const [going, setGoing] = useState(false)

  const run = (action: () => Promise<void>) => () => {
    setBusy(true)
    void action().finally(() => {
      setBusy(false)
    })
  }

  const place = disagreement.where === 'drive' ? 'drive' : 'file'

  // Two unrelated gradebooks, which is not a difference to settle at all. There is
  // nothing to combine and nothing to choose, so the only honest thing is to say so and
  // change nothing.
  if (disagreement.differentGradebooks) {
    return (
      <div className="border-destructive/40 bg-card m-4 rounded-lg border p-4 print:hidden">
        <div className="text-sm font-semibold">{shell.twoCopies.differentGradebook}</div>
        <p className="text-muted-foreground mt-1 text-sm">
          {shell.twoCopies.differentGradebookBody(place)}
        </p>
        <p className="text-muted-foreground mt-2 font-mono text-xs break-all">
          {whereItIs(disagreement.location)}
        </p>
        <div className="mt-4">
          <Button variant="outline" disabled={busy} onClick={run(() => keepWhatIsHere())}>
            {shell.twoCopies.useThatPlace}
          </Button>
        </div>
      </div>
    )
  }

  // Most of it was combined, and a few things are left.
  //
  // The offer this notice exists to make now, and the two whole-document buttons below are
  // what is left when it cannot be made. Neither afternoon is set aside here: what a
  // teacher answers is the three or four things that genuinely differ, and everything else
  // has already been added up.
  //
  // The count is said before the button, because whether to start on this now is decided by
  // how many there are -- four differences is a minute, and a teacher in the middle of a
  // column is entitled to know that before they press anything.
  const howMany = howManyDifferences(disagreement)
  if (howMany > 0) {
    return (
      <div className="border-primary/40 bg-card m-4 rounded-lg border p-4 print:hidden">
        <div className="text-sm font-semibold">{shell.twoCopies.title}</div>
        <p className="text-muted-foreground mt-1 text-sm">{differencesSaid(disagreement)}</p>
        <p className="text-muted-foreground mt-2 font-mono text-xs break-all">
          {whereItIs(disagreement.location)}
        </p>
        <div className="mt-4">
          <Button
            variant="outline"
            onClick={() => {
              setGoing(true)
            }}
          >
            {storage.broughtTogether.open}
          </Button>
        </div>
        {/* Mounted only once it has been asked for, so nothing is fetched by a teacher who
            never opens it. There is no fallback to show: the notice above is already on
            screen and a spinner beside it would be noise. */}
        {going && (
          <Suspense fallback={null}>
            <DifferencesPanel
              disagreement={disagreement}
              open={going}
              onClose={() => {
                setGoing(false)
              }}
            />
          </Suspense>
        )}
      </div>
    )
  }

  // The reassurance is said before the buttons, and at the same size as the rest.
  //
  // It was last, in the smallest type on the card, and it is the one fact that makes either
  // button safe to press -- a teacher reading top to bottom met two consequential choices
  // and only then, if they kept going, learned that nothing is lost either way.
  //
  // Neither button is the recommended one, so neither is styled as it. They decide which
  // copy wins wherever the two genuinely disagree, and a primary button beside an outline
  // one nominates an answer the app has no business nominating.
  return (
    <div className="border-primary/40 bg-card m-4 rounded-lg border p-4 print:hidden">
      <div className="text-sm font-semibold">{shell.twoCopies.title}</div>
      <p className="text-muted-foreground mt-1 text-sm">{shell.twoCopies.body(place)}</p>
      <p className="text-muted-foreground mt-2 text-sm">{shell.twoCopies.aCopyIsKeptFirst}</p>
      <p className="text-muted-foreground mt-2 font-mono text-xs break-all">
        {whereItIs(disagreement.location)}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy} onClick={run(() => keepWhatIsHere())}>
          {shell.twoCopies.keepThisOne}
        </Button>
        <Button variant="outline" disabled={busy} onClick={run(() => takeWhatIsThere())}>
          {shell.twoCopies.useTheOtherOne(place)}
        </Button>
      </div>
    </div>
  )
}

// Whether the banner has anything to say is read by banners.tsx, which ranks it against
// the others, so there is no wrapper here that decides for itself.
