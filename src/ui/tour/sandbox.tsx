import { tour } from '@/copy'
import type { SandboxStores } from '@/store'

import { Button } from '../components/ui/button'
import { OpenSampleContext } from './open-sample'
import { StoresContext } from '../app-context'
import { Shell } from '../shell/shell'

// The sample class, with the real app running on top of it.
//
// The whole shell, not a picture of one: the tour points at the actual controls, so what
// it points at has to be the actual controls. What makes this safe is underneath, in
// sandbox-stores: a gradebook held in memory, nowhere for a copy to go, and none of the
// schedules that would write one started.
//
// Reached two ways, which is why the way out is worded by whoever opened it: the guided
// tour runs over this, and so does the offer in first run to look at a sample class
// before setting anything up.
export function TourSandbox({
  stores,
  onLeave,
  leaveLabel = tour.sandbox.leave,
}: {
  stores: SandboxStores
  onLeave: () => void
  leaveLabel?: string
}) {
  return (
    <OpenSampleContext.Provider value={stores}>
      <StoresContext.Provider value={stores}>
        {/* Named so the app can tell that a sample class is open over it. The teacher's own
          shell is still mounted underneath -- the tour points at it on the way in -- and
          while this is covering the screen it is this gradebook that Ctrl+Z means. */}
        <div
          data-sandbox=""
          className="print-flow bg-background text-foreground fixed inset-0 z-50 flex flex-col"
        >
          {/* The strip is about the screen, not about the paper, so it comes off a printed
            page the way every other banner does. */}
          <div className="bg-accent flex h-9 flex-none items-center gap-3 border-b px-4 text-sm print:hidden">
            <span>{tour.sandbox.strip}</span>
            <div className="flex-1" />
            <Button variant="outline" size="xs" onClick={onLeave}>
              {leaveLabel}
            </Button>
          </div>
          <Shell embedded />
        </div>
      </StoresContext.Provider>
    </OpenSampleContext.Provider>
  )
}
