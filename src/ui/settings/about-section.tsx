import { useEffect, useState } from 'react'

import { settings } from '@/copy'
import { runningVersion, updater } from '@/update'

import { usePrefs } from '../app-context'
import { StudioLockup } from '../components/brand'
import { Block } from '../components/frames'
import { Button } from '../components/ui/button'
import { Label } from '../components/ui/label'
import { Switch } from '../components/ui/switch'
import { useUpdateState } from '../shell/use-update-notice'

// Which version this is, and whether the app goes looking for newer ones.
//
// Two things in one block because they are one subject to a teacher, and because the
// second needs the first standing next to it: a switch labeled "check for new versions"
// with nothing around it invites the question this block exists to answer, which is what
// exactly is being contacted and what is being told about them.
//
// The answer is stated rather than linked. Looking for a new version is the only thing
// the app does that reaches the network without being asked, and a teacher keeping a
// class list of real children on a school laptop is owed that in the sentence next to the
// switch and not on a page they have to go and find.
export function AboutSection() {
  const enabled = usePrefs((p) => p.checkForUpdates)
  const setEnabled = usePrefs((p) => p.setCheckForUpdates)
  const state = useUpdateState()
  const [version, setVersion] = useState<string | undefined>()

  // Asked once. On the desktop it crosses into Tauri, so it is a promise rather than a
  // constant, and there is nothing that would change the answer while the app is open --
  // taking an update ends the process.
  useEffect(() => {
    let live = true
    void runningVersion().then((v) => {
      if (live) setVersion(v)
    })
    return () => {
      live = false
    }
  }, [])

  // What the last check came to, and nothing when there has not been one. Deliberately
  // silent about a check in flight that nobody asked for: a line that appears and
  // disappears on its own is movement without news.
  const outcome =
    state.kind === 'checking'
      ? settings.about.checking
      : state.kind === 'upToDate'
        ? settings.about.upToDate
        : state.kind === 'failed'
          ? state.reason === 'offline'
            ? settings.about.offline
            : state.reason === 'blocked'
              ? settings.about.blocked
              : settings.about.failed
          : undefined

  return (
    <Block
      title={settings.about.title}
      {...(version === undefined ? {} : { description: settings.about.version(version) })}
      action={
        <Button
          variant="outline"
          size="sm"
          disabled={state.kind === 'checking'}
          onClick={() => {
            void updater().check()
          }}
        >
          {settings.about.checkNow}
        </Button>
      }
    >
      {outcome !== undefined && <p className="mt-3 text-sm">{outcome}</p>}

      <div className="mt-4 flex items-start justify-between gap-4">
        <div>
          <Label htmlFor="check-for-updates">{settings.about.checkForUpdates}</Label>
          <p className="text-muted-foreground mt-1 text-sm">{settings.about.whatItDoes}</p>
        </div>
        <Switch id="check-for-updates" checked={enabled} onCheckedChange={setEnabled} />
      </div>

      {/* Who made it, which is the one question About is for that the version number does
          not answer. It is here and nowhere else in the app: a teacher marking a class
          does not need to be told whose software they are in, and the printed report card
          carries no mark at all for the same reason.

          The studio mark is black and white on purpose. The blue belongs to the product,
          and two blue marks on one line would read as one thing said twice. */}
      <div className="text-muted-foreground mt-6 border-t pt-4 text-sm">
        <span>{settings.about.madeBy}</span>
        {/* The three-rule lockup, which is the studio's primary mark, rather than the
            compact wordmark that stood here. About is the one screen in the app with room
            for it: it is stacked under its line with nothing beside it and nothing below.

            Sized by width at 176px, over the 160 the identity sets as the lockup's floor.
            The rules are two units of a 152-unit drawing, so under that width they fall
            below one device pixel and gray out, which renders the name as a smudge. */}
        <StudioLockup className="mt-3 block w-44" />
      </div>
    </Block>
  )
}
