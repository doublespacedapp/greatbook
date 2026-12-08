---
title: What the Calendar tab should reuse
---

# What the Calendar tab should reuse

Taken before any of the tab's interface was written, so that a new screen adds words and
controls only where the app genuinely has none. Every row is something that already exists
and already has a settled shape.

## Words

`src/copy/common.ts` holds the nouns every screen shares. The Calendar tab needs
`student`, `students`, `subject`, `classes`, `name`, `all`, and `layout.*`; it should not
restate any of them. `all` is specifically "what a filter says when it is not filtering",
which is what the student filter's unfiltered state says.

New words for this tab live in `src/copy/schedule.ts`, and each one says in a comment
which existing word it was chosen against. `node scripts/copy-audit.mjs terms` lists what
the app already says.

## Controls

| Need                                 | Use                                                                                            |
| ------------------------------------ | ---------------------------------------------------------------------------------------------- |
| The bar over the pane                | `frames.tsx` `Toolbar`; `Page`, `PageHeader` and `Block` for the Setup panel                   |
| Which student the tab is narrowed to | `filter-select.tsx` `FilterSelect` — takes a label, options and a `tourAnchor`                 |
| Day / Week / Month                   | `layout-switch.tsx`, generalized; see below                                                    |
| Start and end of a block             | `time-field.tsx` `TimeField`, which exists because `<input type="time">` silently loses values |
| One date                             | `date-field.tsx` `DateField`; a range is `date-filter.tsx` `DateFilter`                        |
| Which students a block names         | `behaviors/name-chips.tsx` `NameChips` — "as many names as apply"; see below                   |
| Which classes share a day off        | `components/class-picker.tsx` `ClassPicker`; see below                                         |
| A label over a control               | `field.tsx` `Field`                                                                            |
| Adding a row to a list               | `add-row.tsx` `AddRow`                                                                         |
| Editing or removing a row            | `row-action.tsx` — row actions are pictures, navigation and primary actions are words          |
| A service's color and emoji          | `color-picker.tsx`, `emoji-picker.tsx`                                                         |
| Nothing to show yet                  | `empty.tsx` `Empty`                                                                            |
| Reordering services                  | `reorder.tsx` `DragHandle` + `hooks/use-reorder.ts`                                            |
| A list of services in Setup          | `list-columns.ts` — a list is not a table                                                      |
| Explaining an icon-only control      | `hover-hint.tsx`, and a hover is never the only place a fact appears                           |

## Three places the mockup diverges, and what to do instead

**Day / Week / Month must be the layout switch, not a new segmented control.**
`LayoutSwitch` is deliberately icons only, with the name on the hover and on the
`aria-label`, and it carries a trailing divider and leads the toolbar row. The mockup drew
a separate word-based segmented control, which is a second switch doing the same job.
Generalize `LayoutSwitch` to N choices where a choice may be an icon **or** a word, leave
its two existing icon call sites untouched, and let Calendar pass three words — for the
reason `tab-strip.tsx` gives about the tabs themselves, that no glyph says "week". Same
component, same geometry, same aria pattern; only the content differs, and the divergence
is one the file can explain.

**Which students a block names is `NameChips`, which has to move.**
It is already the right control and is already generic — it knows nothing about behaviors
except one `aria-label`, `behaviors.panel.remove`. Move it to `src/ui/components/` and take
that label from `common`, rather than writing a second multi-name picker. `NamePicker`
underneath it gives searching and add-what-was-typed for free.

**The class fan-out belongs in a panel, not in a bar.**
`ClassPicker` wraps itself in `Field label={common.classes}` because it is built to sit in
a panel's column of dropdowns, and it draws nothing at all for a teacher with one class.
The month mockup put it inline in a selection strip, which is a third shape. A run of dates
picked in Month should open the same side panel the rest of the app uses, with the picker
in its column.

## Patterns that are rules rather than components

- A tab's create action carries a plus, is reachable from every layout, and is built once
  and handed to whichever layout is showing. `tests/ui/toolbar-actions.test.tsx` holds this.
- A button must not rename itself with state.
- Destructive actions are undoable with an undo toast rather than confirmed up front
  (`hooks/use-undo-toast.ts`).
- Headings map to a level: a `Page` is an `h2`, everything inside one an `h3`.
- Toolbar controls are one height; `Input` and `SelectTrigger` take `size="sm"`.
- A feature a teacher has to be told about gets a tour stop in the same change that adds
  it. See `adding-a-tour-stop.md`.
