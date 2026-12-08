import {
  Activity,
  type ReactNode,
  type RefObject,
  Suspense,
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { toast } from 'sonner'

import { shell } from '@/copy'
import type { TabKey } from '@/domain/schema'
import type { UiPrefs } from '@/store'
import { isWithin, leftUnfinished } from '@/store/busy-store'

import { useStores } from '../app-context'
import { PortalHome } from '../components/portal-home'
import { MovedAway } from '../hooks/use-forget-place-when-moved-away'
import { BusyScope } from '../hooks/use-hold-while-busy'
import { firstVisit, visit } from './kept-views'

// One tab, kept while the teacher is on another.
//
// The shell used to draw a single view and swap it, so leaving a tab unmounted it and
// coming back built it again from nothing: the grid back at the top left, the chosen cell
// forgotten, a panel half filled in gone. Activity keeps the view and everything it
// holds, takes it off the screen, and stops its effects until it is shown again.
//
// The box is inside the Activity rather than around it, because the box is what React
// takes off the screen: a hidden view leaves nothing in the layout at all.
export function KeptView({
  name,
  label,
  shown,
  of,
  children,
}: {
  name: TabKey
  // What the bar calls the tab, for the one sentence this can have to say about it.
  label: string
  shown: boolean
  // The class it is drawn for. See KeptPart.
  of?: string | undefined
  children: ReactNode
}) {
  return (
    <TabLabel value={label}>
      <ClassOf value={of}>
        <Kept scope={name} tab={name} label={label} shown={shown} part={false}>
          <Suspense
            fallback={<div className="text-muted-foreground p-6 text-sm">{shell.opening}</div>}
          >
            {children}
          </Suspense>
        </Kept>
      </ClassOf>
    </TabLabel>
  )
}

// One way of looking at a tab, kept while the teacher is looking at it another way: the
// spreadsheet while they are on the list, the charts while they are on the table, one row
// of Setup while they are on another.
//
// The same promise as a kept tab, one level down, and kept the same way. It was the same
// complaint: a teacher scrolled to March in the spreadsheet, looked at the list, and came
// back to September.
//
// Drawn the first time it is shown and not before, so a tab opened on its spreadsheet
// does not also build a list nobody asked for.
//
// Kept for one class. The tab on the screen goes along when the teacher changes class,
// and what it shows becomes the other class's; a part of it that is off the screen would
// go along still holding the first class's work, so it is let go instead. The class
// picker asks first when that would close something: see TopBar.
//
// Its box is not a box. `contents` takes it out of the layout, so whatever it wraps sits
// in the page exactly where it sat before it was wrapped.
export function KeptPart({
  name,
  shown,
  children,
}: {
  // Its name among the parts of its tab. Where a switch chooses between the parts, this
  // is the value the switch gives that choice: see the mark in WaySwitch.
  name: string
  shown: boolean
  children: ReactNode
}) {
  const within = useContext(BusyScope)
  const label = useContext(TabLabel)
  const klass = useContext(ClassOf)
  const [seen, setSeen] = useState({ any: shown, klass })
  const any = shown || (seen.any && seen.klass === klass)
  if (any !== seen.any || klass !== seen.klass) setSeen({ any, klass })
  if (!any) return null
  return (
    <Kept
      scope={within === undefined ? name : `${within}:${name}`}
      tab={within?.split(':')[0]}
      label={label}
      shown={shown}
      part
    >
      {children}
    </Kept>
  )
}

// What the bar calls the tab a part is in, so a part can name it.
const TabLabel = createContext('')
// The class a tab is drawn for.
const ClassOf = createContext<string | undefined>(undefined)

function Kept({
  scope,
  tab,
  label,
  shown,
  part,
  children,
}: {
  // The name it holds and is remembered under. See isWithin.
  scope: string
  // The tab it is, or is part of, for the filters that are that tab's own.
  tab: string | undefined
  label: string
  shown: boolean
  part: boolean
  children: ReactNode
}) {
  const stores = useStores()
  const name = scope

  // Leaving and coming back, noticed while rendering: both arrive as a change to `shown`,
  // and what follows from coming back -- a tab built again, a ring let go of -- has to be
  // in the very render that puts the tab back on the screen. The stores are read once at
  // that moment rather than subscribed to, since what they hold in between is nobody's
  // business here.
  const [visits, setVisits] = useState(firstVisit)
  let now = visits
  if (visits.shown !== shown) {
    const prefs = stores.prefs.getState()
    const own = tab === undefined ? undefined : FILTERS[tab as TabKey]
    now = visit(
      visits,
      shown,
      {
        gradebook: stores.gradebook.getState().gradebook,
        range: prefs.shared,
        filters: own === undefined ? undefined : prefs[own],
      },
      leftUnfinished(stores.busy?.getState().unfinished ?? {}, name),
    )
    setVisits(now)
  }

  // A part lets go of the ring when its tab came back changed as well as when it did
  // itself, so what it hears is the two counted together.
  const movedAround = useContext(MovedAway)

  // Said once for each time it happens, and only when something was actually closed. A
  // tab built again with nothing open on it is a tab scrolled back to the top, which is
  // what it always was.
  //
  // Counted against what was last said rather than left to the effect's own list. A part
  // is inside its tab, and every effect inside a tab runs again each time the tab comes
  // back: the count alone would say it again on every return.
  const lost = now.lost
  const said = useRef(0)
  useEffect(() => {
    if (lost === said.current) return
    said.current = lost
    toast(shell.keptTab.reopened(label))
  }, [lost, label])

  // A tab that is gone for good is not one left unfinished, and neither is any part of
  // it. Here rather than inside the Activity, where nothing runs for a tab that is thrown
  // away while off the screen.
  //
  // A tab only. A part cannot say this for itself: it is inside its tab, so this would
  // run when the tab was merely left, and forget a part that is still there and still
  // unfinished. Its tab says it for it, below.
  useEffect(() => {
    if (part) return
    return () => {
      stores.busy?.getState().forget(name)
    }
  }, [stores, name, part])
  // The same for one built again from nothing: what it was remembered for went with what
  // was closed. After the new one has drawn, so it is the old one that is forgotten.
  // Counted for the reason the sentence above is.
  const build = now.build
  const built = useRef(0)
  useLayoutEffect(() => {
    if (build === built.current) return
    built.current = build
    stores.busy?.getState().forget(name)
  }, [stores, name, build])

  // A part that is no longer in the tab at all -- its class changed while it was off the
  // screen, or the row that led to it is not drawn any more -- is not something left
  // unfinished either. Looked for in the page after every draw of the tab, because the
  // part is not in a position to say it went: see above. Not while the tab is itself off
  // the screen, when there is no box to look in; it is looked for when the tab is back.
  const box = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const el = box.current
    const busy = stores.busy?.getState()
    if (part || el === null || busy === undefined) return
    for (const where of Object.keys(busy.unfinished)) {
      if (where === name || !isWithin(where, name)) continue
      if (el.querySelector(`[data-part="${where}"]`) === null) busy.forget(where)
    }
  })

  return (
    <Activity mode={shown ? 'visible' : 'hidden'}>
      <BusyScope value={name}>
        <MovedAway value={movedAround + now.moved}>
          <ScrollKeeper key={now.build} name={name} part={part} boxRef={box}>
            {children}
          </ScrollKeeper>
        </MovedAway>
      </BusyScope>
    </Activity>
  )
}

