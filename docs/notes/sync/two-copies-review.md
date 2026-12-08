---
title: Adversarial review of bringing two copies together
---

Findings from a five-part adversarial review of the three-way merge, on branch `three-way-merge`.
Each was reproduced against the real code unless marked otherwise.
Kept because the fixes span four branches, and because the reasoning behind each is worth more than the diff that carried it.
Every finding below now says what became of it.

## Live when this was written, all three fixed

**The order rule never compares the two new orders to each other.**
`everyOrder` tests each side against the ancestor and asks whenever both moved, so two computers that arrange a roster the same way raise a question whose two answers produce a byte-identical document.
Since `file-repository.ts` accepts only `together`, that spurious question downgrades a clean merge to the whole-document prompt this feature exists to retire.
Fixed by refusing to raise any question whose two answers reach the same result.

**The standards order is scoped by class, and the teacher drags within a subject.**
`ORDERED_LISTS` says `within: 'sectionId'`, which matches where the number is assigned and read, but `standards-panel.tsx` reorders one subject's tree at a time.
Reorder math on one computer and reading on the other and one of the two drags is discarded with nothing said.
Fixed to `subjectId`.

**A question can be asked twice.**
`raise` is called once per repair round and nothing dedupes by key.
Fixed in `onePerThing`, which asks each key once whatever raised it — and exempts the two kinds that own the rows they name, because they are what put those rows in the set to begin with and were otherwise suppressing themselves.

## Latent: reachable when the question interface ships

The interface has shipped, so everything in this section is now live.
A place reports `needsTheTeacher` with the differences and the copy it read, rather than refusing; the notice says how many are left and opens a panel; each answer is recorded, and the last one carries the whole set back into a fresh comparison, which is what applies it.
Nothing is half-applied at any point, which is what lets an answer be a comparison rather than a patch — and what lets a teacher settle one difference, keep marking, and come back to the rest.

Two things the panel needed that the merge did not.
An order question names a scope and carries no rows, so comparing row by row found every row identical — `sortOrder` is not compared — and the panel offered a choice between two orders with nothing under it; `theRowsInThatOrder` gives the interface the rows in one copy's order.
And a question about the gradebook's own name is in no row at all, so both names had to be read from the two documents directly.

The copy from the place travels with the differences for the same reason: a question about a mark that cannot say what the two marks are is not one a teacher can settle.

The rest of this section is kept as the record of what was fixed before any of it could be reached.

**Accepting a removal deletes rows the app itself would keep.**
`everyThingLeanedOn` implements "accept the removal" as deleting every row that leans on the removed one.
The app does not work that way, and `removeStandard` is the proof: it re-points a child standard to its grandparent, strips the tag from every assignment and benchmark and keeps them, and deletes only the standard.
So answering a well-posed question could delete a piece of work, a behavior record that `removeAntecedent` expressly refuses to delete, or a finalized report card with its handwritten comments.
Fixed by recording on each reference what honoring a removal does to a row that leans on it.

**Answering every question could still end in the whole-document choice.**
Deleting the leaning rows un-repaired the document, the next round restored them, and the two rules oscillated until the ten-round bound expired with a dangling reference.
Dissolved by the same fix.

**The ten-round repair bound is a cliff rather than a slope.**
A chain of nested standards deeper than eleven, each removed one level at a time, exits the loop with a dangling parent and falls back to the whole-document choice.
Not realistic, but it degrades badly rather than gracefully.

**Idempotence does not hold across a removal that was answered.**
Re-running against the merged document raises the same questions again, because a restored row equals its ancestor and reads as "removed there, untouched here".
Stable given the same answers, so the answers have to be kept until the agreed copy advances.

## The sync core, not the merge

All three are fixed on `sync-core-data-loss`, each with a test that fails against the behavior it replaced.
Kept here because the reasoning is worth more than the diff.

**The mark now records what was applied, not what was downloaded.**
Reading a file in Drive no longer says this computer has taken up what is in it; the repository says so, in `carryOut`, once it has resolved the answer.
So the paths that read and then declined to use what they read — a damaged file, a copy here that would not load, a version written by a newer app, two copies both moved on with the teacher not yet asked — leave the next write refusing rather than replacing another computer's afternoon.
`asItIsNow` had to forward the capability, the same trap `changedSinceLastSeen` fell into: that wrapper is the only thing the repository ever sees.

