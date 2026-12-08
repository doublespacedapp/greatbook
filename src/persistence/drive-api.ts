import { ResultAsync, errAsync, okAsync } from 'neverthrow'

import { storage } from '@/copy'
import type { Instant } from '@/domain/dates'
import { DRIVE_GRADEBOOK_ID_KEY, DRIVE_MARKER } from '@/premium/config'

import { PersistenceError } from './port'

// The only file that talks to Google.
//
// Everything above this works against the shape below, and every test is handed a
// stand-in, so nothing else has to know that a gradebook in Drive is reached over a
// network at all. fetch is injected for the same reason: a test that had to intercept a
// global would be a test of the interception.

export type DriveFileInfo = {
  fileId: string
  name: string
  // Changes every time the file is written, by anyone. This is what tells a copy this
  // computer put there from one another computer did.
  headRevisionId: string
  size: number
  trashed: boolean
  modifiedTime: Instant
  // Which gradebook this file holds, as recorded when the app made it. Absent on a file
  // made before this was written down, which is the one case where the app can see one
  // of its own files and not know whether it is the gradebook in front of the teacher.
  gradebookId: string | undefined
}

export type DriveApi = {
  // The gradebooks this app has made for this teacher. Under drive.file that is all it
  // can see, so this is a short list rather than a search of their Drive.
  ours: () => ResultAsync<readonly DriveFileInfo[], PersistenceError>
  // parentId left out puts it at the top of My Drive, which is only right when there is
  // nowhere better to put it. gradebookId says which gradebook the new file is for, and
  // leaving it out is what makes a file this app cannot later recognize as one gradebook
  // rather than another.
  create: (
    name: string,
    options?: { gradebookId?: string; parentId?: string },
  ) => ResultAsync<DriveFileInfo, PersistenceError>
  info: (fileId: string) => ResultAsync<DriveFileInfo, PersistenceError>
  download: (fileId: string) => ResultAsync<string, PersistenceError>
  upload: (fileId: string, text: string) => ResultAsync<DriveFileInfo, PersistenceError>
  // Every revision Drive still keeps of the file, oldest first, by id.
  //
  // What tells a write, after it has gone up, whether another computer's write landed
  // between its check and its upload. Drive will not make an upload conditional on the
  // revision being the one checked, so the gap cannot be closed from this side; it can
  // be seen, because the other computer's write is the revision just before this one.
  revisionIds: (fileId: string) => ResultAsync<readonly string[], PersistenceError>
  // What one of those revisions held. The other computer's work, when it was written over.
  downloadRevision: (fileId: string, revisionId: string) => ResultAsync<string, PersistenceError>
  // What the teacher wants their gradebook called in their own Drive. Renaming breaks
  // nothing: the file is followed by the id Drive gave it, and which gradebook it holds
  // is in its metadata rather than in its name.
  rename: (fileId: string, name: string) => ResultAsync<DriveFileInfo, PersistenceError>
  // The folders a gradebook sits in, outermost first, so that a teacher can be told
  // where in their Drive it is rather than only what it is called. Empty means Google
  // would not say, which is the ordinary answer rather than a fault: see the comment on
  // the implementation.
  folderPath: (fileId: string) => ResultAsync<readonly string[], PersistenceError>
}

export type DriveApiDeps = {
  token: () => ResultAsync<string, PersistenceError>
  // Called when Google refuses the token outright. Whoever handed the token in is the
  // only one who can throw it away, and it has to be thrown away: a token Google has
  // stopped accepting would otherwise be handed back from memory for the best part of an
  // hour, so signing in again would answer the teacher with the very thing that failed.
  onUnauthorized?: () => void
  fetch?: typeof globalThis.fetch
  online?: () => boolean
}

// Headers as plain names and values, because they are merged below and an array of
// pairs would merge into a list of indices instead.
type Sending = { method: string; headers?: Record<string, string>; body?: string }

// How long Google gets to answer before the request counts as the network not being there.
//
// Without a limit a request that never came back held its place for ever: the copy stayed
// "being written", every later write and check was skipped behind it, and the beat that
// comes round every half minute waited on it too, so nothing was sent or asked again until
// the page was reloaded. Timing out as offline puts it back on the ordinary retry.
const ASKING_MS = 30_000
const CARRYING_MS = 120_000

