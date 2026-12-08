import type { AssignmentId } from '@/domain/ids'
import type { Section } from '@/domain/schema'

import { useGradebook } from '../app-context'
import { type AssignmentStart, AssignmentPanel } from './assignment-panel'

// Whether the side panel is closed, adding, or editing one assignment. The grid and
// the assignments list both open it, so they share the state and the rendering.
export type PanelState = { kind: 'closed' } | { kind: 'new' } | { kind: 'edit'; id: AssignmentId }

export function AssignmentPanelHost({
  panel,
  section,
  onClose,
  startWith,
  onMade,
}: {
  panel: PanelState
  section: Section
  onClose: () => void
  // What a new assignment starts out holding, for a caller that already knows. See
  // AssignmentStart: Plan opens this from a lesson and fills in three of the boxes.
  startWith?: AssignmentStart | undefined
  onMade?: ((ids: readonly AssignmentId[]) => void) | undefined
}) {
  const gb = useGradebook()
  if (panel.kind === 'closed') return null
  // An assignment deleted from under an open panel closes it rather than showing a
  // blank form.
  const assignment = panel.kind === 'edit' ? gb.assignments[panel.id] : undefined
  if (panel.kind === 'edit' && assignment === undefined) return null
  return (
    <AssignmentPanel
      key={panel.kind === 'edit' ? panel.id : 'new'}
      section={section}
      assignment={assignment}
      onClose={onClose}
      startWith={startWith}
      onMade={onMade}
    />
  )
}
