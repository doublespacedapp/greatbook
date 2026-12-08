import { useState } from 'react'

import { trends } from '@/copy'
import { MAX_GAP_MINUTES } from '@/domain/compute'

import { usePrefs } from '../app-context'
import { Field } from '../components/field'
import { Input } from '../components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs'

// The rail's Count control: Isolated or Episodes, and in Episodes the gap that joins two
// records into one.
//
// One control for both the charts and the table, because the setting is shared: see
// BehaviorCountingPref. `summary` is the line under the gap, which only the caller can
// count.
export function BehaviorCountingControl({ summary }: { summary?: string | undefined }) {
  const counting = usePrefs((p) => p.behaviorCounting)
  const setCounting = usePrefs((p) => p.setBehaviorCounting)
  // What is in the box, which can be half-typed or empty on the way to a number. Only a
  // whole number in range is kept; anything else stays in the box and changes nothing.
  // Keyed by the stored gap, so a gap set from elsewhere replaces a draft.
  const [draft, setDraft] = useState<{ for: number; text: string }>({
    for: counting.gapMinutes,
    text: String(counting.gapMinutes),
  })
  const text = draft.for === counting.gapMinutes ? draft.text : String(counting.gapMinutes)

  return (
    <div className="flex flex-col gap-2 border-t pt-4">
      <Field label={trends.behaviors.counting.label}>
        <Tabs
          value={counting.mode}
          onValueChange={(v) => {
            setCounting({ mode: v === 'episodes' ? 'episodes' : 'isolated' })
          }}
        >
          <TabsList className="w-full" aria-label={trends.behaviors.counting.label}>
            <TabsTrigger value="isolated">{trends.behaviors.counting.isolated}</TabsTrigger>
            <TabsTrigger value="episodes">{trends.behaviors.counting.episodes}</TabsTrigger>
          </TabsList>
        </Tabs>
      </Field>
      {counting.mode === 'episodes' && (
        <>
          <label className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <span className="w-full">{trends.behaviors.counting.joinWithin}</span>
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_GAP_MINUTES}
              step={5}
              className="w-20"
              value={text}
              onChange={(e) => {
                const next = e.target.value
                const n = Number(next)
                const valid = next !== '' && Number.isInteger(n) && n >= 1 && n <= MAX_GAP_MINUTES
                setDraft({ for: valid ? n : counting.gapMinutes, text: next })
                if (valid) setCounting({ gapMinutes: n })
              }}
            />
            <span>{trends.behaviors.counting.minutesAfter}</span>
          </label>
          {summary !== undefined && <p className="text-muted-foreground text-xs">{summary}</p>}
        </>
      )}
    </div>
  )
}
