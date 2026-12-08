import { Fragment, useState } from 'react'

import { bullets, common, grid, reportCard } from '@/copy'
import {
  type CategoryGrade,
  type ReportCardSubjectSummary,
  formatPercent,
  levelText,
  matchLevel,
} from '@/domain/compute'
import type { StandardId } from '@/domain/ids'
import type { GradingPolicy, ReportCardSubject, Standard } from '@/domain/schema'

import { useGradebook } from '../app-context'
import { HoverHint } from '../components/hover-hint'
import { Input } from '../components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover'
import { Textarea } from '../components/ui/textarea'
import { useHoldWhileBusy } from '../hooks/use-hold-while-busy'
import { formatDate } from '../lib/format'
import { trimNumber } from '../lib/score-format'
import { standardName, standardShort } from '../lib/standard-text'
import { inTreeOrder } from '@/domain/standards-tree'
import { BenchmarkRows, BenchmarkSection } from './benchmark-section'
import { type BenchmarkRow, benchmarkRows } from './benchmark-row'
import { CommentsBank } from './comments-bank'

// One set of tracks for everything under a subject: the subject's own line, the category
// rows, and the standards rows.
//
// Shared so the numbers line up down the card. The subject's score, grade and points sit
// directly above the same three columns of whatever is broken out beneath it, and a
// standard's score and level sit under Score and Grade -- which is what makes the block
// read as one table rather than three that happen to be stacked.
//
// Built once per subject rather than written per row, which is the rule the assignments
// list follows for its own grid: separate grids cannot line up unless every track is fixed
// or a fraction of the same leftover space.
//
// Dropped and Weight come and go. A card where no category drops anything, or where every
// category carries the same weight, has two columns of identical dashes down it -- and a
// column that says the same thing on every row is furniture rather than information. When
// they go, the ones that remain get the width back.
//
// An inline gridTemplateColumns rather than a Tailwind grid-cols-[...] class, because the
// tracks are decided at run time and Tailwind only generates the classes it can read in the
// source. A computed class name compiles to nothing at all.
const CARD_GRID = 'grid items-baseline gap-3'

function cardTracks(showDropped: boolean, showWeight: boolean): string {
  return [
    'minmax(0,1fr)',
    ...(showDropped ? ['56px'] : []),
    ...(showWeight ? ['64px'] : []),
    '72px',
    '56px',
    '88px',
  ].join(' ')
}

// The numeric columns are centered under their headings, which is what a column of figures
// on a printed card wants: ragged-right numbers under a centered word read as two different
// alignments in one table. The name column stays left, because it is prose.
const NUM = 'text-center tabular-nums'

type Props = {
  summary: ReportCardSubjectSummary
  entry: ReportCardSubject | undefined
  policy: GradingPolicy
  // What the report asks to be shown under the subject's mark. Both, either, or neither:
  // neither leaves the subject and its grade, which is what most cards outside a
  // standards-based school are.
  showStandards: boolean
  showCategories: boolean
  // Whether the report asks for the screeners beside each subject.
  showBenchmarks: boolean
  finalized: boolean
  onChange: (patch: { assignedGrade?: string | undefined; comment?: string | undefined }) => void
}

