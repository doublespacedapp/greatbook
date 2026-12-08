import { produce } from 'immer'
import { type Result, err, ok } from 'neverthrow'
import { type StoreApi, createStore } from 'zustand/vanilla'

import { storage } from '@/copy'
import { type Instant, now } from '@/domain/dates'
import { type CreateGradebookOptions, createEmptyGradebook } from '@/domain/defaults'
import { parseGradebook } from '@/domain/parse'
import { notesAfter } from '@/domain/removals'
import type { Gradebook } from '@/domain/schema'
import { type GradebookRepository, PersistenceError } from '@/persistence'
import { toPersistenceError } from '@/persistence/port'

import type { SaveReceipt } from './document-coordinator'
import { type History, emptyHistory, record, stepBack, stepForward } from './history'

export type LoadStatus =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ready' }
  | { kind: 'error'; error: PersistenceError }
export type SaveStatus =
  | { kind: 'saved' }
  | { kind: 'dirty' }
  | { kind: 'saving' }
  | { kind: 'failed'; error: PersistenceError }

export type Mutation = (gradebook: Gradebook, at: Instant) => void

export type GradebookState = {
  gradebook: Gradebook | null
  history: History
  loadStatus: LoadStatus
  saveStatus: SaveStatus
  lastSavedAt: Instant | undefined
  replacementPending: boolean

  // Lifecycle
  load: () => Promise<void>
  createNew: (options: CreateGradebookOptions) => void
  replace: (gradebook: Gradebook) => void
  replaceSaved: (
    gradebook: Gradebook,
    expected: Gradebook | null,
    persist?: () => PromiseLike<Result<void, PersistenceError>>,
  ) => Promise<Result<SaveReceipt, PersistenceError>>
  // Takes up a gradebook that came from somewhere else -- another computer, through a
  // copy the teacher keeps -- which has already been written to the copy on this one.
  //
  // Apart from replace because the two are opposite about what has just happened.
  // replace is how a gradebook arrives with nothing durable behind it yet, so it leaves
  // the store dirty and the next save carries it out. Here the copy on this computer was
  // written before this was called, so saying dirty would be untrue in the one way that
  // costs something: autosave would send back the bytes it just fetched, the top bar
  // would flicker through Saving for a gradebook that is saved, and the other computer
  // would see a change and come and fetch it in turn.
  adopt: (gradebook: Gradebook, at: Instant) => void
  // Takes up a gradebook that two copies were brought together into.
  //
  // A third thing, because this document is in neither place: it is what this computer's
  // copy and another computer's copy add up to, so every place that keeps a copy is now
  // behind. The copy on this computer is not, though -- it was written before this is
  // called, the same as adopt -- and that is what this reports.
  //
  // It said dirty at first, to make sure the other places were written. That was a lie
  // the top bar rendered: "Unsaved changes", in the same second as a notice saying the
  // work had arrived, about a gradebook that was saved. It was also unnecessary: nothing
  // reads this to decide whether a copy is owed bytes, and what carries a merged document
  // to the other places is the pull that produced it asking for a write (see pullAll).
  broughtTogether: (gradebook: Gradebook, at: Instant) => void
  // Every edit goes through here. One call is one undo step.
  commit: (mutation: Mutation) => void
  undo: () => void
  redo: () => void
  canUndo: () => boolean
  canRedo: () => boolean
  // Persistence; the autosave hooks call these.
  flush: () => Promise<Result<SaveReceipt | null, PersistenceError>>
  markSaved: (at: Instant) => void
  // Records a backup without adding an undo step.
  markBackedUp: () => void
  // Whether the gradebook on screen is the one given, or that one with nothing but a
  // backup noted on it since.
  //
  // What a comparison that started from `earlier` asks before carrying anything out. A
  // backup finishing in the middle is not the teacher typing, and treating it as typing is
  // what kept Drive from ever being brought in: each attempt kept a copy first, the copy
  // noted itself, and the attempt gave up.
  unchangedSince: (earlier: Gradebook | null) => boolean
  // Names the gradebook, without adding an undo step.
  //
  // Not an edit, so not undoable, and that is a rule rather than a convenience. Naming
  // renames the file in every place a copy is kept, and undo cannot reach those: the
  // name would go back on the document while the files kept the name they were given,
  // which is the one thing the naming is there to prevent.
  //
  // A blank name is refused. Names are trimmed, and clearing the box leaves the gradebook
  // as it was rather than making it nameless.
  rename: (name: string) => void
}

