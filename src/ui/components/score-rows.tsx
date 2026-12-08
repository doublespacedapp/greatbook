import { scores } from '@/copy'

import type { ScoreHover } from '../lib/score-format'

// What a hover says about one score, drawn the same way wherever it is asked.
//
// Two places ask: the grid's panel and the assignments list. They used to phrase it
// differently -- one a sentence, the other a sentence with middots in it -- which is the
// drift this exists to stop. A score is figures, so it is set as figures.
export function ScoreRows({ hover }: { hover: ScoreHover }) {
  return (
    <div className="flex flex-col gap-0.5">
      {hover.figures.length > 0 && (
        // Tabular figures, so two of these stacked line up digit under digit. The first
        // leads and the rest are quieter: the fraction is what the teacher marked, the
        // percent is what the grade is worked out from.
        <div className="flex items-baseline gap-2 tabular-nums">
          {hover.figures.map((figure, i) => (
            <span key={i} className={i === 0 ? undefined : 'text-muted-foreground'}>
              {figure}
            </span>
          ))}
        </div>
      )}
      {/* The caution orange, the same color as the cell's corner triangle and the number
          in a docked cell, so what late work costs is one color everywhere it appears. */}
      {hover.late !== undefined && (
        <div className="text-late tabular-nums" aria-label={scores.penalty.label}>
          {hover.late}
        </div>
      )}
      {hover.note !== undefined && <div className="text-muted-foreground">{hover.note}</div>}
    </div>
  )
}
