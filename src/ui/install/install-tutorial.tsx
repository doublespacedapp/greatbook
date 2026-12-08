import { useState } from 'react'

import { common, install } from '@/copy'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog'
import { Button } from '../components/ui/button'
import { type Browser, whichBrowser } from '../shell/which-browser'
import { everyGuide, guideFor } from './steps'

// How to put Gradebook in its own window, one step at a time, with a picture for each.
//
// A single sentence naming a menu path is the thing a teacher reads twice and still does
// not find, which is what the offer used to be. So this is a short walk instead: which
// browser, then the steps for it, then done.
//
// Its own small component rather than part of the guided tour. That tour points at things
// inside this app -- a stop names a tab and an element on it -- and every step here points
// at browser furniture outside the page, which the tour cannot spotlight and has no field
// for a picture of. It also has to run before there is a gradebook, which the tour will
// not do.
export function InstallTutorial({ open, onClose }: { open: boolean; onClose: () => void }) {
  const guessed = whichBrowser()
  const [chosen, setChosen] = useState<Browser | undefined>(undefined)
  const [step, setStep] = useState(0)

  const browser = chosen ?? guessed
  const guide = guideFor(browser)
  const others = everyGuide().filter((one) => one.browser !== browser)

  const close = () => {
    setStep(0)
    setChosen(undefined)
    onClose()
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) close()
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{install.title}</DialogTitle>
          <DialogDescription>
            {guide === undefined ? install.chooseBrowser : install.howLong(guide.name)}
          </DialogDescription>
        </DialogHeader>

        {guide === undefined ? (
          <div className="flex flex-wrap gap-2">
            {everyGuide().map((one) => (
              <Button
                key={one.browser}
                variant="outline"
                onClick={() => {
                  setChosen(one.browser)
                  setStep(0)
                }}
              >
                {one.guide.name}
              </Button>
            ))}
          </div>
        ) : (
          <Walk
            steps={guide.steps}
            step={step}
            onStep={setStep}
            onDone={close}
            others={others.map((one) => ({ browser: one.browser, name: one.guide.name }))}
            onOther={(other) => {
              setChosen(other)
              setStep(0)
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function Walk({
  steps,
  step,
  onStep,
  onDone,
  others,
  onOther,
}: {
  steps: readonly { text: string; shot?: string }[]
  step: number
  onStep: (step: number) => void
  onDone: () => void
  others: readonly { browser: Browser; name: string }[]
  onOther: (browser: Browser) => void
}) {
  const showing = steps[step]
  if (showing === undefined) return null
  const last = step === steps.length - 1

  return (
    <div>
      <Shot name={showing.shot} />
      <p className="mt-4 text-sm">{showing.text}</p>

      <div className="text-muted-foreground mt-6 flex items-center justify-between border-t pt-4 text-xs">
        <span>{install.step(step + 1, steps.length)}</span>
        <div className="flex items-center gap-2">
          {step > 0 && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                onStep(step - 1)
              }}
            >
              {common.back}
            </Button>
          )}
          <Button
            size="sm"
            onClick={() => {
              if (last) onDone()
              else onStep(step + 1)
            }}
          >
            {last ? common.done : common.next}
          </Button>
        </div>
      </div>

      {others.length > 0 && (
        <p className="text-muted-foreground mt-3 text-xs">
          {install.usingSomethingElse}{' '}
          {others.map((one) => (
            <button
              key={one.browser}
              type="button"
              className="text-primary hover:underline"
              onClick={() => {
                onOther(one.browser)
              }}
            >
              {one.name}
            </button>
          ))}
        </p>
      )}
    </div>
  )
}

// The picture for a step, or nothing at all.
//
// The pictures are screenshots of a browser's own menus, which this app cannot draw and
// which go out of date when a browser is redesigned, so they live in public/install and
// are dropped in by hand. A name with no file behind it must leave the words standing
// rather than show a teacher a broken picture, so the failure is caught and the element
// removes itself.
function Shot({ name }: { name: string | undefined }) {
  const [broken, setBroken] = useState(false)
  if (name === undefined || broken) return null

  return (
    <img
      // BASE_URL rather than a leading slash: the app is built with a relative base so it
      // runs from any folder, and from Tauri's own protocol.
      src={`${import.meta.env.BASE_URL}install/${name}`}
      alt=""
      className="bg-muted w-full rounded border"
      onError={() => {
        setBroken(true)
      }}
    />
  )
}
