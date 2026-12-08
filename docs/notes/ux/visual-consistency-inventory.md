---
title: Visual consistency inventory
---

# Visual consistency inventory

A survey of every inconsistency found across the 97 files under `src/ui/`, taken on 2026-09-08 at commit `5128492`.
Each entry names the divergent sites and what they disagree about.
Nothing here is a fix; this is the list a fix pass would work from.

The counts come from parsing every JSX `className`, `<Button>`, and form-control tag in `src/ui/`, excluding the shadcn primitives in `src/ui/components/ui/`.

## What has been fixed

All nine items of the order of work below are done, on branch `ui-visual-consistency-inventory`.
The sections after this one are the survey as it was taken, kept as the record of what the state was; the counts in them are the before, not the after.

Edit and remove are a picture on every row, from one shared `components/row-action.tsx`, and the decision was symbols wherever a row acts on itself.
Navigation and primary buttons stay words.

The radius scale is coherent: surfaces are `--radius` and controls half of it, `rounded-xs` is declared, and the 53 bare `rounded` call sites that compiled to an off-token 5px now ask for the surface step by name.

`components/frames.tsx` holds the three boxes every screen is built out of — `Toolbar`, `Page` with its `PageHeader`, and `Block`.
The eight header bars are one component, so the two that had lost their stacking context, the Trends bar that had no minimum height, and the report card's `h-11 px-5` are all the same bar now.
Setup and Settings are one page shape, and `PanelHeader` moved out of `setup-view.tsx` under the name both use.

Settings had no heading elements at all — its sections were bold divs — so nothing could jump between them.
They are real headings now, and where a block is one switch the heading contains the label, so clicking the words still throws the switch.
Headings map to a level: a `Page` is an `h2`, everything inside one is an `h3`.

`Input` gained the two heights `SelectTrigger` already had, which is what let every toolbar control ask for `size="sm"` instead of a raw height; no call site writes `h-7`, `h-8` or `h-9` any more.
Five hand-rolled small buttons use the `xs` size that already existed and nothing used.

`trends/behavior-trends.tsx` matches its two siblings on rail width and padding, content padding, card frame, heading size, table style and chart label idiom, and gained the behavior, antecedent and kind filters the log already offered.

"Backup Now" was the app's only Title Case label.
`Add` drops its article at the five sites that carried one, matching the fifteen that never did, and a destructive dialog dismisses with `Cancel` everywhere rather than `Cancel` in Settings and "Keep it" in Setup.
`badge`, `separator`, `table` and `scroll-area` are gone.

Two things were found and deliberately left, both because they are behavior changes rather than styling:
`behaviors/day-panel.tsx` is a `Sheet` where its three sibling panels are inline `border-l` panels, and its "Done" button duplicates the close the `Sheet` already draws.
One arbitrary type size survives, `text-[0.6rem]` in `behaviors/behavior-grid.tsx`, and now carries a comment saying why: two lines have to fit in a 44px column header.

What a later pass could still take: the padding tail is 49 distinct utilities, and the extraction removed the duplicated copies rather than the one-off layouts inside panels, which is where the rest of it lives.

## Words versus symbols for the same action

This is the clearest split, and it separates screens that do the same job.

Removing a row from a list is a word in five places and an icon in three.
`setup/categories-panel.tsx:127`, `setup/subjects-panel.tsx:121`, `setup/students-panel.tsx:195`, `setup/grading-panel.tsx:336`, and `first-run/first-run-parts.tsx:80` all render a ghost button reading "Remove".
`setup/behaviors-panel.tsx:358` and `setup/grading-periods.tsx:123` render a `<Trash2 />` icon for the same job, in the same Setup tab, sometimes on an adjacent panel.
`benchmarks/band-editor.tsx:86` uses `<X />` for removing a band.

Editing a row is a word in four places and an icon in two.
`assignments/assignments-view.tsx:306`, `benchmarks/benchmark-list.tsx:206`, `benchmarks/benchmark-list.tsx:285`, and `setup/standards-panel.tsx:335` render "Edit"; `benchmarks/benchmarks-view.tsx:133` renders "Edit benchmark".
`behaviors/behavior-list.tsx:149` and `behaviors/day-panel.tsx:170` render a `<Pencil />` icon.

