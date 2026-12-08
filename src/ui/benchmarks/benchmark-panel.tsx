import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { X } from 'lucide-react'

import { benchmarks, common, copies } from '@/copy'
import { type ScoreFormat, invertBands, parseScore, scoreText } from '@/domain/compute'
import {
  benchmarkPartsFor,
  classesOfBenchmark,
  resultsLostByBenchmark,
  resultsOnBenchmark,
  unavailableSaid,
} from '@/domain/copies'
import type { SectionId, StandardId, SubjectId } from '@/domain/ids'
import type { Benchmark, BenchmarkBand, Section } from '@/domain/schema'
import { depthOf } from '@/domain/standards-tree'
import { standardShort } from '@/domain/standard-text'
import type { NewBenchmark } from '@/store/actions'
import { actions, selectSections, selectStandards, selectSubjectsForSection } from '@/store'

import { useCommit, useGradebook } from '../app-context'
import { type ClassOption, ClassPicker } from '../components/class-picker'
import { type Erasure, ConfirmErase } from '../components/confirm-erase'
import { DuplicateField } from '../components/duplicate-field'
import { Field } from '../components/field'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { RadioGroup, RadioGroupItem } from '../components/ui/radio-group'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select'
import { StandardPicker } from '../grid/standard-picker'
import { useHoldWhileBusy } from '../hooks/use-hold-while-busy'
import { useUndoToast } from '../hooks/use-undo-toast'
import { startingBands } from './band-color'
import { BandEditor } from './band-editor'

type Props = {
  section: Section
  // Editing an existing test, or setting one up when undefined.
  benchmark: Benchmark | undefined
  onClose: () => void
}

