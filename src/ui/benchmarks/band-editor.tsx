import { Plus, X } from 'lucide-react'

import { benchmarks, common } from '@/copy'
import { type ScoreFormat, bandRange } from '@/domain/compute'
import type { BenchmarkBand } from '@/domain/schema'

import { ColorPicker } from '../components/color-picker'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { bandsBestFirst, defaultBandColors } from './band-color'
import { ScoreInput } from './score-input'

type Props = {
  bands: BenchmarkBand[]
  max: number | undefined
  // Which end of the scores is the good one, from the test these ranges belong to.
  lowerIsBetter: boolean | undefined
  // How that test writes a score, which is how each range's lowest score is typed here.
  format: ScoreFormat
  onChange: (bands: BenchmarkBand[]) => void
}

// The ranges, edited in place. Used twice: for the bands a test usually goes by, and
// for a window that replaces them. One component, so the two can never drift into looking
// or behaving differently.
//
// Shown best first, the way a screener's own report reads, while the list stays stored
// lowest score first because a range only means anything in ascending order.
export function BandEditor({ bands, max, lowerIsBetter, format, onChange }: Props) {
  const setBand = (index: number, patch: Partial<BenchmarkBand>) => {
    onChange(bands.map((b, i) => (i === index ? { ...b, ...patch } : b)))
  }

  // A new range always goes on past the highest scores, which is the only end a list of
  // lowest scores can grow at. That is the best range, or where less is better the worst,
  // and it takes the color of whichever it is.
  const addAbove = () => {
    const top = bands[bands.length - 1]
    const colors = defaultBandColors(bands.length + 1)
    onChange([
      ...bands,
      {
        label: benchmarks.editor.newRange,
        // A step a teacher would correct rather than one they would keep: ten of whatever
        // is counted, or a minute on a clock.
        minScore: (top?.minScore ?? 0) + (format === 'time' ? 60 : 10),
        color: (lowerIsBetter === true ? colors[0] : colors[bands.length]) ?? '#2a78d6',
      },
    ])
  }

  const remove = (index: number) => {
    if (bands.length <= 1) return
    onChange(bands.filter((_, i) => i !== index))
  }

  const outOfOrder = bands.some(
    (band, i) => i > 0 && band.minScore <= (bands[i - 1]?.minScore ?? 0),
  )

  return (
    <div className="flex flex-col gap-2">
      {bandsBestFirst(bands, lowerIsBetter).map(({ band, index }) => (
        // Two lines rather than one. Six controls on a single row left the name -- the only
        // one whose width is the teacher's own words rather than a number -- to fight five
        // fixed-width neighbours for what was left, and at panel width it lost.
        <div key={index} className="flex flex-col gap-1.5 border-b pb-2 last:border-b-0 last:pb-0">
          {/* What the range is called, with the whole width to say it in. */}
          <div className="flex items-center gap-2">
            <ColorPicker
              value={band.color ?? '#6b6b6b'}
              label={benchmarks.editor.color(band.label)}
              onChange={(color) => {
                setBand(index, { color })
              }}
            />
            <Input
              value={band.label}
              aria-label={benchmarks.editor.name(band.label)}
              className="min-w-0 flex-1"
              onChange={(e) => {
                const label = e.target.value
                if (label.trim() !== '') setBand(index, { label })
              }}
            />
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={common.removeThing(band.label)}
              disabled={bands.length <= 1}
              onClick={() => {
                remove(index)
              }}
            >
              <X />
            </Button>
          </div>
          {/* Where it starts and what it covers, indented past the swatch to sit under the
              name it belongs to. */}
          <div className="flex items-center gap-2 pl-8">
            <span className="text-muted-foreground flex-none text-xs">
              {benchmarks.editor.from}
            </span>
            <ScoreInput
              value={band.minScore}
              format={format}
              aria-label={benchmarks.editor.lowestScore(band.label)}
              className="w-20 tabular-nums"
              onChange={(minScore) => {
                setBand(index, { minScore })
              }}
            />
            <span className="text-muted-foreground flex-none text-xs tabular-nums">
              {bandRange(bands, max, band, format)}
            </span>
          </div>
        </div>
      ))}
      {outOfOrder && (
        <span className="text-destructive text-xs">
          {lowerIsBetter === true
            ? benchmarks.editor.outOfOrderDownward
            : benchmarks.editor.outOfOrder}
        </span>
      )}
      <Button variant="outline" size="sm" className="self-start" onClick={addAbove}>
        <Plus />
        {lowerIsBetter === true ? benchmarks.editor.addBelow : benchmarks.editor.addAbove}
      </Button>
    </div>
  )
}
