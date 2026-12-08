import { useState } from 'react'

import { shell } from '@/copy'

import { usePrefs } from '../app-context'
import { Button } from '../components/ui/button'
import { useBackUp, useChooseCopiesFolder } from './use-backup'
import type { BackupNotice } from './use-backup-notice'

// A quiet line under the top bar about the copies being kept for a teacher. What it says
// and whether it says anything is use-backup-notice's; this only shows it.
export function BackupReminder({ notice }: { notice: BackupNotice }) {
  const setNoticeDismissed = usePrefs((p) => p.setAutoBackupNoticeDismissed)
  const [dismissed, setDismissed] = useState(false)
  // Above the early return: both of these read which dialogs this platform has, so they
  // are hooks, and a hook cannot be reached only on some renders.
  const keepOneNow = useBackUp()
  const chooseFolder = useChooseCopiesFolder()

  if (dismissed) return null

  // Waving away a state of affairs that will not change on its own should not bring it
  // back tomorrow. Waving away something that has just gone wrong is only for today,
  // because tomorrow it may have gone wrong again and that is worth knowing.
  const wave = () => {
    setDismissed(true)
    if (notice.forGood) setNoticeDismissed(true)
  }

  return (
    <div
      className="bg-accent flex h-9 flex-none items-center gap-3 border-b px-4 text-sm print:hidden"
      role="status"
    >
      <span>{notice.text}</span>
      {notice.offerFolder ? (
        <Button
          size="xs"
          onClick={() => {
            void chooseFolder()
          }}
        >
          {shell.backups.chooseFolder}
        </Button>
      ) : (
        <Button size="xs" onClick={keepOneNow}>
          {shell.backups.backUpNow}
        </Button>
      )}
      <Button size="xs" variant="ghost" onClick={wave}>
        {shell.later}
      </Button>
    </div>
  )
}
