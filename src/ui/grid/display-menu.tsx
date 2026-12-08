import { Palette } from 'lucide-react'

import { common, grid } from '@/copy'
import { levelRange, levelText } from '@/domain/compute'
import type { Scale } from '@/domain/schema'
import type { HeaderColor } from '@/store'

import { levelFill } from '../lib/score-format'
import { anchor } from '../tour/anchors'
import { Button } from '../components/ui/button'
import { Checkbox } from '../components/ui/checkbox'
import { Label } from '../components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover'
import { RadioGroup, RadioGroupItem } from '../components/ui/radio-group'

type Props = {
  headerColor: HeaderColor
  onHeaderColor: (mode: HeaderColor) => void
  shade: boolean
  onShade: (on: boolean) => void
  hints: boolean
  onHints: (on: boolean) => void
  // Every scale a cell can be shaded against: the class's own, plus any an assignment is
  // scored on directly.
  scales: Scale[]
}

// How the grid looks, behind one button.
//
// These used to sit on the toolbar itself, and the color key with them. The key was the
// problem: it is not a control, and a class with more than one level scale printed a row
// of swatches wide enough to push the filters onto a second line. Put here it is a click
// away from where a teacher turns the shading on, which is the moment they need it.
export function DisplayMenu({
  headerColor,
  onHeaderColor,
  shade,
  onShade,
  hints,
  onHints,
  scales,
}: Props) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" {...anchor('grid-display')}>
          <Palette />
          {grid.display.button}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label>{grid.display.headerColor}</Label>
            <RadioGroup
              value={headerColor}
              onValueChange={(v) => {
                onHeaderColor(v as HeaderColor)
              }}
              className="gap-1.5"
            >
              {(
                [
                  ['none', common.none],
                  ['subject', common.subject],
                  ['standard', common.standard],
                ] as const
              ).map(([value, label]) => (
                <label key={value} className="flex items-center gap-2 text-sm">
                  <RadioGroupItem value={value} />
                  {label}
                </label>
              ))}
            </RadioGroup>
          </div>

          <div className="flex flex-col gap-2 border-t pt-3">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={shade}
                onCheckedChange={(v) => {
                  onShade(v === true)
                }}
              />
              {grid.display.shade}
            </label>

            {shade &&
              (scales.length === 0 ? (
                <span className="text-muted-foreground text-xs">{grid.display.noScale}</span>
              ) : (
                scales.map((scale) => (
                  <div key={scale.id} className="mt-1 flex flex-col gap-1">
                    {/* Named only when a class shades against more than one scale, so the
                        ordinary class does not read a scale name it never had to choose. */}
                    {scales.length > 1 && <span className="text-xs font-medium">{scale.name}</span>}
                    {[...scale.levels].reverse().map((level, i) => (
                      <span key={i} className="flex items-center gap-2 text-xs">
                        <span
                          className="inline-block size-3 flex-none rounded-sm border"
                          style={{ background: levelFill(level) }}
                        />
                        <span className="min-w-0 flex-1 truncate">{levelText(scale, level)}</span>
                        <span className="text-muted-foreground tabular-nums">
                          {levelRange(scale, level)}
                        </span>
                      </span>
                    ))}
                  </div>
                ))
              ))}
          </div>

          <div className="flex flex-col gap-2 border-t pt-3">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={hints}
                onCheckedChange={(v) => {
                  onHints(v === true)
                }}
              />
              {grid.display.hints}
            </label>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
