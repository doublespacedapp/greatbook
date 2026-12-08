import { useState } from 'react'
import { ChevronDown, ChevronRight, Plus, SlidersHorizontal } from 'lucide-react'

import { benchmarks, common } from '@/copy'
import {
  bandRange,
  bandsFor,
  benchmarkDistribution,
  benchmarkText,
  benchmarksForSection,
  scoreText,
  windowsForBenchmark,
} from '@/domain/compute'
import { lastFirst } from '@/domain/names'
import type { BenchmarkId } from '@/domain/ids'
import { reorderWithin } from '@/domain/order'
import type { Benchmark, BenchmarkWindow, Section } from '@/domain/schema'
import {
  actions,
  selectBenchmarkWindowRows,
  selectBenchmarks,
  selectSubjectsForSection,
} from '@/store'

import { useCommit, useGradebook, usePrefs } from '../app-context'
import { Toolbar } from '../components/frames'
import { SearchInput } from '../components/search-input'
import { Empty } from '../components/empty'
import { FilterPicker } from '../components/filter-picker'
import { HoverHint } from '../components/hover-hint'
import { DragHandle } from '../components/reorder'
import { EditAction } from '../components/row-action'
import { Button } from '../components/ui/button'
import { type RowProps, useReorder } from '../hooks/use-reorder'
import { formatDate } from '../lib/format'
import { standardName, standardShort } from '../lib/standard-text'
import { anchor } from '../tour/anchors'
import { TourHelp } from '../tour/tour-help'
import { bandsBestFirst, bandStroke } from './band-color'

type Props = {
  section: Section
  // The tab's grid/list switch, sitting at the start of this layout's own toolbar.
  leading?: React.ReactNode
  // Add session, which the tab hands in because the grid has it too and it needs a
  // benchmark to hang off: the tab knows which one that is, this layout does not.
  trailing?: React.ReactNode
  onEditBenchmark: (benchmark: Benchmark) => void
  onNewBenchmark: () => void
  onEditWindow: (window: BenchmarkWindow) => void
  onNewWindow: (benchmark: Benchmark) => void
}

