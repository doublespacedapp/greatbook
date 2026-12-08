import { bullets, explore, labeled } from '@/copy'
import { type Summary, textOf } from '@/domain/explore'

// What the chosen rows come to.
//
// Twice over: once as a sentence for the live region, and once drawn. A live region holding
// six separately-styled spans announces them one at a time in an order nobody chose, so the
// sentence is assembled in copy and the drawn version is hidden from a screen reader.
//
// Always present, even with nothing chosen, because a live region that mounts empty and
// then fills is announced unreliably. With nothing chosen it says how many rows are in
// front of the teacher, which is a fact worth having anyway.
export function SelectionSummary({
  summary,
  chosen,
  shown,
  all,
  note,
  counting,
}: {
  summary: Summary
  // How many lines of the table are chosen, which is not how many facts are behind them.
  //
  // The two are the same in the details and differ in a summary, where one line stands for a
  // group: choosing two children whose work comes to twenty-eight pieces used to read "28 of
  // 24 rows chosen", counting the facts against the lines. The figures are still over the
  // facts -- that is the whole point of going back to them -- but the count says what was
  // pressed.
  chosen: number
  shown: number
  all: number
  // Whether a count of rows means anything here, with nothing yet chosen.
  //
  // False in a summary, where the lines on screen are groups rather than facts: "12 rows"
  // printed under a table of three read as a mistake, because the twelve are what is behind
  // the three rather than what is in front of the teacher.
  counting: boolean
  // The dataset's own caveat, and the pivot's warning that a row was counted twice. Said
  // here because this line is where a teacher looks to find out whether the figures above
  // mean what they appear to.
  note: string | undefined
}) {
  // One column's figures, as label-and-value pairs rather than finished strings, so the
  // same four can be read out as a sentence and drawn with the labels recessive.
  const partsOf = (measure: Summary['measures'][number]) => [
    { label: explore.figure.average, value: textOf(measure.mean) },
    { label: explore.figure.lowest, value: textOf(measure.lowest) },
    { label: explore.figure.highest, value: textOf(measure.highest) },
    ...(measure.blanks > 0
      ? [{ label: explore.figure.missing, value: String(measure.blanks) }]
      : []),
  ]

  const counted = shown === all ? explore.rowCount(shown) : explore.narrowedTo(shown, all)
  const nothingChosen = chosen === 0
  const sentence = nothingChosen
    ? counting
      ? counted
      : ''
    : bullets([
        explore.chosen(chosen, shown),
        ...summary.measures.map((measure) =>
          explore.figures(
            measure.label,
            partsOf(measure).map((part) => labeled(part.label, part.value)),
          ),
        ),
      ])

  return (
    <div className="min-w-0 flex-1">
      {/* Read out as one sentence, and drawn as its parts.
          The sentence is what a live region needs: six separately-styled numbers in one are
          announced one at a time in an order nobody chose. The drawn version is hidden from
          a screen reader so the two are not read twice, which leaves it free to put the
          column's name and each figure forward and let the labels recede -- and that is what
          stops a row of "Level — Average: Meeting" reading as a wall of colons. */}
      <p role="status" aria-live="polite" className="sr-only">
        {sentence}
      </p>
      <p aria-hidden className="text-muted-foreground truncate text-xs">
        {nothingChosen ? (
          sentence
        ) : (
          <>
            <span className="text-foreground">{explore.chosen(chosen, shown)}</span>
            {summary.measures.map((measure) => (
              <span key={measure.fieldId}>
                <span className="px-1.5">·</span>
                <span className="text-foreground font-medium">{measure.label}</span>
                {partsOf(measure).map((part) => (
                  <span key={part.label}>
                    <span className="pl-2">{part.label} </span>
                    <span className="text-foreground tabular-nums">{part.value}</span>
                  </span>
                ))}
              </span>
            ))}
          </>
        )}
      </p>
      {note !== undefined && <p className="text-muted-foreground mt-0.5 text-xs">{note}</p>}
    </div>
  )
}
