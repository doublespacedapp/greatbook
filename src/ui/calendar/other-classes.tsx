import { Layers } from 'lucide-react'

import { calendar } from '@/copy'
import type { ElsewhereBlock } from '@/domain/compute'

import type { SectionId } from '@/domain/ids'
import type { Section } from '@/domain/schema'

import { HoverHint } from '../components/hover-hint'
import { Button } from '../components/ui/button'
import { Checkbox } from '../components/ui/checkbox'
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover'
import { anchor } from '../tour/anchors'
import { type DayWindow, blockBox } from './calendar-geometry'

// Which of the teacher's other classes are drawn behind this one's week.
//
// The question a per-class week cannot answer: a secondary teacher's Tuesday is five
// classes, and until now the tab could only show them one at a time. Everything else in
// the app is scoped to one class and stays that way -- this changes what is on screen and
// not what is in the document. The blocks that arrive are read-only and are counted in no
// total; see ScheduledDay.elsewhere.
//
// A button over a popover of checkboxes, which is what the grid's display menu already is:
// several answers at once, none of them required, and a toolbar that must not grow a row
// of switches. Not the ClassPicker from the panels, which holds the opposite rule -- it
// keeps at least one class chosen, because work has to belong somewhere, and here none is
// the ordinary answer.
//
// Absent for a teacher with one class. There is nothing to ask them.
export function OtherClasses({
  others,
  chosen,
  onChange,
}: {
  others: readonly Section[]
  chosen: readonly SectionId[]
  onChange: (ids: SectionId[]) => void
}) {
  if (others.length === 0) return null

  const on = others.filter((s) => chosen.includes(s.id))
  const toggle = (id: SectionId) => {
    onChange(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id])
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        {/* The count on the button, because the whole point of the control is that the week
            is showing more than the class in the picker above -- and a teacher who has
            forgotten they turned it on would otherwise read another class's blocks as
            their own. */}
        <Button
          variant={on.length === 0 ? 'outline' : 'default'}
          size="sm"
          {...anchor('calendar-other-classes')}
        >
          <Layers />
          {on.length === 0 ? calendar.others.button : calendar.others.showing(on.length)}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72">
        <div className="flex flex-col gap-2">
          <p className="text-muted-foreground text-xs">{calendar.others.hint}</p>
          {others.map((section) => (
            <label key={section.id} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={chosen.includes(section.id)}
                onCheckedChange={() => {
                  toggle(section.id)
                }}
              />
              <span className="truncate">{section.name}</span>
            </label>
          ))}
          {/* No button for turning them all off. Unticking the boxes is the same action,
              and it was a second control for what the list above already does. */}
        </div>
      </PopoverContent>
    </Popover>
  )
}

// One block from another class, on a day this class also has.
//
// Shared by the week and the day, which both draw them and had drawn them differently: the
// week put them in the right half of a track and the day drew them full width, behind its
// own blocks, where two names landed in the same pixels and neither could be read. One
// component, so the two cannot drift again.
//
// Always the right half rather than only where they clash, for two reasons. A borrowed block
// drawn full width sat exactly on top of this class's own -- which is what a teacher with two
// nine o'clock classes saw. And deciding per overlap would make the same block change width
// from one day to the next, which is harder to read than a lane that is always where you
// left it.
//
// This class's own blocks keep the full width, so its schedule stays the primary thing on
// the screen and its names stay on the left where nothing covers them.
// Nothing happens when one is pressed. It used to open the class that owns it, on the
// reasoning that a block is edited where it lives and a way through beats a dead end. But
// what a teacher is doing when they turn these on is reading their own day with the rest of
// their timetable behind it, and a press that swapped the whole app to another class threw
// away the day they were reading -- reachable by mis-aiming at a block they only wanted to
// see. The class picker in the top bar is the way between classes, and it is always there.
//
// A div rather than a button with nothing on it: a button announces itself to a screen
// reader as something to press, and there is nothing to press. The hover still names the
// block and its class, which is what a teacher wants off one of these, and a drag that
// starts over one still reaches the track underneath because the press bubbles.
export function Elsewhere({
  block,
  window,
  // How big the words are, which follows the room the view has. The week and the day scale
  // their text differently, so each passes its own rather than this picking one for both.
  words,
}: {
  block: ElsewhereBlock
  window: DayWindow
  words: { small: string }
}) {
  // Clipped to the hours on show, so a borrowed block reaching in from outside them starts
  // at the edge and keeps its class's name on screen. See boxIn.
  const box = blockBox(window, block)
  const height = box.height
  return (
    <HoverHint
      hint={[`${block.title} · ${block.className}`, calendar.others.from(block.className)]}
    >
      <div
        className="border-muted-foreground/40 text-muted-foreground bg-card/80 absolute overflow-hidden rounded-xs border border-dashed px-1 py-0.5 text-left"
        style={{
          top: box.top,
          height: height - 2,
          // The right half of the track. See the note above.
          left: '50%',
          right: 0,
          ...(block.color === undefined
            ? {}
            : { borderColor: `color-mix(in oklab, ${block.color} 55%, transparent)` }),
        }}
      >
        <div className={`truncate font-medium ${words.small}`}>{block.className}</div>
        {height >= 26 ? <div className={`truncate ${words.small}`}>{block.title}</div> : null}
      </div>
    </HoverHint>
  )
}
