import { Palette } from 'lucide-react'

import { benchmarks } from '@/copy'
import { bandRange } from '@/domain/compute'
import type { Benchmark } from '@/domain/schema'

import { Button } from '../components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover'
import { anchor } from '../tour/anchors'
import { bandsBestFirst } from './band-color'

// What the colors in the grid mean, behind one button.
//
// A key rather than a control, and four bands with their ranges spelled out is more than a
// toolbar row can hold beside the filters and the actions. The cell hover already names
// the band, so this is for reading the whole scale at once.
export function BandKey({ benchmark }: { benchmark: Benchmark }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" {...anchor('benchmark-band-key')}>
          <Palette />
          {benchmarks.key}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72">
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">{benchmark.name}</span>
          {benchmark.unit !== undefined && (
            <span className="text-muted-foreground text-xs">
              {benchmarks.keyScale(benchmark.unit)}
            </span>
          )}
          <div className="mt-1 flex flex-col gap-1">
            {bandsBestFirst(benchmark.bands, benchmark.lowerIsBetter).map(
              ({ band, index, color }) => (
                <span key={index} className="flex items-center gap-2 text-xs">
                  <span
                    className="inline-block size-3 flex-none rounded-sm border"
                    style={{ background: `color-mix(in srgb, ${color} 30%, transparent)` }}
                  />
                  <span className="min-w-0 flex-1 truncate">{band.label}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {bandRange(benchmark.bands, benchmark.max, band, benchmark.scoreFormat)}
                  </span>
                </span>
              ),
            )}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
