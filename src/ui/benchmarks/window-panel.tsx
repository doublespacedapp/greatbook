import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { X } from 'lucide-react'

import { benchmarks, common, copies } from '@/copy'
import {
  bandRange,
  invertBands,
  moveChangesNothing,
  scoreText,
  whatAMoveChanges,
} from '@/domain/compute'
import {
  benchmarkInClass,
  classesOfWindow,
  resultsLostByWindow,
  resultsOnWindow,
  unavailableSaid,
} from '@/domain/copies'
import { type CalendarDate, todayLocal } from '@/domain/dates'
import type { SectionId } from '@/domain/ids'
import type { Benchmark, BenchmarkBand, BenchmarkWindow } from '@/domain/schema'
import type { NewBenchmarkWindow } from '@/store/actions'
import { actions, selectSections } from '@/store'

import { useCommit, useGradebook } from '../app-context'
import { type ClassOption, ClassPicker } from '../components/class-picker'
import { type Erasure, ConfirmErase } from '../components/confirm-erase'
import { DateField } from '../components/date-field'
import { DuplicateField } from '../components/duplicate-field'
import { Field } from '../components/field'
import { Button } from '../components/ui/button'
import { Checkbox } from '../components/ui/checkbox'
import { Input } from '../components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select'
import { useHoldWhileBusy } from '../hooks/use-hold-while-busy'
import { useUndoToast } from '../hooks/use-undo-toast'
import { bandsBestFirst } from './band-color'
import { BandEditor } from './band-editor'

type Props = {
  benchmark: Benchmark
  // Editing an existing sitting, or adding one when undefined.
  window: BenchmarkWindow | undefined
  // Every test in the class, which is every test this sitting could be under.
  //
  // Offered the way the behaviors panel offers the child and the day: a teacher who opened
  // this from a toolbar rather than from one test's row should not have to close it and
  // find the right place to start again.
  //
  // Offered when editing too. A sitting recorded under the wrong test used to mean adding
  // it again and retyping the class. Moving it carries its scores to a test that may count
  // in something else and read them against other ranges, so the panel says what the move
  // changes under the box, before the save; see whatAMoveChanges.
  choices?: Benchmark[] | undefined
  // A new sitting pointed at a different test, which remounts the panel on that test.
  onChangeBenchmark?: ((benchmark: Benchmark) => void) | undefined
  // An existing sitting saved under a different test, so the screen can follow it there.
  onMoved?: ((benchmark: Benchmark) => void) | undefined
  onClose: () => void
}

