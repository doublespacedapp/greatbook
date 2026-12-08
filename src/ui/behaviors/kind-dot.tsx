import { kindStroke } from './kind-color'
import type { BehaviorKind } from '@/domain/schema'

// A behavior's kind, as the dot that sits beside its name in the picker, the log, and the
// day panel. Aria-hidden throughout: the color says nothing to anyone who cannot see it,
// so every place that shows one also says the kind in words.
export function KindDot({ kind }: { kind: BehaviorKind }) {
  return (
    <span
      aria-hidden
      className="inline-block size-2 flex-none rounded-full"
      style={{ background: kindStroke[kind] }}
    />
  )
}