// The most a request may carry and still be allowed to finish after the page has gone.
// Browsers cap what is kept alive past unload at 64 KB across every request in flight, and
// refuse one over it outright, so a gradebook bigger than this is sent the ordinary way.
const KEEPALIVE_BYTES = 60_000

// A request and its whole answer, given up on after ms.
//
// One limit over both halves, because a response whose body never finishes arriving holds
// the copy up exactly as a request that never answers does. A timer rather than
// AbortSignal.timeout, so that it is cleared the moment the answer is in and nothing is
// left running for a request that finished long ago.
function withinTime(
  doFetch: typeof globalThis.fetch,
  path: string,
  init: RequestInit,
  ms: number,
): Promise<{ ok: boolean; status: number; body: string }> {
  const giveUp = new AbortController()
  const timer = setTimeout(() => {
    giveUp.abort()
  }, ms)
  return (async () => {
    try {
      const response = await doFetch(path, { ...init, signal: giveUp.signal })
      const body = await response.text()
      return { ok: response.ok, status: response.status, body }
    } finally {
      clearTimeout(timer)
    }
  })()
}

function bytesIn(text: string): number {
  return new TextEncoder().encode(text).length
}

const FILES = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'
const FIELDS = 'id,name,headRevisionId,size,trashed,modifiedTime,appProperties'

// Told apart because the teacher can do something about some of these and nothing about
// others, and being offline is not a failure at all.
function describeDriveFailure(status: number, body: string): PersistenceError {
  if (status === 401) {
    return new PersistenceError('unavailable', storage.signIn.againToKeepGoing)
  }
  if (status === 404) {
    return new PersistenceError('readFailed', storage.drive.missing)
  }
  if (status === 403 && body.includes('storageQuotaExceeded')) {
    return new PersistenceError('writeFailed', storage.drive.noRoom)
  }
  if (status === 403 && (body.includes('rateLimit') || body.includes('userRateLimit'))) {
    return new PersistenceError('offline', storage.drive.busy)
  }
  if (status === 403) {
    return new PersistenceError('unavailable', storage.drive.notAllowed, [
      storage.drive.schoolMayBlock,
    ])
  }
  if (status >= 500) {
    return new PersistenceError('offline', storage.drive.notAnswering)
  }
  return new PersistenceError('writeFailed', storage.drive.writeFailed)
}

// How far up the folders to climb before giving up.
//
// Four is past the depth a teacher files anything at, and the cap is here because the
// climb costs one request per level: a gradebook buried twelve folders deep is not worth
// twelve requests to describe, and a chain of parents that somehow pointed at itself
// would otherwise never end.
const MOST_FOLDERS = 4

// The folder a file is in, or nothing. Drive gives every file a list of parents, of which
// a file has exactly one in the ordinary case.
function firstParent(raw: unknown): string | undefined {
  if (raw === null || typeof raw !== 'object') return undefined
  const parents = (raw as { parents?: unknown }).parents
  if (!Array.isArray(parents)) return undefined
  const first: unknown = parents[0]
  return typeof first === 'string' && first !== '' ? first : undefined
}

function asFolderName(raw: unknown): string | undefined {
  if (raw === null || typeof raw !== 'object') return undefined
  const name = (raw as { name?: unknown }).name
  return typeof name === 'string' && name !== '' ? name : undefined
}

// Drive answers with appProperties left out entirely when a file has none, so this is
// read defensively rather than indexed into.
function gradebookIdIn(raw: unknown): string | undefined {
  if (raw === null || typeof raw !== 'object') return undefined
  const properties = (raw as { appProperties?: unknown }).appProperties
  if (properties === null || typeof properties !== 'object') return undefined
  const found = (properties as Record<string, unknown>)[DRIVE_GRADEBOOK_ID_KEY]
  return typeof found === 'string' && found !== '' ? found : undefined
}

function asInfo(raw: unknown): DriveFileInfo | undefined {
  if (raw === null || typeof raw !== 'object') return undefined
  const r = raw as Record<string, unknown>
  const fileId = r['id']
  const name = r['name']
  if (typeof fileId !== 'string' || typeof name !== 'string') return undefined
  return {
    gradebookId: gradebookIdIn(raw),
    fileId,
    name,
    // A file with no content yet has no revision and no size, which is what a gradebook
    // looks like in the moment between being made and being written to.
    headRevisionId: typeof r['headRevisionId'] === 'string' ? r['headRevisionId'] : '',
    size: typeof r['size'] === 'string' ? Number(r['size']) : 0,
    trashed: r['trashed'] === true,
    modifiedTime: (typeof r['modifiedTime'] === 'string'
      ? r['modifiedTime']
      : new Date(0).toISOString()) as Instant,
  }
}

