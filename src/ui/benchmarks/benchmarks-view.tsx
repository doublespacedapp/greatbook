import { useState } from 'react'
import { Plus } from 'lucide-react'

import { benchmarks, common } from '@/copy'
import type { BenchmarkId, BenchmarkWindowId } from '@/domain/ids'
import { selectBenchmarkGridModel, selectBenchmarks } from '@/store'

import { useGradebook, usePrefs } from '../app-context'
import { Toolbar } from '../components/frames'
import { Empty } from '../components/empty'
import { FilterSelect } from '../components/filter-select'
import { LayoutSwitch } from '../components/layout-switch'
import { KeptPart } from '../shell/kept-view'
import { Button } from '../components/ui/button'
import { useCurrentSection } from '../hooks/use-current-section'
import { useGoToStudents } from '../hooks/use-go-to-students'
import { useHoldWhileBusy } from '../hooks/use-hold-while-busy'
import { anchor } from '../tour/anchors'
import { TourHelp } from '../tour/tour-help'
import { BandKey } from './band-key'
import { BenchmarkGrid } from './benchmark-grid'
import { BenchmarkList } from './benchmark-list'
import { BenchmarkPanel } from './benchmark-panel'
import { WindowPanel } from './window-panel'

// Which editor is open. A window panel names the test it belongs to rather than leaning on
// whichever one the grid happens to be showing, so adding a sitting works the same from a
// row of the list as from the grid.
type PanelState =
  | { kind: 'closed' }
  | { kind: 'newBenchmark' }
  | { kind: 'editBenchmark'; id: BenchmarkId }
  | { kind: 'newWindow'; benchmarkId: BenchmarkId }
  | { kind: 'editWindow'; id: BenchmarkWindowId }