**A local file is gated like Drive.**
`browser-file` and `tauri-file` refuse a write where the file has moved since the app last looked, and only where there is a record to compare against — no record means a first save or a writable rebuilt by a rename, and refusing those would refuse a teacher.

**A refused write is no longer a disagreement.**
It says `movedOn`, which is a new kind and the reason the gate above is safe at all: reported as a conflict it would raise the choose-one-copy notice, and a place waiting on the teacher is neither written nor asked again — so the merge that would have settled it silently could never run.

**Flushing waits for a save in flight.**
It returned at once, so the comparison that follows read a copy predating the last keystroke, which looks exactly like only the other computer having moved on.
Bounded at three rounds, because a teacher typing steadily must not be able to hold a caller there.

The three findings below are what those fixes were written against, kept as the record of what each one cost.
They are not open; each is answered by the paragraph above it of the same name.
The line that used to stand here said they were still open, which was true when it was written and had been wrong for a while — a note about data loss that lies about what is fixed is worse than no note.

**The Drive mark records what was downloaded, not what was applied.**
`driveWritableFile.read()` marks the revision as seen, so any path through `whatIsThere()` advances it whether or not the answer is taken up.
The write guard added on this branch withholds a write only for a disagreement, so `readFailed`, `invalid`, `newerVersion`, a failed `take()` and any throw after the read all leave the place writable with an advanced mark — and the next beat overwrites the other computer with no notice at all.
The same sequence makes a write succeed over a file the app had just refused to write over because it was damaged.

**A local file is written with no check that it has moved.**
Drive refuses a write when the revision moved; a file on disk has no equivalent.
For a gradebook in a synced folder the next keystroke overwrites the other computer's copy, and the write re-stamps the file so the following pull finds nothing to bring together.

**`flush()` does nothing while a save is in flight.**
So a pull can compare a shadow copy that predates the last keystroke, classify a genuine two-sided divergence as merely newer there, and adopt the other side whole over a mark that was just typed.
The merge never runs at all.

**Two smaller ones, both fixed.**
Turning a place off left its disagreement notice on screen with both buttons inert, because `stopKeeping` cleared everything except the disagreement; it clears that too now, along with the record of what the two last agreed on, which described a pairing being taken apart.
And `turnOn` was the one entry point that did not clear a stale agreement record, so a newly chosen file could be adopted over newer local work; it clears it before the new file is read.

## Pair invariants: done, and without the second table

Handled on `duplicates-and-pairs`, and the declaration turned out to be unnecessary.

Rather than writing down which rows constrain each other — a second table beside the references, hand-written, and certain to drift the way the reference table nearly did — the validator is asked.
It already names the row it is unhappy about; the reference table already says what that row leans on; between them they give the rows that cannot both stand.
The set is narrowed to the complaining row plus the rows that came from the other copy, because a row changed on one computer alone was settled long before this, and a question about a mark and a scale must not quietly undo a subject renamed beside it.

What makes both answers safe is that each copy opened on its own, so a set taken from one side is a set that was valid somewhere.
The backstop stays exactly where it was: if the repaired document still will not parse, the teacher gets the choice they always got.

The reason has its own name, `doNotAgreeWithEachOther`, rather than being one more "changed on both" — it is a different sentence to a teacher, and the rows it names are settled together.

Finding this also caught a test that had been passing for the wrong reason: converting work to mastery levels leaves the other children's points marks out of range, so the ancestor itself would not open and no merge of it could ever be valid.
The assertion held while proving nothing about the rule it named.

## What the old declaration would have covered

The merge compares whole rows and takes a row whole from one side, so it cannot see an invariant that spans _two_ rows.
These are the three that reach a teacher.

- A mark entered on one computer and the score type changed on the other: a percent over one, or a level the shortened scale no longer has. The most reachable of all; entering marks in one place and fixing the assignment in another is an ordinary afternoon.
- A group of standards moved to another subject on one computer while a child in it is edited on the other: the parent and the child arrive from different sides and no longer agree about the subject.
- A test's ceiling lowered on one computer while a sitting's top band is widened on the other.