export function createDriveApi(deps: DriveApiDeps): DriveApi {
  const doFetch = deps.fetch ?? globalThis.fetch.bind(globalThis)
  const isOnline = deps.online ?? (() => navigator.onLine)

  const offline = (): PersistenceError => new PersistenceError('offline', storage.drive.offline)

  // Every refusal from Google goes through here so that a rejected token is thrown away
  // exactly once, wherever it was rejected.
  const refused = (status: number, body: string): PersistenceError => {
    if (status === 401) deps.onUnauthorized?.()
    return describeDriveFailure(status, body)
  }

  // A body that is not the JSON it claimed to be, which is what a school's content filter
  // answers with: a page, with a perfectly successful status on it. Parsed here rather
  // than inside a Result callback, because a throw in one of those escapes the Result
  // altogether and surfaces as a rejected promise nobody is waiting on.
  const parsed = (body: string): ResultAsync<unknown, PersistenceError> => {
    if (body === '') return okAsync({})
    try {
      return okAsync(JSON.parse(body) as unknown)
    } catch {
      return errAsync(
        new PersistenceError('readFailed', storage.drive.notAGradebook, [
          storage.drive.somethingElseAnswered,
        ]),
      )
    }
  }

  // Every call goes through here: refuse early when there is no network, ask for a
  // token, and turn anything Google says that is not a success into one of ours.
  const send = (
    path: string,
    init: Sending,
    ms = ASKING_MS,
  ): ResultAsync<unknown, PersistenceError> => {
    if (!isOnline()) return errAsync(offline())
    // A small gradebook can be carried past the page closing, which is the one moment an
    // upload most needs to finish and the browser is least willing to wait for one.
    const keepalive = init.body !== undefined && bytesIn(init.body) <= KEEPALIVE_BYTES
    return deps.token().andThen((token) =>
      ResultAsync.fromPromise(
        withinTime(
          doFetch,
          path,
          {
            ...init,
            headers: { ...init.headers, Authorization: `Bearer ${token}` },
            ...(keepalive ? { keepalive: true } : {}),
          },
          ms,
        ),
        // A rejected fetch, or one given up on, is the network, not Google refusing.
        () => offline(),
      ).andThen((answer) =>
        answer.ok ? parsed(answer.body) : errAsync(refused(answer.status, answer.body)),
      ),
    )
  }

  // A file's contents as they are, rather than JSON about it, which is why this does not
  // go through send: a gradebook is handed back as the text it is.
  const media = (path: string): ResultAsync<string, PersistenceError> => {
    if (!isOnline()) return errAsync(offline())
    return deps
      .token()
      .andThen((token) =>
        ResultAsync.fromPromise(
          withinTime(doFetch, path, { headers: { Authorization: `Bearer ${token}` } }, CARRYING_MS),
          () => offline(),
        ).andThen((answer) =>
          answer.ok ? okAsync(answer.body) : errAsync(refused(answer.status, answer.body)),
        ),
      )
  }

  const oneFile = (raw: unknown): ResultAsync<DriveFileInfo, PersistenceError> => {
    const info = asInfo(raw)
    return info === undefined
      ? errAsync(new PersistenceError('readFailed', storage.drive.noFileId))
      : okAsync(info)
  }

  return {
    ours() {
      const q = `appProperties has { key='${DRIVE_MARKER.key}' and value='${DRIVE_MARKER.value}' } and trashed=false`
      return send(`${FILES}?q=${encodeURIComponent(q)}&fields=files(${FIELDS})`, {
        method: 'GET',
      }).map((raw) => {
        const files = (raw as { files?: unknown[] }).files ?? []
        return files.map(asInfo).filter((info): info is DriveFileInfo => info !== undefined)
      })
    },

    create(name, options) {
      const gradebookId = options?.gradebookId
      const parentId = options?.parentId
      return send(`${FILES}?fields=${FIELDS}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          mimeType: 'application/json',
          // Left out, Drive puts the file at the top of My Drive, loose among everything
          // else the teacher keeps there.
          ...(parentId === undefined ? {} : { parents: [parentId] }),
          appProperties: {
            [DRIVE_MARKER.key]: DRIVE_MARKER.value,
            ...(gradebookId === undefined ? {} : { [DRIVE_GRADEBOOK_ID_KEY]: gradebookId }),
          },
        }),
      }).andThen(oneFile)
    },

    rename(fileId, name) {
      return send(`${FILES}/${encodeURIComponent(fileId)}?fields=${FIELDS}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      }).andThen(oneFile)
    },

    info(fileId) {
      return send(`${FILES}/${encodeURIComponent(fileId)}?fields=${FIELDS}`, {
        method: 'GET',
      }).andThen(oneFile)
    },

    download(fileId) {
      return media(`${FILES}/${encodeURIComponent(fileId)}?alt=media`)
    },

    revisionIds(fileId) {
      // A page at a time, because Drive hands them over oldest first and the one being
      // asked about is the newest. Drive keeps a limited number for a file like this one,
      // so a handful of pages is all there ever is; the limit is a guard, not a budget.
      const page = (
        token: string | undefined,
        so: readonly string[],
        left: number,
      ): ResultAsync<readonly string[], PersistenceError> =>
        send(
          `${FILES}/${encodeURIComponent(fileId)}/revisions?pageSize=1000&fields=nextPageToken,revisions(id)` +
            (token === undefined ? '' : `&pageToken=${encodeURIComponent(token)}`),
          { method: 'GET' },
        ).andThen((raw) => {
          const answer = raw as { nextPageToken?: unknown; revisions?: { id?: unknown }[] }
          const ids = [
            ...so,
            ...(answer.revisions ?? [])
              .map((one) => one.id)
              .filter((id): id is string => typeof id === 'string'),
          ]
          return typeof answer.nextPageToken === 'string' && left > 1
            ? page(answer.nextPageToken, ids, left - 1)
            : okAsync(ids)
        })
      return page(undefined, [], 10)
    },

    downloadRevision(fileId, revisionId) {
      return media(
        `${FILES}/${encodeURIComponent(fileId)}/revisions/${encodeURIComponent(revisionId)}?alt=media`,
      )
    },

    upload(fileId, text) {
      return send(
        `${UPLOAD}/${encodeURIComponent(fileId)}?uploadType=media&fields=${FIELDS}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: text,
        },
        CARRYING_MS,
      ).andThen(oneFile)
    },

    // Climbs from the gradebook to the top of the teacher's Drive, one folder per
    // request, and gives back the names on the way in the order a person reads them.
    //
    // An empty answer is the ordinary one and means Google would not say. Under
    // drive.file this app is allowed to see the files it made and nothing around them,
    // so a file will name its parent while the parent itself usually answers with a
    // refusal. Asking for more than drive.file would fix that and cost the whole app the
    // arrangement premium/config.ts describes, so this asks and accepts being turned
    // down. That is also why an incomplete climb gives nothing rather than what it got:
    // "School" alone, presented as where the gradebook is, would read as the whole
    // answer, and the point of saying where something is kept is that it is true.
    folderPath(fileId) {
      const climb = async (parent: string): Promise<readonly string[]> => {
        const folders: string[] = []
        let next: string | undefined = parent
        while (next !== undefined) {
          if (folders.length === MOST_FOLDERS) return []
          const step = await send(`${FILES}/${encodeURIComponent(next)}?fields=name,parents`, {
            method: 'GET',
          })
          if (step.isErr()) return []
          const name = asFolderName(step.value)
          if (name === undefined) return []
          folders.unshift(name)
          // No parent means this is the top of the Drive, which Google names My Drive.
          next = firstParent(step.value)
        }
        return folders
      }

      // Only this first question is allowed to fail outwards, and it is the one whose
      // failure the caller can already describe: being offline, a token that has run
      // out, or a gradebook that is no longer there.
      return send(`${FILES}/${encodeURIComponent(fileId)}?fields=parents`, {
        method: 'GET',
      }).andThen((raw) => {
        const parent = firstParent(raw)
        // A file with no parent at all sits loose at the top, where there is no folder
        // to name and nothing to add to its name.
        return parent === undefined
          ? okAsync<readonly string[], PersistenceError>([])
          : ResultAsync.fromSafePromise(climb(parent))
      })
    },
  }
}
