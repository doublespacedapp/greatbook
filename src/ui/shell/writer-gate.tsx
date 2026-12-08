import { shell } from '@/copy'
import type { WriterSessionStatus } from '@/store/writer-session'

import { Lockup } from '../components/brand'

export function WriterGate({ status }: { status: Exclude<WriterSessionStatus, 'active'> }) {
  const waiting = status === 'waiting'
  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="bg-card w-full max-w-lg rounded border p-7" role="status">
        <Lockup className="mb-5 h-7" />
        <h1 className="text-lg font-medium">
          {waiting ? shell.writer.waiting : shell.writer.unavailable}
        </h1>
        <p className="text-muted-foreground mt-3 text-sm">
          {waiting ? shell.writer.explanation : shell.writer.unavailableHelp}
        </p>
      </div>
    </div>
  )
}