// One sitting of a test: what it is called, when it was given, and whether its goals differ
// from the test's own.
//
// The ranges start switched off, meaning the test's apply. Switching them on copies
// whatever is currently in force, so a teacher changing the spring goals is correcting three
// numbers rather than building a band table from nothing.
export function WindowPanel({
  benchmark,
  window,
  choices,
  onChangeBenchmark,
  onMoved,
  onClose,
}: Props) {
  const gb = useGradebook()
  const commit = useCommit()
  // For as long as this is on screen. It is mounted only while open, and everything in
  // it was taken from the gradebook as it was when it opened. On the panel rather than on
  // whichever screen opened it, so a second door cannot open it unheld.
  useHoldWhileBusy(true)
  const undoToast = useUndoToast()

  const previous = Object.values(gb.benchmarkWindows)
    .filter((w) => w.benchmarkId === benchmark.id && w.id !== window?.id)
    .sort((a, b) => (a.givenDate < b.givenDate ? -1 : 1))
    .at(-1)

  const [label, setLabel] = useState(window?.label ?? suggestLabel(previous?.label))
  const [givenDate, setGivenDate] = useState<CalendarDate | undefined>(
    window?.givenDate ?? todayLocal(),
  )
  const [ownBands, setOwnBands] = useState(window?.bands !== undefined)
  const [bands, setBands] = useState<BenchmarkBand[]>(
    window?.bands ?? previous?.bands ?? benchmark.bands,
  )
  const [classIds, setClassIds] = useState<SectionId[]>(
    window === undefined ? [benchmark.sectionId] : classesOfWindow(gb, window),
  )
  const [pending, setPending] = useState<Erasure | undefined>(undefined)

  // The test this sitting will be under once saved. An existing sitting holds the choice
  // here rather than reporting it, so that changing it does not remount the panel and
  // throw away a name or a date already corrected. `benchmark` stays the test it is under
  // now, which is what a move is measured from.
  const [testId, setTestId] = useState(benchmark.id)
  const test =
    window === undefined ? benchmark : (choices?.find((b) => b.id === testId) ?? benchmark)
  const changes =
    window === undefined || test.id === benchmark.id
      ? undefined
      : whatAMoveChanges(gb, window, test, ownBands ? bands : undefined)

  // Every class, and why the ones that cannot hold this sitting cannot. A class can only
  // take a sitting of a test it has already set up: there would be nothing to record it
  // against, and inventing the test would be inventing the ranges it is scored on.
  const classOptions: ClassOption[] = useMemo(() => {
    return selectSections(gb).map((s) => {
      if (s.id === test.sectionId) return { section: s }
      const found = benchmarkInClass(gb, s.id, test)
      return found.ok ? { section: s } : { section: s, unavailable: unavailableSaid(found.because) }
    })
  }, [gb, test])

  const bandsAscend = bands.every(
    (band, i) => i === 0 || band.minScore > (bands[i - 1]?.minScore ?? 0),
  )
  const topBand = bands[bands.length - 1]
  // Against the test it will be under: the document refuses a sitting whose top range
  // starts above its test's maximum, and refuses it without a word.
  const topUnderMax =
    test.max === undefined || topBand === undefined || topBand.minScore <= test.max

  const valid =
    label.trim() !== '' && givenDate !== undefined && (!ownBands || (bandsAscend && topUnderMax))

  const draftNow = (): NewBenchmarkWindow | undefined =>
    !valid
      ? undefined
      : {
          benchmarkId: test.id,
          label: label.trim(),
          givenDate,
          ...(ownBands ? { bands } : {}),
        }

  const write = (draft: NewBenchmarkWindow) => {
    commit((d, at) => {
      if (window === undefined) {
        actions.addWindowToClasses(d, draft, classIds, at)
        return
      }
      // The move first, so the rest of the save lands on the sitting where it now is and
      // on the classes that went with it. One commit, so Undo takes both back.
      if (changes !== undefined) actions.moveBenchmarkWindow(d, window.id, test.id, at)
      actions.setWindowClasses(d, window.id, draft, classIds, at)
    })
    if (changes !== undefined) {
      undoToast(benchmarks.sitting.move.moved(draft.label, test.name))
      onMoved?.(test)
    } else if (classIds.length > 1)
      toast(
        window === undefined
          ? copies.added(draft.label, classIds.length)
          : copies.saved(classIds.length),
      )
    onClose()
  }

  const save = () => {
    const draft = draftNow()
    if (draft === undefined) return
    // A class whose sitting stays behind on a move keeps everything, ticked or not.
    const keeping = [...classIds, ...(changes?.stayingBehind.map((c) => c.sectionId) ?? [])]
    const erasing =
      window === undefined
        ? []
        : resultsLostByWindow(gb, window, keeping).filter((l) => l.records > 0)
    if (erasing.length === 0) {
      write(draft)
      return
    }
    setPending({
      title: copies.removeTitle(
        label.trim(),
        erasing.map((l) => l.className),
      ),
      body: copies.removeBodyResults(erasing.reduce((n, l) => n + l.records, 0)),
      confirm: copies.remove,
      act: () => {
        write(draft)
      },
    })
  }

  const erase = () => {
    if (window === undefined) return
    const results = resultsOnWindow(gb, window.id)
    commit((d, at) => {
      actions.removeBenchmarkWindow(d, window.id, at)
    })
    undoToast(benchmarks.sitting.deleted(window.label, results))
    onClose()
  }

  const remove = () => {
    if (window === undefined) return
    const results = resultsOnWindow(gb, window.id)
    if (results === 0) {
      erase()
      return
    }
    setPending({
      title: copies.deleteTitle(window.label),
      body: copies.deleteBodyResults(gb.sections[benchmark.sectionId]?.name ?? '', results),
      confirm: common.delete,
      act: erase,
    })
  }

  return (
    <aside
      className="bg-card flex w-96 flex-none flex-col border-l"
      aria-label={window === undefined ? benchmarks.newSitting : benchmarks.editSitting}
    >
      <div className="flex h-12 flex-none items-center justify-between border-b pr-2 pl-4">
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-semibold">
            {window === undefined ? benchmarks.newSitting : benchmarks.editSitting}
          </span>
          <span className="text-muted-foreground truncate text-xs">{test.name}</span>
        </div>
        <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label={common.close}>
          <X />
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto p-4">
        {/* Which test this sitting belongs to, first, because everything under it is
            about that test: the suggested name follows its last sitting and the ranges
            start from its own. Changing it on a new sitting remounts the panel, so those
            follow; on an existing one it is held here until the save. */}
        {choices !== undefined && choices.length > 1 && (
          <Field label={common.benchmark} htmlFor="win-benchmark">
            <Select
              value={test.id}
              onValueChange={(v) => {
                const next = choices.find((b) => b.id === v)
                if (next === undefined) return
                if (window === undefined) onChangeBenchmark?.(next)
                else {
                  // Ranges held here were named for the test showing. Under one that
                  // reads the other way they keep their scores and swap ends, which is
                  // what the save would otherwise have to do behind the teacher's back.
                  if ((next.lowerIsBetter === true) !== (test.lowerIsBetter === true))
                    setBands(invertBands(bands))
                  setTestId(next.id)
                }
              }}
            >
              <SelectTrigger id="win-benchmark" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {choices.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
        {/* What the move changes, said where the choice was made and before the save. One
            line per thing that is true of it, and nothing for a move between two tests
            scored alike. */}
        {changes !== undefined && !moveChangesNothing(changes) && (
          <div role="note" className="text-muted-foreground -mt-2 flex flex-col gap-1 text-xs">
            {changes.units !== undefined && (
              <span>
                {benchmarks.sitting.move.units(
                  benchmark.name,
                  changes.units.from,
                  test.name,
                  changes.units.to,
                )}
              </span>
            )}
            {changes.changingRange > 0 && (
              <span>{benchmarks.sitting.move.changingRange(changes.changingRange)}</span>
            )}
            {changes.aboveMax > 0 && changes.max !== undefined && (
              <span>
                {benchmarks.sitting.move.aboveMax(
                  changes.aboveMax,
                  scoreText(changes.max, test.scoreFormat),
                )}
              </span>
            )}
            {changes.stayingBehind.length > 0 && (
              <span>
                {benchmarks.sitting.move.stayingBehind(
                  changes.stayingBehind.map((c) => c.name),
                  test.name,
                  benchmark.name,
                )}
              </span>
            )}
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label={benchmarks.sitting.called} htmlFor="win-label">
            <Input
              id="win-label"
              value={label}
              placeholder={benchmarks.sitting.namePlaceholder}
              autoFocus
              onChange={(e) => {
                setLabel(e.target.value)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') save()
              }}
            />
          </Field>
          <Field label={benchmarks.sitting.dateGiven} htmlFor="win-date">
            <DateField id="win-date" value={givenDate} onChange={setGivenDate} />
          </Field>
        </div>
        <span className="text-muted-foreground -mt-2 text-xs">
          {benchmarks.sitting.noGradingPeriod}
        </span>

        {/* Which classes sat it. Under the name like the other two panels, though the
            name here shares its row with the date. */}
        <ClassPicker options={classOptions} chosen={classIds} onChange={setClassIds} />

        <Field label={benchmarks.ranges}>
          <label className="flex items-start gap-2 text-sm">
            <Checkbox
              className="mt-0.5"
              checked={ownBands}
              onCheckedChange={(on) => {
                setOwnBands(on === true)
              }}
            />
            <span>{benchmarks.sitting.ownRanges}</span>
          </label>

          {ownBands ? (
            <div className="mt-2">
              <BandEditor
                bands={bands}
                max={test.max}
                lowerIsBetter={test.lowerIsBetter}
                format={test.scoreFormat}
                onChange={setBands}
              />
              {/* Why Save is off. Reached most easily by a move: a session's own ranges
                  go with it, to a test whose maximum may sit under the top one. */}
              {bandsAscend && !topUnderMax && (
                <span className="text-destructive mt-1 block text-xs">
                  {benchmarks.panel.topAboveMax}
                </span>
              )}
            </div>
          ) : (
            <div className="mt-2 flex flex-col gap-1">
              {bandsBestFirst(test.bands, test.lowerIsBetter).map(({ band, index, color }) => (
                <span key={index} className="flex items-center gap-2 text-xs">
                  <span
                    className="inline-block size-3 flex-none rounded-sm border"
                    style={{ background: color }}
                  />
                  <span className="min-w-0 flex-1 truncate">{band.label}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {bandRange(test.bands, test.max, band, test.scoreFormat)}
                  </span>
                </span>
              ))}
              <span className="text-muted-foreground mt-1 text-xs">
                {benchmarks.sitting.fromTest(test.name, test.unit)}
              </span>
            </div>
          )}
        </Field>

        {/* A second session from this one as it was saved, under the same benchmark.
            The panel stays on the one it opened on. */}
        {window !== undefined && (
          <DuplicateField
            label={benchmarks.sitting.duplicate}
            empty={benchmarks.sitting.duplicateEmpty}
            full={benchmarks.sitting.duplicateWithScores}
            onDuplicate={(withScores) => {
              let made: string | undefined
              commit((d, at) => {
                const id = actions.duplicateBenchmarkWindow(d, window.id, { withScores }, at)
                made = id === undefined ? undefined : d.benchmarkWindows[id]?.label
              })
              if (made !== undefined) toast(benchmarks.sitting.added(made))
            }}
          />
        )}
      </div>
      <ConfirmErase
        pending={pending}
        onCancel={() => {
          setPending(undefined)
        }}
      />
      <div className="flex flex-none items-center gap-2 border-t p-3">
        <Button onClick={save} disabled={!valid}>
          {window === undefined ? benchmarks.addSitting : common.save}
        </Button>
        <Button variant="outline" onClick={onClose}>
          {common.cancel}
        </Button>
        {window !== undefined && (
          <>
            <div className="flex-1" />
            <Button variant="ghost" className="text-destructive" onClick={remove}>
              {common.delete}
            </Button>
          </>
        )}
      </div>
    </aside>
  )
}

// The next name in the usual three, so the common case is already filled in. Anything the
// teacher has named themselves is left alone rather than guessed at.
function suggestLabel(previous: string | undefined): string {
  const order = ['Autumn', 'Winter', 'Spring']
  if (previous === undefined) return order[0] ?? ''
  const at = order.findIndex((x) => x.toLowerCase() === previous.trim().toLowerCase())
  if (at === -1 || at === order.length - 1) return ''
  return order[at + 1] ?? ''
}
