---
title: Adding a tour stop
---

A feature that a teacher has to be told about gets a tour stop in the same change that adds the feature.
That is what makes the card reading "There is something new" true after an update rather than only after a first install: a stop nobody has read and nobody has waved away surfaces on its own, once, the first time the class it is about can show it.

## The four things a stop needs

Write the stop in `src/ui/tour/tours.ts` and its words in `src/copy/tour.ts`, keyed by the same id.

The id is permanent.
It is what "already read" is recorded against in `seenTourStops`, so renaming one replays it for every teacher and reusing one silences the stop that inherits it.

The tab it is on, as `view`, and the way of looking inside that tab as `layout` where the tab has more than one.
Grades, Benchmarks, Behaviors and Contacts each have a spreadsheet and a list and remember which they were left in; a stop pointing into the spreadsheet without saying so is a stop that vanishes for every teacher who left the tab on the other side.
Schedule has a day, a week and a month, and Setup has its rail rows: a stop on Setup names the row it is about, so that the runner opens it, and opens the Class group where the row is inside it.
`src/ui/tour/view-layout.ts` is the one place that knows how to put a tab into a way of looking, and a stop naming a way its tab does not have is ignored rather than written.

A stop naming a tab the class is not showing is dropped, centrally, in `satisfiableStops`.
There is nothing to add to a stop for that: a teacher can switch any tab but Setup out of their bar, and asking every stop to remember it would be a rule forgotten on the sixty-first.
What `when` is for is whether there is anything to point at _inside_ the tab.

What it points at, as `anchor`, added to the union in `src/ui/tour/anchors.ts` and spread onto the element with `anchor('name')`.
Several elements may carry the same name, and the spotlight covers the union of them, which is how a row of four filters is pointed at as one control.

A `when` predicate, unless the stop can always be shown.
This is what keeps a stop about a feature the class does not use quiet instead of nagging, and what makes it surface by itself on the day the class turns that feature on.

## The walk, and a tab's details

A stop marked `detail` is left out of the walk through the app and shown only by the question mark on its tab.

The walk is meant to be taken in one sitting, so it stays one: what each tab is for, and the one or two things a teacher does on it.
Everything else about a tab — its second layout, the columns down the side and along the foot, each row of a rail — is written as a stop too, marked as a detail, and read when a teacher stops on that tab and asks.
They are ordered among the walk's own stops in the order they are read from that button, so the walk is what is left when the details are taken out rather than a list kept somewhere else.

The offer counts the walk only.
A detail added later never raises a card announcing itself, which is what lets a tab be covered thoroughly without the app asking to be read.
A stop that a teacher genuinely should be told about is not a detail.

## Groups

The tour is a group per tab.
Each group opens with the stop marked `intro`, which points at that tab's own button in the strip.
A new stop joins an existing group by sitting under that tab's other stops; a new tab needs a new intro stop as well, pointing at the button `tabAnchors` names for it.

An intro's `when` must be no stricter than the stops beneath it, or a tab is introduced and then found to have nothing to show.
`tests/ui/tour-steps.test.ts` holds that, along with one intro per tab and words for every stop.

## What reads the groups

The question mark on a tab runs that tab's group alone, numbered from one, details included.
Any tab with a toolbar should carry one, on both of its layouts where it has two.

The offer runs the stops it counted as new, each behind its group's intro, so a stop raised on its own still arrives with its tab named.
It counts the walk only, so marking a stop as a detail is also deciding it will never be offered.

## Checking it

`pnpm vitest run --maxWorkers=2 tests/ui/tour-anchors.test.tsx` renders each tab and fails if a stop names an element nothing on it draws.
`node scripts/tour-walk.mjs` walks every stop in a real browser and reports cards off the window, cards covering what they point at, and spotlights that landed on nothing.