// The test itself: what it is, what it is measured in, and the ranges it usually goes
// by. Set up once. The sittings are added beside the grid rather than here, because adding
// one is something a teacher does three times a year and setting up the test is something
// they do once.
//
// Everything a benchmark needs is on this one panel. There is no separate scales page to go
// and find, which is the whole reason the ranges sit here.
export function BenchmarkPanel({ section, benchmark, onClose }: Props) {
  const gb = useGradebook()
  const commit = useCommit()
  // For as long as this is on screen. It is mounted only while open, and everything in
  // it was taken from the gradebook as it was when it opened. On the panel rather than on
  // whichever screen opened it, so a second door cannot open it unheld.
  useHoldWhileBusy(true)
  const undoToast = useUndoToast()
  const subjects = selectSubjectsForSection(gb, section.id)

  const [name, setName] = useState(benchmark?.name ?? '')
  const [unit, setUnit] = useState(benchmark?.unit ?? '')
  const [format, setFormat] = useState<ScoreFormat>(benchmark?.scoreFormat)
  const [maxText, setMaxText] = useState(
    benchmark?.max === undefined ? '' : scoreText(benchmark.max, benchmark.scoreFormat),
  )
  // Whether which way is good has been said, by this teacher now or by the test as it
  // was saved. Until it has, choosing a time says it for them: nearly every time a class
  // is measured in is one where less is better.
  const [directionSaid, setDirectionSaid] = useState(benchmark !== undefined)
  const [subjectId, setSubjectId] = useState<SubjectId | undefined>(
    benchmark?.subjectId ?? subjects[0]?.id,
  )
  const [standardIds, setStandardIds] = useState<StandardId[]>(benchmark?.standardIds ?? [])
  const [bands, setBands] = useState<BenchmarkBand[]>(benchmark?.bands ?? startingBands())
  const [lowerIsBetter, setLowerIsBetter] = useState(benchmark?.lowerIsBetter === true)
  const [classIds, setClassIds] = useState<SectionId[]>(
    benchmark === undefined ? [section.id] : classesOfBenchmark(gb, benchmark),
  )
  const [pending, setPending] = useState<Erasure | undefined>(undefined)

  const standards = useMemo(
    () => selectStandards(gb, section.id).filter((s) => s.subjectId === subjectId),
    [gb.standards, section.id, subjectId],
  )

  // Blank is a test with no maximum. Anything else has to read as a score above zero, in
  // whichever way this test writes one.
  const maxTyped = maxText.trim() === '' ? undefined : parseScore(maxText, format)
  const max = maxTyped?.isOk() === true ? maxTyped.value : undefined
  const maxValid = maxTyped === undefined || (max !== undefined && max > 0)

  const turn = (lower: boolean) => {
    if (lower === lowerIsBetter) return
    setLowerIsBetter(lower)
    setBands(invertBands(bands))
  }

  const scoreAs = (next: ScoreFormat) => {
    if (next === format) return
    // The maximum is the same number of whatever is counted, written the new way, so a
    // box reading 900 does not go on to be read as fifteen hours.
    if (max !== undefined) setMaxText(scoreText(max, next))
    setFormat(next)
    if (next === 'time' && !directionSaid) turn(true)
  }
  const bandsAscend = bands.every(
    (band, i) => i === 0 || band.minScore > (bands[i - 1]?.minScore ?? 0),
  )
  const topBand = bands[bands.length - 1]
  const topUnderMax = max === undefined || topBand === undefined || topBand.minScore <= max

  const valid =
    name.trim() !== '' &&
    subjectId !== undefined &&
    bands.length > 0 &&
    bandsAscend &&
    maxValid &&
    topUnderMax

  // Every class, and why the ones that cannot hold this test cannot. Only the subject can
  // turn a class away: a test brings its own ranges and enters no grade, so there is no
  // category and no scale to line up.
  const classOptions: ClassOption[] = useMemo(() => {
    const wanted = {
      subject: subjectId === undefined ? '' : (gb.subjects[subjectId]?.name ?? ''),
      standardIds,
    }
    return selectSections(gb).map((s) => {
      if (s.id === section.id) return { section: s }
      const parts = benchmarkPartsFor(gb, s.id, wanted)
      return parts.ok ? { section: s } : { section: s, unavailable: unavailableSaid(parts.because) }
    })
  }, [gb, section.id, subjectId, standardIds])

  const draftNow = (): NewBenchmark | undefined => {
    if (!valid) return undefined
    const trimmedUnit = unit.trim()
    return {
      sectionId: section.id,
      subjectId,
      name: name.trim(),
      bands,
      standardIds,
      // A time has no units to name: minutes and seconds are in how it is written.
      ...(trimmedUnit === '' || format === 'time' ? {} : { unit: trimmedUnit }),
      ...(max === undefined ? {} : { max }),
      ...(format === undefined ? {} : { scoreFormat: format }),
      ...(lowerIsBetter ? { lowerIsBetter: true } : {}),
    }
  }

  const write = (draft: NewBenchmark) => {
    commit((d, at) => {
      if (benchmark === undefined) actions.addBenchmarkToClasses(d, draft, classIds, at)
      else actions.setBenchmarkClasses(d, benchmark.id, draft, classIds, at)
    })
    if (benchmark === undefined)
      toast(
        classIds.length > 1
          ? copies.added(draft.name, classIds.length)
          : benchmarks.panel.setUp(draft.name),
      )
    else if (classIds.length > 1) toast(copies.saved(classIds.length))
    onClose()
  }

  const save = () => {
    const draft = draftNow()
    if (draft === undefined) return
    const erasing =
      benchmark === undefined
        ? []
        : resultsLostByBenchmark(gb, benchmark, classIds).filter((l) => l.records > 0)
    if (erasing.length === 0) {
      write(draft)
      return
    }
    setPending({
      title: copies.removeTitle(
        name.trim(),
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
    if (benchmark === undefined) return
    const windows = Object.values(gb.benchmarkWindows).filter((w) => w.benchmarkId === benchmark.id)
    const results = resultsOnBenchmark(gb, benchmark.id)
    commit((d, at) => {
      actions.removeBenchmark(d, benchmark.id, at)
    })
    undoToast(benchmarks.panel.deleted(benchmark.name, windows.length, results))
    onClose()
  }

  const remove = () => {
    if (benchmark === undefined) return
    const results = resultsOnBenchmark(gb, benchmark.id)
    if (results === 0) {
      erase()
      return
    }
    setPending({
      title: copies.deleteTitle(benchmark.name),
      body: copies.deleteBodyResults(section.name, results),
      confirm: common.delete,
      act: erase,
    })
  }

  return (
    <aside
      className="bg-card flex w-96 flex-none flex-col border-l"
      aria-label={benchmark === undefined ? benchmarks.newBenchmark : benchmarks.editBenchmark}
    >
      <div className="flex h-12 flex-none items-center justify-between border-b pr-2 pl-4">
        <span className="text-sm font-semibold">
          {benchmark === undefined ? benchmarks.newBenchmark : benchmarks.editBenchmark}
        </span>
        <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label={common.close}>
          <X />
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto p-4">
        <Field label={common.name} htmlFor="bmk-name">
          <Input
            id="bmk-name"
            value={name}
            placeholder={benchmarks.panel.namePlaceholder}
            autoFocus
            onChange={(e) => {
              setName(e.target.value)
            }}
          />
          <span className="text-muted-foreground text-xs">{benchmarks.panel.nameHint}</span>
        </Field>

        <ClassPicker options={classOptions} chosen={classIds} onChange={setClassIds} />

        {subjects.length > 1 && (
          <Field label={common.subject}>
            <Select
              value={subjectId ?? ''}
              onValueChange={(v) => {
                setSubjectId(v as SubjectId)
                setStandardIds([])
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder={common.choose} />
              </SelectTrigger>
              <SelectContent>
                {subjects.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.symbol !== undefined ? `${s.symbol} ` : ''}
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}

        {/* What a score is, before the boxes that hold one: the maximum and every range
            below are typed the way this says. */}
        <Field label={benchmarks.panel.scoredAs}>
          <RadioGroup
            value={format ?? 'number'}
            aria-label={benchmarks.panel.scoredAs}
            onValueChange={(v) => {
              scoreAs(v === 'time' ? 'time' : undefined)
            }}
            className="flex gap-4"
          >
            <label className="flex items-center gap-2 text-sm">
              <RadioGroupItem value="number" />
              {benchmarks.panel.scoredAsNumber}
            </label>
            <label className="flex items-center gap-2 text-sm">
              <RadioGroupItem value="time" />
              {benchmarks.panel.scoredAsTime}
            </label>
          </RadioGroup>
          {format === 'time' && (
            <span className="text-muted-foreground text-xs">{benchmarks.panel.timeHint}</span>
          )}
        </Field>

        <div className="grid grid-cols-2 gap-3">
          {format !== 'time' && (
            <Field label={benchmarks.panel.units} htmlFor="bmk-unit">
              <Input
                id="bmk-unit"
                value={unit}
                onChange={(e) => {
                  setUnit(e.target.value)
                }}
              />
            </Field>
          )}
          <Field label={benchmarks.panel.max} htmlFor="bmk-max">
            <Input
              id="bmk-max"
              value={maxText}
              inputMode={format === 'time' ? 'text' : 'decimal'}
              onChange={(e) => {
                setMaxText(e.target.value)
              }}
            />
          </Field>
        </div>
        {!maxValid && (
          <span className="text-destructive text-xs">
            {format === 'time' ? benchmarks.panel.maxInvalidTime : benchmarks.panel.maxInvalid}
          </span>
        )}
        {maxValid && !topUnderMax && (
          <span className="text-destructive text-xs">{benchmarks.panel.topAboveMax}</span>
        )}

        {/* Which way is good, above the ranges it turns round. The ranges keep their
            scores and swap ends here and now, so what is saved is what was looked at. */}
        <Field label={benchmarks.panel.direction}>
          <RadioGroup
            value={lowerIsBetter ? 'lower' : 'higher'}
            aria-label={benchmarks.panel.direction}
            onValueChange={(v) => {
              setDirectionSaid(true)
              turn(v === 'lower')
            }}
            className="flex gap-4"
          >
            <label className="flex items-center gap-2 text-sm">
              <RadioGroupItem value="higher" />
              {benchmarks.panel.higherIsBetter}
            </label>
            <label className="flex items-center gap-2 text-sm">
              <RadioGroupItem value="lower" />
              {benchmarks.panel.lowerIsBetter}
            </label>
          </RadioGroup>
        </Field>

        <Field label={benchmarks.ranges}>
          <BandEditor
            bands={bands}
            max={max}
            lowerIsBetter={lowerIsBetter}
            format={format}
            onChange={setBands}
          />
        </Field>

        <Field label={common.standards}>
          <div className="flex flex-wrap items-center gap-1.5">
            {standardIds.map((id) => {
              const s = gb.standards[id]
              if (s === undefined) return null
              return (
                <span
                  key={id}
                  className="bg-background flex h-6 items-center gap-1 rounded-lg border pr-1 pl-2 text-xs"
                >
                  {standardShort(s)}
                  <button
                    type="button"
                    aria-label={common.removeThing(standardShort(s))}
                    className="text-muted-foreground hover:bg-muted hover:text-foreground rounded-lg p-0.5"
                    onClick={() => {
                      setStandardIds(standardIds.filter((x) => x !== id))
                    }}
                  >
                    <X className="size-3" />
                  </button>
                </span>
              )
            })}
            <StandardPicker
              options={standards
                .filter((s) => !standardIds.includes(s.id))
                .map((s) => ({
                  id: s.id,
                  code: s.code,
                  label: s.label,
                  indent: depthOf(gb.standards, s.id),
                }))}
              onPick={(id) => {
                setStandardIds([...standardIds, id])
              }}
              disabled={subjectId === undefined}
            />
          </div>
        </Field>

        {/* A second benchmark from this one as it was saved, in this class. The panel
            stays on the one it opened on. */}
        {benchmark !== undefined && (
          <DuplicateField
            label={benchmarks.panel.duplicate}
            empty={benchmarks.panel.duplicateEmpty}
            full={benchmarks.panel.duplicateWithSessions}
            onDuplicate={(withSessions) => {
              let made: string | undefined
              commit((d, at) => {
                const id = actions.duplicateBenchmark(d, benchmark.id, { withSessions }, at)
                made = id === undefined ? undefined : d.benchmarks[id]?.name
              })
              if (made !== undefined) toast(benchmarks.panel.setUp(made))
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
          {benchmark === undefined ? benchmarks.addBenchmark : common.save}
        </Button>
        <Button variant="outline" onClick={onClose}>
          {common.cancel}
        </Button>
        {benchmark !== undefined && (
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
