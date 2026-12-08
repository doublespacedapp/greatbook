import type { Section } from '@/domain/schema'
import { selectSections } from '@/store'

import { useGradebook, usePrefs } from '../app-context'

// The class the top bar shows. Falls back to the first class when the remembered one
// no longer exists.
export function useCurrentSection(): Section | undefined {
  const gb = useGradebook()
  const sectionId = usePrefs((p) => p.sectionId)
  const sections = selectSections(gb)
  return sections.find((s) => s.id === sectionId) ?? sections[0]
}
