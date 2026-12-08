import { useEffect, useState } from 'react'
import { Check, Redo2, Save, Settings, Undo2 } from 'lucide-react'
import { settings, shell } from '@/copy'
import type { Instant } from '@/domain/dates'
import { SectionId } from '@/domain/ids'
import { type Destination, selectSections } from '@/store'
import { leftUnfinished } from '@/store/busy-store'

import { useDestinations, useGradebook, useGradebookState, usePrefs } from '../app-context'
import { Mark } from '../components/brand'
import { Button } from '../components/ui/button'
import { HoverHint } from '../components/hover-hint'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select'
import { gradeLevelLabel } from '../lib/format'
import { useUnfinished } from '../hooks/use-hold-while-busy'
import { anchor } from '../tour/anchors'
import { AskBeforeLeaving, type Leaving } from './ask-before-leaving'
import { InstallButton } from './install-button'
import { TabStrip } from './tab-strip'
import { tabsFor } from './tabs'
import { useSaveAndBackUp } from './use-save'

export function TopBar() {
  const gb = useGradebook()
  const view = usePrefs((p) => p.view)
  const setView = usePrefs((p) => p.setView)
  const sectionId = usePrefs((p) => p.sectionId)
  const setSection = usePrefs((p) => p.setSection)
  const saveStatus = useGradebookState((s) => s.saveStatus)
  // When it was last written, which is what makes the line below start over on a save
  // that changed nothing.
  const lastSavedAt = useGradebookState((s) => s.lastSavedAt)
  const canUndo = useGradebookState((s) => s.history.past.length > 0)
  const canRedo = useGradebookState((s) => s.history.future.length > 0)
  const undo = useGradebookState((s) => s.undo)
  const redo = useGradebookState((s) => s.redo)

  const sections = selectSections(gb)
  const current = sections.find((s) => s.id === sectionId) ?? sections[0]
  const shown = tabsFor(current)

  // Every other copy of the gradebook, so the line below can admit that one of them has
  // stopped and is waiting on the teacher.
  const kept = useDestinations((d) => d.kept)
  const lagging = needingTheTeacher(kept)

  const saveAndBackUp = useSaveAndBackUp()

  // The tabs left with something open on them, and the question asked before a change of
  // class throws one away.
  const unfinished = useUnfinished()
  const [leaving, setLeaving] = useState<Leaving | undefined>(undefined)

  return (
    // print:hidden by name rather than by shape. The print stylesheet used to reach this
    // with header[class*='border-b'], which also matched the header at the top of a report
    // card -- so the one page a teacher prints came out with no student name on it.
    // min-h rather than h: the bar is one line tall until the tabs wrap, and then it grows
    // by the second line of tabs.
    <header className="bg-card flex min-h-12 flex-none items-center gap-4 border-b px-4 print:hidden">
      {/* The mark alone, without the word. The lockup stood here and took about 180px of
          the row; the tabs need that width, and the window title and the installed app
          both carry the name.

          The drawing carries its own title, so this is named to a screen reader without a
          label here. */}
      <Mark className="text-primary size-7" />
      {current !== undefined && (
        <Select
          value={current.id}
          onValueChange={(v) => {
            const to = SectionId.parse(v)
            // A tab left with something open on it does not come along to another class.
            // The one on the screen does, so it is not asked about -- except for a part
            // of it that is off the screen, which does not come along either.
            const waiting = shown.find((t) => leftUnfinished(unfinished, t.key))
            if (waiting === undefined) {
              setSection(to)
              return
            }
            setLeaving({
              tab: waiting.label ?? '',
              body: shell.keptTab.leaving.changingClass,
              confirm: shell.keptTab.leaving.changeClass,
              goBack: () => {
                setView(waiting.key)
              },
              act: () => {
                setSection(to)
              },
            })
          }}
        >
          {/* As wide as the class name up to a cap, past which the name is cut with an
              ellipsis. The grade level is in the open list and not here, so the trigger
              spends its width on the name. */}
          <SelectTrigger size="sm" className="max-w-52" {...anchor('class-picker')}>
            <SelectValue>
              <span className="truncate">{current.name}</span>
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {sections.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.name}
                {s.gradeLevel !== undefined && (
                  <span className="text-muted-foreground"> · {gradeLevelLabel(s.gradeLevel)}</span>
                )}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {/* The one thing in this bar that may shrink. Everything to the right of it -- Undo,
          Redo, Backup, Settings -- is a button that refuses to shrink, so on a narrow
          window the tabs wrap onto a second line rather than Settings falling off the
          clipped edge.

          It takes the leftover width as well, which is what holds the buttons to the right
          edge. A spacer between the two did that before, and being a flex child of its own
          it took a gap on each side: 40px of nothing between the last tab and the first
          button, even on a window narrow enough that the tabs were already scrolling. */}
      <TabStrip tabs={shown} view={view} onPick={setView} unfinished={unfinished} grow />
      <AskBeforeLeaving
        pending={leaving}
        onDone={() => {
          setLeaving(undefined)
        }}
      />
      {/* Four things about the gradebook itself rather than about a class, and one
          name across all of them: what has been saved, the way back from a mistake, the
          way forward again, and the copy that leaves this machine. A stop about one of
          them is a stop about all four.

          Symbols rather than words, which is what a toolbar of one-idea buttons can be
          without asking a teacher to read it every time. The tabs stay words: those name
          parts of a gradebook, and no glyph says "report card". Each button still carries
          its word as its name and on its hover, so nothing here is a guess.

          Held together in a group of their own, close, rather than strung out along the
          bar at the spacing that separates the lockup from the class from the tabs. That
          spacing is there to say those are different things; between one-idea buttons
          that all answer to the same name it only reads as a bar that will not end, and
          it was taking 75px the tabs could have been using. */}
      <div className="flex flex-none items-center gap-1">
        <span {...anchor('top-bar-save')}>
          <SaveIndicator status={saveStatus.kind} savedAt={lastSavedAt} lagging={lagging} />
        </span>
        <ToolButton
          label={shell.topBar.undo}
          disabled={!canUndo}
          anchorProps={anchor('top-bar-save')}
          onClick={undo}
        >
          <Undo2 />
        </ToolButton>
        <ToolButton
          label={shell.topBar.redo}
          disabled={!canRedo}
          anchorProps={anchor('top-bar-save')}
          onClick={redo}
        >
          <Redo2 />
        </ToolButton>
        {/* Plain, like Undo and Redo beside it. It was outlined, which gave it a filled
          panel of its own in a row of bare icons and made it look like the one thing up
          here a teacher was being asked to press. */}
        <ToolButton
          label={shell.topBar.saveAndBackUp}
          variant="ghost"
          anchorProps={anchor('top-bar-save')}
          onClick={saveAndBackUp}
        >
          <Save />
        </ToolButton>
        {/* Apart from the tabs on purpose. Those are the views of a class; this is about
          the app, and putting it among them would say it was one more way to look at the
          gradebook rather than where the app itself is set up. */}
        <ToolButton
          label={shell.topBar.settings}
          variant={view === 'settings' ? 'secondary' : 'ghost'}
          anchorProps={anchor('settings-button')}
          onClick={() => {
            setView('settings')
          }}
        >
          <Settings />
        </ToolButton>
        <InstallButton />
      </div>
    </header>
  )
}

// One of the symbols at the end of the bar.
//
// The word is the button's accessible name and its hover both, which is the whole of what
// makes a glyph safe to use here: a teacher who does not recognize the arrow can find out
// by resting on it, and a screen reader still reads "Undo" rather than an icon's name.
//
// The hover needs the wrapper because these switch off. Undo and Redo are disabled far more
// often than not -- Undo is disabled the moment a gradebook opens -- and a disabled button
// has `disabled:pointer-events-none`, so it reported no hover and the grayed arrow was the
// one symbol up here that could not tell a teacher what it was.
function ToolButton({
  label,
  children,
  variant = 'ghost',
  disabled,
  anchorProps,
  onClick,
}: {
  label: string
  children: React.ReactNode
  variant?: 'ghost' | 'outline' | 'secondary'
  disabled?: boolean
  anchorProps?: ReturnType<typeof anchor>
  onClick: () => void
}) {
  return (
    <HoverHint hint={label} wrapper>
      <Button
        variant={variant}
        size="icon-sm"
        aria-label={label}
        disabled={disabled}
        {...anchorProps}
        onClick={onClick}
      >
        {children}
      </Button>
    </HoverHint>
  )
}

// A copy that has stopped and will not start again without the teacher, or nothing.
//
// Only that one. A copy that is merely behind -- Google Drive waiting out its few minutes,
// or a network that is not there yet -- puts itself right without anyone doing anything,
// so saying so up here is a line that appears, alarms, and goes away again on its own.
// Settings lists every copy with its own status, which is the right place for a state that
// is only worth knowing if you went looking.
//
// One line rather than one per place, because this is a glance and not a report.
export function needingTheTeacher(kept: readonly Destination[]): Destination | undefined {
  return kept.find((one) => one.status.kind === 'needsYou')
}

function laggingLabel(one: Destination): string {
  return shell.topBar.copyNeedsYou(settings.copies.placeName(one.where))
}

// How long "Saved" stays up before it fades. Long enough to be read by someone who looked
// up because they pressed something, short enough not to become part of the furniture.
const RESTFUL_FOR_MS = 3000

function SaveIndicator({
  status,
  savedAt,
  lagging,
}: {
  status: 'saved' | 'dirty' | 'saving' | 'failed'
  // When it was last written. Watched rather than only read, because it is what moves when
  // a teacher presses Ctrl+S on a gradebook that had nothing to write: the status does not
  // change, so without this the line they pressed for never came back.
  savedAt: Instant | undefined
  lagging: Destination | undefined
}) {
  // The teacher's own work being safe is the thing they asked about, so it is said first
  // and on its own -- even when a copy elsewhere is stuck.
  //
  // It used to be the other way round: a copy needing them replaced this line for as long
  // as it stayed stuck, so a teacher signed out of Google Drive pressed Ctrl+S and never
  // saw the word Saved at all. Their marking was safe on this computer the whole time,
  // which is precisely what they were asking.
  //
  // The stuck copy is not dropped. It takes this spot once the reassurance has faded,
  // which is the moment the line has nothing better to say.
  const saved = status === 'saved'
  // Which save has been up long enough to fade, rather than a plain yes or no.
  //
  // Faded is then derived: the moment recorded here stops matching as soon as the
  // gradebook is written again, so the line comes back on its own with nothing having to
  // push it back. A boolean needed resetting at the top of the effect, which is a
  // synchronous setState in an effect and a cascade of renders on the typing path.
  const [fadedFor, setFadedFor] = useState<Instant | undefined>(undefined)
  const faded = saved && savedAt !== undefined && fadedFor === savedAt
  const aboutTheCopy = faded ? lagging : undefined
  const urgent = status === 'failed' || aboutTheCopy !== undefined

  // Shown from the start again every time the gradebook comes back to rest, or is written
  // afresh, so the reassurance follows the work rather than appearing once. The moment is
  // watched as well as the status because pressing Ctrl+S on a gradebook with nothing to
  // write moves only the moment.
  //
  // Reset here rather than by remounting the whole indicator on a key. Autosave records a
  // new moment every half second while a teacher types, and a key would tear this subtree
  // down and rebuild it -- with its effect and its timer -- on each of them, which is the
  // one time the app should be doing nothing at all.
  useEffect(() => {
    if (!saved || savedAt === undefined) return
    const timer = setTimeout(() => {
      setFadedFor(savedAt)
    }, RESTFUL_FOR_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [saved, savedAt])

  return (
    <span
      className={
        // Faded rather than removed. Taking it out of the bar would shuffle every button
        // beside it sideways three seconds after each save, and the tour points at this.
        'flex items-center gap-1 text-xs transition-opacity duration-700 ' +
        (urgent ? 'text-destructive ' : 'text-muted-foreground ') +
        // Only the reassurance fades, and only once there is nothing waiting behind it.
        // A copy that needs the teacher takes this spot rather than fading away with it.
        (faded && aboutTheCopy === undefined ? 'opacity-0' : 'opacity-100')
      }
    >
      {saved && aboutTheCopy === undefined && <Check className="size-3.5" />}
      {aboutTheCopy === undefined ? shell.topBar.saveStatus(status) : laggingLabel(aboutTheCopy)}
    </span>
  )
}