Each was refused by the backstop when this was written — safe, in that the teacher got the whole-document choice, and expensive, in that an afternoon of disjoint marking went with it.
All three are asked about now, by the mechanism the section above describes: the validator names the row it is unhappy about, the reference table says what that row leans on, and the pair is offered as one question.
The first is pinned by a test and shown on the cases page; the other two go through the same mechanism and are not separately pinned.

The table of which rows constrain each other was never written, and that is the finding: it would have been a second hand-written declaration, certain to drift from the rules it claimed to describe.

## Silent, and not refused

- ~~Two frameworks imported separately produce two frameworks and every standard twice.~~ Fixed: the app already answers "is this the same thing" in three places — a standards import matches by external id or by code within the subject, and `findOrCreate*` match by name within the class — and the merge now reads those rules from the other end. Only for rows the ancestor does not have, only where both computers added one, and everything that pointed at the one dropped is pointed at the survivor.
- ~~Vocabulary a teacher adds by name on both computers arrives twice.~~ Fixed by the same rule, over eight maps. Deliberately stricter than the app's own loose name matching: being loose is right when a teacher is told what matched and can say no, and here nobody is asked.
- Marks out of a total that was lowered on the other computer read as over a hundred per cent. Not an invariant, since extra credit is allowed, but a grade changes with nothing said.
- ~~Two rows added to one list on two computers keep the same `sortOrder`, so the tail of that list falls in whatever order the keys happen to sit in.~~ Fixed: a scope holding two rows on one number is renumbered, ties broken by id so that both computers reach the same order from the same two copies.
  Only where there is a tie, and the gaps a removal leaves are left in — closing them up would rewrite rows in a list neither computer touched, which is a difference to settle on the next round that nobody made.

## Every rule tried, not only written

Each rule above is settled by a line of its own, and a line written by hand and never tried is a line that can take the wrong copy's value with every other test still green.
So every one of them was mutated and the suite re-run: the renumbering of an order, the answer to a question about an order, each entry in the table of ordered lists and the scope it names, every value a gradebook keeps about itself, the key a question is recorded against, and the field count inside a nested value.
Nine of them passed under mutation and now do not.

Two of the tests that were meant to cover this covered nothing.
The sweep over ordered lists drove itself over the table it was checking, so an entry deleted from the table was an entry the loop stopped visiting; it is driven from the document's own maps now, and the table is consulted only for what each order is an order within.
And an assertion about which copy the `documentId` came from cannot fail, because two copies of one gradebook hold the same one by precondition — it was deleted rather than left reading like cover it does not give.

## Beyond the merge

~~A finalized report card is not the frozen account the code claims.~~
`subject-section.tsx` built its rows from the live standards tree and looked the snapshot up by id, so a standard deleted anywhere silently dropped a line from a card a parent already has — the line, not the numbers.
Fixed the way a benchmark snapshot was already right: `StandardSnapshot` keeps the code and the label, and the card prints a row for every frozen standard the tree no longer holds, after the ones it does.
Both fields are optional, so a card finalized before this keeps the old behavior rather than growing a nameless row, and where the line sat is not recoverable once the tree changed — the end of the list beats a guessed position.

The merge still counts a card as leaning on the standard, and the reference table still says the removal is refused.
That is now stricter than the renderer needs, and it is the safe side of the trade: relaxing it means re-deciding what a teacher is offered, which is the question interface's work rather than the renderer's.

~~The key-mismatch sweep at the end of `checkReferences` spreads seven maps into one object and reports a bare id as the path, so the merge's own refusal message can name a row without saying which map it is in.~~
Fixed, and the finding was half wrong: the coverage it left was in fact complete — seventeen maps have a named check of their own and the seven in the sweep were the rest — but nothing was keeping it that way, and which seven they were was written out by hand.
The sweep is driven from `ENTITY_MAPS` now, skipping any row a check above has already reported, so a map added to the schema is checked from the day it exists.
The path it reports is `[map, id]` like every other, which is the part the merge needs: it resolves a complaint to the row it is about, and a bare id is a complaint it cannot place.
