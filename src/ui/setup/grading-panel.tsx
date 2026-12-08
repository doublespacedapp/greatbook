import { useState } from 'react'
import { Plus } from 'lucide-react'

import { setup } from '@/copy'
import { formatPercent, levelRange, matchLevel } from '@/domain/compute'
import type { GradingPolicy, Scale, ScaleLevel } from '@/domain/schema'
import { actions, masteryScaleFor } from '@/store'

import { useCommit, useGradebook } from '../app-context'
import { RemoveAction } from '../components/row-action'
import { ColorPicker } from '../components/color-picker'
import { HoverHint } from '../components/hover-hint'
import { useHoldWhileBusy } from '../hooks/use-hold-while-busy'
import { LatePenaltyField } from '../components/late-penalty-field'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Label } from '../components/ui/label'
import { RadioGroup, RadioGroupItem } from '../components/ui/radio-group'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select'
import { Switch } from '../components/ui/switch'
import { useCurrentSection } from '../hooks/use-current-section'
import { Block, PageHeader } from '../components/frames'
import { AddRow } from '../components/add-row'
import { ACTION_ALIGN } from '../components/list-columns'

const EXAMPLE = 0.8945

export function GradingPanel() {
  const gb = useGradebook()
  const section = useCurrentSection()
  const commit = useCommit()
  if (section === undefined) return null
  const policy = section.gradingPolicy
  const letter = policy.letterScaleId === undefined ? undefined : gb.scales[policy.letterScaleId]
  const mastery = masteryScaleFor(gb, section)

  const setPolicy = (patch: Partial<GradingPolicy>) => {
    commit((d, at) => {
      actions.updateGradingPolicy(d, section.id, patch, at)
    })
  }

  const exampleLetter =
    letter === undefined ? undefined : matchLevel(letter, EXAMPLE, policy.rounding)?.label

  return (
    <div>
      <PageHeader title={setup.grading.title(section.name)} />

      <Block
        title={setup.grading.standardsMode}
        htmlFor="standards-mode"
        description={setup.grading.standardsModeBody}
        action={
          <Switch
            id="standards-mode"
            checked={policy.standardsMode}
            onCheckedChange={(on) => {
              setPolicy({ standardsMode: on })
            }}
          />
        }
      />

      {!policy.standardsMode && (
        <Section title={setup.grading.courseGrade}>
          <RadioGroup
            value={policy.mode.kind}
            onValueChange={(v) => {
              setPolicy({
                mode: { kind: v === 'weightedCategories' ? 'weightedCategories' : 'totalPoints' },
              })
            }}
            className="gap-2"
          >
            <label className="flex items-start gap-2 text-sm">
              <RadioGroupItem value="totalPoints" className="mt-0.5" />
              <span>
                <span className="font-medium">{setup.grading.totalPoints}</span>
                <span className="text-muted-foreground block">{setup.grading.totalPointsHint}</span>
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm">
              <RadioGroupItem value="weightedCategories" className="mt-0.5" />
              <span>
                <span className="font-medium">{setup.grading.weightedCategories}</span>
                <span className="text-muted-foreground block">
                  {setup.grading.weightedCategoriesHint}
                </span>
              </span>
            </label>
          </RadioGroup>

          <div className="mt-4 grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <Label>{setup.grading.rounding}</Label>
              <Select
                value={String(policy.rounding.decimals)}
                onValueChange={(v) => {
                  setPolicy({ rounding: { decimals: Number(v) as 0 | 1 | 2 } })
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">{setup.grading.wholePercent}</SelectItem>
                  <SelectItem value="1">{setup.grading.oneDecimal}</SelectItem>
                  <SelectItem value="2">{setup.grading.twoDecimals}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <p className="text-muted-foreground mt-3 text-sm">
            {setup.grading.example(formatPercent(EXAMPLE, policy.rounding), exampleLetter)}
          </p>
        </Section>
      )}

      {/* One question about missing work, asked once and answered for everything.
          There were two boxes: one for the course grade, with three options including a
          minimum percent, and one for levels, with two. A missing paper is one fact about
          one child, and a teacher does not hold two opinions about whether it counts --
          so the two-option question is the one that survived, and its answer now decides
          the grade and the level alike.

          No heading over it, and no sentence explaining what a level is: what the box does
          is on its label. */}
      <section className="mb-8">
        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <Label>{setup.grading.missingWork}</Label>
            <Select
              value={policy.missingTreatment.kind}
              onValueChange={(v) => {
                setPolicy({ missingTreatment: { kind: v === 'zero' ? 'zero' : 'exclude' } })
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="zero">{setup.grading.missingZero}</SelectItem>
                <SelectItem value="exclude">{setup.grading.missingExclude}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {/* Beside missing work, because the two are the same kind of question: what
              happens to a paper that did not arrive the way it was asked for. */}
          <LatePenaltyField
            penalty={policy.latePenalty}
            onChange={(latePenalty) => {
              setPolicy({ latePenalty })
            }}
          />
        </div>
      </section>

      {mastery !== undefined && (
        <ScaleEditor title={setup.grading.levels} scale={mastery} withColor />
      )}
      {!policy.standardsMode && letter !== undefined && (
        <ScaleEditor title={setup.grading.letterGrades} scale={letter} />
      )}
    </div>
  )
}

// A run of controls under a heading, with no border: these sit inside the Grading panel
// rather than standing on a page of their own, so a card frame here would be a box in a
// box. Same heading size as a Block, which is what makes them read as the same rank.
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-8">
      <h3 className="mb-3 text-sm font-semibold">{title}</h3>
      {children}
    </section>
  )
}

// Rows are ordered from highest to lowest, the way a teacher reads a scale. On a
// mastery scale the number comes from the row's position and cannot be typed; the
// label beside it is optional. A letter scale is nothing but labels, so it needs one.
function ScaleEditor({
  title,
  scale,
  withColor = false,
}: {
  title: string
  scale: Scale
  withColor?: boolean
}) {
  const commit = useCommit()
  // Whether any box on the scale holds something the gradebook has not been given. The
  // label and the minimum are both uncontrolled and both write on blur, so a percent part
  // typed is in the element and nowhere else -- and a copy landing in between rebuilds
  // every row from the document. One flag for the whole editor rather than one per box:
  // what it has to answer is whether to wait, and any box waiting is reason enough.
  const [typing, setTyping] = useState(false)
  useHoldWhileBusy(typing)
  const numbered = scale.kind === 'mastery'
  // An inline template, not a Tailwind class: the column set varies at runtime.
  //
  // Number, color, label, from percent, range, remove. The color sits beside the number
  // rather than out past the range, where it left a wide empty track: what a level is is
  // its number and its color, and those two read together. Its track is only as wide as
  // the swatch. A letter scale has neither and so is one column narrower on the left,
  // which costs nothing -- the label is a name, and a name does not need to line up with
  // the card above. See ./columns for the rule the tracks follow.
  const cols = [
    numbered ? '54px' : null,
    withColor ? '2.5rem' : null,
    'minmax(0,1fr)',
    '104px',
    '72px',
    '2rem',
  ]
    .filter((c) => c !== null)
    .join(' ')
  const save = (levels: ScaleLevel[]) => {
    const sorted = [...levels].sort((a, b) => a.minPercent - b.minPercent)
    commit((d, at) => {
      actions.updateScale(d, { ...scale, levels: sorted }, at)
    })
  }
  const update = (i: number, patch: Partial<ScaleLevel>) => {
    save(scale.levels.map((l, j) => (j === i ? { ...l, ...patch } : l)))
  }
  return (
    <Section title={title}>
      <div className="bg-card rounded-lg border">
        <div
          className="text-muted-foreground grid items-center gap-2 border-b px-3 py-1.5 text-xs"
          style={{ gridTemplateColumns: cols }}
        >
          {numbered && <span>{setup.grading.number}</span>}
          {withColor && <span>{setup.grading.color}</span>}
          <span>{setup.grading.label}</span>
          <span>{setup.grading.fromPercent}</span>
          <span>{setup.grading.range}</span>
          <span />
        </div>
        {[...scale.levels]
          .map((level, i) => ({ level, i }))
          .reverse()
          .map(({ level, i }) => (
            <div
              key={i}
              className="grid items-center gap-2 border-b px-3 py-1 last:border-b-0"
              style={{ gridTemplateColumns: cols }}
            >
              {numbered && (
                <HoverHint hint={setup.grading.typeToGive(i + 1)}>
                  <span className="text-sm tabular-nums">{i + 1}</span>
                </HoverHint>
              )}
              {withColor && (
                <ColorPicker
                  value={level.color ?? '#2a78d6'}
                  label={setup.grading.colorForLevel(i + 1)}
                  onChange={(color) => {
                    update(i, { color })
                  }}
                />
              )}
              <Input
                key={`${String(i)}-${level.label ?? ''}`}
                defaultValue={level.label ?? ''}
                aria-label={setup.grading.label}
                placeholder={numbered ? setup.grading.noLabel : ''}
                onChange={() => {
                  setTyping(true)
                }}
                onBlur={(e) => {
                  setTyping(false)
                  const text = e.target.value.trim()
                  if (text === (level.label ?? '')) return
                  if (text === '') {
                    // A letter grade with no label has nothing left to show, so keep it.
                    if (numbered) update(i, { label: undefined })
                    else e.target.value = level.label ?? ''
                    return
                  }
                  update(i, { label: text })
                }}
              />
              <Input
                key={`${String(i)}-${String(level.minPercent)}`}
                defaultValue={Math.round(level.minPercent * 1000) / 10}
                aria-label={setup.grading.minimumPercent}
                inputMode="decimal"
                disabled={i === 0}
                onChange={() => {
                  setTyping(true)
                }}
                onBlur={(e) => {
                  setTyping(false)
                  // No ceiling. A band above full marks is a real scale -- an A+ that starts
                  // at 103% is what some districts write down -- and a class with extra
                  // credit produces the scores to land in it. The floor stays, and the rule
                  // that actually constrains a scale is that its levels ascend, which the
                  // schema checks and says so about.
                  const n = Number(e.target.value)
                  if (Number.isFinite(n) && n >= 0 && n / 100 !== level.minPercent)
                    update(i, { minPercent: n / 100 })
                }}
              />
              {/* What that minimum adds up to, the way a benchmark's ranges say what they
                  cover. Read from the level above rather than typed, so it cannot disagree
                  with the numbers beside it. */}
              <span className="text-muted-foreground text-xs tabular-nums">
                {levelRange(scale, level)}
              </span>
              <RemoveAction
                className={ACTION_ALIGN}
                label={level.label ?? setup.grading.levelName(i + 1)}
                // Plain disabled, with no `blocked` sentence beside it. `blocked` is for a
                // row that could go if something else changed and keeps its button so it
                // can say what is in the way; the bottom row can never go, so there is
                // nothing to press and nothing to find out by pressing. What is true about
                // it is written under the list instead.
                disabled={scale.levels.length <= 2 || i === 0}
                onClick={() => {
                  save(scale.levels.filter((_, j) => j !== i))
                }}
              />
            </div>
          ))}
        {/* In the card as its last row, like the add row of every other list in Setup. It
            was a button under the card, which read as a stray line of text rather than as
            the end of the list it adds to.

            One button and no fields: a new level arrives just above the top one and is
            then typed over on its own row, because where it goes is worked out from the
            scale rather than asked for. */}
        <AddRow>
          <Button
            size="sm"
            onClick={() => {
              const top = scale.levels[scale.levels.length - 1]
              // Three points above the top band, and not held down to full marks. Pinning
              // it at 1 meant a scale whose top band already started at 100 gained a level
              // starting at exactly the same place, which the ascending rule then refused --
              // so Add level produced a scale that would not save.
              const min = (top?.minPercent ?? 0) + 0.03
              save([
                ...scale.levels,
                numbered
                  ? { minPercent: min }
                  : { label: setup.grading.newLevelLabel, minPercent: min },
              ])
            }}
          >
            <Plus />
            {/* A letter scale has no levels to add, it has letter grades. The two editors
                are one component, so the word follows the scale rather than the
                component. */}
            {numbered ? setup.grading.addLevel : setup.grading.addLetterGrade}
          </Button>
        </AddRow>
      </div>
    </Section>
  )
}
