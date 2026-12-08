# Reliability implementation

Baseline: 0.9.8 (`4cf03e8e`). Preserve local-first operation, portable JSON files,
and Windows/macOS/Chrome/Edge browser/PWA feature parity.

Product constraint: keep one visible `.greatbook.json` file in Drive. Do not introduce
user-visible revision files. Strengthen the current protocol; any app-managed alternative
requires a separate design review.

## Implemented

- Merge deduplication preserves same-side additions, compares meaningful content,
  and matches opposite-side additions one-to-one. Reference rewrites use the schema
  registry; matching text in names and comments is preserved.
- Working-copy flushes return explicit committed-document receipts or failures.
  Sync adoption, updates, close, and manual save consume the result. Failed or timed-out
  local writes keep the desktop window open; repeated close clicks cannot bypass it.
- Explicit destination writes wait for active reads/uploads and then save the current
  document. Background writes retain their existing cadence.
- Invalid and unsupported external documents remain protected. Browser and desktop
  adapters share `trackFileVersion`: reading bytes and accepting their version are
  separate operations. An unaccepted read cannot authorize an overwrite.
- IndexedDB checks a generation and writes the document in one transaction. Stale
  repository instances cannot save or clear over a newer committed generation.
- Browser windows hold one shared Web Lock before starting persistence or sync.
  Secondary windows wait at a non-editable gate; ownership transfers only after the
  first window's cleanup. Missing lock support fails closed. A reusable writer-session
  function owns acquisition, cancellation, background lifecycle and release.
- Autosave has a two-second maximum scheduling delay during continuous typing and
  also handles a document already dirty when it starts.
- Backups are read back and compared exactly before pruning. A failed directory listing
  cannot be treated as an empty folder, and failure to read an unreadable working record
  is not treated as having nothing to preserve.
- Footer summaries use the shared grid's visible-column window and offset.
- Pure domain tests run in Node. Application tests retain jsdom and their existing
  browser stubs.
- Pull-request CI checks the web build and Windows/macOS frontend and native tests.

## Follow-up: repeated conflict banners and recovery checkpoints

- Conflicted destinations remain registered and protected, including conflicts discovered
  during startup. Periodic checks can clear the question when canonical documents match
  exactly, without uploading or replacing the live document. Different documents remain
  blocked; invalid and unsupported documents are not automatically reconsidered.
- Comparisons invalidated by a local edit cannot publish a stale conflict question.
- Recovery checkpoints reuse the backup writer without updating the live document's
  backup-reminder timestamp. This prevents the checkpoint itself from invalidating a
  pending sync adoption. Normal manual and scheduled backups retain reminder behavior.
- Drive accepts only a successfully read revision, including empty files. A later failed
  read invalidates the previous read's acceptance token. Unavailable collision-recovery
  revisions remain unresolved instead of falling back to the latest upload.
- Latest-content downloads verify that Drive's revision and size remain unchanged
  during the download. A race invalidates the read; the next check can retry.
- Drive recovery-record read/write failures are surfaced. A record that cannot be read
  is not treated as absent; collision information survives in memory after a failed
  record write. Missed revisions are recovered even if the latest file becomes empty.
- Restore checks that the live document still matches the checkpointed revision before
  replacing it. Edits during checkpoint creation abort restore and remain on screen.

Final targeted verification: all 339 tests across eleven conflict/repository/banner/
backup/restore/Drive files passed together. TypeScript, targeted ESLint and formatting
checks passed. These reproduce concrete failure mechanisms;
the reported school incident has not been diagnosed against its original files.

### Follow-up: incomplete Drive upload verification

- Successful upload responses are recorded as pending verification before inspecting
  revision history. History failures cannot be interpreted as successful collision checks.
- Reads and write retries resume that verification, including after reopening. A detected
  overwritten revision enters the existing recovery path. Missing baseline/upload history
  and multiple intervening revisions remain blocked rather than discarding branches.
- Empty files with existing history use their exact revision as the comparison baseline.
- This does not close the interruption window between the remote upload and persisting
  its pending record, or guarantee history retention. A durable upload intent remains
  needed. Older app versions do not enforce the new pending field.

Verification: 346 tests across eleven safety files passed, including actual IndexedDB
record round trips, restart recovery, incomplete histories, blocked retries and recovery
of both devices' edits after a history outage. TypeScript, targeted lint and formatting passed.

Drive still uses mutable uploads; these changes do not implement immutable synchronization
or transactional restore.

### Follow-up: restore completion and overlapping requests

- All restore entry points await the shared working-copy flush before reporting success.
  Persistence failures return an error; the replacement remains in memory for a save retry.
- A per-store guard rejects overlapping restores through checkpoint creation and local
  save. Checkpoint exceptions become explicit failures and release the guard.
- Backup history exposes the underlying restore error and clears it after a successful retry.
- Publication still precedes persistence and clears undo history. This is a truthful
  completion barrier, not commit-before-publication or a fully transactional restore.

Verification: 157 tests across five restore/backup/store/sync files passed.

### Follow-up: recovery before starting over

- Settings and the load-error screen now start over through the same replacement helper
  as restore: checkpoint first, reject stale comparisons and overlapping replacements,
  then replace and await local persistence. Settings previously skipped the checkpoint.
- Settings disables reset confirmation and cancellation while the operation is pending.
  Checkpoint failures leave the original document in place and display the error.
- The publication-before-save limitation above still applies to reset as well as restore.

Verification: 65 tests across four store/UI files passed, including actual reset-button
interactions, delayed checkpoints, double clicks, failures and restore/reset overlap.

### Follow-up: local commit before publication