// Screeners and periodic assessments: one tab, two ways of looking at them. The grid shows
// one test with a column per sitting, so a student's row is their progress through the
// year. The list shows every test that has been set up, with how the class landed in each
// sitting. The editors are shared, so a test opens the same way from either.
//
// What is deliberately missing from both is the grading period: a benchmark is read across
// the whole year, and three sittings cut down to one quarter would be a single column.
export function BenchmarksView() {
  const gb = useGradebook()
  const section = useCurrentSection()
  const filters = usePrefs((p) => p.benchmarkFilters)
  const setFilters = usePrefs((p) => p.setBenchmarkFilters)
  const layout = usePrefs((p) => p.benchmarksLayout)
  const setLayout = usePrefs((p) => p.setBenchmarksLayout)
  const goToStudents = useGoToStudents()
  const [panel, setPanel] = useState<PanelState>({ kind: 'closed' })
  // Fields filled in from the gradebook as it is now. See useHoldWhileBusy.
  useHoldWhileBusy(panel.kind !== 'closed')
  if (section === undefined) return null

  // Every test the class gives. The grid shows one at a time and names which, so a subject
  // filter here only took tests out of the picker without saying why -- and since the
  // subject choice is the list layout's, one set there did it to the grid.
  const every = selectBenchmarks(gb, section.id, {})
  // Exactly one test is in the grid at a time, so a remembered choice for a test the class
  // no longer holds falls back to the first rather than emptying the screen.
  const shown = every.find((b) => b.id === filters.benchmarkId) ?? every[0]
  const model = selectBenchmarkGridModel(gb, section.id, shown?.id ?? null)

  const close = () => {
    setPanel({ kind: 'closed' })
  }

  // The test an open editor is about, looked up rather than carried, so a rename or a
  // delete somewhere else cannot leave the panel showing something stale.
  const editingBenchmark = panel.kind === 'editBenchmark' ? gb.benchmarks[panel.id] : undefined
  const editingWindow = panel.kind === 'editWindow' ? gb.benchmarkWindows[panel.id] : undefined
  const windowOwner =
    panel.kind === 'newWindow'
      ? gb.benchmarks[panel.benchmarkId]
      : editingWindow === undefined
        ? undefined
        : gb.benchmarks[editingWindow.benchmarkId]

  // Handed to whichever layout is showing, so it sits at the start of that layout's own
  // toolbar rather than in a row or a strip of its own.
  const switcher = (
    <LayoutSwitch
      value={layout}
      onChange={setLayout}
      label={benchmarks.layoutSwitch}
      tourAnchor="benchmarks-layout-switch"
    />
  )

  // A session belongs to a test, so this opens on one: the test the grid is showing, which
  // is also the one the list's filter is set to. That is a starting point rather than a
  // decision -- the panel has a box for the test, the way the behaviors panel has one for
  // the child -- so pressing this from the list, where several tests are on screen at
  // once, does not silently pick the wrong one.
  //
  // Built here and handed to whichever layout is showing, so the two cannot drift.
  // Disabled rather than hidden with no test set up yet, so the toolbar holds the same
  // pair of buttons in an empty class as in a full one.
  const addSession = (
    // Outline, so the toolbar has one filled button: Add benchmark, beside it.
    <Button
      size="sm"
      variant="outline"
      disabled={shown === undefined}
      {...anchor('benchmark-sitting')}
      onClick={() => {
        if (shown !== undefined) setPanel({ kind: 'newWindow', benchmarkId: shown.id })
      }}
    >
      <Plus />
      {benchmarks.addSitting}
    </Button>
  )

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex min-h-0 min-w-0 flex-1">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {/* Both kept once seen: see KeptPart. */}
          <KeptPart name="list" shown={layout === 'list'}>
            <BenchmarkList
              section={section}
              leading={switcher}
              trailing={addSession}
              onEditBenchmark={(b) => {
                setPanel({ kind: 'editBenchmark', id: b.id })
              }}
              onNewBenchmark={() => {
                setPanel({ kind: 'newBenchmark' })
              }}
              onEditWindow={(w) => {
                setPanel({ kind: 'editWindow', id: w.id })
              }}
              onNewWindow={(b) => {
                setPanel({ kind: 'newWindow', benchmarkId: b.id })
              }}
            />
          </KeptPart>
          <KeptPart name="grid" shown={layout === 'grid'}>
            <Toolbar>
              {switcher}
              {shown !== undefined && (
                <>
                  {every.length > 1 && (
                    <FilterSelect
                      tourAnchor="benchmark-picker"
                      label={common.benchmark}
                      value={shown.id}
                      shown={shown.name}
                      onChange={(v) => {
                        setFilters({ benchmarkId: v as BenchmarkId })
                      }}
                      options={every.map((b) => ({ value: b.id, label: b.name }))}
                    />
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setPanel({ kind: 'editBenchmark', id: shown.id })
                    }}
                  >
                    {benchmarks.editBenchmark}
                  </Button>
                  <BandKey benchmark={shown} />
                </>
              )}
              <div className="flex-1" />
              {addSession}
              <Button
                size="sm"
                {...anchor('benchmark-add')}
                onClick={() => {
                  setPanel({ kind: 'newBenchmark' })
                }}
              >
                <Plus />
                {benchmarks.addBenchmark}
              </Button>
              <TourHelp view="benchmarks" label={common.whatThisTabIsFor} />
            </Toolbar>

            {shown === undefined ? (
              <Empty
                title={benchmarks.empty.none}
                body={benchmarks.empty.noneBody}
                action={
                  <Button
                    size="sm"
                    onClick={() => {
                      setPanel({ kind: 'newBenchmark' })
                    }}
                  >
                    {benchmarks.addBenchmark}
                  </Button>
                }
              />
            ) : model.rows.length === 0 ? (
              <Empty
                title={benchmarks.empty.noStudents}
                body={benchmarks.empty.noStudentsBody}
                action={
                  <Button size="sm" variant="outline" onClick={goToStudents}>
                    {common.goToSetup}
                  </Button>
                }
              />
            ) : model.columns.length === 0 ? (
              <Empty
                title={benchmarks.empty.notGiven(shown.name)}
                action={
                  <Button
                    size="sm"
                    onClick={() => {
                      setPanel({ kind: 'newWindow', benchmarkId: shown.id })
                    }}
                  >
                    {benchmarks.addSitting}
                  </Button>
                }
              />
            ) : (
              <BenchmarkGrid
                benchmark={shown}
                model={model}
                onEditWindow={(w) => {
                  setPanel({ kind: 'editWindow', id: w.id })
                }}
              />
            )}
          </KeptPart>
        </div>

        {(panel.kind === 'newBenchmark' || panel.kind === 'editBenchmark') && (
          <BenchmarkPanel
            key={panel.kind === 'editBenchmark' ? panel.id : 'new'}
            section={section}
            benchmark={editingBenchmark}
            onClose={close}
          />
        )}
        {(panel.kind === 'newWindow' || panel.kind === 'editWindow') &&
          windowOwner !== undefined && (
            <WindowPanel
              key={panel.kind === 'editWindow' ? panel.id : `new-${windowOwner.id}`}
              benchmark={windowOwner}
              window={editingWindow}
              // Every test in the class, which is the same list the toolbar's picker
              // offers: a teacher who opened this is choosing where the sitting goes, and
              // a filter set for reading the list should not narrow that.
              choices={every}
              onChangeBenchmark={(b) => {
                setPanel({ kind: 'newWindow', benchmarkId: b.id })
              }}
              // The grid shows one test, so it goes with the sitting: left where it was, the
              // column would simply be gone from the screen the teacher saved it on.
              onMoved={(b) => {
                setFilters({ benchmarkId: b.id })
              }}
              onClose={close}
            />
          )}
      </div>
    </div>
  )
}