The behaviors list and the benchmarks list are the same shape of screen — a filtered list of records with a row-level edit and delete — and they resolve this question in opposite directions.

Closing a side panel is `<X />` in `grid/assignment-panel.tsx:172`, `benchmarks/benchmark-panel.tsx:139`, and `benchmarks/window-panel.tsx:110`, but `behaviors/day-panel.tsx:294` closes with a ghost button reading "Done" and no `<X />` at all.

## Action wording

Add actions disagree about the article and about whether the noun appears.
Bare "Add" appears at `setup/behaviors-panel.tsx:206`, `setup/behaviors-panel.tsx:298`, `setup/grading-periods.tsx:226`, `setup/standards-panel.tsx:158`, and `setup/students-panel.tsx:243`.
Article-less noun forms appear as "Add category", "Add subject", "Add benchmark", "Add assignment", "Add sitting", "Add standard", "Add under".
Article forms appear as "Add a class", "Add a grading period", "Add a level", "Add a band above".

Save actions read "Save", "Save and record another" (`behaviors/day-panel.tsx` and `contacts/contact-panel.tsx`, the second ending on a new record), and "Done" (`grid/assignment-panel.tsx:323`).

Destructive confirmations disagree on both buttons.
The confirming verb is "Delete the class" (`setup/class-panel.tsx:350`), "Remove it all" (`setup/subjects-panel.tsx:164`), "Erase everything" (`settings/settings-view.tsx:179`), "Replace everything" (`settings/earlier-copies-section.tsx:209`), and "Replace and restore" (`settings/settings-view.tsx:156`).
The dismissing button is "Keep it" in the two Setup dialogs and "Cancel" in the two Settings dialogs.

"Backup Now" (`shell/backup-reminder.tsx:83`, `settings/earlier-copies-section.tsx:163`) is the only Title Case label in the app; every other label is sentence case.

## Button size and variant

150 `<Button>` call sites, distributed as:

| variant / size              | count  |
| --------------------------- | ------ |
| outline / sm                | 35     |
| ghost / sm                  | 33     |
| outline / default           | 24     |
| default / sm                | 23     |
| default / default           | 16     |
| ghost / default             | 7      |
| ghost / icon-sm             | 5      |
| destructive / default       | 3      |
| outline / icon-sm           | 2      |
| link / sm, destructive / sm | 1 each |

94 buttons are `size="sm"` (h-8) and 50 are the unset default (h-9).
The default-size group is mostly dialog footers and the first-run wizard, where a larger button is defensible, but it also covers `settings/settings-view.tsx` (six buttons), `settings/copies-section.tsx:114`, `settings/tour-section.tsx`, `shell/loading.tsx`, `shell/two-copies.tsx`, and `setup/standard-editor.tsx` — inline page controls that sit one screen away from `size="sm"` equivalents doing the same job.

Within Setup, `setup/class-panel.tsx` uses `sm` for its five inline buttons and `default` for its dialog pair, while `setup/standard-editor.tsx` uses `default` for its inline Add/Delete pair.

Seven buttons hand-roll a smaller size instead of using the `xs` and `icon-xs` variants that `components/ui/button.tsx` already defines and nothing uses:

- `className="h-6 px-2 text-xs"` on `size="sm"` — `tour/sandbox.tsx:22`, `shell/backup-reminder.tsx:73,83,87`, `grid/standard-picker.tsx:29`
- `className="h-7 px-2 text-xs"` — `report-card/comments-bank.tsx:27`
- `className="h-auto p-0 pl-1 align-baseline text-xs"` — `settings/earlier-copies-section.tsx:141`

Two more restate a size the variant already supplies: `className="h-8 gap-1.5"` on `size="sm"` in `grid/display-menu.tsx:35` and `benchmarks/band-key.tsx:20`, and `className="h-9 …"` on the default size in `components/emoji-picker.tsx:37`.

## Corner radius

Four different radii are in use, and only one of them is the design token.