// The filters that are a tab's own, by the name the prefs keep them under. A tab not here
// has none, and is drawn from the gradebook and the shared dates alone.
const FILTERS: Partial<Record<TabKey, keyof UiPrefs>> = {
  grid: 'gradeFilters',
  benchmarks: 'benchmarkFilters',
  behaviors: 'behaviorFilters',
  contacts: 'contactFilters',
  calendar: 'calendarFilters',
  lists: 'listFilters',
}

type Offset = { top: number; left: number }

// Remembers how far every box in the view was scrolled, across being hidden.
//
// A box that is not displayed has no scroll position to ask for, and whether it gets its
// old one back when it is displayed again is left to the browser. Chromium gives it back:
// scripts/keep-place-walk.mjs passes there with this taken out. WebKit, which is what the
// desktop app runs on a Mac, has not been asked, so the offsets are kept here rather than
// trusted to it. Read in the layout cleanup, which React runs before it takes the view
// off the screen, and put back in the layout effect, which runs once the view is on it
// again and before anything is painted.
//
// Every box rather than a list of the ones known to scroll, so a scrolling box added to
// some tab next year is kept without anybody remembering this file.
//
// It is also where the tab says it is leaving and that it is back, for the same reason of
// timing: at the cleanup everything open on the tab is still holding, so what is counted
// as left unfinished is what was open. See BusyState.
function ScrollKeeper({
  name,
  part,
  boxRef,
  children,
}: {
  name: string
  part: boolean
  // Where the box is put for whoever keeps this to look in.
  boxRef: RefObject<HTMLDivElement | null>
  children: ReactNode
}) {
  const stores = useStores()
  const offsets = useRef(new Map<Element, Offset>())
  // The box again, as something a render can read: it is where this tab's popups are put.
  // See PortalHome.
  const [home, setHome] = useState<HTMLDivElement | null>(null)

  useLayoutEffect(() => {
    const el = boxRef.current
    if (el === null) return
    const busy = stores.busy?.getState()
    busy?.cameBack(name)
    for (const [scrolled, at] of offsets.current) {
      // A box that has since left the page is simply not there to scroll.
      if (!scrolled.isConnected) continue
      scrolled.scrollTop = at.top
      scrolled.scrollLeft = at.left
    }
    const kept = offsets.current
    return () => {
      busy?.setAside(name)
      kept.clear()
      for (const inside of el.querySelectorAll('*')) {
        if (inside.scrollTop !== 0 || inside.scrollLeft !== 0) {
          kept.set(inside, { top: inside.scrollTop, left: inside.scrollLeft })
        }
      }
    }
  }, [stores, name, boxRef])

  return (
    <div
      ref={(el) => {
        boxRef.current = el
        setHome(el)
      }}
      // Named so a test, a walk and the tour can each say which tab they mean now that
      // more than one of them is in the page.
      {...(part ? { 'data-part': name } : { 'data-view': name })}
      // The same box the shell gives its one view, so a kept view is laid out exactly as
      // an unkept one was. print-flow: see the print block in index.css. A part has no
      // box at all: see KeptPart.
      className={part ? 'contents' : 'print-flow flex min-h-0 min-w-0 flex-1 flex-col'}
    >
      <PortalHome value={home}>{children}</PortalHome>
    </div>
  )
}
