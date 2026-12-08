import { hasAny } from '@/domain/query'

import { useDestinations, useGradebook, usePrefs } from '../app-context'
import { type InstallState, useInstallState } from './use-install'

// Whether the offer to install is worth making here and now. Apart from the banner that
// makes it because only one banner is ever shown: see banners.tsx.

// The two states worth offering anything for. Narrowed here rather than carried as the
// whole union, so the banner cannot be handed a state it has no wording for.
export type InstallOffer = Extract<InstallState, { kind: 'canPrompt' } | { kind: 'manual' }>

export function useInstallOffer(): InstallOffer | undefined {
  const state = useInstallState()
  const gb = useGradebook()
  const desktop = useDestinations((s) => s.desktop)
  const dismissed = usePrefs((p) => p.installOfferDismissed)

  // The Windows and macOS app is already open like an app. Its webview reports
  // itself as Edge, so left alone this would offer a teacher Edge's own menu path
  // for installing a website, inside a window that has no menu and is not one.
  if (desktop) return undefined
  if (dismissed) return undefined
  if (state.kind === 'installed' || state.kind === 'unavailable') return undefined

  // Not until there is marking in the gradebook, which is the same rule the backup
  // reminder follows and here it buys something specific. A browser hands over its
  // install dialog once it judges the teacher has engaged with the page, so asking later
  // is what turns the menu-path wording into a one-click button. Asking early gets the
  // wording and spends the one offer the teacher will sit through.
  if (!hasAny(gb.scores)) return undefined

  return state
}
