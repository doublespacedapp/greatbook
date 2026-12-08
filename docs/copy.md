---
title: Copy
---

Every word the app says to a teacher lives in `src/copy`.
This document records why, the vocabulary the app holds itself to, and the rules a new entry follows.

## Why one place

Copy used to be written where it was displayed, which meant the same label was retyped in several files and drifted apart.
The app said "Choose a file" on one screen and "Pick a file" on the next, and there was no way to read what the app says without reading the whole app.

`src/copy` is not a fifth layer.
It is a leaf beneath all four: it imports nothing, and every layer may import it.
That is what lets a validation message in `src/domain` and a button label in `src/ui` come from the same table, which matters because they are read by the same teacher in the same sentence.

## The vocabulary

The app uses one word per idea.
Where two words meant the same thing, one of them was chosen and the other is no longer used.

Choose, not pick.
A teacher chooses a file, a folder, a scale, a grading period.

Add introduces something, and is the verb on every button that does.
New is only ever an adjective describing what something is, as in "3 new students", never an action.

Edit changes something that already exists.
Change is not used as a verb for this.

The four ways a thing can stop being somewhere are distinguished by what actually happens, because a teacher should be able to predict the consequence from the word:

- Delete destroys it. "Delete this class" leaves nothing behind.
- Remove takes it out of this list, and it still exists elsewhere. "Remove from bank" leaves the comment on the report card that used it.
- Clear empties a field but keeps the field. "Clear score" leaves the cell.
- Erase is only ever the whole gradebook.

Save and keep are genuinely different and both stay.
Save is writing the teacher's gradebook: their own file, their own edit.
Keep is maintaining a copy somewhere else, in Google Drive or a backups folder.
"Your gradebook is saved" and "a copy is kept in your Drive" are two different promises.

Show is the verb for making something visible.
Display is a noun, the name of the settings section holding color choices, and is not used as a verb.

List is the one stated exception to one word per idea.
It names the Lists tab, where a teacher keeps their own columns, and it also names the layout every data tab offers beside the grid — so the Lists tab has a List layout.
Both words are the ones teachers use for those two things, and renaming either would cost more than the collision does: the tab would be named something nobody says, or five other tabs would stop saying Grid and List.
The way out exists if it ever grates, because `WaySwitch` takes any number of choices and a choice may be a word rather than an icon, so this one tab can name its two shapes something else without touching the others.

## Say less

A heading and a labeled control explain themselves.
Most of what was written under them did not need writing, and gathering it into one place is what made that obvious: there was a subtext under almost everything, and read together they sounded like an app explaining itself to someone who had not asked.

A subtext earns its place only if it warns that something is destructive, prevents a mistake a teacher would otherwise predictably make, or states something they genuinely cannot infer from the label in front of them.
If it does none of those, it goes.
If it does one of them, it is one sentence.

Two sentences is almost always one sentence and an edge case.
Cut the edge case.

Placeholders are not examples.
A placeholder that reads `DIBELS oral reading fluency` or `4.NBT.B.5` teaches a format nobody asked about, dates as products change, and quietly suggests the field expects that particular thing.
An empty box beside a clear label is better.
Keep a placeholder only where it is the only label the control has, and give it a real label instead when you can.

A hint gives no reason.
"Up to 4 at a time so the lines stay readable" is "4 at most."

An empty state is `No X yet.` or `None in this range.`
It does not repeat the title above it or the name the title already carries.

Nothing is addressed to the teacher as conversation: no "we", no asides, no reassurance.

A failure is the one place that takes more words, and it still takes few.
A message that appears when a teacher may think they have lost their marking says what happened, whether the work is safe, and what to do, in one short sentence each.

## Labels are nouns

A heading, a card title, a column heading and a control label are noun phrases.
None of them is a clause opening with what, where, who, when, how or why: "Where the time goes" is "Time by subject", and "What it is", "When it happens" and "Who it is for" are "Block", "Time" and "Students".

