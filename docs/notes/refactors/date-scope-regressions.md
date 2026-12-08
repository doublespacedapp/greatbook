---
title: Regressions expected from date scopes and inferred grading periods
---

Written before implementation, from reading the code rather than from running it.
Two changes are in scope: replacing every grading-period filter with a date range, and removing `Assignment.termId` so an assignment's grading period is inferred from its due date.

Severity is about how likely a teacher is to be misled without noticing, not about how hard the fix is.

## From removing `Assignment.termId`

One fact makes this safer than it first looks: `dueDate` is required on every assignment (`src/domain/schema/work.ts:38`), so inference always has an input.
There is no "no date, no period" case to handle.

### R1. Work due outside every grading period counts in no period (high)

Grading periods do not tile the calendar and nothing requires them to.
The defaults (`src/domain/defaults.ts:66-70`) leave Jan 23-24 and Mar 27-28 uncovered, plus everything before Sep 1 and after Jun 15, and teachers edit these freely for spring break or summer school.

Today `termId` guarantees every assignment counts in exactly one period.
After the change, an assignment due in a gap is excluded from that period's course grade, from its report card, and from the grid whenever a period is chosen.
It still appears under All dates, which is what makes this quiet: the work exists, the teacher can see it, and the grade simply does not include it.

This is the regression most likely to produce a wrong number that nobody questions.

