import { behaviors as behaviorCopy, contacts as contactCopy, reportCard } from '@/copy'
import type { DateRange } from '@/domain/dates'
import type { SectionId, StudentId } from '@/domain/ids'
import { selectBehaviorLog, selectContactLog } from '@/store'

import { useGradebook } from '../app-context'
import { formatDate } from '../lib/format'
import { KindDot } from '../behaviors/kind-dot'

type Props = {
  sectionId: SectionId
  studentId: StudentId
  range: DateRange
}

// What happened, on a card that asked for it.
//
// A tally by behavior rather than the log itself. A card is read by a parent in one sitting,
// and thirty dated lines is a document about the child's worst two weeks; "Calling out, 4
// times" is the same information in the shape a conversation can start from. The dates are
// still in the app for anyone who needs them.
export function BehaviorSummary({ sectionId, studentId, range }: Props) {
  const gb = useGradebook()
  const entries = selectBehaviorLog(gb, sectionId, {
    studentIds: [studentId],
    behaviorIds: [],
    antecedentIds: [],
    consequenceIds: [],
    kinds: [],
    range,
    search: '',
    sort: 'oldest',
  })
  // Counted per behavior, keeping the order the class lists them in, which is the order
  // the first record of each arrives in once the log is read oldest first.
  //
  // Every behavior on a record, not just its first: a record naming calling out and
  // refusal is one of each, and a card that counted only the first would say the year held
  // fewer refusals than it did.
  const tally = new Map<string, { name: string; kind: 'interfering' | 'desired'; n: number }>()
  for (const e of entries) {
    for (const behavior of e.behaviors) {
      const seen = tally.get(behavior.id)
      if (seen === undefined)
        tally.set(behavior.id, { name: behavior.name, kind: behavior.kind, n: 1 })
      else seen.n += 1
    }
  }

  return (
    <section className="mt-4 border-t pt-3">
      <h3 className="text-sm font-semibold">{reportCard.include.behaviors}</h3>
      {/* Says so when there is nothing, rather than vanishing.

          This section used to render nothing at all for a child with a clean two weeks,
          which meant switching the option on looked like it had done nothing -- and a
          teacher had no way to tell "this report does not show behaviors" from "there were
          none". Nothing recorded is also worth printing: it is the answer to the question
          a parent came in with. */}
      {tally.size === 0 ? (
        <p className="text-muted-foreground mt-2 text-sm">{reportCard.nothingInThese}</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-1">
          {[...tally.values()].map((row) => (
            <li key={row.name} className="flex items-center gap-2 text-sm">
              <KindDot kind={row.kind} />
              <span className="min-w-0 flex-1 truncate">{row.name}</span>
              <span className="text-muted-foreground tabular-nums">
                {behaviorCopy.log.timesRecorded(row.n)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

// Who was reached, on a card that asked for it.
//
// Dated lines here rather than a tally, which is the opposite of the behaviors above, and
// for the reason the contacts tab exists at all: the question a card answers with this is
// "when did you speak to us", and a count of four calls does not answer it.
export function ContactSummary({ sectionId, studentId, range }: Props) {
  const gb = useGradebook()
  const entries = selectContactLog(gb, sectionId, {
    studentIds: [studentId],
    methodIds: [],
    range,
    search: '',
    sort: 'oldest',
  })
  return (
    <section className="mt-4 border-t pt-3">
      <h3 className="text-sm font-semibold">{reportCard.include.contacts}</h3>
      {/* Says so when there is nothing, for the reason the behaviors section does. */}
      {entries.length === 0 ? (
        <p className="text-muted-foreground mt-2 text-sm">{reportCard.nothingInThese}</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-1">
          {entries.map((e) => (
            <li key={e.record.id} className="flex items-baseline gap-2 text-sm">
              <span className="text-muted-foreground w-16 flex-none text-xs tabular-nums">
                {formatDate(e.record.date)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="font-medium">{e.method.name}</span>
                {e.record.contacted !== undefined && (
                  <span className="text-muted-foreground">
                    {contactCopy.log.withPerson(e.record.contacted)}
                  </span>
                )}
                {e.record.note !== undefined && (
                  <span className="text-muted-foreground block text-xs whitespace-pre-wrap">
                    {e.record.note}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