// Every screener the class gives, as a list rather than a spreadsheet: what each test is,
// what it is scored out of, when it was given, and how the class landed in each sitting.
//
// The grid is the place to enter scores. This is the place to look over what has been set
// up and fix it, which is why every line here opens an editor rather than a cell.
export function BenchmarkList({
  section,
  leading,
  trailing,
  onEditBenchmark,
  onNewBenchmark,
  onEditWindow,
  onNewWindow,
}: Props) {
  const gb = useGradebook()
  const filters = usePrefs((p) => p.benchmarkFilters)
  const setFilters = usePrefs((p) => p.setBenchmarkFilters)
  const [search, setSearch] = useState('')
  const commit = useCommit()
  // Which benchmarks are folded down to their heading. Held here rather than in each
  // card so that dragging one to a new place does not open it again, and not kept past
  // this visit, like every other fold in the app.
  const [folded, setFolded] = useState<ReadonlySet<BenchmarkId>>(new Set())

  const subjects = selectSubjectsForSection(gb, section.id)
  const text = search.trim().toLowerCase()
  const total = Object.values(gb.benchmarks).filter((b) => b.sectionId === section.id).length
  const rows = selectBenchmarks(gb, section.id, { subjectIds: filters.subjectIds }).filter(
    (b) => text === '' || b.name.toLowerCase().includes(text),
  )

  // The order every other place reads a class's benchmarks in: the grid's picker, the
  // charts and the report card. Every benchmark is named, the ones the search or the
  // subject filter took off screen where they were, so a drag on a narrowed list cannot
  // give a hidden benchmark the same place as a shown one.
  const order = useReorder(
    rows.map((b) => b.id),
    (ids) => {
      const all = reorderWithin(
        benchmarksForSection(gb, section.id).map((b) => b.id),
        ids as BenchmarkId[],
      )
      commit((d, at) => {
        actions.reorderBenchmarks(d, section.id, all, at)
      })
    },
  )

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <Toolbar>
        {leading}
        <SearchInput value={search} onChange={setSearch} />
        {subjects.length > 1 && (
          <FilterPicker
            label={common.subject}
            forms={common.counted.subjects}
            chosen={filters.subjectIds}
            onChange={(subjectIds) => {
              setFilters({ subjectIds })
            }}
            options={subjects.map((s) => ({ value: s.id, label: s.name }))}
          />
        )}
        <div className="flex-1" />
        {trailing}
        <Button size="sm" {...anchor('benchmark-add')} onClick={onNewBenchmark}>
          <Plus />
          {benchmarks.addBenchmark}
        </Button>
        <TourHelp view="benchmarks" label={common.whatThisTabIsFor} />
      </Toolbar>

      <div className="min-h-0 flex-1 overflow-y-auto p-4" {...anchor('benchmark-rows')}>
        {rows.length === 0 ? (
          total === 0 ? (
            <Empty
              title={benchmarks.empty.none}
              body={benchmarks.empty.noneBody}
              action={
                <Button size="sm" onClick={onNewBenchmark}>
                  {benchmarks.addBenchmark}
                </Button>
              }
            />
          ) : (
            <Empty title={benchmarks.empty.noMatch} />
          )
        ) : (
          <div className="mx-auto flex max-w-4xl flex-col gap-3">
            {rows.map((benchmark, i) => (
              <BenchmarkCard
                key={benchmark.id}
                benchmark={benchmark}
                grip={<DragHandle {...order.handle(i, benchmark.name)} />}
                dropProps={order.row(i)}
                open={!folded.has(benchmark.id)}
                onToggle={() => {
                  const next = new Set(folded)
                  if (!next.delete(benchmark.id)) next.add(benchmark.id)
                  setFolded(next)
                }}
                onEdit={() => {
                  onEditBenchmark(benchmark)
                }}
                onEditWindow={onEditWindow}
                onNewWindow={() => {
                  onNewWindow(benchmark)
                }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function BenchmarkCard({
  benchmark,
  grip,
  dropProps,
  open,
  onToggle,
  onEdit,
  onEditWindow,
  onNewWindow,
}: {
  benchmark: Benchmark
  // The handle this card is dragged by and what makes it somewhere to drop, both from
  // the list, which owns the order.
  grip: React.ReactNode
  dropProps: RowProps
  // Whether its sessions are showing. Folded, it is its heading and a count of them.
  open: boolean
  onToggle: () => void
  onEdit: () => void
  onEditWindow: (window: BenchmarkWindow) => void
  onNewWindow: () => void
}) {
  const gb = useGradebook()
  const windows = windowsForBenchmark(gb, benchmark.id)
  const subject = gb.subjects[benchmark.subjectId]
  const standards = benchmark.standardIds
    .map((id) => gb.standards[id])
    .filter((s) => s !== undefined)

  return (
    <section className="bg-card data-[over]:bg-accent rounded-lg border" {...dropProps}>
      <div className="flex items-start gap-2 p-3">
        {/* First on the card, ahead of the arrow that folds it: the grip is where a
            reorderable row begins everywhere else in the app. */}
        {grip}
        <HoverHint hint={open ? benchmarks.hideSessions : benchmarks.showSessions}>
          <button
            type="button"
            aria-expanded={open}
            aria-label={
              open
                ? benchmarks.hideSessionsFor(benchmark.name)
                : benchmarks.showSessionsFor(benchmark.name)
            }
            className="text-muted-foreground hover:text-foreground flex size-6 flex-none items-center justify-center"
            onClick={onToggle}
          >
            {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
          </button>
        </HoverHint>
        <div className="min-w-0 flex-1">
          <HoverHint hint={benchmark.name}>
            <button
              type="button"
              className="text-left text-sm font-medium hover:underline"
              onClick={onEdit}
            >
              {benchmark.name}
            </button>
          </HoverHint>
          <div className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 text-xs">
            {subject !== undefined && (
              <span className="flex items-center gap-1.5">
                <span
                  className="inline-block size-2 rounded-full"
                  style={{ background: subject.color }}
                />
                {subject.name}
              </span>
            )}
            <span>·</span>
            <span>
              {benchmark.scoreFormat === 'time'
                ? benchmarks.timed
                : (benchmark.unit ?? benchmarks.noUnits)}
            </span>
            <span>·</span>
            <span>
              {benchmarks.outOf(
                benchmark.max === undefined
                  ? undefined
                  : scoreText(benchmark.max, benchmark.scoreFormat),
              )}
            </span>
            {standards.length > 0 && (
              <>
                <span>·</span>
                <HoverHint hint={standards.map((s) => standardName(s))}>
                  <span>{standards.map(standardShort).join(', ')}</span>
                </HoverHint>
              </>
            )}
          </div>
          {/* The test's own ranges. A sitting that replaced them says so on its row. */}
          <div className="text-muted-foreground mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            {bandsBestFirst(benchmark.bands, benchmark.lowerIsBetter).map(
              ({ band, index, color }) => (
                // flex-none, so a range that will not fit moves to the next line whole
                // rather than having its name squeezed to fit the one it is on.
                <span key={index} className="flex flex-none items-center gap-1.5">
                  <span
                    className="inline-block size-2.5 flex-none rounded-sm border"
                    style={{ background: color }}
                  />
                  {band.label}
                  <span className="tabular-nums">
                    {bandRange(benchmark.bands, benchmark.max, band, benchmark.scoreFormat)}
                  </span>
                </span>
              ),
            )}
          </div>
        </div>
        {/* What a folded card is not showing, so folding hides rows and not the fact of
            them. */}
        {!open && (
          <span className="text-muted-foreground flex-none pt-0.5 text-xs">
            {benchmarks.sessionCount(windows.length)}
          </span>
        )}
        <EditAction label={benchmark.name} className="flex-none" onClick={onEdit} />
      </div>

      {/* Kept and hidden rather than taken away, so a session left open to its scores is
          still open when the benchmark is unfolded. */}
      <div className={open ? 'flex flex-col border-t' : 'hidden'} hidden={!open}>
        {windows.length === 0 ? (
          <span className="text-muted-foreground px-3 py-2 text-xs">
            {benchmarks.empty.notGivenYet}
          </span>
        ) : (
          windows.map((window) => (
            <WindowRow
              key={window.id}
              benchmark={benchmark}
              window={window}
              onEdit={() => {
                onEditWindow(window)
              }}
            />
          ))
        )}
        <div className="px-3 py-2">
          {/* Named for its own test rather than just "Add session". Several cards are on
              screen at once and the toolbar has the same action for whichever test is
              chosen, so without the name there is no way -- by ear or by eye -- to tell
              these buttons apart. */}
          <HoverHint hint={benchmarks.addSittingTo(benchmark.name)}>
            <Button
              variant="outline"
              size="sm"
              aria-label={benchmarks.addSittingTo(benchmark.name)}
              onClick={onNewWindow}
            >
              <Plus />
              {benchmarks.addSitting}
            </Button>
          </HoverHint>
        </div>
      </div>
    </section>
  )
}

function WindowRow({
  benchmark,
  window,
  onEdit,
}: {
  benchmark: Benchmark
  window: BenchmarkWindow
  onEdit: () => void
}) {
  const gb = useGradebook()
  const [open, setOpen] = useState(false)
  const distribution = benchmarkDistribution(gb, window.id)
  const bands = bandsFor(benchmark, window)
  const assessed = distribution?.assessed ?? 0

  return (
    <div className="border-t first:border-t-0">
      <div className="flex items-center gap-3 px-3 py-2 text-sm">
        <HoverHint hint={open ? benchmarks.hideScores : benchmarks.showScores}>
          <button
            type="button"
            aria-expanded={open}
            aria-label={
              open ? benchmarks.hideScoresFor(window.label) : benchmarks.showScoresFor(window.label)
            }
            className="text-muted-foreground hover:text-foreground flex size-6 flex-none items-center justify-center"
            onClick={() => {
              setOpen(!open)
            }}
          >
            {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
          </button>
        </HoverHint>
        <span className="w-24 flex-none truncate font-medium">{window.label}</span>
        <span className="text-muted-foreground w-20 flex-none tabular-nums">
          {formatDate(window.givenDate)}
        </span>
        <span className="text-muted-foreground w-28 flex-none text-xs">
          {benchmarks.assessed(assessed)}
        </span>
        {/* How the class landed, which is the thing a list can say and a column of numbers
            cannot. Only the ranges anyone reached.

            A dot and a tally, not a name and a tally: four named ranges did not fit beside
            the date and the count, and truncating each name to make them fit left a row of
            half-words. The color is the range, the key behind the toolbar button says
            which color is which, and the name is still in the hover and in what a screen
            reader reads. */}
        <span className="flex min-w-0 flex-1 items-center gap-x-2.5 text-xs">
          {/* Best first: the counts come lowest score first, which is already that order
              where less is better. */}
          {(benchmark.lowerIsBetter === true
            ? (distribution?.counts ?? [])
            : [...(distribution?.counts ?? [])].reverse()
          )
            .filter((c) => c.count > 0)
            .map((c, i) => (
              <HoverHint key={i} hint={benchmarks.rangeCount(c.band.label, c.count)}>
                <span className="flex flex-none items-center gap-1">
                  <span
                    className="inline-block size-2 flex-none rounded-full"
                    style={{ background: bandStroke(c.band) }}
                  />
                  <span className="text-muted-foreground tabular-nums">
                    {benchmarks.rangeTally(c.count)}
                  </span>
                  <span className="sr-only">{benchmarks.rangeCount(c.band.label, c.count)}</span>
                </span>
              </HoverHint>
            ))}
        </span>
        {/* Beside the pencil rather than among the tallies: it is a mark about the whole
            session, not one more thing the class landed in, and out here it never competes
            with them for the room left on the row. */}
        {window.bands !== undefined && (
          <HoverHint hint={benchmarks.ownRangesHover(bands.map((b) => b.label))}>
            <span className="text-muted-foreground flex flex-none items-center">
              <SlidersHorizontal className="size-3" aria-hidden />
              {/* The same sentence the hover carries. It said only "Own ranges" before, so
                  a screen reader was told there were some and never which. */}
              <span className="sr-only">
                {benchmarks.ownRangesHover(bands.map((b) => b.label))}
              </span>
            </span>
          </HoverHint>
        )}
        <EditAction label={window.label} className="flex-none" onClick={onEdit} />
      </div>
      {open && <Results benchmark={benchmark} window={window} />}
    </div>
  )
}

// Who scored what in one sitting, under the sitting it belongs to.
//
// The counts on the row above say how the class landed; this says which child is in which
// band, which is the question a teacher opens a screener to answer. Students with no
// result stay in the list: on a screener, not assessed is the state worth seeing.
function Results({ benchmark, window }: { benchmark: Benchmark; window: BenchmarkWindow }) {
  const gb = useGradebook()
  const rows = selectBenchmarkWindowRows(gb, window.id)

  if (rows.length === 0) {
    return (
      <p className="text-muted-foreground px-3 pb-2 pl-12 text-xs">
        {benchmarks.empty.noStudentsInSitting}
      </p>
    )
  }

  const columns = 'grid-cols-[minmax(0,1fr)_72px_minmax(0,1fr)_minmax(0,1.4fr)]'
  return (
    <div className={`bg-muted/40 border-t px-3 py-2 pl-12`}>
      <div className={`grid ${columns} text-muted-foreground items-center gap-3 pb-1 text-xs`}>
        <span>{benchmarks.column.student}</span>
        <span className="text-right">{benchmarks.column.score}</span>
        <span>{benchmarks.column.range}</span>
        <span>{benchmarks.column.note}</span>
      </div>
      {rows.map(({ student, result, band }) => (
        <div key={student.id} className={`grid ${columns} items-baseline gap-3 py-0.5 text-sm`}>
          <span className="truncate">{lastFirst(student)}</span>
          <span className="text-right tabular-nums">
            {result === undefined ? (
              <span className="text-muted-foreground">{benchmarks.noScore}</span>
            ) : (
              <HoverHint
                hint={benchmarkText(
                  bandsFor(benchmark, window),
                  benchmark.unit,
                  result.score,
                  benchmark.scoreFormat,
                )}
              >
                <span>
                  {scoreText(result.score, benchmark.scoreFormat)}
                  {benchmark.unit !== undefined && (
                    <span className="text-muted-foreground text-xs"> {benchmark.unit}</span>
                  )}
                </span>
              </HoverHint>
            )}
          </span>
          <span className="flex min-w-0 items-center gap-1.5">
            {band !== undefined && (
              <>
                <span
                  className="inline-block size-2 flex-none rounded-full"
                  style={{ background: bandStroke(band) }}
                />
                <span className="text-muted-foreground truncate">{band.label}</span>
              </>
            )}
          </span>
          <HoverHint hint={result?.note}>
            <span className="text-muted-foreground truncate">{result?.note ?? ''}</span>
          </HoverHint>
        </div>
      ))}
    </div>
  )
}
