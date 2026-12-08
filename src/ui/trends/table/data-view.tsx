import { useMemo, useState } from 'react'

import { bullets, common, explore, trends } from '@/copy'
import {
  DATASET_IDS,
  type DatasetId,
  type FieldId,
  type Dimension,
  type Filter,
  dimensionsOf,
  groupableOf,
  measuresOf,
  nextSort,
  applyFilters,
  longTable,
  summarize,
  valuesOf,
} from '@/domain/explore'
import { lastFirst } from '@/domain/names'
import type { Section } from '@/domain/schema'
import type { StudentId } from '@/domain/ids'
import type { CalendarDate, TimeOfDay } from '@/domain/dates'
import { selectDataset, selectRoster, selectTerms } from '@/store'

import { useGradebook, usePrefs } from '../../app-context'
import { ArrowLeftRight, Eye, Trash2 } from 'lucide-react'

import { Button } from '../../components/ui/button'
import { Checkbox } from '../../components/ui/checkbox'
import { Field } from '../../components/field'
import { Tabs, TabsList, TabsTrigger } from '../../components/ui/tabs'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select'
import { Toolbar } from '../../components/frames'
import { useReorder } from '../../hooks/use-reorder'
import { PrintButton } from '../../print/print-button'
import { usePrint } from '../../print/use-print'
import { BehaviorCountingControl } from '../behavior-counting'
import { type TrendScope, modeOf } from '../scope'
import { useBehaviorCounting } from '../use-behavior-counting'
import { ColumnFilter } from './column-filter'
import { DataPrintSheet } from './data-print-sheet'
import { DataTable } from './data-table'
import { DownloadMenu } from './download-menu'
import { SelectionSummary } from './selection-summary'
import { canShade } from './shade'
import { type Shape, derive, nothingYet, reconcile, settleableFields } from './view'

