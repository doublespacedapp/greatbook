---
title: Collaboration brainstorm
---

What it would take for several premium teachers to work in the same class.
Nothing here is built; this records the direction chosen on 2026-12-03 and the reasoning behind it.

## What the design inherits

One gradebook is one JSON file in the teacher's own Drive, found by appProperties (`src/premium/config.ts`, `src/store/drive-support.ts`).
There is no server of ours beyond the stateless token Worker in `token-service/worker.js`.
The Drive scope is `drive.file` only, so a file someone else shares stays invisible to the recipient's listing until they open it through the Google Picker or "Open with".
`src/domain/bring-together.ts` is a pure three-way merge built for one teacher's two computers used at different times, and it says so in its header.
Rows carry `createdAt` and `updatedAt` but no author, and `removals` notes carry no author either.
Premium is per device; binding a license to a Google account exists in `src/premium/identity.ts` but `src/premium/binding.ts` leaves it off.

## Who might collaborate

Co-teachers who both grade the same class, such as a general education and a special education teacher.
A department sharing assignments, benchmarks and plans while keeping separate student data.
An aide, student teacher or substitute who enters scores or attendance but should not change weights or reports.
An administrator or coach who only reads.

## Decisions

The first case is co-teachers sharing one class.
That makes the class, not the gradebook, the unit that is shared, so a class must be able to live in its own file.
A teacher's gradebook becomes a personal file plus zero or more shared class files, and the store loads and merges several.

Simultaneous edits are handled by asynchronous merge, not locks and not real time.
The Drive file and the three-way merge stay; edits to different rows merge silently, and only the same cell changed on both sides asks.
Authorship, faster checks while someone else is active, and presence ("Mr. Chen is in Period 3 now") make those collisions rarer and easier to answer.
Real time would need a relay server of ours that student data passes through, plus a CRDT rewrite of the document model; revisit only if teachers report collisions as a real problem.

Each collaborator needs their own premium.
A free teacher who receives a share sees the class with editing turned off and an explanation, in line with paid features staying visible.

## Access through Drive

The owner shares the class file with the co-teacher's Google account from inside the app, using the Drive permissions API on a file the app created.
The recipient opens it once through the Google Picker, which grants per-file access under `drive.file`; after that it lists normally.
Drive's writer and reader roles enforce edit versus view without a server.
Finer roles, such as a helper who may enter scores but not change weights, can only be enforced in the app and are a convenience, not a security boundary.
Revoking removes the Drive permission; what happens to the recipient's local copy (removed at next check, or kept as a read-only snapshot) is still to decide.

## What stays per teacher

Preferences, layout, tabs, tour state and private notes on a student stay in each teacher's own file and never enter the shared class file.
Whether comments and report text are shared or per teacher is still to decide.

## Phases

1. Author on rows and on `removals` notes, as Google `sub` plus a display name from the existing `openid email` grant; a schema bump whose migration does not rewrite existing rows.
2. A class that can live in its own file, with the store loading a personal file and several class files and placing each change in the right one.
3. Share and open: the share dialog, the Picker for the recipient, and the free-recipient read-only state.
4. Presence and faster checks while another teacher has the class open, kept in the file's appProperties.
5. Merge rules for two authors: silent merge for different cells, a question naming who made each change for the same cell, and "changed by Ms. Rivera, 10 minutes ago" on a score's hover.

## Open questions

Whether the class file belongs to the owner's Drive for good, and what happens if the owner leaves the school.
Whether shared assignments in a class split from one with a `copyGroupId` keep their link to the owner's other classes.
What happens to the recipient's copy when access is revoked.
Whether comments and report text are shared.

## Verification for any of this

A two-identity walk built on the existing drive-sync fake, extended with permissions and a second account.
Merge unit tests in the style of the `bring-together` tests covering two authors on different cells and on the same cell, each mutation-checked, since jsdom shares localStorage between two simulated devices.
