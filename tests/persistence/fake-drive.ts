import { type ResultAsync, errAsync, okAsync } from 'neverthrow'

import { instant } from '@/domain/dates'
import { type DriveApi, type DriveFileInfo, PersistenceError } from '@/persistence'

// A Google Drive that lives in memory, with a revision that moves the way the real one
// does: every write gives the file a new one, whoever did the writing.
//
// This is the whole of Google that anything above drive-api.ts can see, so every rule
// about telling this computer's copy from another computer's is tested without a network
// and without a token.
//
// It holds more than one file because the real one does, and because that is where the
// rules being tested live: Drive will keep any number of files with the same name, so
// which of them is this gradebook, and what a new one should be called, are questions
// only a Drive with several files in it can ask.

export const FAKE_FILE_ID = 'drive-file-1'

// One of this app's gradebooks, already in the Drive before the test starts.
export type FakeDriveEntry = {
  fileId: string
  name: string
  gradebookId?: string
}

export type FakeDriveOptions = {
  text?: string
  trashed?: boolean
  name?: string
  // Which gradebook the file holds, as the app would have recorded when it made it. Left
  // out, the file is one made before the app wrote that down.
  gradebookId?: string
  // The folders the file sits in, outermost first. Left out, Google will not say which
  // folder it is in, which is the ordinary answer under drive.file.
  folders?: readonly string[]
  // A Drive with none of this app's gradebooks in it, which is what a teacher turning
  // the copy on for the first time has.
  empty?: boolean
  // Other gradebooks this app has already made for this teacher.
  others?: readonly FakeDriveEntry[]
}

export function fakeDrive(options: FakeDriveOptions = {}) {
  const state = {
    text: options.text,
    trashed: options.trashed ?? false,
    revision: options.text === undefined ? 0 : 1,
    minute: 0,
    uploads: 0,
    infoCalls: 0,
    downloads: 0,
    folderPathCalls: 0,
    createdIn: undefined as string | undefined,
    // What create was asked for, in order, so that a second file being made when one
    // already existed is visible rather than inferred from a count.
    created: [] as { name: string; gradebookId: string | undefined }[],
    renamed: [] as { fileId: string; name: string }[],
    // Set to make the next call fail, the way Drive would.
    failWith: undefined as PersistenceError | undefined,
    // Run once, just before the next upload lands: another computer writing in the moment
    // between a write's check and its upload.
    beforeUpload: undefined as (() => void) | undefined,
    // Drive's history of the file, oldest first, each revision with what it held.
    history: (options.text === undefined ? [] : [{ id: 'rev-1', text: options.text }]) as {
      id: string
      text: string
    }[],
  }

  const newRevision = (text: string): void => {
    state.text = text
    state.revision += 1
    state.minute += 1
    state.history.push({ id: `rev-${String(state.revision)}`, text })
  }

  const at = (minute: number) =>
    instant(
      `2026-10-16T${String(9 + Math.floor(minute / 60)).padStart(2, '0')}:${String(
        minute % 60,
      ).padStart(2, '0')}:00.000Z`,
    )

  const named = new Map<string, string>()
  const primaryName = options.name ?? 'Room 14 2026-27.greatbook.json'

  const info = (): DriveFileInfo => ({
    fileId: FAKE_FILE_ID,
    name: named.get(FAKE_FILE_ID) ?? primaryName,
    headRevisionId: state.revision === 0 ? '' : `rev-${state.revision}`,
    size: state.text === undefined ? 0 : state.text.length,
    trashed: state.trashed,
    modifiedTime: at(state.minute),
    gradebookId: options.gradebookId,
  })

  // Made during the test, oldest first, each a minute newer than the one before so that
  // "the newest of ours" is a real ordering rather than a coincidence of insertion.
  const madeHere: DriveFileInfo[] = []

  const others = (): DriveFileInfo[] =>
    (options.others ?? []).map((entry, index) => ({
      fileId: entry.fileId,
      name: named.get(entry.fileId) ?? entry.name,
      headRevisionId: 'rev-1',
      size: 1,
      trashed: false,
      // Older than the primary file, so a test that seeds others and expects the primary
      // to be picked as the newest gets that without saying so.
      modifiedTime: at(index),
      gradebookId: entry.gradebookId,
    }))

  const everything = (): DriveFileInfo[] => [
    ...(options.empty === true ? [] : [info()]),
    ...others(),
    ...madeHere.map((made) => ({ ...made, name: named.get(made.fileId) ?? made.name })),
  ]

  const failing = <T>(): ResultAsync<T, PersistenceError> | undefined => {
    const problem = state.failWith
    if (problem === undefined) return undefined
    state.failWith = undefined
    return errAsync(problem)
  }

  const api: DriveApi = {
    ours: () => failing<readonly DriveFileInfo[]>() ?? okAsync(everything()),
    create: (name, createOptions) => {
      state.createdIn = createOptions?.parentId
      state.created.push({ name, gradebookId: createOptions?.gradebookId })
      const problem = failing<DriveFileInfo>()
      if (problem !== undefined) return problem
      // A Drive with nothing in it hands back the primary file, so that every test
      // written before this fake held more than one still describes the same file.
      if (options.empty !== true && madeHere.length === 0 && state.created.length === 1) {
        return okAsync(info())
      }
      const made: DriveFileInfo = {
        fileId: `drive-made-${String(madeHere.length + 1)}`,
        name,
        headRevisionId: '',
        size: 0,
        trashed: false,
        modifiedTime: at(60 + madeHere.length),
        gradebookId: createOptions?.gradebookId,
      }
      madeHere.push(made)
      return okAsync(made)
    },
    rename: (fileId, name) => {
      state.renamed.push({ fileId, name })
      const problem = failing<DriveFileInfo>()
      if (problem !== undefined) return problem
      named.set(fileId, name)
      const found = everything().find((file) => file.fileId === fileId)
      return found === undefined
        ? errAsync(new PersistenceError('readFailed', 'no such file'))
        : okAsync(found)
    },
    info: () => {
      state.infoCalls += 1
      return failing<DriveFileInfo>() ?? okAsync(info())
    },
    download: () => {
      state.downloads += 1
      return failing<string>() ?? okAsync(state.text ?? '')
    },
    // The whole climb, already done, because what is being tested above this is what the
    // app does with an answer rather than how many requests it took to get one. The
    // real climb is tested against a stand-in fetch in drive-api's own test.
    folderPath: () => {
      state.folderPathCalls += 1
      return failing<readonly string[]>() ?? okAsync(options.folders ?? [])
    },

    upload: (_fileId, text) => {
      const problem = failing<DriveFileInfo>()
      if (problem !== undefined) return problem
      const before = state.beforeUpload
      state.beforeUpload = undefined
      before?.()
      newRevision(text)
      state.uploads += 1
      return okAsync(info())
    },

    revisionIds: () => failing<readonly string[]>() ?? okAsync(state.history.map((one) => one.id)),

    downloadRevision: (_fileId, revisionId) => {
      const found = state.history.find((one) => one.id === revisionId)
      return found === undefined
        ? errAsync(new PersistenceError('readFailed', 'no such revision'))
        : okAsync(found.text)
    },
  }

  // Somebody else's computer wrote to the same file.
  const changedElsewhere = (text: string): void => {
    newRevision(text)
  }

  return { api, state, changedElsewhere, fileId: FAKE_FILE_ID }
}
