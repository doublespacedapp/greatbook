import { useState } from 'react'

import { shell } from '@/copy'

import { Lockup } from '../components/brand'
import { Button } from '../components/ui/button'

// The one screen that stops a teacher, and the only honest thing to show them.
//
// This app keeps a gradebook in a file the teacher owns, on their own computer, and it
// writes to that file on every change. Only Chrome and Edge will hand a web page a file
// to write to; Safari and Firefox have no such dialog, and there is no way around it. The
// old answer was to let the app run anyway and keep the year in browser storage alone,
// with a line admitting it -- a gradebook one cleared cache away from gone, in the one
// part of the app where being wrong costs a teacher their year rather than an afternoon.
//
// So it says so on the way in instead. What it says is in shell.unsupportedBrowser.
// The DOM types promise a clipboard always exists. It does not: a page served without
// https has none, and a browser may refuse the write. Narrowed to what is actually
// called rather than asserted onto the global, the way durability.ts does for storage.
type MaybeClipboard = { clipboard?: { writeText?: (text: string) => Promise<void> } }

async function copyTheLink(): Promise<boolean> {
  const clipboard = (navigator as unknown as MaybeClipboard).clipboard
  const write = clipboard?.writeText
  if (clipboard === undefined || write === undefined) return false
  try {
    await write.call(clipboard, window.location.href)
    return true
  } catch {
    // Refused, which is not worth a word: the address is in the address bar either way.
    return false
  }
}

export function UnsupportedBrowser() {
  const [copied, setCopied] = useState(false)

  return (
    <div className="bg-background text-foreground h-full overflow-y-auto">
      <div className="flex min-h-full items-center justify-center p-6">
        <div className="bg-card w-full max-w-lg rounded border p-7">
          {/* The only screen some teachers ever see of this app, and the only chrome it
              has. Without the lockup the page cannot say which program is turning them
              away, which matters when the next thing it asks is that they carry the
              address to another browser. */}
          <Lockup className="mb-5 h-7" />
          <h1 className="text-lg font-medium">{shell.unsupportedBrowser.title}</h1>
          <p className="text-muted-foreground mt-3 text-sm">{shell.unsupportedBrowser.why}</p>
          <div className="mt-6 flex items-center gap-3 border-t pt-4">
            <Button
              onClick={() => {
                void copyTheLink().then(setCopied)
              }}
            >
              {shell.unsupportedBrowser.copyTheLink}
            </Button>
            {copied && (
              <span className="text-muted-foreground text-xs">
                {shell.unsupportedBrowser.copied}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
