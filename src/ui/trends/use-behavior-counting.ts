import { useMemo } from 'react'

import { type BehaviorCounting, isolated } from '@/domain/compute'

import { usePrefs } from '../app-context'

// How the behavior charts and the behavior table count, as the domain reads it.
//
// The stored setting keeps the gap while counting records on their own, so switching back
// to episodes finds the number the teacher set. The domain has no use for a gap it is not
// counting by, so it is dropped here.
//
// The same object until the setting changes, so a memo that depends on it holds.
export function useBehaviorCounting(): BehaviorCounting {
  const mode = usePrefs((p) => p.behaviorCounting.mode)
  const gapMinutes = usePrefs((p) => p.behaviorCounting.gapMinutes)
  return useMemo(
    () => (mode === 'episodes' ? { kind: 'episodes', gapMinutes } : isolated),
    [mode, gapMinutes],
  )
}