`--radius` is `4px` in `src/index.css`, and the `@theme inline` block derives `--radius-sm: calc(var(--radius) - 4px)`, `--radius-md: calc(var(--radius) - 2px)`, `--radius-lg: var(--radius)`.
The compiled stylesheet confirms what those resolve to:

- `rounded` is `0.25rem`, which at the app's `html { font-size: 20px }` is **5px**, and is not derived from `--radius` at all. 45 uses across 31 files, including every `bg-card` section frame in Settings and Setup.
- `rounded-lg` is **4px**, the token. Used only by `DialogContent`.
- `rounded-md` is **2px**. Used by `Button`, `Input`, `Textarea`, `SelectTrigger`, `PopoverContent`, `TooltipContent`.
- `rounded-sm` is **0px**, square. Used by `DropdownMenuItem`, `CommandItem`, `SelectItem`, and eleven app-level call sites including the bars in `trends/behavior-trends.tsx`.

So a card is 5px, a dialog is 4px, a button inside that dialog is 2px, and a dropdown item inside that button's menu is square.

`rounded-xs` in `components/ui/dialog.tsx:65` and `components/ui/sheet.tsx:71` resolves to `var(--radius-xs)`, which the theme never defines, so those two close buttons get no radius.

## Type scale

Headings do not map tag to size consistently, and the same visual level uses different tags.

| Site                                                                                                                                                             | Tag | Size      |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- | --------- |
| `first-run/first-run.tsx:355,405,627`                                                                                                                            | h1  | text-xl   |
| `settings/settings-view.tsx:74`                                                                                                                                  | h1  | text-lg   |
| `shell/loading.tsx:41`                                                                                                                                           | h1  | text-base |
| `report-card/report-card-view.tsx:256`                                                                                                                           | h2  | text-xl   |
| `setup/setup-view.tsx:90` (`PanelHeader`)                                                                                                                        | h2  | text-lg   |
| `trends/behavior-trends.tsx:130`                                                                                                                                 | h2  | text-lg   |
| `components/empty.tsx:19`                                                                                                                                        | h2  | text-base |
| `trends/trends-view.tsx:352,387`, `trends/benchmark-trends.tsx:223`, `tour/tour-offer.tsx:97`, `tour/tour-host.tsx:335`                                          | h2  | text-sm   |
| `setup/grading-panel.tsx:232`, `report-card/subject-section.tsx:83`                                                                                              | h3  | text-base |
| `setup/behaviors-panel.tsx:96,222`, `setup/class-panel.tsx:242`, `setup/grading-periods.tsx:61`, `behaviors/day-panel.tsx:202`, `trends/behavior-trends.tsx:196` | h3  | text-sm   |
| `behaviors/behavior-list.tsx:118`                                                                                                                                | h3  | text-xs   |

The Settings page top heading is an `h1` at `text-lg`; the Setup panel headings are `h2` at `text-lg`, in the same slot of the same layout.

Settings section titles are not headings at all — `settings/settings-view.tsx` and its section files use `<div className="text-sm font-semibold">` where Setup uses `PanelHeader`'s `<h2>`.

Body and secondary text is split between `text-xs` (165 uses, 46 files) and `text-sm` (154 uses, 50 files) with no rule separating them.
The same "description under a title" slot is `text-sm` in `PanelHeader` and every Settings section, and `text-xs` in the side panels (`grid/assignment-panel.tsx`, `benchmarks/benchmark-panel.tsx`, `benchmarks/window-panel.tsx`).

Two arbitrary sizes escape the scale: `text-[11px]` in `trends/behavior-trends.tsx` (chart axis labels, three uses) and `text-[0.6rem]` in `behaviors/behavior-grid.tsx`.

Weights are `font-semibold` (53), `font-medium` (30), `font-normal` (5). `font-medium` is used both for a de-emphasised heading (`behaviors/behavior-list.tsx:118`) and for emphasised data cells, so weight does not consistently signal hierarchy.

## Header bars

Six bars sit in the same position — the top of a pane, under the top bar — with five different geometries.

