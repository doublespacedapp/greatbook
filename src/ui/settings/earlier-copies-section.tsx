import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { common, settings } from '@/copy'
import {
  type EarlierCopy,
  type StorageState,
  formatBytes,
  readStorageState,
  requestPersistentStorage,
} from '@/store'

import { useDestinations, useEarlierCopies, usePrefs, useStores } from '../app-context'
import { Block } from '../components/frames'
import { HoverHint } from '../components/hover-hint'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Label } from '../components/ui/label'
import { Switch } from '../components/ui/switch'
import { downloadText } from '../lib/files'
import { formatDate } from '../lib/format'
import { useBackUp, useChooseCopiesFolder } from '../shell/use-backup'

// The gradebook as it was earlier today, and on the days before.
//
// One section, where there were two. Backups and earlier copies were the same idea kept
// twice: this is the one history, and where it is kept is the one thing worth saying
// about it, because that is what decides whether it survives a lost laptop.

function when(copy: EarlierCopy): string {
  const day = formatDate(copy.takenAt.slice(0, 10))
  const at = new Date(Date.parse(copy.takenAt))
  return Number.isNaN(at.getTime())
    ? day
    : settings.backups.takenAt(
        day,
        at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }),
      )
}

export function EarlierCopiesSection() {
  const inDrive = useDestinations((h) => h.kept.some((one) => one.where === 'drive'))
  const place = useEarlierCopies((s) => s.place)
  const copies = useEarlierCopies((s) => s.copies)
  const canChooseFolder = useEarlierCopies((s) => s.canChooseFolder)
  const problem = useEarlierCopies((s) => s.problem)
  const allowAgain = useEarlierCopies((s) => s.allowAgain)
  const { earlierCopies } = useStores()
  const chooseFolder = useChooseCopiesFolder()
  const keepOneNow = useBackUp()
  const keeping = usePrefs((p) => p.autoBackup)
  const setKeeping = usePrefs((p) => p.setAutoBackup)
  const reminderDays = usePrefs((p) => p.backupReminderDays)
  const setReminderDays = usePrefs((p) => p.setBackupReminderDays)
  const [storage, setStorage] = useState<StorageState | undefined>()
  const [confirming, setConfirming] = useState<string | undefined>()

  useEffect(() => {
    void readStorageState().then(setStorage)
  }, [])

  const restore = (fileName: string) => {
    void earlierCopies
      .getState()
      .restore(fileName)
      .then((gb) => {
        setConfirming(undefined)
        if (gb === undefined) toast.error(settings.backups.couldNotOpen)
        else toast(settings.backups.restored)
      })
  }

  // Saving one out to look at, which is the thing the list could not do before. Restoring
  // is the only other way to see inside a backup and it costs the teacher everything they
  // have done since -- so a teacher who only wanted to check what was in Tuesday's copy
  // had to overwrite Thursday to find out.
  const exportOne = (fileName: string) => {
    void earlierCopies
      .getState()
      .readOne(fileName)
      .then((text) => {
        if (text === undefined) {
          toast.error(settings.backups.couldNotExport)
          return
        }
        // Under the name it already has, so the file that lands in Downloads is the same
        // file, with the same name, the desktop app keeps in the teacher's folder.
        downloadText(fileName, text)
        toast(settings.backups.exported(fileName))
      })
  }

  const total = copies.reduce((sum, copy) => sum + copy.bytes, 0)
  const inBrowser = place.kind === 'inThisBrowser'
  const newest = copies[0]

  return (
    <Block
      tourAnchor="settings-backups"
      title={settings.backups.title}
      htmlFor="keep-earlier-copies"
      description={settings.backups.description}
      action={<Switch id="keep-earlier-copies" checked={keeping} onCheckedChange={setKeeping} />}
    >
      <div className="mt-4 flex items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="text-sm">{settings.backups.location}</div>
          {place.kind === 'deciding' && (
            <p className="text-muted-foreground text-sm">{settings.backups.looking}</p>
          )}
          {/* Cut off at the width there is, with the whole of it on hover, the same way
              the gradebook's own path is shown. It broke anywhere instead, which ran a
              folder path down three or four lines and left the hover saying back what was
              already on the screen. */}
          {place.kind !== 'deciding' && (
            <HoverHint hint={inBrowser ? undefined : place.shownAs}>
              <p className="text-foreground mt-1 truncate font-mono text-xs">
                {inBrowser ? settings.backups.thisBrowser : place.shownAs}
              </p>
            </HoverHint>
          )}
        </div>
        <div className="flex flex-none gap-2">
          {place.kind === 'needsPermission' && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                void allowAgain()
              }}
            >
              {settings.backups.allowAgain}
            </Button>
          )}
          {canChooseFolder && place.kind !== 'deciding' && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                void chooseFolder()
              }}
            >
              {inBrowser ? settings.backups.chooseFolder : settings.move}
            </Button>
          )}
        </div>
      </div>

      {/* Only said when there is no folder to offer, which is a control's absence rather
          than a control a teacher can read. A browser that can offer one has a button. */}
      {inBrowser && !canChooseFolder && (
        <p className="text-muted-foreground mt-2 text-xs">{settings.backups.noFolder}</p>
      )}

      {inDrive && (
        <p className="text-muted-foreground mt-2 text-xs">{settings.backups.driveVersions}</p>
      )}

      {storage !== undefined && inBrowser && !storage.persisted && storage.canAsk && (
        <p className="text-muted-foreground mt-2 text-xs">
          {settings.backups.notPromised}
          <Button
            variant="link"
            size="sm"
            className="h-auto p-0 pl-1 align-baseline text-xs"
            onClick={() => {
              void requestPersistentStorage().then((granted) => {
                void readStorageState().then(setStorage)
                if (!granted) toast(settings.backups.refused)
              })
            }}
          >
            {settings.backups.askAgain}
          </Button>
        </p>
      )}

      <div className="mt-4 flex items-center justify-between gap-4 border-t pt-4">
        <div className="text-muted-foreground text-sm">
          {newest === undefined
            ? settings.backups.none
            : settings.backups.summary(copies.length, formatBytes(total), when(newest))}
        </div>
        <Button variant="outline" size="sm" onClick={keepOneNow}>
          {settings.backups.backUpNow}
        </Button>
      </div>

      {!keeping && (
        <div className="mt-4 flex items-center gap-2 border-t pt-4">
          <Label htmlFor="reminder" className="text-sm">
            {settings.backups.remindAfter}
          </Label>
          <Input
            id="reminder"
            key={reminderDays}
            defaultValue={reminderDays}
            inputMode="numeric"
            className="w-14"
            onBlur={(event) => {
              const n = Math.floor(Number(event.target.value))
              if (Number.isFinite(n) && n >= 1) setReminderDays(n)
            }}
          />
          <span className="text-muted-foreground text-sm">{settings.backups.days}</span>
        </div>
      )}

      {copies.length > 0 && (
        <div className="mt-4 rounded-lg border">
          {copies.map((copy) => (
            <div
              key={copy.fileName}
              /* The actions cell swaps a wider pair of buttons in while a copy is being
                 confirmed, so its track is reserved rather than sized to content: without
                 that, the row being confirmed steps out of line with the rest. Wide enough
                 for the resting three -- Delete, Export, Restore -- as well as the
                 confirming two, since the track has to hold whichever is longer. */
              className="grid grid-cols-[minmax(0,1fr)_80px_18rem] items-center gap-3 border-b px-3 py-1.5 text-sm last:border-b-0"
            >
              <span>{when(copy)}</span>
              <span className="text-muted-foreground tabular-nums">{formatBytes(copy.bytes)}</span>
              <span className="flex justify-end gap-1">
                {confirming === copy.fileName ? (
                  <>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setConfirming(undefined)
                      }}
                    >
                      {common.cancel}
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => {
                        restore(copy.fileName)
                      }}
                    >
                      {settings.backups.replaceEverything}
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        void earlierCopies.getState().remove(copy.fileName)
                      }}
                    >
                      {common.delete}
                    </Button>
                    {/* Between the two on purpose. Delete and Restore are the two that
                        cannot be taken back, and this is the one that changes nothing --
                        so it sits where a misread click is least expensive. */}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        exportOne(copy.fileName)
                      }}
                    >
                      {settings.backups.exportOne}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setConfirming(copy.fileName)
                      }}
                    >
                      {settings.backups.restore}
                    </Button>
                  </>
                )}
              </span>
            </div>
          ))}
        </div>
      )}

      {problem !== undefined && <p className="text-destructive mt-3 text-sm">{problem.message}</p>}
    </Block>
  )
}