A name or a grading period the title is about is not written into the title.
It follows it, joined by `bullets` the way every card joins them: "Time lost to behaviors · Maya · Quarter 1".
The title then reads the same down a screen of them, and the part that changes is at the end.

A button is a verb and a noun.

A tour card's title is the name of the control it points at, and its body is one sentence saying what the control does.

## What a hover may carry

A hover is never the only place a fact appears.
It cannot be reached from a keyboard or a touchscreen, and a control that is switched off never reports one at all, so anything a teacher needs in order to act belongs on the screen or in the element's accessible name.
`PaidOnly` states the same rule for the case that prompted it.

That leaves a hover three honest jobs: the full text of something the layout had to cut short, the name of a control that shows only a picture, and the detail behind a number that is already visible.

Hover text goes through one component, `HoverHint`, so that every one of them is the same card at the same size.
A hover that says more than one thing hands over its lines and lets the component stack them, rather than joining them with separators or newlines — a separator is what a native browser tooltip forced, and it is not a line break.

## Rules for an entry

The unit of copy is a whole sentence.
A sentence assembled from fragments in JSX cannot be translated and usually cannot even be read in the source, so a function returns the whole thing and the component renders one text node.

Parameters are data, never pre-formatted English.
A function taking `place: 'drive' | 'file'` can be translated; a function taking `place: 'in your Google Drive'` cannot, because another language may need a different case or word order for that phrase in each sentence it appears in.
This is the rule that matters most, and the one that is easiest to break by accident.

Markup belongs to the component.
`src/copy` holds strings, and lint enforces that it holds no JSX.
Where a sentence genuinely wraps markup around its middle, the entry returns a record of named parts and the component supplies the tags.

Case is not transformed at the call site.
`gradeLevel(3).toLowerCase()` is not translatable, so the catalog offers both forms instead.

Comments explaining why a wording was chosen live with the wording.
The argument for a sentence belongs beside the sentence, not in the component that happens to render it.

## What is not copy

The test is whether the string is written into the teacher's saved gradebook.
If it is, it is data, and it stays where it is.

`src/domain/defaults.ts` seeds a new gradebook with category names, scale levels, and quarter names, which the teacher then renames.
Translating those later must not retroactively rename anything in a gradebook that already exists, so they are domain decisions with migration weight rather than copy.

`src/domain/fixtures` is the sample class.
A sample class in another language is a different fixture with different names, not a translation of this one.

`src/ui/components/ui` is vendored from shadcn and kept identical to upstream so re-vendoring stays cheap.

`src/ui/lib/emoji.ts` is the emoji picker's own vocabulary: two hundred names and their search words, already one curated table in one file.
Moving it into `src/copy` would relocate a table that is already centralised without making anything more consistent, and its entries are search terms rather than sentences the app says.
A locale that needs it translates that file in place.

## Reading what the app says

`scripts/copy-audit.mjs` reads every user-facing string out of the TypeScript program.

    node scripts/copy-audit.mjs extract --out sites.jsonl
    node scripts/copy-audit.mjs terms --in sites.jsonl

`terms` groups values to show what is said in more than one place and what is said two ways.
That report is how the vocabulary above was settled, and it is how a later drift is found.

`diff` compares two extractions as multisets, which is how a change that was meant to move words without altering them proves it.

## Adding a locale

Nothing outside `src/copy` names English.
Entries are plain strings and functions returning strings, with no `as const`, so `typeof` an area is already the locale-independent shape: a second table is checked against it for missing keys, extra keys, and drifted parameters.

Adding a locale means moving the area files under `src/copy/en`, writing `src/copy/shape.ts` deriving the types, and making `index.ts` select rather than re-export.
`src/copy/format.ts` is already parameterized on locale through `Intl.PluralRules` and `Intl.ListFormat`, so plural categories and list punctuation follow.

A locale change reloads the app, because areas bind at module evaluation and data tables built at module scope capture them.
That is a deliberate trade: it saves every call site from a hook.