// The figures behind the tab, as a table.
//
// The same two-pane shape every source on this tab has: the controls down a rail on the
// left and the thing being read filling the rest. Not a window over the top of the charts,
// which is what this was first built as -- a teacher switching between the charts and the
// figures is doing what a teacher switching between a grid and a list does, and the app
// already has a control and a layout for that.
export function DataView({
  section,
  initial,
  lead,
  trail,
}: {
  section: Section
  initial: DatasetId
  // The parts of the toolbar that belong to the tab rather than to the table: the
  // charts-or-table switch, and the question mark every tab carries.
  //
  // Handed in so this builds its own strip. What goes between them -- which body of figures,
  // and the way to take it away -- depends on state that lives here, and the alternative was
  // lifting the whole table's workings up a level to reach one toolbar.
  lead: React.ReactNode
  trail: React.ReactNode
}) {
  const gb = useGradebook()

  // Whose figures, held here rather than shared with the charts.
  //
  // The table opens on the whole class every time, whatever child was chosen on a chart
  // behind it. It is the same rule the dates follow now: this screen is narrowed by what is
  // on this screen, so a table that arrived already showing one child -- because of a
  // choice made somewhere else -- would be a row count with no visible cause. Picking a
  // child here does not follow the teacher back to the charts either, for the same reason.
  const [scope, setScope] = useState<TrendScope>({ mode: 'class', studentId: undefined })
  const [datasetId, setDatasetId] = useState<DatasetId>(initial)
  const [state, setState] = useState(nothingYet)
  // Which rows are chosen, held apart from the state that shapes the table.
  //
  // Apart on purpose. Choosing a row changes nothing about how the table is narrowed,
  // ordered or laid out, so keeping it in the same object meant a sweep down thirty rows
  // rebuilt the table thirty times to arrive at the table it already had.
  //
  // Keys of drawn rows rather than positions, so a choice survives an ordering. A key that
  // belongs to a dataset no longer showing is harmless: only the bands on screen are looked
  // up, and those are what the figures are counted over.
  const [chosenKeys, setChosenKeys] = useState<ReadonlySet<string>>(() => new Set())

  const terms = selectTerms(gb, section.id)
  // Memoized for the same reason as the dataset below: which child is read comes from it,
  // and that is one of the things the dataset is memoized on.
  const roster = useMemo(
    () => selectRoster(gb, section.id).filter((r) => r.enrollment.status.kind === 'active'),
    [gb, section.id],
  )
  const mode = modeOf(scope, 'class')
  // Looked up on this roster rather than taken on trust: a child chosen on another source,
  // or in another class, is an id this room may not hold.
  const student =
    mode === 'class'
      ? undefined
      : (roster.find((r) => r.student.id === scope.studentId)?.student ?? roster[0]?.student)

  // Built over the whole year, and narrowed only by what the teacher can see.
  //
  // The rail used to carry the shared range every tab narrows by, which meant the table
  // could arrive already narrowed by a choice made on another tab -- a row count that did
  // not match the gradebook, with nothing on this screen saying why. Taking the control out
  // and leaving the range applied would have made that worse rather than better, so the
  // table reads everything and a Date filter, added like any other, is the whole of the
  // narrowing. That filter is the same control the rail used to hold: see ColumnFilter.
  //
  // In a useMemo as well as memoized per document, so the memos below can depend on it:
  // the hooks lint cannot see into selectDataset and would otherwise take the dataset for a
  // value that might change after them.
  const studentId = student?.id
  // The Behaviors tab is a list of records or a list of episodes, as the count the charts
  // use says. One tab either way: it is the same log counted one of two ways.
  const counting = useBehaviorCounting()
  const built: DatasetId =
    datasetId === 'behaviorRecords' && counting.kind === 'episodes' ? 'behaviorEpisodes' : datasetId
  const dataset = useMemo(
    () => selectDataset(gb, built, section.id, undefined, undefined, studentId, counting),
    [gb, built, section.id, studentId, counting],
  )

  // The pivot and the narrowing a teacher had set up, kept where the new dataset still has
  // the column and replaced with its own default where it does not.
  //
  // Memoized here by hand. The dataset is memoized per document by selectDataset, but
  // deriving the table from it -- narrowing, ordering and pivoting every row -- is not
  // cheap either, and this app runs no React compiler to do it for us. A sweep down the
  // rows re-renders this on every step and changes nothing the table is built from, so
  // without these it rebuilt the whole table each time.
  const live = useMemo(() => reconcile(dataset, state), [dataset, state])
  const rounding = section.gradingPolicy.rounding
  const view = useMemo(() => derive(dataset, live, rounding), [dataset, live, rounding])

  // The facts behind the lines a teacher chose.
  //
  // A line stands for one fact in the details and for a group of them in a summary, and the
  // figures underneath are worked out from the facts either way -- never from the cells. A
  // summary cell is already an average, so counting a handful of them would be averaging
  // averages, which is the reason choosing rows was refused in this shape at first. Going
  // back to the work behind each line answers the question properly instead of declining it.
  const chosenBands = useMemo(
    () => view.bands.filter((band) => chosenKeys.has(band.key)),
    [view, chosenKeys],
  )
  const chosen = useMemo(() => chosenBands.flatMap((band) => band.rows), [chosenBands])
  const summary = useMemo(() => summarize(dataset, chosen, rounding), [dataset, chosen, rounding])

  // What goes out when the teacher downloads.
  //
  // The rows they chose where they chose any, and everything shown where they did not. The
  // columns and their order come along either way, because the table it is built from is
  // the one on screen -- hiding a column takes it out of the file, and dragging one moves it
  // there too.
  //
  // A summary downloads as the summary, narrowed to the lines chosen rather than expanded
  // into the work behind them: what a teacher is looking at there is the figures, and
  // handing them the facts instead would be a file that does not match the screen.
  const forExport = useMemo(
    () =>
      chosenBands.length === 0
        ? view.table
        : live.shape === 'long'
          ? longTable(dataset, chosen, view.columns, dataset.title)
          : {
              ...view.table,
              body: view.table.body.filter((_, at) => {
                const band = view.bands[at]
                return band !== undefined && chosenKeys.has(band.key)
              }),
            },
    [chosenBands, chosen, chosenKeys, dataset, live.shape, view],
  )

  const dimensions = useMemo(() => dimensionsOf(dataset), [dataset])
  // The columns worth grouping by, which is not every column: reading one child, Student
  // names that child on every row. The column stays on the table and in the download; what
  // goes is the offer to group by it.
  const groupable = useMemo(() => groupableOf(dataset), [dataset])
  const measures = useMemo(() => measuresOf(dataset), [dataset])
  const shadeable = useMemo(() => canShade(dataset), [dataset])
  const shade = usePrefs((p) => p.shadeDataTable)
  const setShade = usePrefs((p) => p.setShadeDataTable)
  const patch = (next: Partial<typeof live>) => {
    setState({ ...live, ...next })
  }

  // Where a sweep of the pointer started, so the rows passed over can be taken in.
  //
  // Held as a position rather than a row key, because a sweep is about where the pointer is
  // and the rows underneath do not move while one is in progress. It is only ever read
  // between a press and the release that ends it.
  const [anchor, setAnchor] = useState(0)
  const sweep = (to: number) => {
    const top = Math.min(anchor, to)
    const bottom = Math.max(anchor, to)
    setChosenKeys(new Set(view.bands.slice(top, bottom + 1).map((band) => band.key)))
  }

  // Every column can be narrowed from its own heading, the student column included.
  //
  // The student is also settled by the pair of tabs at the top of this rail, and the two
  // sitting side by side is on purpose: the tabs answer "whose figures am I reading", which
  // changes what the dataset is built from, and the funnel answers "which of these rows do
  // I want", which is a question about the table in front of them. A teacher reading the
  // whole class and wanting three children has only the funnel.
  //
  // Two rules hold this together, and both exist because the rail moved under the hand using
  // it. A filter is changed where it already sits rather than taken off the end and put
  // back, because the list is drawn in the order the filters were added. And unpressing the
  // last value leaves the filter in place with nothing chosen, narrowing nothing, because a
  // filter should go when it is thrown away on purpose and not before.
  const replaceFilter = (fieldId: FieldId, next: Filter) => {
    const at = live.filters.findIndex((f) => f.fieldId === fieldId)
    patch({
      filters:
        at === -1 ? [...live.filters, next] : live.filters.map((f, i) => (i === at ? next : f)),
    })
  }
  const narrowTo = (field: Dimension, keys: readonly string[]) => {
    replaceFilter(field.id, { kind: 'oneOf', fieldId: field.id, keys })
  }
  const throwAway = (fieldId: FieldId) => {
    patch({ filters: live.filters.filter((f) => f.fieldId !== fieldId) })
  }
  const filterFor = (fieldId: FieldId, as: 'rail' | 'header') => {
    const field = dimensions.find((f) => f.id === fieldId)
    if (field === undefined) return null
    return (
      <ColumnFilter
        as={as}
        field={field}
        // What this column offers, counted over the rows every filter but its own leaves.
        //
        // Not over the rows on screen. Those have already been narrowed by this very
        // picker, so choosing one child emptied the list of every other child and left a
        // teacher able only to unpick the one they had -- a filter that could be set once
        // and never widened. Every other filter still applies, so the counts beside each
        // value are what choosing it would actually give.
        values={() =>
          valuesOf(
            applyFilters(
              dataset,
              dataset.rows,
              live.filters.filter((f) => f.fieldId !== field.id),
            ),
            field.id,
            explore.nothingRecorded,
          )
        }
        chosen={keysChosen(live.filters, field.id)}
        onChange={(keys) => {
          narrowTo(field, keys)
        }}
        range={rangeOf(live.filters, field.id)}
        terms={terms}
        onRange={(from, to) => {
          replaceFilter(field.id, { kind: 'between', fieldId: field.id, from, to })
        }}
        clock={clockOf(live.filters, field.id)}
        onClock={(from, to) => {
          replaceFilter(field.id, { kind: 'clock', fieldId: field.id, from, to })
        }}
      />
    )
  }
  // What is currently narrowed, drawn in the rail as well as on the heading.
  //
  // Because a narrowing has to be visible from anywhere: the heading it belongs to can be
  // scrolled off the side of a wide table, and in the crossed shape there is no heading for
  // it at all -- the headings there are values rather than columns. A filter a teacher
  // cannot find is why an export looks wrong.
  const isNarrowed = (id: FieldId) => live.filters.some((f) => f.fieldId === id)
  // In the order they were added, which is the order a teacher built them up in and the
  // only order that does not move while they work. Dataset order would be stable too, but
  // it would put a filter added last somewhere in the middle of the list.
  // The column a summary is drawn above rather than below, while it is being drawn there.
  //
  // A summary's required column already has a control of its own at the top of the rail, so
  // listing it again under Filters put the same picker on screen twice -- two controls, one
  // answer, and no way to tell which of them was the real one.
  //
  // Every column any of this dataset's figures needs settled, not only the one the figure
  // on screen needs: the control stays put as a teacher changes which figure they are
  // reading, rather than appearing and vanishing under their hand.
  const settleable = settleableFields(dataset)
  const settledAbove = live.shape === 'pivoted' ? settleable : []
  const narrowed = live.filters.flatMap((filter) => {
    if (settledAbove.includes(filter.fieldId)) return []
    const field = dimensions.find((f) => f.id === filter.fieldId)
    return field === undefined ? [] : [field]
  })
  const unfiltered = dimensions.filter((f) => !isNarrowed(f.id) && !settledAbove.includes(f.id))
  // Whether there is anything to undo. The dataset and who is being read are not part of
  // it: those are what the teacher came to look at, not a reading they have built up.
  // What has been taken off the table, whichever shape took it off.
  //
  // A field in the details and a value in a summary, so the two are listed together as a
  // name and the way to put it back. The rail is the only place either can be found again:
  // a hidden column has no heading left to press.
  const putBack: readonly { key: string; label: string; show: () => void }[] =
    live.shape === 'long'
      ? dataset.fields
          .filter((f) => live.hidden.includes(f.id))
          .map((field) => ({
            key: field.id,
            label: field.label,
            show: () => {
              patch({ hidden: live.hidden.filter((id) => id !== field.id) })
            },
          }))
      : view.hiddenColumns.map(({ key, label }) => ({
          key,
          label,
          show: () => {
            patch({ pivotHidden: live.pivotHidden.filter((held) => held !== key) })
          },
        }))
  // Dragging a column into another place, or moving it with the arrow keys.
  //
  // The same hook every reorderable list on every other tab uses, so a column moves the way
  // a row does and the keyboard path comes with it -- a teacher who cannot drag can focus a
  // grip and press the left and right arrows, which move it towards the front and the back.
  const columnOrder = useReorder(
    view.columns,
    (next) => {
      patch({ order: next as FieldId[] })
    },
    { axis: 'column' },
  )
  // The same hook again, over a summary's columns, which are values rather than fields.
  //
  // Two calls rather than one over whichever list is live, because a hook cannot be called
  // conditionally -- and the two lists are different kinds of thing. This one leaves out the
  // first heading: the words down the side are not a column a teacher can move.
  const summaryOrder = useReorder(
    view.matrix?.columnHeadings.map((heading) => heading.key) ?? [],
    (next) => {
      patch({ pivotOrder: next })
    },
    { axis: 'column' },
  )
  const touched =
    live.filters.length > 0 ||
    live.sort.length > 0 ||
    chosenKeys.size > 0 ||
    live.hidden.length > 0 ||
    live.pivotHidden.length > 0 ||
    live.pivotOrder.length > 0 ||
    live.pivotSort !== undefined ||
    live.shape !== 'long'

  // The same Table the download is written from, so the paper and the file say the same
  // thing. See DataPrintSheet.
  const { printing, print } = usePrint()
  const printSubtitle = bullets([
    section.name,
    forExport.body.length === view.all
      ? explore.rowCount(forExport.body.length)
      : explore.narrowedTo(forExport.body.length, view.all),
  ])

  return (
    // print-flow: see the print block in index.css. Every box between the page and the
    // sheet has to give up its screen-shaped height.
    <div className="print-flow flex min-h-0 min-w-0 flex-1 flex-col">
      {/* The tab's own strip, with what the table adds to it.
          Which body of figures is a strip of four rather than a dropdown, because it is the
          same choice the charts make with their four sources and it should be made the same
          way. Four names a teacher can read at a glance beat four names behind a control
          that has to be opened to see what it holds.
          Download sits at the far end with the question mark, where a tab's actions go, and
          not under the table: it acts on everything above it. */}
      <Toolbar className="print:hidden">
        {lead}
        <Tabs
          value={datasetId}
          onValueChange={(v) => {
            setDatasetId(v as DatasetId)
          }}
        >
          <TabsList aria-label={explore.showing}>
            {DATASET_IDS.map((id) => (
              <TabsTrigger key={id} value={id}>
                {explore.sets[id].title}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="flex-1" />
        <PrintButton printing={printing} onPrint={print} />
        <DownloadMenu table={forExport} className={section.name} rows={forExport.body.length} />
        {trail}
      </Toolbar>
      {printing && <DataPrintSheet table={forExport} subtitle={printSubtitle} />}
      <div className="flex min-h-0 min-w-0 flex-1 print:hidden">
        <aside className="bg-card flex w-64 flex-none flex-col gap-4 overflow-y-auto border-r p-4">
          <Tabs
            value={mode}
            onValueChange={(v) => {
              setScope({ ...scope, mode: v as 'student' | 'class' })
            }}
          >
            <TabsList className="w-full">
              <TabsTrigger value="student">{trends.mode.student}</TabsTrigger>
              <TabsTrigger value="class">{trends.mode.class}</TabsTrigger>
            </TabsList>
          </Tabs>
          {mode === 'student' && (
            <Field label={common.student}>
              <Select
                value={student?.id ?? ''}
                onValueChange={(v) => {
                  setScope({ mode: 'student', studentId: v as StudentId })
                }}
              >
                <SelectTrigger aria-label={common.student}>
                  <SelectValue placeholder={common.choose} />
                </SelectTrigger>
                <SelectContent>
                  {roster.map((r) => (
                    <SelectItem key={r.student.id} value={r.student.id}>
                      {lastFirst(r.student)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}

          {datasetId === 'behaviorRecords' && <BehaviorCountingControl />}

          <Tabs
            value={live.shape}
            onValueChange={(v) => {
              const shape = v as Shape
              // Going back to the details lets go of the column the summary made them settle.
              //
              // A benchmark has to be chosen before a summary means anything, because two
              // screeners are not scored alike -- but the details put one row per result on
              // screen and pool nothing, so there the choice is a narrowing the teacher never
              // asked for. Left in place it hid most of the table behind a control that had
              // moved off the rail with the shape it belonged to.
              const gates = settleableFields(dataset)
              patch({
                shape,
                ...(shape === 'long' && gates.length > 0
                  ? { filters: live.filters.filter((f) => !gates.includes(f.fieldId)) }
                  : {}),
              })
            }}
          >
            <TabsList className="w-full">
              <TabsTrigger value="long">{explore.shape.long}</TabsTrigger>
              <TabsTrigger value="pivoted">{explore.shape.pivoted}</TabsTrigger>
            </TabsList>
          </Tabs>

          {live.shape === 'pivoted' && (
            <>
              {/* The one choice that has to be made before the rest mean anything, so it sits
                above them rather than among the filters further down. A teacher who has not
                said which screener they are reading is not yet asking a question about
                rows and columns. */}
              {settleable.map((id) => (
                <Field key={id} label={dimensions.find((f) => f.id === id)?.label ?? ''}>
                  {filterFor(id, 'rail')}
                </Field>
              ))}
              <Field label={explore.rows}>
                <Select
                  value={live.pivot.rowField ?? NONE}
                  onValueChange={(v) => {
                    patch({
                      pivot: {
                        ...live.pivot,
                        rowField: v === NONE ? undefined : (v as FieldId),
                      },
                    })
                  }}
                >
                  <SelectTrigger aria-label={explore.rows}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {/* Declining the side gives one row of figures, one per column -- the
                      list turned on its side. Not offered while the top is already
                      declined, because a summary grouped by nothing at all is a single
                      figure and there are simpler ways to ask for one. */}
                    {live.pivot.columnField !== undefined && (
                      <SelectItem value={NONE}>{explore.noColumns}</SelectItem>
                    )}
                    {groupable
                      .filter((f) => f.id !== live.pivot.columnField)
                      .map((f) => (
                        <SelectItem key={f.id} value={f.id}>
                          {f.label}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label={explore.columns}>
                <Select
                  value={live.pivot.columnField ?? NONE}
                  onValueChange={(v) => {
                    patch({
                      pivot: {
                        ...live.pivot,
                        columnField: v === NONE ? undefined : (v as FieldId),
                      },
                    })
                  }}
                >
                  <SelectTrigger aria-label={explore.columns}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {/* Declining the top gives a list of groups with one figure each, which
                      is the shape four of the replaced tables had. */}
                    <SelectItem value={NONE}>{explore.noColumns}</SelectItem>
                    {groupable
                      .filter((f) => f.id !== live.pivot.rowField)
                      .map((f) => (
                        <SelectItem key={f.id} value={f.id}>
                          {f.label}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </Field>
              {/* The same summary, the other way round.
                Two presses otherwise, and the second of them is blocked by the first: the
                Columns list leaves out whatever Rows is set to, so a teacher swapping child
                and standard has to pick a third thing in between to get out of their own
                way.
                Works with one side empty too, which is the commonest case: a list of groups
                becomes one row of figures. Nothing and something swap like any other pair,
                so the button never sits dead beside a summary that plainly has two sides to
                it. */}
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => {
                  patch({
                    pivot: {
                      ...live.pivot,
                      rowField: live.pivot.columnField,
                      columnField: live.pivot.rowField,
                    },
                  })
                }}
              >
                <ArrowLeftRight aria-hidden />
                {explore.swap}
              </Button>
              <Field label={explore.value}>
                <Select
                  value={live.pivot.measure ?? ''}
                  onValueChange={(v) => {
                    patch({ pivot: { ...live.pivot, measure: v as FieldId } })
                  }}
                >
                  <SelectTrigger aria-label={explore.value}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {measures.map((f) => (
                      <SelectItem key={f.id} value={f.id}>
                        {/* How several rows become one figure, said out loud: a teacher
                          reading 80% has to know whether it is one score or a mean of
                          four. The column declares which, so nobody is asked to choose. */}
                        {explore.combined(f.label, explore.how[f.aggregate])}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </>
          )}

          {/* Coloring the figures, offered only where there is something to color: marks and
            benchmark scores, and not a log of records or minutes. Remembered between visits
            like the grid's own shading, which the rest of this rail is not -- how a table
            looks is a preference, and what it is narrowed to is a question asked once. */}
          {shadeable !== undefined && (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={shade}
                onCheckedChange={(on) => {
                  setShade(on === true)
                }}
              />
              {explore.shade[shadeable]}
            </label>
          )}

          {/* The filters, and a second way to add one.

            Only the columns actually filtered are drawn, because a picker per column saying
            "Every student", "Every date" and so on filled the rail with controls that did
            nothing and hid the two that were doing something. Adding one is deliberately
            offered here as well as on each heading: the heading is where a teacher looks
            once they are reading the table, and in the crossed shape there are no column
            headings to reach for. */}
          <div className="flex flex-col gap-2">
            <span className="text-muted-foreground text-xs font-medium">{explore.narrow}</span>
            {narrowed.map((field) => (
              // The picker and the way to be rid of it. A filter narrowed to nothing still
              // sits here, so the bin is how one leaves rather than a side effect of
              // unticking the last value.
              <div key={field.id} className="flex items-center gap-1">
                <div className="min-w-0 flex-1">{filterFor(field.id, 'rail')}</div>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={explore.removeFilter(field.label)}
                  className="text-muted-foreground hover:text-destructive flex-none"
                  onClick={() => {
                    throwAway(field.id)
                  }}
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
            ))}
            {unfiltered.length > 0 && (
              <Select
                // Keyed on what is already filtered, so the control empties itself after each
                // use rather than sitting there showing the last column added.
                key={narrowed.length}
                value=""
                onValueChange={(v) => {
                  const field = unfiltered.find((f) => f.id === v)
                  if (field === undefined) return
                  // Added empty, whatever the column is. Adding a filter says which column
                  // the teacher wants to narrow; it does not say what they want to keep, and
                  // guessing put a value in the control that they then had to notice and
                  // undo. An empty filter narrows nothing until they choose.
                  patch({
                    filters: [
                      ...live.filters,
                      field.picker === 'dates'
                        ? { kind: 'between', fieldId: field.id, from: undefined, to: undefined }
                        : field.picker === 'clock'
                          ? { kind: 'clock', fieldId: field.id, from: undefined, to: undefined }
                          : { kind: 'oneOf', fieldId: field.id, keys: [] },
                    ],
                  })
                }}
              >
                <SelectTrigger size="sm" aria-label={explore.addNarrowing}>
                  <span className="text-muted-foreground">{explore.addNarrowing}</span>
                </SelectTrigger>
                <SelectContent>
                  {unfiltered.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          {/* What has been taken off the table, and the way to put it back.

            Here rather than on the table, because a hidden column has no heading left to
            press -- and a column that vanished with no trace of where it went would read as
            the app having lost it. */}
          {putBack.length > 0 && (
            <div className="flex flex-col gap-2">
              <span className="text-muted-foreground text-xs font-medium">{explore.hidden}</span>
              {putBack.map((column) => (
                <Button
                  key={column.key}
                  variant="outline"
                  size="sm"
                  className="justify-start font-normal"
                  aria-label={explore.showColumn(column.label)}
                  onClick={column.show}
                >
                  <Eye aria-hidden />
                  {column.label}
                </Button>
              ))}
            </div>
          )}

          {/* The way back. Present only once something has been changed, so a teacher who has
            not touched anything is not offered the undoing of nothing. */}
          {touched && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setState(nothingYet)
                setChosenKeys(new Set())
              }}
            >
              {explore.reset}
            </Button>
          )}
        </aside>

        <section aria-label={explore.title} className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1">
            <DataTable
              dataset={dataset}
              view={view}
              shade={shade && shadeable !== undefined ? rounding : undefined}
              // Which heading was pressed, read as a field in the details and as a position in
              // a summary. Both cycle through the same three states: up, down, and back to the
              // order the table came in.
              onSort={(column) => {
                if (live.shape === 'long') {
                  const field = view.columns[column]
                  if (field === undefined) return
                  const next = nextSort(live.sort[0], field)
                  patch({ sort: next === undefined ? [] : [next] })
                  return
                }
                const held = live.pivotSort
                patch({
                  pivotSort:
                    held?.column !== column
                      ? { column, dir: 'asc' }
                      : held.dir === 'asc'
                        ? { column, dir: 'desc' }
                        : undefined,
                })
              }}
              chosen={chosenKeys}
              onChoose={(keys, on) => {
                const next = new Set(chosenKeys)
                for (const key of keys) {
                  if (on) next.add(key)
                  else next.delete(key)
                }
                setChosenKeys(next)
              }}
              choosable
              renderFilter={(id) => filterFor(id, 'header')}
              // In the details a column is a field and hiding it is remembered by name, so it
              // survives a change of dataset. In a summary it is a value spread across the
              // top, remembered by that value.
              onHide={(column) => {
                if (live.shape === 'long') {
                  const field = view.columns[column]
                  if (field !== undefined) patch({ hidden: [...live.hidden, field] })
                  return
                }
                const heading = view.matrix?.columnHeadings[column - 1]
                if (heading !== undefined)
                  patch({ pivotHidden: [...live.pivotHidden, heading.key] })
              }}
              reorder={live.shape === 'long' ? columnOrder : summaryOrder}
              reorderFrom={live.shape === 'long' ? 0 : 1}
              onSweepFrom={(row) => {
                setAnchor(row)
                const only = view.bands[row]
                setChosenKeys(new Set(only === undefined ? [] : [only.key]))
              }}
              onSweepTo={(row) => {
                sweep(row)
              }}
            />
          </div>
          <div className="bg-card flex items-center gap-3 border-t px-4 py-2">
            <SelectionSummary
              summary={summary}
              chosen={chosenBands.length}
              shown={view.bands.length}
              all={view.all}
              note={view.matrix?.fannedOut === true ? explore.countedTwice : dataset.note}
              counting={live.shape === 'long'}
            />
          </div>
        </section>
      </div>
    </div>
  )
}

// Radix will not take an empty string as a value, so the "no column across the top"
// choice needs a name of its own.
const NONE = '__none'

// Which values one column is currently narrowed to. Narrowed by value is the only kind of
// filter the rail offers, so anything else on the list is left alone rather than read as
// an empty choice.
function keysChosen(filters: readonly Filter[], fieldId: FieldId): readonly string[] {
  const filter = filters.find((f) => f.fieldId === fieldId)
  return filter?.kind === 'oneOf' ? filter.keys : []
}

// The two ends a date column is currently narrowed to. Both undefined where it is not.
function rangeOf(
  filters: readonly Filter[],
  fieldId: FieldId,
): { from: CalendarDate | undefined; to: CalendarDate | undefined } {
  const filter = filters.find((f) => f.fieldId === fieldId)
  return filter?.kind === 'between'
    ? { from: filter.from, to: filter.to }
    : { from: undefined, to: undefined }
}

// The two ends a clock column is currently narrowed to. Both undefined where it is not.
function clockOf(
  filters: readonly Filter[],
  fieldId: FieldId,
): { from: TimeOfDay | undefined; to: TimeOfDay | undefined } {
  const filter = filters.find((f) => f.fieldId === fieldId)
  return filter?.kind === 'clock'
    ? { from: filter.from, to: filter.to }
    : { from: undefined, to: undefined }
}