export type GradebookStore = StoreApi<GradebookState>

export type StoreDeps = {
  repository: GradebookRepository
  clock?: () => Instant
}

// Saving does not validate, because running the schema over every score on every
// keystroke would cost more than it is worth. So an action that produces a document
// the schema would reject is caught here instead, while developing: without this, a
// dangling reference reaches storage quietly and only shows up as a gradebook that
// cannot be opened the next morning.
function assertValid(gradebook: Gradebook): void {
  if (!import.meta.env.DEV) return
  const parsed = parseGradebook(gradebook)
  if (parsed.isOk()) return
  const problems = parsed.error.issues.map((i) => i.message).join('; ')
  throw new Error(storage.wouldBeInvalid(problems))
}

export function createGradebookStore(deps: StoreDeps): GradebookStore {
  const clock = deps.clock ?? (() => now())
  // The save that is running, so a second caller can wait for it rather than being told
  // there is nothing to do. Held here rather than in the state because it is not something
  // any screen reads, and a promise in a store the interface subscribes to would redraw
  // everything twice per save for nothing.
  let inFlight: Promise<void> | undefined
  let replacement: Promise<Result<SaveReceipt, PersistenceError>> | undefined
  const currentReplacement = () => replacement
  // Each document markBackedUp made, and the one it made it from. Weak, so a document
  // nothing else holds is not kept alive by having once been noted.
  const notedFrom = new WeakMap<Gradebook, Gradebook>()
  const assertEditable = () => {
    if (replacement !== undefined)
      throw new PersistenceError('unavailable', storage.file.replacementInProgress)
  }

  return createStore<GradebookState>()((set, get) => ({
    gradebook: null,
    history: emptyHistory,
    loadStatus: { kind: 'idle' },
    saveStatus: { kind: 'saved' },
    lastSavedAt: undefined,
    replacementPending: false,

    async load() {
      assertEditable()
      set({ loadStatus: { kind: 'loading' } })
      // A repository answers with a Result, but what it stands on can still throw: a
      // database the browser will not open, a shell command that rejects. Left to
      // escape, that would leave the status at 'loading' and the opening screen up for
      // good, so it becomes the same error a failed read is.
      let result: Result<Gradebook | null, PersistenceError>
      try {
        result = await deps.repository.load()
      } catch (cause) {
        result = err(toPersistenceError('unavailable', storage.file.unreadable)(cause))
      }
      assertEditable()
      result.match(
        (gradebook) => {
          set({
            gradebook,
            history: emptyHistory,
            loadStatus: { kind: 'ready' },
            saveStatus: { kind: 'saved' },
            lastSavedAt: gradebook?.meta.updatedAt,
          })
        },
        (error) => {
          set({ loadStatus: { kind: 'error', error } })
        },
      )
    },

    createNew(options) {
      assertEditable()
      const gradebook = createEmptyGradebook({
        ...options,
        createdAt: options.createdAt ?? clock(),
      })
      set({
        gradebook,
        history: emptyHistory,
        loadStatus: { kind: 'ready' },
        saveStatus: { kind: 'dirty' },
      })
    },

    replace(gradebook) {
      assertEditable()
      set({
        gradebook,
        history: emptyHistory,
        loadStatus: { kind: 'ready' },
        saveStatus: { kind: 'dirty' },
      })
    },

    async replaceSaved(gradebook, expected, persist) {
      if (replacement !== undefined)
        return err(new PersistenceError('unavailable', storage.file.replacementInProgress))
      // A backup noted since is not a change worth refusing over: the note is all that the
      // replacement drops, and the next backup writes it again.
      if (!get().unchangedSince(expected))
        return err(new PersistenceError('movedOn', storage.file.changedDuringReplacement))
      const previousSave = inFlight
      const running = Promise.resolve().then(
        async (): Promise<Result<SaveReceipt, PersistenceError>> => {
          try {
            if (previousSave !== undefined) await previousSave
            if (!get().unchangedSince(expected))
              return err(new PersistenceError('movedOn', storage.file.changedDuringReplacement))
            const saved = await (persist === undefined
              ? deps.repository.save(gradebook)
              : persist())
            if (saved.isErr()) return err(saved.error)
            // Publish only after the repository commits. Failure leaves the original
            // document, undo history, and its save status untouched.
            replacement = undefined
            set({
              gradebook,
              history: emptyHistory,
              loadStatus: { kind: 'ready' },
              saveStatus: { kind: 'saved' },
              lastSavedAt: clock(),
              replacementPending: false,
            })
            return ok({ document: gradebook, destination: 'working', verification: 'committed' })
          } catch (cause) {
            return err(toPersistenceError('writeFailed', storage.device.unwritable)(cause))
          } finally {
            if (replacement === running) {
              replacement = undefined
              set({ replacementPending: false })
            }
          }
        },
      )
      replacement = running
      set({ replacementPending: true })
      return await running
    },

    adopt(gradebook, at) {
      assertEditable()
      set({
        gradebook,
        // The steps that were here describe a gradebook that has been superseded, and
        // stepping back into one of them would put the old copy back on screen and make
        // the two disagree again -- which is the very thing taking this up just settled.
        // So an emptied history is the honest state rather than a loss.
        history: emptyHistory,
        loadStatus: { kind: 'ready' },
        saveStatus: { kind: 'saved' },
        lastSavedAt: at,
      })
    },

    broughtTogether(gradebook, at) {
      assertEditable()
      set({
        gradebook,
        // Emptied for the reason adopt gives, which applies here with more force: the
        // steps that were here describe this computer's half of the document, and stepping
        // back into one of them would put that half on screen as if the other computer's
        // work had never arrived -- and then send it, marked as an edit, to every place a
        // copy is kept.
        history: emptyHistory,
        loadStatus: { kind: 'ready' },
        saveStatus: { kind: 'saved' },
        lastSavedAt: at,
      })
    },

    commit(mutation) {
      assertEditable()
      const { gradebook, history } = get()
      if (gradebook === null) return
      const at = clock()
      const changed = produce(gradebook, (draft) => {
        mutation(draft, at)
      })
      if (changed === gradebook) return
      // What this change took out of the gradebook, written down.
      //
      // Here because here is the one place every change in the app goes through, so no
      // action has to remember to do it and none of the seventy-seven that delete a row
      // is touched. A second produce rather than part of the one above, because working
      // out what went needs the document before and the document after, and inside a
      // draft there is only the one. It rewrites nothing when nothing was removed: see
      // notesAfter, which hands back the same object.
      const notes = notesAfter(gradebook, changed, at)
      const next =
        notes === changed.removals
          ? changed
          : produce(changed, (draft) => {
              draft.removals = notes
            })
      assertValid(next)
      set({ gradebook: next, history: record(history, gradebook), saveStatus: { kind: 'dirty' } })
    },

    undo() {
      assertEditable()
      const { gradebook, history } = get()
      if (gradebook === null) return
      const step = stepBack(history, gradebook)
      if (step === undefined) return
      set({ gradebook: step.gradebook, history: step.history, saveStatus: { kind: 'dirty' } })
    },

    redo() {
      assertEditable()
      const { gradebook, history } = get()
      if (gradebook === null) return
      const step = stepForward(history, gradebook)
      if (step === undefined) return
      set({ gradebook: step.gradebook, history: step.history, saveStatus: { kind: 'dirty' } })
    },

    canUndo: () => get().history.past.length > 0,
    canRedo: () => get().history.future.length > 0,

    // Waits until the copy on this computer holds what is on the screen.
    //
    // A save already in flight used to make this return at once, and that was a way to lose
    // a mark. Bringing two copies together compares the copy on this computer against the
    // place, and awaits this first precisely so the comparison sees what the teacher has
    // typed -- while autosave is half a second behind a keystroke, so a save in flight is
    // the ordinary case rather than a rare one. Walking away left the comparison reading a
    // copy that predated the last keystroke, which looks exactly like "only the other
    // computer moved on": the mark was never in dispute, so nothing was asked, and the
    // other copy was taken up whole over the top of it.
    //
    // Bounded rather than looping until it settles, because a teacher typing steadily could
    // otherwise keep a caller here indefinitely. Three rounds is enough for the case this
    // is about -- one save in flight, one more for whatever was typed during it -- and the
    // caller that cares checks what it got rather than trusting this blindly.
    async flush() {
      for (let round = 0; round < 3; round += 1) {
        const beforeWaiting = currentReplacement()
        if (beforeWaiting !== undefined) return await beforeWaiting
        const alreadyGoing = inFlight
        if (alreadyGoing !== undefined) await alreadyGoing
        const afterWaiting = currentReplacement()
        if (afterWaiting !== undefined) return await afterWaiting

        const { gradebook, saveStatus } = get()
        if (gradebook === null) return ok(null)
        if (saveStatus.kind === 'saved')
          return ok({ document: gradebook, destination: 'working', verification: 'committed' })
        // Somebody else started one between the await above and here.
        if (saveStatus.kind === 'saving') continue

        set({ saveStatus: { kind: 'saving' } })
        const running = (async () => {
          try {
            const result = await deps.repository.save(gradebook)
            result.match(
              () => {
                // Edits made while saving keep the store dirty.
                if (get().gradebook === gradebook) get().markSaved(clock())
                else set({ saveStatus: { kind: 'dirty' } })
              },
              (error) => {
                set({ saveStatus: { kind: 'failed', error } })
              },
            )
          } catch (cause) {
            set({
              saveStatus: {
                kind: 'failed',
                error: toPersistenceError('writeFailed', storage.device.unwritable)(cause),
              },
            })
          }
        })()
        inFlight = running
        try {
          await running
        } finally {
          if (inFlight === running) inFlight = undefined
        }
        const afterSaving = currentReplacement()
        if (afterSaving !== undefined) return await afterSaving

        // Another round only where the document moved while this one was saving. A save
        // that failed is reported and left alone; trying again here would turn one full
        // disk into three attempts at it.
        const latest = get()
        if (latest.saveStatus.kind === 'failed') return err(latest.saveStatus.error)
        if (latest.saveStatus.kind === 'saved' && latest.gradebook === gradebook)
          return ok({ document: gradebook, destination: 'working', verification: 'committed' })
      }
      return err(toPersistenceError('writeFailed', storage.device.stillSaving)(undefined))
    },

    markSaved(at) {
      set({ saveStatus: { kind: 'saved' }, lastSavedAt: at })
    },

    markBackedUp() {
      // A scheduled backup may finish during replacement. Its reminder timestamp
      // belongs to the old document and must not change the locked revision.
      if (replacement !== undefined) return
      const { gradebook } = get()
      if (gradebook === null) return
      const at = clock()
      const noted = { ...gradebook, meta: { ...gradebook.meta, lastBackupAt: at } }
      notedFrom.set(noted, gradebook)
      set({ gradebook: noted, saveStatus: { kind: 'dirty' } })
    },

    unchangedSince(earlier) {
      let at: Gradebook | null | undefined = get().gradebook
      while (at !== undefined && at !== null) {
        if (at === earlier) return true
        at = notedFrom.get(at)
      }
      return at === earlier
    },

    rename(name) {
      assertEditable()
      const { gradebook } = get()
      if (gradebook === null) return
      const wanted = name.trim()
      // Nothing to do rather than a gradebook with no name: emptying the box is not a
      // way to unname a gradebook, and the fallback name is not the teacher's to set.
      if (wanted === '' || wanted === gradebook.meta.name) return
      set({
        gradebook: { ...gradebook, meta: { ...gradebook.meta, name: wanted } },
        saveStatus: { kind: 'dirty' },
      })
    },
  }))
}
