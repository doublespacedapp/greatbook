---
title: Consolidation backlog
---

Wording the move into `src/copy` found and did not change, less what the text pass recorded under `docs/notes/copy/text-pass/` has since settled.

Everything here is a wording change, so each one will break the tests that assert it.

## One idea, two words

_Lasted_ is said three ways for one fact in behaviors: the field label is "Lasted (minutes)", the row reads "lasted 12 min", and the log row reads " · 12 min" with no verb.

## Punctuation and case that drifted

Empty states that sit side by side and end differently: "No scored work yet." and "No results yet." take a full stop, "No benchmarks yet" does not.

"extra credit" and "Extra credit" live in different areas (`assignments` and `grid`) because they were found in different places.
`copy.md` says the catalog offers both cases rather than transforming at the call site, but both forms belong in one area.

`grid.cellMenu.missing` / `excused` duplicate `scores.hover.missing` / `excused`.
They were kept apart on the argument that a menu item and a hover gloss are different sentence positions; worth a decision either way.

## Structure worth merging

`behaviors.weekdayInitials` is a second Sunday-first weekday array; `dates.ts` already has the long names and should hold both.

`trends.mode.student` / `mode.class` ("One student" / "Whole class"), `trends.column.date` ("Date") and `classAverage` are shared inside the trends tab only.
They become `common` material the moment a second tab wants them.

## Strings that name navigation

`trends.benchmarks.none.body` says "in the Benchmarks tab", and several empty states say "in Setup".
Tab names written inside sentences drift silently when a tab is renamed.
Naming the tab from `common` would tie them together.

## Not a wording change, but noted

`kindLabel` in `src/ui/behaviors/kind-color.ts` is dead code: nothing calls it.
It was pointed at the catalog rather than deleted, because deleting is not a copy move.