- `bg-card relative z-10 flex min-h-12 flex-none flex-wrap items-center gap-2 border-b px-4 py-1.5` — `grid/grid-toolbar.tsx:56`, `behaviors/behaviors-view.tsx`, `behaviors/behavior-list.tsx`, `benchmarks/benchmarks-view.tsx`. This is the intended pattern, copy-pasted verbatim rather than extracted.
- The same string without `relative z-10` — `assignments/assignments-view.tsx`, `benchmarks/benchmark-list.tsx`. The two that omit it are the two whose popovers could be overlapped.
- `bg-card flex flex-none items-center gap-3 border-b px-4 py-1.5` — `trends/trends-view.tsx`. No `min-h-12`, `gap-3` instead of `gap-2`, so the Trends bar is shorter than every other tab's bar.
- `bg-card flex h-11 flex-none items-center gap-3 border-b px-5` — `report-card/report-card-view.tsx`. 11 units tall against everyone else's 12, and `px-5` against everyone else's `px-4`.
- `bg-card flex h-12 flex-none items-center gap-4 border-b px-4` — `shell/top-bar.tsx`, the only one at `gap-4`.
- `flex h-12 flex-none items-center justify-between border-b pr-2 pl-4` — the three side-panel headers, consistent with each other.

`behaviors/behavior-trends.tsx` has no header bar at all where its two sibling trends views do.

Banner strips are three shapes: `bg-accent … h-9 … px-4 text-sm` (`shell/backup-reminder.tsx`, `tour/sandbox.tsx`), and `bg-card … px-4 py-2 text-sm` with no fixed height (`shell/install-banner.tsx`).

## Rails and panels

The left rails, all doing the same job of listing what the pane can show:

| Rail                               | Width | Padding | Gap    |
| ---------------------------------- | ----- | ------- | ------ |
| `setup/setup-view.tsx`             | w-52  | p-2     | gap-px |
| `report-card/report-card-view.tsx` | w-56  | none    | none   |
| `trends/behavior-trends.tsx`       | w-56  | p-3     | gap-4  |
| `trends/trends-view.tsx`           | w-64  | p-4     | gap-4  |
| `trends/benchmark-trends.tsx`      | w-64  | p-4     | gap-4  |

The right side panels: `w-85` in `grid/assignment-panel.tsx`, `w-96` in `benchmarks/benchmark-panel.tsx` and `benchmarks/window-panel.tsx`.
`w-85` is not on Tailwind's scale.

## Selected-state idiom

Four different ways to show which of a set of choices is active.

- Underline plus weight — `shell/top-bar.tsx:88`: `border-b-2 border-primary text-foreground font-semibold`.
- Filled pill plus color plus weight — `setup/setup-view.tsx:48`: `bg-accent text-primary font-semibold`.
- Filled pill plus color, no weight change — `components/layout-switch.tsx`: `bg-accent text-primary`.
- The shadcn `Tabs` primitive, with its own third look — `trends/trends-view.tsx`, `trends/benchmark-trends.tsx`, `trends/behavior-trends.tsx`, `grid/assignment-panel.tsx`, `setup/standards-panel.tsx`.

The top-level tab strip and the Setup rail are the two primary navigations and they look nothing alike.

## Control heights

Toolbar controls mix three heights against a default of `h-9`.

- `h-7` — `shell/top-bar.tsx:67` (class picker), `trends/trends-view.tsx:394`, `setup/classroom-import-dialog.tsx:338`, `first-run/first-run.tsx:583`.
- `h-8` — `components/filter-select.tsx:34`, `assignments/assignments-view.tsx:99,109,166`, `benchmarks/benchmark-list.tsx:59`, `report-card/report-card-view.tsx:131`.
- Unset `h-9` — 23 `Input`, 14 `SelectTrigger`.

The class picker in the top bar is `h-7`; the filters in the toolbar directly beneath it are `h-8`.

15 `Input` call sites pass `className="h-9"`, which is already the default, and three `SelectTrigger` call sites do the same.

Textarea minimums are `min-h-16`, `min-h-20`, `min-h-24`, `h-32`, and `h-48`, one per site.

## Spacing scale