// One subject on the card: the course grade (unless Standards mode), a level for
// each standard with the evidence behind it, and the teacher's own grade and comment.
export function SubjectSection({
  summary,
  entry,
  policy,
  showStandards,
  showCategories,
  showBenchmarks,
  finalized,
  onChange,
}: Props) {
  const gb = useGradebook()
  const { subject, grade, standards, benchmarks } = summary
  const snapshot = finalized ? entry?.computed : undefined
  const [comment, setComment] = useState(entry?.comment ?? '')
  const [assigned, setAssigned] = useState(entry?.assignedGrade ?? '')
  // While either box differs from what the card holds. Both are written on blur, so
  // between the first keystroke and leaving the box the words are here and nowhere else
  // -- and a report card comment is the thing in this app that nobody can reconstruct.
  // The card body is not a panel and is on screen for as long as the teacher is writing
  // reports, so this is conditional rather than for its lifetime.
  useHoldWhileBusy(comment !== (entry?.comment ?? '') || assigned !== (entry?.assignedGrade ?? ''))
  const masteryScale =
    policy.masteryScaleId === undefined ? undefined : gb.scales[policy.masteryScaleId]

  const gradeText = policy.standardsMode
    ? undefined
    : snapshot !== undefined
      ? snapshot.grade === null
        ? undefined
        : {
            percent: formatPercent(snapshot.grade.percent, policy.rounding),
            letter: snapshot.grade.letter,
            earned: snapshot.grade.earned,
            possible: snapshot.grade.possible,
          }
      : grade.kind === 'noEvidence'
        ? undefined
        : {
            percent: formatPercent(grade.percent, policy.rounding),
            letter: grade.letter,
            earned: grade.earned,
            possible: grade.possible,
          }

  // The letter a category's percent comes to, on the class's own letter scale. The same
  // scale and the same rounding the subject's own grade is matched against, so a card
  // cannot show a category as a B and the subject as something the scale disagrees with.
  const letterScale =
    policy.letterScaleId === undefined ? undefined : gb.scales[policy.letterScaleId]
  const letterFor = (percent: number) =>
    letterScale === undefined ? undefined : matchLevel(letterScale, percent, policy.rounding)?.label

  // Whether a weight means anything in this class.
  //
  // Only in weighted mode. On total points a grade is earned over possible across all the
  // work, so the weight plays no part in the arithmetic -- and every category carries the
  // default of 1, which printed as a column of "100%" that a parent would reasonably read
  // as each category being the whole grade. An en dash says the honest thing: this number
  // is not in use here.
  const weighted = policy.mode.kind === 'weightedCategories'

  // The categories behind the subject's grade. A finalized card keeps no per-category
  // snapshot, so a frozen card shows what its stored total was made of only while the
  // numbers still agree; the rows come from the live grade either way.
  const categoryRows = grade.kind === 'grade' ? grade.byCategory : []

  // Which of the two explaining columns have anything to explain. Both only ever appear
  // under the categories, so both are off when the categories are.
  const showDropped = showCategories && categoryRows.some((c) => c.dropped > 0)
  const showWeight =
    showCategories && weighted && new Set(categoryRows.map((c) => c.weight)).size > 1
  // What the weights are shares of: the categories this child has work in, which is what
  // the grade divides by (see courseGrade). A weight is a share and not a percent, so it is
  // printed as its part of this total -- a weight of 25 among 25, 25 and 50 reads "25%",
  // where printing the number itself as a percent read "2500%".
  const weightTotal = categoryRows
    .filter((c) => c.possible > 0)
    .reduce((sum, c) => sum + c.weight, 0)
  const tracks = cardTracks(showDropped, showWeight)
  // The blanks a row leaves where those two columns are, so the subject's own line and the
  // standards rows keep their numbers under the same headings.
  const pad = (showDropped ? 1 : 0) + (showWeight ? 1 : 0)
  const blanks = Array.from({ length: pad }, (_, i) => <span key={i} />)

  // Each standard with what sits under it indented beneath, as the standards tree draws
  // them. A standard that holds others is set in bold, and carries the level of everything
  // under it.
  const rowOf = new Map(standards.map((s) => [s.standard.id, s]))
  const holdsOthers = new Set(
    standards.map((s) => s.standard.parentStandardId).filter((id) => id !== undefined),
  )
  const ordered = inTreeOrder(standards.map((s) => s.standard)).flatMap(({ standard, depth }) => {
    const item = rowOf.get(standard.id)
    return item === undefined ? [] : [{ item, depth }]
  })

  // Lines on a finalized card whose standard is no longer in the tree.
  //
  // The rows above come from the live standards tree, with the frozen numbers looked up
  // against it by id, so a standard deleted after a card was settled took its whole line
  // off the card -- not the numbers, the line. A parent holding the paper had a row the
  // reprint does not, and nothing anywhere said so.
  //
  // Printed after the ones still in the tree, because where the line sat is not something
  // the snapshot records and a guessed position is worse than the end of the list. Only
  // where the name was recorded: a card finalized before the snapshot kept names has
  // nothing to print, and a nameless row with a level beside it explains nothing.
  const goneFromTheTree = (snapshot?.standards ?? []).filter(
    (s) =>
      !standards.some((x) => x.standard.id === s.standardId) &&
      (s.code !== undefined || s.label !== undefined),
  )

  // Where each benchmark is drawn. One tagged with a standard goes under that standard's
  // line, and under each of them when it is tagged with several, so the screening a parent
  // reads sits beside the level it is evidence about. One with no tag, or on a card that
  // does not show standards, goes in the block of its own below.
  //
  // Only under a line the card has. A frozen benchmark can name a standard that has no
  // line here -- one settled before the standard's name was kept and since deleted -- and
  // it falls back to the block rather than off the card.
  const lines = new Set<StandardId>([
    ...ordered.map(({ item }) => item.standard.id),
    ...goneFromTheTree.map((s) => s.standardId),
  ])
  const underStandard = new Map<StandardId, BenchmarkRow[]>()
  const inTheBlock: BenchmarkRow[] = []
  for (const row of showBenchmarks ? benchmarkRows(benchmarks, snapshot?.benchmarks) : []) {
    const under = showStandards ? (row.standardIds ?? []).filter((id) => lines.has(id)) : []
    if (under.length === 0) inTheBlock.push(row)
    for (const id of under) underStandard.set(id, [...(underStandard.get(id) ?? []), row])
  }
  // The benchmarks under one standard's line, a step further in than the line itself.
  const benchmarksUnder = (standardId: StandardId, depth: number) => {
    const rows = underStandard.get(standardId)
    if (rows === undefined) return null
    return (
      <div
        className="border-b py-1.5 last:border-b-0"
        style={{ paddingLeft: (depth + 1) * 16 }}
        data-benchmarks-under={standardId}
      >
        <BenchmarkRows rows={rows} />
      </div>
    )
  }

  return (
    <section className="print-keep-together pt-5">
      {/* The subject's own line, on the same tracks as everything beneath it: its score,
          grade and points sit directly above the columns of the same names. It used to be
          a flex row pushed to the right edge, which put the three numbers wherever the
          text happened to end. */}
      <div
        className={`${CARD_GRID} border-b-2 pb-1.5`}
        style={{ borderColor: subject.color, gridTemplateColumns: tracks }}
      >
        <h3 className="flex items-center gap-2 text-base font-semibold">
          {subject.symbol !== undefined && <span aria-hidden="true">{subject.symbol}</span>}
          {subject.name}
        </h3>
        {policy.standardsMode || gradeText === undefined ? (
          <>
            {/* The columns a category fills, empty here: the subject is the total, so it
                has no drop and no weight of its own. */}
            {blanks}
            <span className="text-muted-foreground col-span-3 text-sm">
              {policy.standardsMode ? '' : reportCard.subject.noGradedWorkYet}
            </span>
          </>
        ) : (
          <>
            {blanks}
            <span className={`${NUM} text-base font-semibold`}>{gradeText.percent}</span>
            <span className={`${NUM} text-muted-foreground text-sm font-semibold`}>
              {gradeText.letter ?? grid.summary.none}
            </span>
            {/* The bare arithmetic. "points" is dropped from the suffix because the column
                below it is headed Points and says the word once. */}
            <span className={`${NUM} text-muted-foreground text-xs`}>
              {reportCard.category.outOf(
                trimNumber(gradeText.earned),
                trimNumber(gradeText.possible),
              )}
            </span>
          </>
        )}
      </div>

      <div>
        {/* The categories behind the mark, when the report asks for them.

            No new arithmetic: a course grade is worked out category by category already,
            and byCategory has been on it all along with nothing reading it. This is what a
            teacher who marks Homework and Tests wants under a subject, where a teacher who
            tags standards wants the block below.

            The weight and the drop are shown because they are what makes these percents
            add up to the one beside the subject. Four columns of numbers with no weight
            among them is arithmetic a parent cannot follow, and the first question at a
            conference is why the 100% and the 60% did not average to 80. */}
        {showCategories && (
          <div className="py-1">
            {categoryRows.length === 0 ? (
              <p className="text-muted-foreground py-2 text-sm">
                {reportCard.subject.noGradedWorkYet}
              </p>
            ) : (
              <>
                {/* Named, because a row of numbers does not say which of them is the
                    weight and which is the mark. */}
                <div
                  className={`text-muted-foreground ${CARD_GRID} border-b pb-1 text-xs`}
                  style={{ gridTemplateColumns: tracks }}
                >
                  <span>{common.category}</span>
                  {showDropped && (
                    <span className="text-center">{reportCard.category.dropped}</span>
                  )}
                  {showWeight && <span className="text-center">{reportCard.category.weight}</span>}
                  <span className="text-center">{common.score}</span>
                  <span className="text-center">{reportCard.category.grade}</span>
                  <span className="text-center">{reportCard.category.points}</span>
                </div>
                {categoryRows.map((c) => (
                  <div
                    key={c.categoryId}
                    className={`${CARD_GRID} border-b py-1 text-sm last:border-b-0`}
                    style={{ gridTemplateColumns: tracks }}
                  >
                    {/* The name opens the work behind the number, the way a standard's
                        level does. A category that reads 78% is a question, and the answer
                        is the list of what went into it. */}
                    <CategoryPopover category={c} policy={policy} />
                    {/* Both columns are here only when at least one row has something to
                        put in them. An en dash where this row does not: it is what the grid
                        says for a number it has not got, and a zero would read as a
                        decision. */}
                    {showDropped && (
                      <span className={`${NUM} text-muted-foreground text-xs`}>
                        {c.dropped > 0 ? c.dropped : grid.summary.none}
                      </span>
                    )}
                    {showWeight && (
                      <span className={`${NUM} text-muted-foreground text-xs`}>
                        {c.possible > 0 && weightTotal > 0
                          ? formatPercent(c.weight / weightTotal, policy.rounding)
                          : grid.summary.none}
                      </span>
                    )}
                    <span className={`${NUM} font-medium`}>
                      {formatPercent(c.percent, policy.rounding)}
                    </span>
                    <span className={`${NUM} text-muted-foreground text-xs`}>
                      {letterFor(c.percent) ?? grid.summary.none}
                    </span>
                    <span className={`${NUM} text-muted-foreground text-xs`}>
                      {reportCard.category.outOf(trimNumber(c.earned), trimNumber(c.possible))}
                    </span>
                  </div>
                ))}
              </>
            )}
          </div>
        )}

        <div>
          {/* Nothing under the subject at all when the report asks for one mark, which is
              what most cards outside a standards-based school are -- and the answer for a
              teacher who tags nothing, who used to get "No standards on this work." under
              every subject and, in standards mode, a card with nothing on it. */}
          {showStandards && standards.length === 0 && (
            <p className="text-muted-foreground py-2 text-sm">
              {reportCard.noStandardsForBreakdown}
            </p>
          )}
          {showStandards && standards.length > 0 && (
            /* Score then Level, on the same tracks as the categories above and as the
               subject's own line. A level with no percent beside it is a word a parent
               cannot check, and the two used to be crammed into one cell together.

               Nothing over the last column: what sits there is how much work the level
               rests on, which is a footnote to the level rather than a third measure of the
               child, and heading it would give it equal billing.

               No sparkline. It drew the run of levels a standard passed through, which is a
               shape worth having in the app and not on a printed card: it is the one thing
               here a parent cannot read, and it took the width the score now uses.

               The top margin is doing two jobs. With categories above, it separates two
               tables that would otherwise read as one run of rows; without them, this block
               is the first thing under the subject's rule and needs room off the line. */
            <div
              className={`text-muted-foreground ${CARD_GRID} border-b pb-1 text-xs ${showCategories ? 'mt-5' : 'mt-2'}`}
              style={{ gridTemplateColumns: tracks }}
            >
              <span>{common.standard}</span>
              {blanks}
              <span className="text-center">{common.score}</span>
              {/* One column, twice the width: a level is a number and a word together, and
                  splitting them put the word in a 56px track that truncated it. */}
              <span className="col-span-2 text-center">{grid.header.level}</span>
            </div>
          )}
          {!showStandards
            ? null
            : ordered.map(({ item: { standard, rollup }, depth }) => {
                const snap = snapshot?.standards.find((s) => s.standardId === standard.id)
                const parent = holdsOthers.has(standard.id)
                // A card settled while a standard that held others was a "group", which had
                // no level, froze no line for it. It stays the heading it was printed as: the
                // card is the copy a parent already has, and a level worked out now would be
                // one the paper never showed.
                if (snapshot !== undefined && snap === undefined && parent) {
                  return (
                    <Fragment key={standard.id}>
                      <HoverHint hint={standardName(standard)}>
                        <div
                          className="flex h-9 items-center gap-2.5 border-b text-sm font-semibold last:border-b-0"
                          style={{ paddingLeft: depth * 16 }}
                        >
                          <span className="text-muted-foreground text-xs tabular-nums empty:hidden">
                            {standard.code}
                          </span>
                          <span className="truncate">{standard.label}</span>
                        </div>
                      </HoverHint>
                      {benchmarksUnder(standard.id, depth)}
                    </Fragment>
                  )
                }
                // A finalized card reads its frozen snapshot; a draft reads the live
                // rollup, which only carries these when it found any work at all.
                //
                // The level reads as its number and its word together -- "3 Proficient" --
                // through the same levelText the grid and the score parser use, so a level
                // is said the same way everywhere. A snapshot stored only the label, which
                // is what a card finalized before this shows.
                const live = rollup.kind === 'rollup' ? rollup : undefined
                const percent = snap !== undefined ? snap.percent : live?.percent
                const level =
                  snap !== undefined
                    ? snap.level
                    : live?.level !== undefined && live.scale !== undefined
                      ? levelText(live.scale, live.level)
                      : live?.level?.label
                return (
                  <Fragment key={standard.id}>
                    <div
                      className={`${CARD_GRID} min-h-9 items-center border-b text-sm last:border-b-0 ${parent ? 'font-semibold' : ''}`}
                      style={{ paddingLeft: depth * 16, gridTemplateColumns: tracks }}
                    >
                      {/* The name opens the work behind the row, which is where a category
                        opens too. It was the level that opened, and that was the odd one
                        out: the level is one of the numbers being explained, so making it
                        the handle put the control on the answer rather than on the thing. */}
                      {rollup.kind === 'rollup' && snap === undefined ? (
                        <StandardPopover standard={standard} rollup={rollup} policy={policy} />
                      ) : (
                        <HoverHint hint={standardName(standard)}>
                          <span className="flex min-w-0 items-baseline gap-2">
                            <span className="text-muted-foreground flex-none text-xs tabular-nums empty:hidden">
                              {standard.code}
                            </span>
                            <span className="truncate">{standard.label}</span>
                          </span>
                        </HoverHint>
                      )}
                      {blanks}
                      {/* Nothing marked against the standard says so once, across the three
                        columns, rather than leaving three dashes in a row. */}
                      {rollup.kind === 'noEvidence' && snap === undefined ? (
                        <span className="text-muted-foreground col-span-3 text-center text-xs">
                          {reportCard.subject.noScoresYet}
                        </span>
                      ) : (
                        <>
                          <span className={`${NUM} font-medium`}>
                            {percent === null || percent === undefined
                              ? grid.summary.none
                              : formatPercent(percent, policy.rounding)}
                          </span>
                          {/* The level in one double-width column: its number and its word
                            belong together, and splitting them put the word in a 56px
                            track that truncated it. levelText joins the two the same way
                            the grid and the score parser do. */}
                          <span className={`${NUM} text-muted-foreground col-span-2 text-xs`}>
                            {/* The color comes from the snapshot on a finalized card and
                              from the live scale on a draft, so the dot is there either
                              way. It used to be dropped the moment a card was settled. */}
                            <LevelLabel
                              label={level}
                              color={snap !== undefined ? snap.color : live?.level?.color}
                            />
                          </span>
                        </>
                      )}
                    </div>
                    {benchmarksUnder(standard.id, depth)}
                  </Fragment>
                )
              })}
          {showStandards &&
            goneFromTheTree.map((snap) => (
              <Fragment key={snap.standardId}>
                <div
                  className={`${CARD_GRID} min-h-9 items-center border-b text-sm last:border-b-0`}
                  style={{ gridTemplateColumns: tracks }}
                >
                  {/* No popover on this one: what a popover opens is the work behind the
                    number, and the work is tagged with a standard that is not there any
                    more. The name and the numbers are what the card said, and they are
                    what it still says. */}
                  <span className="flex min-w-0 items-baseline gap-2">
                    <span className="text-muted-foreground flex-none text-xs tabular-nums empty:hidden">
                      {snap.code}
                    </span>
                    <span className="truncate">{snap.label}</span>
                  </span>
                  {blanks}
                  <span className={`${NUM} font-medium`}>
                    {snap.percent === null
                      ? grid.summary.none
                      : formatPercent(snap.percent, policy.rounding)}
                  </span>
                  <span className={`${NUM} text-muted-foreground col-span-2 text-xs`}>
                    <LevelLabel label={snap.level} color={snap.color} />
                  </span>
                </div>
                {benchmarksUnder(snap.standardId, 0)}
              </Fragment>
            ))}
        </div>

        {/* The benchmarks drawn under no standard. Empty, and so absent, when the report
            does not ask for benchmarks: a class can give screeners and still issue a
            progress note that says nothing about them. */}
        <BenchmarkSection rows={inTheBlock} />

        <div className="mt-3 grid grid-cols-[130px_minmax(0,1fr)] gap-4 border-t pt-3">
          <div className="flex flex-col gap-1">
            <span className="text-muted-foreground text-xs">
              {reportCard.subject.gradeLabel(policy.standardsMode)}
            </span>
            {/* A draft card is still being written, so on screen this is a box to type in.
                On paper a box is furniture: what belongs there is the grade, in the same
                place, which is what a finalized card already prints. Both are rendered and
                the medium picks, rather than a second component that would have to be kept
                agreeing with this one -- they read the same state, so they cannot differ. */}
            {finalized ? (
              <span className="flex h-9 items-center text-base font-semibold">
                {assigned === '' ? grid.summary.none : assigned}
              </span>
            ) : (
              <>
                <span className="hidden h-9 items-center text-base font-semibold print:flex">
                  {assigned === '' ? grid.summary.none : assigned}
                </span>
                <Input
                  aria-label={reportCard.subject.gradeFieldLabel(subject.name)}
                  value={assigned}
                  list={
                    policy.standardsMode && masteryScale !== undefined
                      ? `levels-${subject.id}`
                      : undefined
                  }
                  className="w-[100px] font-semibold print:hidden"
                  onChange={(e) => {
                    setAssigned(e.target.value)
                  }}
                  onBlur={() => {
                    if (assigned.trim() !== (entry?.assignedGrade ?? ''))
                      onChange({ assignedGrade: assigned.trim() })
                  }}
                />
              </>
            )}
            {policy.standardsMode && masteryScale !== undefined && (
              <datalist id={`levels-${subject.id}`}>
                {masteryScale.levels.map((l, i) => (
                  <option key={i} value={levelText(masteryScale, l)} />
                ))}
              </datalist>
            )}
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-muted-foreground text-xs">{common.comment}</span>
            {finalized ? (
              <p className="text-sm leading-relaxed">{comment}</p>
            ) : (
              <>
                {/* The same choice the grade above makes, and it matters more here: a
                    textarea prints the lines that fit in the box and silently drops the
                    rest, so a long comment on a draft card printed half a sentence. */}
                <p className="hidden text-sm leading-relaxed print:block">{comment}</p>
                <Textarea
                  aria-label={reportCard.subject.commentFieldLabel(subject.name)}
                  value={comment}
                  className="min-h-16 resize-y text-sm print:hidden"
                  onChange={(e) => {
                    setComment(e.target.value)
                  }}
                  onBlur={() => {
                    if (comment.trim() !== (entry?.comment ?? ''))
                      onChange({ comment: comment.trim() })
                  }}
                />
                <div className="print:hidden">
                  <CommentsBank
                    current={comment}
                    onInsert={(text) => {
                      const next = comment.trim() === '' ? text : `${comment.trim()} ${text}`
                      setComment(next)
                      onChange({ comment: next })
                    }}
                  />
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}

// Click a level to see the scores that produced it and the rule that combined them.
// The level as it shows in its own column: the scale's color, then its word.
//
// The percent used to be printed beside it here. It has a column of its own now, so saying
// it twice in one row said nothing extra.
function LevelLabel({ label, color }: { label: string | undefined; color: string | undefined }) {
  if (label === undefined) return <span>{grid.summary.none}</span>
  return (
    <span className="flex items-center justify-center gap-1.5">
      {color !== undefined && (
        <span
          aria-hidden="true"
          className="size-2 flex-none rounded-full"
          style={{ background: color }}
        />
      )}
      <span>{label}</span>
    </span>
  )
}

// Click a standard to see the scores that produced its level and the rule that combined
// them. The handle is the standard's own name, which is where a category's is too.
function StandardPopover({
  standard,
  rollup,
  policy,
}: {
  standard: Standard
  rollup: Extract<ReportCardSubjectSummary['standards'][number]['rollup'], { kind: 'rollup' }>
  policy: GradingPolicy
}) {
  const gb = useGradebook()
  return (
    <Popover>
      {/* The hover spells the standard out; the label says what pressing it does. Two
          different things, so the card wraps the trigger rather than replacing its name. */}
      <HoverHint hint={standardName(standard)} wrapper>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="hover:bg-muted flex min-w-0 items-baseline gap-2 rounded-lg text-left print:pointer-events-none"
            aria-label={reportCard.subject.explainLevel(standardShort(standard))}
          >
            <span className="text-muted-foreground flex-none text-xs tabular-nums empty:hidden">
              {standard.code}
            </span>
            <span className="truncate">{standard.label}</span>
          </button>
        </PopoverTrigger>
      </HoverHint>
      {/* The name, then the work. The same two parts a category shows, in the same order:
          a teacher who has opened one of these knows how to read the other.

          It used to carry a line saying the level is the average of this work, and a footer
          repeating the level and its percent. Both are now on the row the popover opened
          from -- Score and Level are columns -- so the popover said them twice and buried
          the one thing only it can show, which is the list. */}
      <PopoverContent className="w-80 text-sm" align="start">
        <div className="font-semibold">{standardName(standard)}</div>
        <ul className="mt-2 flex flex-col gap-1">
          {rollup.contributing.map((c) => (
            <li key={c.assignmentId} className="flex items-center justify-between gap-3 text-xs">
              <span className="truncate">
                {bullets([formatDate(c.dueDate), gb.assignments[c.assignmentId]?.title ?? c.title])}
              </span>
              <span className="flex-none tabular-nums">
                {formatPercent(c.percent, policy.rounding)}
              </span>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  )
}

// The work behind one category's number, opened from its name.
//
// The same idea as LevelPopover on a standard, and for the same reason: a percent with no
// working shown is a number a parent cannot question. What it adds is the dropped ones,
// struck through and named, because "drops 2 lowest" as a count leaves a teacher to work
// out which two -- and that is exactly what is being asked when a category is opened.
function CategoryPopover({ category, policy }: { category: CategoryGrade; policy: GradingPolicy }) {
  const gb = useGradebook()
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="hover:bg-muted min-w-0 truncate rounded-lg text-left print:pointer-events-none"
          aria-label={reportCard.category.explain(category.name)}
        >
          {category.name}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-80 text-sm" align="start">
        <div className="font-semibold">{category.name}</div>
        <ul className="mt-2 flex flex-col gap-1">
          {category.contributing.map((c) => (
            <li key={c.assignmentId} className="flex items-center justify-between gap-3 text-xs">
              {/* The title as it reads now rather than as it read when the card was
                  written, which is the choice LevelPopover makes for the same reason: a
                  renamed assignment is the same piece of work. */}
              <span
                className={'truncate' + (c.dropped ? ' text-muted-foreground line-through' : '')}
              >
                {bullets([formatDate(c.dueDate), gb.assignments[c.assignmentId]?.title ?? c.title])}
              </span>
              <span className="flex-none tabular-nums">
                {formatPercent(c.percent, policy.rounding)}
              </span>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
