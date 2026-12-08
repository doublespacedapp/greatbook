import { toast } from 'sonner'

import { common, setup } from '@/copy'

import { RemoveAction } from '../components/row-action'

// The parts every list of names in Setup is built from: how many records hold a name, and
// the control that removes it or explains why it cannot.
//
// Shared by the behavior names, the antecedents and the contact methods, which are three
// lists with one rule between them. Written once so the rule cannot be worded one way on
// one list and another way on the next.

// Which of the two things a name can be on.
//
// Four of the five lists here are used by records; the fifth -- what a student is out of
// class for -- is used by blocks on a week. One control with two vocabularies rather than
// two controls, so the rule cannot come to be worded one way on one list and another way
// on the next, which is the whole reason this file exists.
export type CountedIn = 'records' | 'blocks'

const said = {
  records: {
    count: setup.names.records,
    on: setup.names.onRecords,
    show: setup.names.showRecords,
  },
  blocks: {
    count: setup.names.blocks,
    on: setup.names.onBlocks,
    show: setup.names.showBlocks,
  },
}

// How many records hold a name, as the way through to them.
export function UseCount({
  n,
  onShow,
  countedIn = 'records',
}: {
  n: number
  onShow: () => void
  countedIn?: CountedIn
}) {
  if (n === 0) return <span className="text-muted-foreground text-sm">{common.none}</span>
  return (
    <button
      type="button"
      className="text-primary text-left text-sm hover:underline"
      onClick={onShow}
    >
      {said[countedIn].count(n)}
    </button>
  )
}

// Always the same control, whether or not the name can go.
//
// The first version of this showed the words "In use" where the button would have been,
// which read as a dead end: nothing to press, and no way to find out what was using it.
// The button stays, and a name still being used explains itself when pressed and offers
// the way to the records.
export function RemoveNameButton({
  name,
  used,
  onRemove,
  onShow,
  className,
  countedIn = 'records',
}: {
  name: string
  used: number
  onRemove: () => void
  onShow: () => void
  className?: string
  countedIn?: CountedIn
}) {
  const words = said[countedIn]
  return (
    <RemoveAction
      label={name}
      {...(className === undefined ? {} : { className })}
      {...(used > 0 ? { blocked: setup.inUse(name) } : {})}
      onClick={() => {
        if (used === 0) {
          onRemove()
          return
        }
        toast(words.on(name, used), {
          // The same sentence either way: what to do about it does not depend on what the
          // name is on.
          description: setup.names.onRecordsFix,
          action: { label: words.show, onClick: onShow },
        })
      }}
    />
  )
}

// Whether another name in the same list already reads the same. Matched the way the store's
// findOrCreate matches, so what a picker treats as one name is what this treats as a
// collision.
export function nameTaken(
  names: { id: string; name: string }[],
  id: string,
  name: string,
): boolean {
  return names.some(
    (n) => n.id !== id && n.name.trim().toLocaleLowerCase() === name.trim().toLocaleLowerCase(),
  )
}