Recommended mitigation: an integrity check listing assignments that fall in no grading period.
The mechanism already exists (`src/domain/schema/gradebook.ts`, which currently checks the opposite, that an assignment's term exists and belongs to its class) and the copy conventions for it are in `src/copy/integrity.ts`.
That check should be part of this work, not a follow-up.

### R2. Overlapping grading periods double-count (medium)

Nothing validates against overlap, and the behaviors and contacts selectors explicitly allow for it: "Periods that overlap or abut contribute the same day once" (`src/store/selectors/behaviors.ts:101`).

Today an assignment belongs to exactly one period because it names one.
After, work due on a date two periods share counts in both periods' grades and appears on both report cards.
The same integrity check covers this.

### R3. Editing a period's dates silently re-files work and moves grades (medium-high)

Today, correcting Quarter 1's end date from Oct 31 to Nov 4 moves nothing.
After, every assignment due Nov 1-4 moves from Q2 into Q1, and both quarters' course grades change, as do both draft report cards.

Finalized report cards are safe: they snapshot their computed numbers (`ReportCard.subjects[].computed`, `src/domain/schema/report-card.ts:54`), and only drafts recompute live.
That limits the damage considerably.

The new behavior is arguably the more correct one, since the dates are the definition now, but it is new, and it happens with no warning at the moment a teacher fixes a typo.

### R4. Pinning work to a period other than its due date is no longer possible (medium)

The case this removes: a project set before a break and marked after it, which a teacher wants counted in the earlier period.
There is no workaround except changing the due date, which misrecords when the work was actually due.

This is the capability being deliberately traded away for the simpler model.

### R5. Copying an assignment to another class loses its period matching (low)

`matchingTerm` (`src/store/actions/work.ts:170`) currently matches the destination class's period by name first, then by date, then falls back to the first period.
The whole function goes away: a copied assignment keeps its due date and its period follows from that.

Simpler and more predictable, but a class whose periods are named the same and dated differently no longer has its names honoured.

### R6. Bundle import stops silently discarding assignments (improvement)

`src/domain/transfer/class-bundle.ts:377` currently does `if (subjectId === undefined || termId === undefined) continue`, dropping the assignment without a word when its period cannot be mapped into the destination class.
Removing `termId` removes that path, so importing a class into one with a different calendar keeps its work.

### R7. Files written by the new build cannot be opened by older builds (expected)

`SCHEMA_VERSION` goes 8 to 9, and by deliberate design an older build refuses a newer document rather than opening and re-saving it without the parts it does not understand (`src/persistence/migrations/index.ts:29-40`).

Bundles exported by older builds still import: they are at `CLASS_BUNDLE_FORMAT = 3` and zod strips the now-unknown `termId`.

This matters for the live-teacher situation specifically: a teacher who opens their gradebook in a build with this change cannot go back to an earlier build afterwards.

### R8. The assignments list's grading-period column and sort become derived (low)

`assignments-view.tsx:311` reads `gb.terms[a.termId].name` and its `grading` sort reads `terms[...].sortOrder`.
Both become a date-to-period lookup, and the cell is empty for work that falls in a gap, which is R1 made visible: a small mercy, since it is the one place a teacher might spot it.

## From the filter and UI changes

### R9. The behaviors and contacts lists stop showing the whole year by default (medium)

This follows from a confirmed decision, but it is a genuine regression and the one I would revisit.

Both lists deliberately carry no period filter today, and both say why in their own words: "a teacher reading this is preparing for a meeting, and the child they are meeting about may have left the class in November" (`src/ui/contacts/contact-list.tsx:33`, and the same at `behavior-list.tsx:40`).
Defaulting them to the current period means a teacher preparing for a conference sees a partial history and has to know to switch to All dates.

The grids have a real reason to default to one period, since a year is around two hundred day-columns.
The lists have no such cost, because they render only the records that exist.

Suggestion: default the grids to the current period and the lists to All dates.
That is still one control behaving consistently; only the starting value differs, and per-tab defaults are already part of the design for Benchmarks.

### R10. Classes with no grading periods lose their setup prompt on two tabs (low)

`behaviors-view.tsx:147` and the contacts equivalent currently show a "no grading periods, go to Setup" screen.
Once a date filter works without periods, the tab works and the prompt goes.
A teacher who has not set periods up loses that nudge on those two tabs; Setup still shows it.

### R11. A stored period choice freezes as dates (low)

A period is stored as `{ start, end }` and labeled by matching those against the class's periods.
Edit that period's dates afterwards and the stored filter no longer matches, so it shows as a custom range with the old dates rather than following the period.
Visible, harmless, and the cost of not storing a term id.

### R12. One shared filter shape risks a filter on one tab narrowing another (low, avoidable)

Merging `GridFilters`, `BehaviorFilters`, `ContactFilters` and `BenchmarkFilters` into one shape must keep the per-tab keys separate.
Only the date scope is shared, as it is today; search text and each tab's own dropdowns stay per-tab.
Worth stating in the store's comments, because the shared object is exactly where this would go wrong.

### R13. Trends charts change shape (low)

The x-axis currently starts at `term.startDate` (`trends-view.tsx:146`).
Under All dates it will span every period plus any dated record outside them, which is wider than today's axis, so existing charts will not look identical.

### R14. Flattening the log selectors moves grouping into render (low, measure it)

`selectBehaviorLog` and `selectContactLog` return days pre-grouped and memoized.
Flattening them and grouping in the component moves that work into each paint.
There is a cost benchmark in `tests/domain/grid-cost.bench.test.ts` worth extending rather than assuming this is free.

### R15. Report cards are where R1 and R2 surface in print (high, consequential)

`reportCardSummary` currently selects by `assignment.termId !== termId` (`src/domain/compute/report-card.ts:70`) and becomes a date-range query.
A gap in the calendar means work missing from a printed card; an overlap means work on two cards.
This is the same defect as R1 and R2, but on the artifact that leaves the building, which is why the integrity check is not optional.

## Tests that encode current behavior and must be rewritten, not deleted

`tests/domain/schema.test.ts` (assignment and term integrity), `tests/store/selectors.test.ts`, `tests/ui/grid-toolbar.test.tsx`, `assignments-list.test.tsx`, `behaviors.test.tsx`, `contacts.test.tsx`, `trends.test.tsx`, `behavior-trends.test.tsx`, `report-card.test.tsx`, `grading-periods.test.tsx`, the class transfer tests `tests/domain/class-import.test.ts` and `class-drafts.test.ts`, and `tests/persistence/legacy.test.ts` for the migration.

## Summary

The filter change is low risk and mostly additive.
Removing `Assignment.termId` is the change that carries real regressions, and they concentrate in one place: a grading period is now defined only by its dates, so any calendar with gaps or overlaps produces grades and report cards that quietly omit or double-count work.

Two things would make it safe rather than merely simpler.
An integrity check for assignments in no period and for periods that overlap, shipped with the change.
And a decision on R9, where I would default the lists to All dates and the grids to the current period.