47 distinct padding utilities across 46 files.
The long tail is where the drift lives: `p-2.5`, `p-5`, `p-7`, `p-8`, `px-7`, `pb-2.5`, `pt-5`, `pb-1.5`, `px-0.5`, `py-0.5` each appear once or twice.

Card frames are `p-4` in every Settings section and `px-5 pt-4 pb-2` in the two trends chart cards.
Page gutters are `px-6 py-5` in Setup and Settings, `p-4` in Trends and Benchmark trends, `p-5` in Behavior trends, `px-7 py-5` in the report card.

Gaps are better behaved but still carry singletons: `gap-2.5`, `gap-3.5`, `gap-7`, `gap-y-1.5`, `gap-x-4`, `gap-px`, `gap-0`.

Section separation in Settings is `mb-8` on every section except the last two in `settings-view.tsx`, which use `mb-8` and nothing.

## Behavior trends specifically

`trends/behavior-trends.tsx` is the newest view and diverges from its two siblings on every axis at once: rail `w-56 p-3` against `w-64 p-4`, content `p-5` against `p-4`, section gap `gap-7` against `gap-3`, heading `text-lg` against `text-sm`, axis labels `text-[11px]` against `text-xs`, and no `bg-card rounded border px-5 pt-4 pb-2` chart frame where the other two wrap each chart in one.
It also has no header bar.
Fixing this file alone would resolve a visible share of the Trends tab's inconsistency.

## Tables and numeric alignment

`tabular-nums` is applied at 44 sites and is used consistently in the grid, the trends tables, and the file-size column, so figures line up in most places.
The gap is the report card: `report-card/subject-section.tsx:187` (the grade `Input`) and its read-only counterpart at line 183 have neither `tabular-nums` nor a shared size.
The read-only span is `text-base`; the `Input` resolves to `md:text-sm`, so the same grade changes size when a card is finalised.

The three data tables use three styles.
`trends/trends-view.tsx:435` and `trends/benchmark-trends.tsx:281` agree with each other — wrapper `mt-3 w-full text-xs`, cells `py-1 pr-3`, numeric columns `text-right tabular-nums`, no rule under the header.
`trends/behavior-trends.tsx:393` uses `w-full max-w-xl`, cells `py-1` with no right padding, and `border-b` under the header row.

## Shared components that exist but are bypassed

- `components/empty.tsx` is used at 18 sites, but hand-rolled empty text remains at `trends/trends-view.tsx:266`, `trends/behavior-trends.tsx:290`, and `report-card/subject-section.tsx:88,151,261`, at three different sizes.
- `components/field.tsx` is used in the panels and trends rails but not in Setup, where `setup/standard-editor.tsx`, `setup/grading-panel.tsx`, and `setup/class-panel.tsx` compose `Label` plus control by hand.
- `setup/setup-view.tsx`'s `PanelHeader` is not used by Settings, which repeats its markup with a different tag and size.
- The toolbar string in the "Header bars" section is duplicated verbatim six times.
- `button.tsx` defines `xs` and `icon-xs` sizes that no call site uses; seven call sites hand-roll the same dimensions.

## Unused primitives

`components/ui/badge.tsx`, `components/ui/separator.tsx`, `components/ui/table.tsx`, and `components/ui/scroll-area.tsx` have no importers.
They are dead weight and a standing invitation to introduce a fifth card look.

## Suggested order of work

1. Settle the word-versus-symbol question for edit and delete, then apply it to the eight divergent sites. This is the only item a teacher would name unprompted.
2. Fix the radius scale in `src/index.css` so `rounded` is not off-token, and pick one radius for cards and one for controls.
3. Extract the toolbar bar, the Settings section frame, and the page gutter into components, which removes most of the padding tail by construction.
4. Fix the heading tag-to-size map and give Settings the same `PanelHeader` Setup uses.
5. Bring `trends/behavior-trends.tsx` in line with its two siblings.
6. Normalize control heights to one toolbar height, and delete the redundant `h-9` overrides.
7. Adopt the `xs` button size at the seven hand-rolled sites.
8. Settle the Add and destructive-confirm wording.
9. Delete the four unused primitives.