- Restore/reset now call the store's shared `replaceSaved` operation after checkpointing.
  It locks document mutation, waits for an older autosave, persists the candidate and only
  then publishes it. Failed saves retain the original document, undo history and save state.
  This supersedes the publication-before-save limitations described in the earlier chunks.
- Flushes, including ones already waiting on an old save, await the active replacement.
  Explicit destination saves also wait; background checks/writes stand down while locked.
- A non-dismissible saving dialog blocks editing surfaces. Store mutation guards protect
  callbacks already in flight, and undo shortcuts stand down. Browser close warnings cover
  the pending replacement even when the original document was saved.
- This is a local restore/reset boundary, not a transaction spanning every destination.
  Unifying all merge/adoption writes under the coordinator and durable native recovery
  remain separate work. Existing explicit recovery-copy waivers remain supported.

Verification: 260 tests across nine store/UI files passed; TypeScript, targeted ESLint,
formatting, web/PWA and desktop frontend builds passed. Native execution was not tested.

### Follow-up: coordinated incoming merges and adoption

- Periodic sync and startup/sign-in adoption use the same local commit boundary as
  restore/reset. Stale comparisons and competing replacements cannot enter the write.
- File repositories expose acknowledgment separately from local persistence. The coordinator
  commits and publishes incoming content first, then records destination agreement. A failed
  acknowledgment retains the successful local commit and reports the destination problem.
- Agreement writes no longer silently discard storage errors. Their failure is returned as
  a persistence result, including the ordinary destination-save path.
- Edits made after the local commit, while acknowledgment is pending, remain live and make
  the destination behind. The accepted receipt names the committed document, not a newer edit.
- Matching incoming content only needs acknowledgment; it does not rewrite the local snapshot
  or clear undo. The periodic-sync repair-after-adoption branch is removed.
- Legacy repository `take` callers and explicit conflict-resolution paths still need review;
  this does not establish a distributed transaction or durable native crash recovery.

Verification: 241 tests across eight repository/store/UI files passed, including destination
metadata failures, stale comparisons, competing adoption/restore, and edits during acknowledgment.
TypeScript, targeted lint, formatting and diff checks passed.

### Follow-up: 0.9.9 release audit

An audit before 0.9.9 found states that stopped Drive sync for good, with removing Drive as the only exit.
These supersede the "remain unresolved" and "remain blocked" statements above.

- A missed revision whose download fails is retried while Drive's history still lists it.
  Once the history no longer lists it, the newest revision is taken up, as in 0.9.8.
  The computer whose work it was still holds that work and brings it back on its next read.
- Several revisions written over at once take up the newest, which was written on top of the others.
- An upload whose baseline or own revision is missing from history is retried for ten minutes,
  covering a list that lags the upload, and then settled as in 0.9.8.
- Merging rows made twice repeats until a pass matches nothing, so a child standard listed
  before its parent is not kept twice.
- A failed working-copy save before an update now says so rather than leaving the button inert.

## Remaining delivery work

- [ ] Persisted revision identities, ancestry, checksums, transactional journal/outbox,
      and destination-specific verified receipts.
- [ ] Secondary-window read-only document viewing and native instance/file locks.
- [x] Local restore/reset with an edit boundary and commit-before-publication.
- [ ] Extend shared write coordination to all merge/adoption and destination operations.
- [ ] Centralized durable native writes, interrupted-write recovery, and exclusive
      backup creation across processes.
- [ ] Single-file Drive durability, safe ancestor and deletion-evidence retention.
      Immutable synchronization is deferred under the single-visible-file constraint.
- [ ] Self-contained finalized report cards and compatibility behavior for old snapshots.
- [ ] Worker operations, shared editor sessions, incremental entity selectors/indexes,
      patch-based undo, and modular merge policies.
- [ ] Typed platform capabilities, OS credential storage, OAuth/socket hardening,
      and permission/CSP restrictions.
- [ ] Historical migration fixtures, native/browser integration and accessibility tests,
      Chromebook/PWA smoke testing, and measured production performance budgets.

## Verification and limits

The working-copy receipt identifies an immutable in-memory document accepted by the
repository. It is **not yet a persisted revision identity or a read-back checksum**.
Generation checks prevent stale local commits; Web Locks coordinate supported windows
sharing one browser storage origin. Native cross-process ownership remains unverified.
File version tokens still use timestamp and size, so they do not replace the
planned revision/checksum protocol. Drive still uses a shared mutable file.
Backup read-back verification does not establish power-loss durability.

Verification during this pass:

- Full suite before the final file/backup changes: 2,641 tests across 200 files passed.
- Node domain project: 787 tests across 49 files passed in 16.7 seconds; the subsequent
  one-to-one merge regression added two passing tests.
- File-acceptance and backup failure regressions passed for browser/native adapters
  and the shared backup store.
- Application project: 1,863 tests across 152 files passed. Together with the domain
  project and subsequent merge tests, this covers 2,652 tests. The later writer-session
  and App regressions passed all seven tests across their two files.
- Both TypeScript checks, ESLint, formatting, web/PWA and desktop frontend builds passed.
- Real Edge smoke tests passed against both development and production builds:
  secondary-window blocking, handoff after closing the owner, and reload.
- Rust formatting passed. Native `cargo test --locked --offline` initially could not
  find `link.exe`. Loading Visual Studio's build environment found the linker, but
  compilation then failed because the Windows SDK library `kernel32.lib` is unavailable.

Hosted CI includes the production browser ownership smoke test but has not run. macOS,
native Windows app behavior, offline PWA behavior and real Chromebook execution remain
unverified. No release or deployment was performed.
