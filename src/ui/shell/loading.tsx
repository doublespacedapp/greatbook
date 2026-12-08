import { useState } from 'react'

import { shell } from '@/copy'
import type { PersistenceError } from '@/store'
import { restoreFromBackup, startOver } from '@/store'

import { useStores } from '../app-context'
import { Mark } from '../components/brand'
import { Button } from '../components/ui/button'
import { pickFile, readTextFile } from '../lib/files'

export function Loading() {
  return (
    // The mark rather than a spinner. This is on screen for the moment it takes to read a
    // file off the disk, and a thing that spins for a quarter of a second says only that
    // something might be wrong. The mark says whose window this is while it opens.
    //
    // Muted rather than in the primary blue: nothing here is asking to be pressed.
    <div className="text-muted-foreground flex h-full flex-col items-center justify-center gap-3 text-sm">
      <Mark className="size-10 opacity-40" />
      {shell.loading.opening}
    </div>
  )
}

// The saved gradebook could not be read. The teacher can restore a backup or start
// over; nothing is deleted until they choose.
export function LoadError({ error }: { error: PersistenceError }) {
  const { gradebook, earlierCopies } = useStores()
  const [problem, setProblem] = useState<string | undefined>()

  const restore = async () => {
    const file = await pickFile('.json,application/json')
    if (file === undefined) return
    const text = await readTextFile(file)
    // The route that most needs it. The gradebook did not open, so there is no document to
    // copy, but the saved record is still there as it was -- and the restore is what makes
    // autosave write over it. So it is the record itself that is kept first, as text,
    // however little of it this build can read.
    const done = await restoreFromBackup(gradebook, text, () =>
      earlierCopies.getState().keepBeforeReplacing(),
    )
    done.match(
      () => {
        setProblem(undefined)
      },
      (e) => {
        setProblem(e.message)
      },
    )
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="flex min-h-full items-center justify-center p-8">
        <div className="bg-card w-full max-w-md rounded-lg border p-6">
          <h2 className="text-base font-semibold">{shell.loading.failed}</h2>
          <p className="text-muted-foreground mt-2 text-sm">{error.message}</p>
          {error.details.length > 0 && (
            <ul className="text-muted-foreground mt-2 list-disc pl-5 text-xs">
              {error.details.slice(0, 5).map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          )}
          {problem !== undefined && <p className="text-destructive mt-3 text-sm">{problem}</p>}
          <div className="mt-5 flex gap-2">
            <Button onClick={() => void restore()}>{shell.loading.restore}</Button>
            <Button
              variant="outline"
              onClick={() => {
                // Starting over writes over the saved record as surely as a restore does,
                // so the record is kept first here too.
                void startOver(
                  gradebook,
                  {
                    startYear: new Date().getFullYear(),
                    teachingShape: 'oneClassManySubjects',
                  },
                  () => earlierCopies.getState().keepBeforeReplacing(),
                ).then((result) => {
                  if (result.isErr()) setProblem(result.error.message)
                })
              }}
            >
              {shell.loading.startOver}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
