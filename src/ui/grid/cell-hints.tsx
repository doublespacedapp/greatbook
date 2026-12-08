import { grid } from '@/copy'
import type { Assignment, Scale } from '@/domain/schema'

import type { ScoreHover } from '../lib/score-format'
import { ScoreRows } from '../components/score-rows'
import { Popover, PopoverAnchor, PopoverContent } from '../components/ui/popover'
import { onAMac } from '../shell/which-browser'
import { keyRows, typedRows } from './cell-hint-rows'

// Where the cell is on the screen. Measured from the cell itself rather than worked out
// from the grid's geometry, so a virtualized row, the sticky name column and the scroll
// position are all already accounted for.
export type CellRect = { left: number; top: number; width: number; height: number }

// What the panel is describing. A score is figures and is drawn by ScoreRows, so that the
// panel and the assignments list say a score the same way; everything else -- a student's
// full name, an assignment and its standards, a class average -- is words, a line each.
export type HintContent =
  { kind: 'lines'; lines: readonly string[] } | { kind: 'score'; hover: ScoreHover }

type Props = {
  // Null when there is nothing to describe.
  rect: CellRect | null
  content: HintContent | undefined
  // Which column the keys are being described for. Undefined before anything is selected,
  // when resting on a cell can still raise the panel.
  assignment: Assignment | undefined
  scales: Record<string, Scale>
  // The box being open changes what the cell accepts, so it changes the whole list.
  editing: boolean
  // Whether M would do anything here, which is not the same question as whether the cell
  // can hold a missing score. See keyRows.
  allowMissing: boolean
  // The key and typed-form rows are the teacher's "show editor controls" preference. What
  // the panel is resting on is not: it explains something already on the screen.
  showKeys: boolean
}

// The grid's one panel: what the thing under the pointer is, and what the cell under the
// ring will take.
//
// It described only the second of those to begin with, and the first was left to the
// browser's own tooltip on every cell -- so a teacher resting on a score got a gray box the
// app had no say over, two hundred milliseconds after the panel it does control had already
// opened underneath it. One surface says both, in one place, at one size.
//
// Informational only: it never takes focus and never takes a pointer event, because both
// belong to the grid. Focus especially -- the arrow keys, the letters and the clipboard
// all listen on the scroller, so a panel that pulled focus out of it would silence every
// control it had just finished advertising.
export function CellHints({
  rect,
  content,
  assignment,
  scales,
  editing,
  allowMissing,
  showKeys,
}: Props) {
  const groups =
    assignment === undefined
      ? undefined
      : editing
        ? typedRows(assignment, scales)
        : keyRows(allowMissing, onAMac())
  return (
    <Popover open={rect !== null} modal={false}>
      <PopoverAnchor asChild>
        <span
          aria-hidden="true"
          className="pointer-events-none fixed block"
          style={{
            left: rect?.left ?? 0,
            top: rect?.top ?? 0,
            width: rect?.width ?? 0,
            height: rect?.height ?? 0,
          }}
        />
      </PopoverAnchor>
      <PopoverContent
        side="bottom"
        align="start"
        sideOffset={2}
        // Named for what it is actually carrying: a panel holding only what the pointer is
        // resting on must not announce itself as a list of keys that is not there.
        aria-label={
          showKeys && groups !== undefined
            ? grid.cellHints.ariaLabel
            : grid.cellHints.scoreAriaLabel
        }
        // Radix moves focus into the content on open and back to the anchor on close.
        // Both are wrong here: the anchor is a hidden span, and the grid is what should
        // still hold the focus while the panel comes and goes.
        onOpenAutoFocus={(e) => {
          e.preventDefault()
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault()
        }}
        // text-xs on the panel itself, not only on the rows inside it, so this surface and
        // the hover card are the same size from the outside in: the popover's own default
        // is the 20px root, and anything added here later would have picked that up.
        className="pointer-events-none w-auto max-w-none p-2 text-xs"
      >
        <div className="flex flex-col gap-1.5">
          {/* What the pointer is resting on, first. A line each rather than one string with
              separators in it: these came from a browser tooltip, which cannot break a
              line, so an assignment's six facts were joined with newlines and a score's
              parts with middots. */}
          {content?.kind === 'lines' && content.lines.length > 0 && (
            <div className="flex flex-col gap-0.5">
              {content.lines.map((line, i) => (
                <span key={i}>{line}</span>
              ))}
            </div>
          )}
          {content?.kind === 'score' && <ScoreRows hover={content.hover} />}
          {showKeys && groups !== undefined && (
            <span className="text-muted-foreground text-xs">
              {editing ? grid.cellHints.typeTitle : grid.cellHints.keysTitle}
            </span>
          )}
          {/* One line per group rather than one wrapping line, so where a line breaks is
              a decision about what belongs together rather than whatever the width left
              over happened to allow. A group can come back empty -- a level scale with no
              labels has nothing for the first line -- and an empty line would read as a
              gap in the panel. */}
          {(showKeys && groups !== undefined ? groups : []).map((rows, group) =>
            rows.length === 0 ? null : (
              <div key={group} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {rows.map((row) => (
                  <span key={row.cap} className="flex items-center gap-1 text-xs whitespace-nowrap">
                    <kbd className="bg-muted rounded-sm border px-1 py-0.5 font-sans text-xs">
                      {row.cap}
                    </kbd>
                    <span className="text-muted-foreground">{row.means}</span>
                  </span>
                ))}
              </div>
            ),
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
