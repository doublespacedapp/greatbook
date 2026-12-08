import { setup } from '@/copy'
import type { LatePenalty } from '@/domain/schema'

import { trimNumber } from '../lib/score-format'
import { Input } from './ui/input'
import { Label } from './ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select'

// What a late paper loses: nothing, some points, or some percent.
//
// Here rather than in the Grading panel, because the first-run wizard asks the same
// question before that panel exists and has to ask it the same way -- the reason TabSwitch
// lives here too. The panel writes the answer straight to the policy and the wizard holds
// it until the class is made, so this takes the value and hands back the next one and knows
// about neither.
//
// The unit is a box rather than the amount carrying a "%" the teacher types, because
// "minus 10" is a different deduction in a class marked out of 20 than in one marked out of
// 100 and there is no way to tell which was meant from the digits alone.

// The example is worked against a real total, since a percentage of nothing says nothing.
// 18 out of 20 is a good mark on a small assignment, which is the case a teacher is
// weighing when they set this: they want to know what it does to work that was fine.
const EXAMPLE_EARNED = 18
const EXAMPLE_TOTAL = 20

export function LatePenaltyField({
  penalty,
  onChange,
}: {
  penalty: LatePenalty
  onChange: (next: LatePenalty) => void
}) {
  const amount = penalty.kind === 'none' ? 0 : penalty.amount
  return (
    <div className="flex flex-col gap-1.5">
      <Label>{setup.grading.latePenalty}</Label>
      <div className="flex gap-2">
        <Select
          value={penalty.kind}
          onValueChange={(v) => {
            if (v === 'none') {
              onChange({ kind: 'none' })
              return
            }
            // Carrying the amount across the two units rather than starting from nothing,
            // so a teacher who set 10 and then realised they meant percent does not retype
            // it. Zero is not a penalty, so switching away from Nothing has to land on
            // something; ten is the deduction a policy most often names.
            const next = amount > 0 ? amount : 10
            onChange(v === 'points' ? { kind: 'points', amount: next } : lateAsPercent(next))
          }}
        >
          {/* Named on the trigger rather than by the Label above, which Radix does not
              associate with it: without this the box is a combobox with no name at all. */}
          <SelectTrigger className="w-full" aria-label={setup.grading.latePenalty}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">{setup.grading.latePenaltyNone}</SelectItem>
            <SelectItem value="points">{setup.grading.latePenaltyPoints}</SelectItem>
            <SelectItem value="percent">{setup.grading.latePenaltyPercent}</SelectItem>
          </SelectContent>
        </Select>
        {penalty.kind !== 'none' && (
          <Input
            // Keyed on the value so a clamped percent comes back as the number that was
            // actually kept rather than the one that was typed.
            key={`${penalty.kind}-${String(penalty.amount)}`}
            defaultValue={trimNumber(penalty.amount)}
            aria-label={setup.grading.latePenaltyAmount}
            inputMode="decimal"
            className="w-24"
            onBlur={(e) => {
              const n = Number(e.target.value)
              // A zero is not a penalty and a letter is not a number. Both are put back to
              // the amount still in force rather than left in the box looking accepted --
              // the key cannot do it, because nothing about the penalty changed.
              if (!Number.isFinite(n) || n <= 0) {
                e.target.value = trimNumber(penalty.amount)
                return
              }
              if (penalty.kind === 'points') onChange({ kind: 'points', amount: n })
              else onChange(lateAsPercent(n))
            }}
          />
        )}
      </div>
      {penalty.kind !== 'none' && (
        <p className="text-muted-foreground text-sm">
          {setup.grading.latePenaltyExample(
            trimNumber(EXAMPLE_EARNED),
            trimNumber(exampleAdjusted(penalty)),
            trimNumber(EXAMPLE_TOTAL),
          )}{' '}
          {setup.grading.latePenaltySkips}
        </p>
      )}
    </div>
  )
}

// A percent above a hundred is not a deduction, it is a mistake, so it is clamped rather
// than refused: the schema would reject it and the teacher would be left with a box that
// silently kept its old number.
function lateAsPercent(amount: number): LatePenalty {
  return { kind: 'percent', amount: Math.min(100, amount) }
}

function exampleAdjusted(penalty: LatePenalty): number {
  if (penalty.kind === 'none') return EXAMPLE_EARNED
  const off = penalty.kind === 'points' ? penalty.amount : (EXAMPLE_TOTAL * penalty.amount) / 100
  return Math.max(0, EXAMPLE_EARNED - off)
}
