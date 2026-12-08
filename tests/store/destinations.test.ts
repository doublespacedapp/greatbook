import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Question } from '@/domain/bring-together'
import { canonicalJson } from '@/domain/canonical'
import { buildElementaryGradebook } from '@/domain/fixtures'
import type { Gradebook } from '@/domain/schema'
import {
  type BaseDocumentStore,
  createMemoryBaseDocumentStore,
  createMemoryRepository,
  PersistenceError,
  serializeGradebook,
} from '@/persistence'
import {
  type Copies,
  type EarlierCopiesStore,
  type PlaceKind,
  createCopies,
  createDestinationsStore,
  createEarlierCopiesStore,
  createGradebookStore,
  fileNameIn,
} from '@/store'

import { type FakePlace, fakePlace } from './fake-place'
import { memoryHistory } from './memory-history'

// Which places a copy of the gradebook is kept in, and what happens when a copy there
// does not match the one here.
//
// This is the one part of the app where being wrong costs a teacher their year rather
// than an afternoon, so the three cases the reconciler has to tell apart -- the copy is
// behind, the copy is ahead, both have moved on -- each get a test that says what the
// teacher ends up holding.

const gradebookWith = (name: string): Gradebook => {
  const gb = buildElementaryGradebook()
  const first = Object.values(gb.sections)[0]
  if (first === undefined) throw new Error('the fixture has no class in it')
  return { ...gb, sections: { ...gb.sections, [first.id]: { ...first, name } } }
}

const nameIn = (gb: Gradebook | null): string | undefined =>
  gb === null ? undefined : Object.values(gb.sections)[0]?.name

type Built = {
  store: ReturnType<typeof createDestinationsStore>
  gradebook: ReturnType<typeof createGradebookStore>
  agreement: Map<PlaceKind, BaseDocumentStore>
  copies: Copies
}

function destinations(
  places: readonly FakePlace[],
  // agreed is canonical text, which is what the base document holds: comparing values
  // rather than timestamps is what orders two copies, and canonical is that comparison.
  options: {
    onDevice?: Gradebook
    agreed?: string
    desktop?: boolean
    paidOnly?: readonly PlaceKind[]
    keepACopyFirst?: () => Promise<void>
  } = {},
): Built {
  const shadow = createMemoryRepository()
  const gradebook = createGradebookStore({ repository: shadow })
  if (options.onDevice !== undefined) {
    // Put into the working copy the way a previous session would have left it, so that
    // start() finds a gradebook already on this computer rather than nothing at all.
    void shadow.save(options.onDevice)
  }
  const copies = createCopies({ gradebook })
  const agreement = new Map<PlaceKind, BaseDocumentStore>()
  const store = createDestinationsStore({
    gradebook,
    shadow,
    copies,
    places: places.map((one) => one.place),
    desktop: options.desktop ?? false,
    paidOnly: options.paidOnly ?? [],
    ...(options.keepACopyFirst === undefined ? {} : { keepACopyFirst: options.keepACopyFirst }),
    agreementFor: (where) => {
      const held =
        agreement.get(where) ??
        createMemoryBaseDocumentStore(...(options.agreed === undefined ? [] : [options.agreed]))
      agreement.set(where, held)
      return held
    },
  })
  return { store, gradebook, agreement, copies }
}

describe('the places a copy of the gradebook is kept', () => {
  it.each(['offline', 'unavailable', 'readFailed'] as const)(
    'keeps a remembered Drive copy retryable after a startup %s error',
    async (kind) => {
      const local = gradebookWith('Before')
      const remote = gradebookWith('Newer marking')
      const drive = fakePlace('drive', { remembered: true, text: serializeGradebook(remote) })
      const file = await drive.place.readRemembered()
      if (file === undefined) throw new Error('fixture missing')
      vi.spyOn(file.writable(), 'read').mockRejectedValueOnce(
        new PersistenceError(kind, 'Try again'),
      )
      const { store, gradebook, copies } = destinations([drive], {
        onDevice: local,
        agreed: canonicalJson(local),
      })

      await store.getState().start()
      expect(store.getState().ready).toBe(true)
      expect(store.getState().needsPermission.map((one) => one.where)).toEqual(['drive'])
      expect(store.getState().kept).toEqual([])
      await copies.writeAll('asked')
      expect(drive.writes()).toBe(0)

      await store.getState().tryAgain('drive')
      expect(store.getState().needsPermission).toEqual([])
      expect(store.getState().kept.map((one) => one.where)).toEqual(['drive'])
      expect(nameIn(gradebook.getState().gradebook)).toBe('Newer marking')
      expect(store.getState().problem).toBeUndefined()
    },
  )

  it('dismisses a startup conflict after Drive catches up, without replacing local work', async () => {
    const local = gradebookWith('Local marking')
    const remote = gradebookWith('Remote marking')
    const drive = fakePlace('drive', {
      remembered: true,
      checkable: true,
      text: serializeGradebook(remote),
    })
    const { store, copies, gradebook } = destinations([drive], { onDevice: local })
    await store.getState().start()
    expect(store.getState().disagreement?.where).toBe('drive')
    await copies.writeAll('asked')
    expect(drive.writes()).toBe(0)
    const before = gradebook.getState().gradebook
    drive.changedElsewhere(serializeGradebook(local))
    await copies.pullAll('returned')
    expect(store.getState().disagreement).toBeUndefined()
    expect(store.getState().problem).toBeUndefined()
    expect(gradebook.getState().gradebook).toBe(before)
    expect(drive.writes()).toBe(0)
  })

  beforeEach(() => {
    localStorage.clear()
  })

  it('opens with the working copy before any other copy has been reached', async () => {
    const onDevice = gradebookWith('Room 14')
    const { store, gradebook } = destinations([], { onDevice })

    await store.getState().start()

    // A teacher can be typing before anything else has been looked at, so this is the
    // one thing start() does first and always.
    expect(nameIn(gradebook.getState().gradebook)).toBe('Room 14')
    expect(store.getState().ready).toBe(true)
    expect(store.getState().kept).toEqual([])
  })

  it('warns rather than pretends when nothing is kept anywhere else', async () => {
    const { store } = destinations([fakePlace('deviceFile')], {
      onDevice: gradebookWith('Room 14'),
    })

    await store.getState().start()

    expect(store.getState().kept).toEqual([])
    expect(store.getState().offered).toEqual(['deviceFile'])
  })

  // Google Drive is the premium part of the app, and a teacher who has not bought it is told
  // so rather than shown nothing. The place itself is never built for them, so what the
  // screens get is a name and no way to act on it.
  it('holds nothing back when nothing is paid for', async () => {
    const { store } = destinations([fakePlace('deviceFile')], {
      onDevice: gradebookWith('Room 14'),
    })

    await store.getState().start()

    expect(store.getState().paidOnly).toEqual([])
  })

  it('names a paid place without ever offering it', async () => {
    const { store } = destinations([fakePlace('deviceFile')], {
      onDevice: gradebookWith('Room 14'),
      paidOnly: ['drive'],
    })

    await store.getState().start()

    const { offered, paidOnly } = store.getState()
    expect(offered).toEqual(['deviceFile'])
    expect(paidOnly).toEqual(['drive'])
    // The property the two screens rely on. A place cannot be both usable and withheld,
    // so nothing that walks offered can reach one it must not turn on.
    expect(offered.filter((where) => paidOnly.includes(where))).toEqual([])
  })

  // What makes the switched-off row on screen harmless. The control has no handler, so
  // this is not the path a teacher can take; it is the one a later change might.
  it('does nothing at all if something asks to turn a paid place on', async () => {
    const { store } = destinations([fakePlace('deviceFile')], {
      onDevice: gradebookWith('Room 14'),
      paidOnly: ['drive'],
    })
    await store.getState().start()

    await store.getState().turnOn('drive')

    expect(store.getState().kept).toEqual([])
    expect(store.getState().problem).toBeUndefined()
    expect(store.getState().paidOnly).toEqual(['drive'])
  })

  it('stops offering a place that turns out not to work here', async () => {
    // A district that has turned apps like this one off. Before anything tries, Google
    // Drive looks available on the strength of a client id alone, which is what used to
    // leave the offer on the screen of a teacher who could never take it up.
    const file = fakePlace('deviceFile')
    const drive = fakePlace('drive', { worksHere: false })
    const { store } = destinations([file, drive], { onDevice: gradebookWith('Room 14') })

    await store.getState().start()

    expect(store.getState().offered).toEqual(['deviceFile'])
  })

  it('keeps a copy where the teacher already said, with nothing asked', async () => {
    const onDevice = gradebookWith('Room 14')
    const file = fakePlace('deviceFile', { remembered: true, text: serializeGradebook(onDevice) })
    const { store } = destinations([file], { onDevice })

    await store.getState().start()

    expect(store.getState().kept.map((one) => one.where)).toEqual(['deviceFile'])
    expect(store.getState().disagreement).toBeUndefined()
    expect(store.getState().problem).toBeUndefined()
  })

  it('answers for itself where the platform can, so nothing is asked on the way in', async () => {
    const onDevice = gradebookWith('Room 14')
    const file = fakePlace('deviceFile', { hasDefault: true })
    const { store } = destinations([file], { onDevice, desktop: true })

    await store.getState().start()

    expect(store.getState().kept.map((one) => one.where)).toEqual(['deviceFile'])
    // And remembered, so the next launch finds it rather than defaulting again.
    expect(file.remembered()).toBe(true)
  })

  it('leaves a copy it cannot reach alone, without stopping the teacher', async () => {
    const onDevice = gradebookWith('Room 14')
    const file = fakePlace('deviceFile', {
      remembered: true,
      access: 'prompt',
      text: serializeGradebook(gradebookWith('Something else entirely')),
    })
    const { store, gradebook } = destinations([file], { onDevice })

    await store.getState().start()

    // Nothing is read and nothing is written, so the copy there cannot have overwritten
    // the working one and the working one cannot have overwritten it.
    expect(store.getState().kept).toEqual([])
    expect(store.getState().disagreement).toBeUndefined()
    expect(store.getState().problem).toBeUndefined()
    expect(nameIn(gradebook.getState().gradebook)).toBe('Room 14')
  })
})

describe('a copy that does not match the one here', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('adopts the copy when it is the one that moved on', async () => {
    // The teacher worked on another computer, which wrote to the shared file. Nothing
    // has been entered here since the two last agreed, so there is nothing to lose and
    // nothing to ask about.
    const onDevice = gradebookWith('Room 14')
    const theirs = gradebookWith('Room 14 after Tuesday')
    const file = fakePlace('deviceFile', { remembered: true, text: serializeGradebook(theirs) })
    const { store, gradebook } = destinations([file], {
      onDevice,
      agreed: canonicalJson(onDevice),
    })

    await store.getState().start()

    expect(nameIn(gradebook.getState().gradebook)).toBe('Room 14 after Tuesday')
    expect(store.getState().disagreement).toBeUndefined()
    expect(store.getState().kept.map((one) => one.where)).toEqual(['deviceFile'])
  })

  it('keeps what is here when the copy is the one that is behind', async () => {
    // The file is exactly what the two last agreed on, so this computer is ahead and
    // saving is all that is needed. This is the case the app used to stop and ask about,
    // which is what made following its own advice about a school drive a dead end.
    const theirs = gradebookWith('Room 14')
    const onDevice = gradebookWith('Room 14 after Wednesday')
    const file = fakePlace('deviceFile', { remembered: true, text: serializeGradebook(theirs) })
    const { store, gradebook } = destinations([file], {
      onDevice,
      agreed: canonicalJson(theirs),
    })

    await store.getState().start()

    expect(nameIn(gradebook.getState().gradebook)).toBe('Room 14 after Wednesday')
    expect(store.getState().disagreement).toBeUndefined()
    // And a write puts the copy right, rather than the teacher being asked to choose.
    await store.getState().writeNow()
    expect(nameIn(JSON.parse(file.contents() ?? '{}') as Gradebook)).toBe('Room 14 after Wednesday')
  })

  it('stops and asks only when both have moved on since they agreed', async () => {
    const agreed = gradebookWith('Room 14')
    const onDevice = gradebookWith('Room 14 as marked here')
    const theirs = gradebookWith('Room 14 as marked there')
    const file = fakePlace('drive', { remembered: true, text: serializeGradebook(theirs) })
    const { store, gradebook } = destinations([file], {
      onDevice,
      agreed: canonicalJson(agreed),
    })

    await store.getState().start()

    expect(store.getState().disagreement).toMatchObject({
      where: 'drive',
      location: { kind: 'nameOnly', name: 'gradebook-in-drive.greatbook.json' },
      differentGradebooks: false,
    })
    // The class renamed on both computers, which is the one thing here that cannot be
    // worked out, and it comes through as itself rather than as a whole-document choice.
    expect(store.getState().disagreement?.differences?.questions).toHaveLength(1)
    expect(store.getState().disagreement?.differences?.questions[0]?.because).toEqual({
      kind: 'changedOnBoth',
      map: 'sections',
      id: 'elem-sec-1',
    })
    expect(store.getState().disagreement?.answered.size).toBe(0)
    // Nothing has been decided for the teacher, and neither copy has been touched.
    expect(nameIn(gradebook.getState().gradebook)).toBe('Room 14 as marked here')
    expect(file.contents()).toBe(serializeGradebook(theirs))
    expect(store.getState().kept.map((one) => [one.where, one.status.kind])).toEqual([
      ['drive', 'needsYou'],
    ])
  })

  it('says so in its own words when it is not the same gradebook at all', async () => {
    // A colleague's gradebook, or last year's. Never settled by combining or by taking
    // the newer, because neither answer is right.
    const onDevice = gradebookWith('Room 14')
    const other = buildElementaryGradebook()
    const somebodyElses: Gradebook = {
      ...other,
      meta: { ...other.meta, documentId: 'another-gradebook' as Gradebook['meta']['documentId'] },
    }
    const file = fakePlace('deviceFile', {
      remembered: true,
      text: serializeGradebook(somebodyElses),
    })
    const { store, gradebook } = destinations([file], { onDevice })

    await store.getState().start()

    expect(store.getState().disagreement?.differentGradebooks).toBe(true)
    expect(nameIn(gradebook.getState().gradebook)).toBe('Room 14')
    expect(file.contents()).toBe(serializeGradebook(somebodyElses))
  })
})

describe('answering the differences left after two copies were brought together', () => {
  // The whole point of the notice now. Two computers that both moved on used to mean a
  // choice between two afternoons; what is offered here is the two or three things that
  // genuinely differ, with everything else already added up.

  function bothRenamedTheClass() {
    const agreed = gradebookWith('Room 14')
    const onDevice = gradebookWith('Room 14 as marked here')
    const theirs = gradebookWith('Room 14 as marked there')
    const file = fakePlace('drive', { remembered: true, text: serializeGradebook(theirs) })
    return { file, ...destinations([file], { onDevice, agreed: canonicalJson(agreed) }) }
  }

  it('applies nothing until every one of them has an answer', async () => {
    const { store, gradebook, file } = bothRenamedTheClass()
    await store.getState().start()
    const asked = store.getState().disagreement?.differences?.questions ?? []
    expect(asked.length).toBeGreaterThan(0)

    // Nothing yet, because this is a document that is in neither place: applying half of
    // it would leave a gradebook on screen that nobody chose and no way back to either.
    expect(nameIn(gradebook.getState().gradebook)).toBe('Room 14 as marked here')
    expect(store.getState().disagreement).toBeDefined()
    expect(file.contents()).toBe(serializeGradebook(gradebookWith('Room 14 as marked there')))
  })

  it('takes the side the teacher chose, and clears the notice', async () => {
    const { store, gradebook } = bothRenamedTheClass()
    await store.getState().start()
    const key = store.getState().disagreement?.differences?.questions[0]?.key
    if (key === undefined) throw new Error('nothing was asked')

    store.getState().answerDifference(key, 'there')
    await store.getState().settleDifferences()

    expect(nameIn(gradebook.getState().gradebook)).toBe('Room 14 as marked there')
    expect(store.getState().disagreement).toBeUndefined()
    // And the top bar says saved, because the copy on this computer was written before the
    // store was told. Saying unsaved would be a lie rendered in the same second as the
    // notice coming down, about a gradebook that is safe.
    expect(gradebook.getState().saveStatus.kind).toBe('saved')
  })

  it('honors the other side just as readily', async () => {
    const { store, gradebook } = bothRenamedTheClass()
    await store.getState().start()
    const key = store.getState().disagreement?.differences?.questions[0]?.key
    if (key === undefined) throw new Error('nothing was asked')

    store.getState().answerDifference(key, 'here')
    await store.getState().settleDifferences()

    expect(nameIn(gradebook.getState().gradebook)).toBe('Room 14 as marked here')
    expect(store.getState().disagreement).toBeUndefined()
  })

  it('carries the settled document out to the place rather than waiting for a beat', async () => {
    // It is in neither copy, so nothing else is coming to carry it: the place holds only
    // its own half of the afternoon until this write lands.
    const { store, file } = bothRenamedTheClass()
    await store.getState().start()
    const key = store.getState().disagreement?.differences?.questions[0]?.key
    if (key === undefined) throw new Error('nothing was asked')

    store.getState().answerDifference(key, 'here')
    await store.getState().settleDifferences()

    expect(nameIn(JSON.parse(file.contents() ?? '{}') as Gradebook)).toBe('Room 14 as marked here')
  })

  it('says once that both computers work is now in the gradebook', async () => {
    // The panel closes and the numbers change, most of them in parts the teacher was never
    // asked about. Saying nothing at that moment is the difference between a gradebook that
    // explains itself and one that changes for no visible reason.
    const { store, copies } = bothRenamedTheClass()
    await store.getState().start()
    let said = 0
    let how: string | undefined
    copies.subscribeTookUpWork((arrived) => {
      said += 1
      how = arrived
    })
    const key = store.getState().disagreement?.differences?.questions[0]?.key
    if (key === undefined) throw new Error('nothing was asked')

    store.getState().answerDifference(key, 'here')
    await store.getState().settleDifferences()

    expect(said).toBe(1)
    expect(how).toBe('broughtTogether')
  })

  it('keeps the place, so it goes on being written afterwards', async () => {
    const { store } = bothRenamedTheClass()
    await store.getState().start()
    const key = store.getState().disagreement?.differences?.questions[0]?.key
    if (key === undefined) throw new Error('nothing was asked')

    store.getState().answerDifference(key, 'here')
    await store.getState().settleDifferences()

    expect(store.getState().kept.map((one) => one.where)).toEqual(['drive'])
  })

  // Two things changed on both computers, so there are two to answer and the rule that
  // nothing is applied until the last of them can be seen at all. With one question the
  // guard is unreachable, and a test built on one proves only that answering works.
  const alsoNamedTheChild = (gb: Gradebook, first: string): Gradebook => {
    const child = Object.values(gb.students)[0]
    if (child === undefined) throw new Error('the fixture has nobody in it')
    return { ...gb, students: { ...gb.students, [child.id]: { ...child, firstName: first } } }
  }
  const childIn = (gb: Gradebook | null): string | undefined =>
    gb === null ? undefined : Object.values(gb.students)[0]?.firstName

  function bothChangedTwoThings() {
    const agreed = gradebookWith('Room 14')
    const onDevice = alsoNamedTheChild(gradebookWith('Room 14 as marked here'), 'AdaHere')
    const theirs = alsoNamedTheChild(gradebookWith('Room 14 as marked there'), 'AdaThere')
    const file = fakePlace('drive', { remembered: true, text: serializeGradebook(theirs) })
    return { file, ...destinations([file], { onDevice, agreed: canonicalJson(agreed) }) }
  }

  it('holds everything back while any of them is still unanswered', async () => {
    const { store, gradebook, file } = bothChangedTwoThings()
    await store.getState().start()
    const asked = store.getState().disagreement?.differences?.questions ?? []
    expect(asked).toHaveLength(2)
    const first = asked[0]?.key
    if (first === undefined) throw new Error('nothing was asked')

    store.getState().answerDifference(first, 'there')

    // Recorded, and that is all: the gradebook on screen is untouched, the place is
    // untouched, and the notice is still up with the other difference still to settle.
    expect(store.getState().disagreement?.answered.get(first)).toBe('there')
    expect(nameIn(gradebook.getState().gradebook)).toBe('Room 14 as marked here')
    expect(childIn(gradebook.getState().gradebook)).toBe('AdaHere')
    expect(file.contents()).toBe(
      serializeGradebook(alsoNamedTheChild(gradebookWith('Room 14 as marked there'), 'AdaThere')),
    )
    expect(store.getState().disagreement).toBeDefined()
  })

  it('applies both answers at once, when the teacher says they are done', async () => {
    // One from each side, which is the case the whole feature is for: neither afternoon is
    // set aside, and what lands is a document that is in neither copy.
    const { store, gradebook } = bothChangedTwoThings()
    await store.getState().start()
    const asked: readonly Question[] = store.getState().disagreement?.differences?.questions ?? []
    const about = (map: string) => asked.find((one) => one.key.includes(map))?.key
    const theClass = about('sections')
    const theChild = about('students')
    if (theClass === undefined || theChild === undefined) throw new Error('not the two expected')

    store.getState().answerDifference(theClass, 'here')
    store.getState().answerDifference(theChild, 'there')
    await store.getState().settleDifferences()

    expect(nameIn(gradebook.getState().gradebook)).toBe('Room 14 as marked here')
    expect(childIn(gradebook.getState().gradebook)).toBe('AdaThere')
    expect(store.getState().disagreement).toBeUndefined()
  })

  it('lets a teacher change an answer before the last one is given', async () => {
    const { store, gradebook } = bothChangedTwoThings()
    await store.getState().start()
    const asked: readonly Question[] = store.getState().disagreement?.differences?.questions ?? []
    const about = (map: string) => asked.find((one) => one.key.includes(map))?.key
    const theClass = about('sections')
    const theChild = about('students')
    if (theClass === undefined || theChild === undefined) throw new Error('not the two expected')

    store.getState().answerDifference(theClass, 'there')
    store.getState().answerDifference(theClass, 'here')
    store.getState().answerDifference(theChild, 'here')
    await store.getState().settleDifferences()

    expect(nameIn(gradebook.getState().gradebook)).toBe('Room 14 as marked here')
    expect(childIn(gradebook.getState().gradebook)).toBe('AdaHere')
  })

  it('settles nothing while one of them is still unanswered', async () => {
    // The button that presses this is disabled until every one has an answer, and this is
    // what makes that true rather than merely shown: a stale press, or a second window,
    // must not apply half a set.
    const { store, gradebook, file } = bothChangedTwoThings()
    await store.getState().start()
    const asked: readonly Question[] = store.getState().disagreement?.differences?.questions ?? []
    const first = asked[0]?.key
    if (first === undefined) throw new Error('nothing was asked')
    const before = file.contents()
    const readSoFar = file.reads()

    store.getState().answerDifference(first, 'here')
    await store.getState().settleDifferences()

    expect(nameIn(gradebook.getState().gradebook)).toBe('Room 14 as marked here')
    expect(childIn(gradebook.getState().gradebook)).toBe('AdaHere')
    expect(file.contents()).toBe(before)
    expect(store.getState().disagreement).toBeDefined()
    // And the place was not even asked. Half a set of answers cannot produce a document,
    // so reading the copy there to find that out again would be a whole gradebook over a
    // school's network for nothing.
    expect(file.reads()).toBe(readSoFar)
  })

  it('ignores an answer to a question that is not being asked', async () => {
    const { store, gradebook } = bothRenamedTheClass()
    await store.getState().start()

    store.getState().answerDifference('changedOnBoth:students:nobody', 'there')

    expect(store.getState().disagreement?.answered.size).toBe(0)
    expect(nameIn(gradebook.getState().gradebook)).toBe('Room 14 as marked here')
  })

  it('ignores a side the question does not offer, because that side would erase marking', async () => {
    // The merge offers one way only where the other would take a mark with it. Honoring a
    // side it did not offer is exactly the loss that rule exists to prevent, so the answer
    // is checked against the question rather than trusted.
    const { store, gradebook } = bothRenamedTheClass()
    await store.getState().start()
    const which = store.getState().disagreement
    const found = which?.differences
    const asked = found?.questions[0]
    if (which === undefined || found === undefined || asked === undefined)
      throw new Error('nothing was asked')
    store.setState({
      disagreement: {
        ...which,
        differences: { ...found, questions: [{ ...asked, answers: ['here'] }] },
      },
    })

    store.getState().answerDifference(asked.key, 'there')

    expect(store.getState().disagreement?.answered.size).toBe(0)
    expect(nameIn(gradebook.getState().gradebook)).toBe('Room 14 as marked here')
  })
})

describe('settling a disagreement', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  async function stuck() {
    const agreed = gradebookWith('Room 14')
    const onDevice = gradebookWith('Room 14 as marked here')
    const theirs = gradebookWith('Room 14 as marked there')
    const file = fakePlace('drive', { remembered: true, text: serializeGradebook(theirs) })
    const built = destinations([file], { onDevice, agreed: canonicalJson(agreed) })
    await built.store.getState().start()
    expect(built.store.getState().disagreement).toBeDefined()
    return { ...built, file }
  }

  it('keeps what is here, and says the other copy has been seen before replacing it', async () => {
    const { store, gradebook, file } = await stuck()

    await store.getState().keepWhatIsHere()

    expect(store.getState().disagreement).toBeUndefined()
    expect(nameIn(gradebook.getState().gradebook)).toBe('Room 14 as marked here')
    // Saying the copy there has been seen is what lets the next write replace it, rather
    // than a write that skips the check that found the disagreement.
    expect(file.seen()).toBe(1)
    // And what is marked is what was read, not whatever is there by the time it is marked:
    // another computer writing in between would otherwise be replaced by the write below.
    expect(file.seenAsRead()).toBe(1)
    expect(nameIn(JSON.parse(file.contents() ?? '{}') as Gradebook)).toBe('Room 14 as marked here')
  })

  it('takes what is there, and records the agreement so it is not asked again', async () => {
    const { store, gradebook, agreement } = await stuck()

    await store.getState().takeWhatIsThere()

    expect(store.getState().disagreement).toBeUndefined()
    expect(nameIn(gradebook.getState().gradebook)).toBe('Room 14 as marked there')
    // Without this the next open would find the same disagreement all over again.
    const agreed = (await agreement.get('drive')?.read())?.unwrapOr(undefined)
    expect(agreed).toBe(canonicalJson(gradebookWith('Room 14 as marked there')))
  })

  // What the two buttons cost before there was any way to tell an addition from a
  // deletion. Each of them replaced one whole document with the other, so a row only the
  // losing side had simply stopped existing -- which is how a teacher pressing one of
  // these lost a class set of benchmark scores, four behavior records and three parent
  // conversations she had entered on her other computer.
  describe('and neither answer throws away a row nobody disagreed about', () => {
    // Two copies of one gradebook that each hold a contact record the other has never
    // seen. Nothing here is a disagreement: they are different rows.
    async function eachWithTheirOwn() {
      const agreed = gradebookWith('Room 14')
      const aRecord = (id: string, note: string) => ({
        id,
        studentId: Object.values(agreed.students)[0]?.id,
        methodId: Object.values(agreed.contactMethods)[0]?.id,
        date: '2026-10-16',
        note,
        createdAt: '2026-10-16T12:00:00.000Z',
        updatedAt: '2026-10-16T12:00:00.000Z',
      })
      const withRecord = (name: string, id: string, note: string) =>
        ({
          ...gradebookWith(name),
          contactRecords: { [id]: aRecord(id, note) },
        }) as unknown as Gradebook

      const onDevice = withRecord('Room 14 as marked here', 'oursOnly', 'called home')
      const theirs = withRecord('Room 14 as marked there', 'theirsOnly', 'emailed home')
      const file = fakePlace('drive', { remembered: true, text: serializeGradebook(theirs) })
      const built = destinations([file], { onDevice, agreed: canonicalJson(agreed) })
      await built.store.getState().start()
      expect(built.store.getState().disagreement).toBeDefined()
      return { ...built, file }
    }

    const contactsIn = (gb: Gradebook | null): string[] =>
      gb === null ? [] : Object.keys(gb.contactRecords).sort()

    it('keeps what is here and still brings over the other copy’s row', async () => {
      const { store, gradebook, file } = await eachWithTheirOwn()

      await store.getState().keepWhatIsHere()

      expect(store.getState().disagreement).toBeUndefined()
      // The name is what the two disagreed about, and this computer won it.
      expect(nameIn(gradebook.getState().gradebook)).toBe('Room 14 as marked here')
      expect(contactsIn(gradebook.getState().gradebook)).toEqual(['oursOnly', 'theirsOnly'])
      // And the copy there holds both as well, rather than only this computer's half.
      expect(contactsIn(JSON.parse(file.contents() ?? '{}') as Gradebook)).toEqual([
        'oursOnly',
        'theirsOnly',
      ])
    })

    it('takes what is there and still keeps this computer’s row', async () => {
      const { store, gradebook, file } = await eachWithTheirOwn()

      await store.getState().takeWhatIsThere()

      expect(store.getState().disagreement).toBeUndefined()
      expect(nameIn(gradebook.getState().gradebook)).toBe('Room 14 as marked there')
      expect(contactsIn(gradebook.getState().gradebook)).toEqual(['oursOnly', 'theirsOnly'])
      expect(contactsIn(JSON.parse(file.contents() ?? '{}') as Gradebook)).toEqual([
        'oursOnly',
        'theirsOnly',
      ])
    })

    it('changes nothing when the two will not go together', async () => {
      // She deleted a way of contacting people on the other computer, and used it here.
      // Each copy opens perfectly well on its own; the union does not, because the record
      // kept here names a method the other copy is on record as having removed.
      //
      // The point is what must not happen next. Using that file on its own would be a
      // silent deletion of every row only this computer has -- and silent is the word,
      // because the count the teacher is shown comes from the same walk that failed. The
      // other button cannot lose anything when it fails, since failing there means keeping
      // this copy unchanged, so this one refuses in the same way.
      const agreed = gradebookWith('Room 14')
      const method = Object.values(agreed.contactMethods)[0]
      const student = Object.values(agreed.students)[0]
      if (method === undefined || student === undefined) throw new Error('the fixture is thin')

      const theirs = {
        ...gradebookWith('Room 14 as marked there'),
        contactMethods: Object.fromEntries(
          Object.entries(agreed.contactMethods).filter(([id]) => id !== method.id),
        ),
        // The records that used it went with it there, which is what its own removal does.
        contactRecords: Object.fromEntries(
          Object.entries(agreed.contactRecords).filter(
            ([, row]) => (row as { methodId: string }).methodId !== method.id,
          ),
        ),
        removals: {
          [`contactMethods:${method.id}`]: {
            map: 'contactMethods',
            entity: method.id,
            at: '2026-10-16T12:00:00.000Z',
          },
        },
      } as unknown as Gradebook

      const onDevice = {
        ...gradebookWith('Room 14 as marked here'),
        contactRecords: {
          oursOnly: {
            id: 'oursOnly',
            studentId: student.id,
            methodId: method.id,
            date: '2026-10-16',
            note: 'called home',
            createdAt: '2026-10-16T12:00:00.000Z',
            updatedAt: '2026-10-16T12:00:00.000Z',
          },
        },
      } as unknown as Gradebook

      const file = fakePlace('drive', { remembered: true, text: serializeGradebook(theirs) })
      const { store, gradebook } = destinations([file], {
        onDevice,
        agreed: canonicalJson(agreed),
      })
      await store.getState().start()
      expect(store.getState().disagreement).toBeDefined()

      await store.getState().takeWhatIsThere()

      // Nothing was changed, and the teacher is told rather than left to find out.
      expect(nameIn(gradebook.getState().gradebook)).toBe('Room 14 as marked here')
      expect(contactsIn(gradebook.getState().gradebook)).toEqual(['oursOnly'])
      expect(store.getState().problem).toBeDefined()
      // The choice is still the one it was before the press.
      expect(store.getState().disagreement).toBeDefined()
    })

    it('leaves out a row this computer is on record as having removed', async () => {
      // The other half of the rule, and the whole reason the document records removals:
      // without the note these two cases are the same pair of documents, and bringing the
      // row over would be undoing the teacher's own deletion.
      const agreed = gradebookWith('Room 14')
      const theirs = gradebookWith('Room 14 as marked there')
      const goneHere = Object.values(agreed.behaviorRecords)[0]
      if (goneHere === undefined) throw new Error('the fixture has no behavior records')
      const onDevice = {
        ...gradebookWith('Room 14 as marked here'),
        behaviorRecords: Object.fromEntries(
          Object.entries(agreed.behaviorRecords).filter(([id]) => id !== goneHere.id),
        ),
        removals: {
          [`behaviorRecords:${goneHere.id}`]: {
            map: 'behaviorRecords',
            entity: goneHere.id,
            at: '2026-10-16T12:00:00.000Z',
          },
        },
      } as unknown as Gradebook
      const file = fakePlace('drive', { remembered: true, text: serializeGradebook(theirs) })
      const { store, gradebook } = destinations([file], {
        onDevice,
        agreed: canonicalJson(agreed),
      })
      await store.getState().start()

      await store.getState().keepWhatIsHere()

      expect(gradebook.getState().gradebook?.behaviorRecords[goneHere.id]).toBeUndefined()
    })
  })

  it('refuses a damaged copy rather than replacing the year with it', async () => {
    const agreed = gradebookWith('Room 14')
    const onDevice = gradebookWith('Room 14 as marked here')
    const file = fakePlace('drive', { remembered: true, text: '{ not a gradebook' })
    const { store, gradebook } = destinations([file], {
      onDevice,
      agreed: canonicalJson(agreed),
    })
    await store.getState().start()

    await store.getState().takeWhatIsThere()

    expect(nameIn(gradebook.getState().gradebook)).toBe('Room 14 as marked here')
    expect(store.getState().problem).toBeDefined()
  })

  // Turning a place on records the pointer only after settling succeeds, so a
  // disagreement met on the way in leaves nothing remembered and nothing being kept.
  // Both buttons used to look there for the file, find nothing, and return in silence.
  async function stuckWhileTurningItOn() {
    const agreed = gradebookWith('Room 14')
    const onDevice = gradebookWith('Room 14 as marked here')
    const theirs = gradebookWith('Room 14 as marked there')
    const file = fakePlace('drive', {
      remembered: false,
      consent: 'granted',
      text: serializeGradebook(theirs),
    })
    const built = destinations([file], { onDevice, agreed: canonicalJson(agreed) })
    await built.store.getState().start()

    await built.store.getState().turnOn('drive')

    expect(built.store.getState().disagreement).toBeDefined()
    expect(file.remembered()).toBe(false)
    return { ...built, file }
  }

  it('keeps what is here even when the place was never remembered', async () => {
    const { store, gradebook, file } = await stuckWhileTurningItOn()

    await store.getState().keepWhatIsHere()

    expect(store.getState().disagreement).toBeUndefined()
    expect(nameIn(gradebook.getState().gradebook)).toBe('Room 14 as marked here')
    expect(nameIn(JSON.parse(file.contents() ?? '{}') as Gradebook)).toBe('Room 14 as marked here')
    // Remembered on the way out, or the same question would be asked at the next opening.
    expect(file.remembered()).toBe(true)
  })

  it('takes what is there even when the place was never remembered', async () => {
    const { store, gradebook, file } = await stuckWhileTurningItOn()

    await store.getState().takeWhatIsThere()

    expect(store.getState().disagreement).toBeUndefined()
    expect(nameIn(gradebook.getState().gradebook)).toBe('Room 14 as marked there')
    expect(file.remembered()).toBe(true)
  })

  it('says why the choice could not be carried out, and keeps asking it', async () => {
    const agreed = gradebookWith('Room 14')
    const onDevice = gradebookWith('Room 14 as marked here')
    const theirs = gradebookWith('Room 14 as marked there')
    const file = fakePlace('drive', {
      remembered: true,
      text: serializeGradebook(theirs),
      seeingFails: new Error('Google Drive cannot be reached from this computer.'),
    })
    const { store } = destinations([file], { onDevice, agreed: canonicalJson(agreed) })
    await store.getState().start()

    await store.getState().keepWhatIsHere()

    // The notice stays, because being unable to reach Drive is not an answer to the
    // question it asks. Without this the button flipped back and said nothing at all.
    expect(store.getState().disagreement).toBeDefined()
    expect(store.getState().problem?.message).toContain('cannot be reached')
  })

  it('asks about a copy that is found to disagree while the app is open', async () => {
    const onDevice = gradebookWith('Room 14')
    const file = fakePlace('drive', { remembered: true, text: serializeGradebook(onDevice) })
    const { store, gradebook, copies } = destinations([file], { onDevice })
    await store.getState().start()
    expect(store.getState().disagreement).toBeUndefined()

    // Another computer writes to the same file, and this one is refused the next time it
    // tries. Only the way in used to raise the notice, so this went to Settings as a
    // status line and the teacher was offered no choice at all until they restarted.
    file.refuseNextWrite(
      new PersistenceError('conflict', 'That copy has been changed somewhere else.'),
    )
    gradebook.getState().replace(gradebookWith('Room 14 as marked here'))
    await copies.writeAll('asked')

    expect(store.getState().disagreement?.where).toBe('drive')
    expect(store.getState().disagreement?.differentGradebooks).toBe(false)
  })
})

describe('turning a place on and off', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('writes a copy at once, so the teacher sees it appear', async () => {
    const onDevice = gradebookWith('Room 14')
    const file = fakePlace('deviceFile')
    const { store } = destinations([file], { onDevice })
    await store.getState().start()

    await store.getState().turnOn('deviceFile')

    expect(store.getState().kept.map((one) => one.where)).toEqual(['deviceFile'])
    expect(file.remembered()).toBe(true)
    expect(nameIn(JSON.parse(file.contents() ?? '{}') as Gradebook)).toBe('Room 14')
  })

  it('stops keeping one without touching what is already there', async () => {
    const onDevice = gradebookWith('Room 14')
    const file = fakePlace('deviceFile', { remembered: true, text: serializeGradebook(onDevice) })
    const { store, agreement } = destinations([file], { onDevice })
    await store.getState().start()

    await store.getState().turnOff('deviceFile')

    expect(store.getState().kept).toEqual([])
    // The teacher's file is the teacher's, so it is left exactly as it was.
    expect(file.contents()).toBe(serializeGradebook(onDevice))
    expect(file.remembered()).toBe(false)
    // What the two last agreed on describes a pairing that has been taken apart. Left
    // behind, it would make the next first meeting look like a settled one.
    expect((await agreement.get('deviceFile')?.read())?.unwrapOr(undefined)).toBeUndefined()
  })

  it('keeps the gradebook, not the place, when a place is turned off and on again', async () => {
    const onDevice = gradebookWith('Room 14')
    const file = fakePlace('deviceFile', { remembered: true, text: serializeGradebook(onDevice) })
    const { store, gradebook } = destinations([file], { onDevice })
    await store.getState().start()

    await store.getState().change('deviceFile')

    expect(nameIn(gradebook.getState().gradebook)).toBe('Room 14')
    expect(store.getState().kept.map((one) => one.where)).toEqual(['deviceFile'])
  })
})

describe('taking a copy out and putting one back', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('never goes to Google Drive, whatever else is being kept there', async () => {
    // A copy in Drive would need an account and a network, which the plainest safeguard
    // in the app must not, and it would put a second gradebook in Drive that this app had
    // marked as its own -- so looking for the gradebook later would find two.
    const drive = fakePlace('drive', { remembered: true })
    const { store } = destinations([drive], { onDevice: gradebookWith('Room 14') })
    await store.getState().start()

    expect(await store.getState().saveCopyAs('a-copy.greatbook.json', 'text')).toEqual({
      kind: 'unsupported',
    })
    expect(await store.getState().readCopyFrom()).toEqual({ kind: 'unsupported' })
  })

  it('goes to a file on this computer when there is one to go to', async () => {
    const file = fakePlace('deviceFile', { remembered: true })
    const { store } = destinations([file], { onDevice: gradebookWith('Room 14') })
    await store.getState().start()

    const saved = await store.getState().saveCopyAs('a-copy.greatbook.json', 'the copy')

    expect(saved.kind).toBe('saved')
    expect(file.contents()).toBe('the copy')
  })

  it('says what went wrong rather than claiming a copy was written', async () => {
    // Not remembered, so opening writes nothing to it and the failure below is the one
    // this test set up rather than the one that seeded an empty file.
    const file = fakePlace('deviceFile', { writeFails: new Error('the disk is full') })
    const { store } = destinations([file], { onDevice: gradebookWith('Room 14') })
    await store.getState().start()

    expect(await store.getState().saveCopyAs('a-copy.greatbook.json', 'the copy')).toEqual({
      kind: 'failed',
      message: 'the disk is full',
    })
  })
})

// Kept out of the cases above because it is about the shape of the answer rather than
// about a rule: the interface reads this to draw the section, and a place that cannot be
// renamed must not be offered a rename.
describe('what the interface is told', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('gives every copy the one name the teacher typed', async () => {
    // One name, not one per place. They are copies of one gradebook, so a teacher who
    // calls it Room 14 means Room 14 wherever it is kept, and two names for the same
    // thing is exactly the confusion this is meant to spare them.
    const onDevice = gradebookWith('Room 14')
    const text = serializeGradebook(onDevice)
    const file = fakePlace('deviceFile', { remembered: true, text, canRename: true })
    const drive = fakePlace('drive', { remembered: true, text, canRename: true })
    const { store } = destinations([file, drive], { onDevice })
    await store.getState().start()

    await store.getState().rename('Room 14')

    expect(store.getState().kept.map((one) => fileNameIn(one.location))).toEqual([
      'Room 14.greatbook.json',
      'Room 14.greatbook.json',
    ])
  })

  it('names the gradebook itself, not just the files', async () => {
    // The name is the gradebook's, and the filenames follow it. Before this, the box in
    // Settings was the filename of whichever copy happened to be first in the list, so a
    // gradebook with no renameable copy had no name at all.
    const onDevice = gradebookWith('Room 14')
    const file = fakePlace('deviceFile', {
      remembered: true,
      text: serializeGradebook(onDevice),
      canRename: true,
    })
    const { store, gradebook } = destinations([file], { onDevice })
    await store.getState().start()

    await store.getState().rename('Room 14')

    expect(gradebook.getState().gradebook?.meta.name).toBe('Room 14')
  })

  it('reports a place that will not take a name rather than passing over it', async () => {
    // A place that will not rename what it was given and has no dialog to offer instead,
    // so there is nothing left to do but say so. Its copy keeps the name it had, and the
    // others still take the one the teacher just typed.
    //
    // The silence is the bug this replaces. The answer each place gave was thrown away, so
    // a rename that failed in one place and succeeded in another left the two copies under
    // different names with nothing anywhere saying why.
    const onDevice = gradebookWith('Room 14')
    const text = serializeGradebook(onDevice)
    const file = fakePlace('deviceFile', { remembered: true, text, canRename: true })
    const stubborn = fakePlace('drive', {
      remembered: true,
      text,
      canRename: false,
      teacherChoosesTheFile: false,
    })
    const { store, gradebook } = destinations([file, stubborn], { onDevice })
    await store.getState().start()

    expect(store.getState().kept.map((one) => one.canBeRenamed)).toEqual([true, false])

    await store.getState().rename('Room 14')

    expect(store.getState().kept.map((one) => fileNameIn(one.location))).toEqual([
      'Room 14.greatbook.json',
      'gradebook-in-drive.greatbook.json',
    ])
    expect(store.getState().kept.map((one) => one.rename?.kind)).toEqual(['renamed', 'unsupported'])
    // And the gradebook is called what the teacher typed regardless. A copy that would not
    // follow is a fact about that copy, not a reason to leave the gradebook unnamed.
    expect(gradebook.getState().gradebook?.meta.name).toBe('Room 14')
  })

  it('carries the reason a place gave for refusing', async () => {
    const onDevice = gradebookWith('Room 14')
    const file = fakePlace('deviceFile', {
      remembered: true,
      text: serializeGradebook(onDevice),
      canRename: true,
      renameRefusedBecause: 'A file named that is already in that folder.',
    })
    const { store } = destinations([file], { onDevice })
    await store.getState().start()

    await store.getState().rename('Room 14')

    expect(store.getState().kept[0]?.rename).toEqual({
      kind: 'refused',
      why: 'A file named that is already in that folder.',
    })
    // The file kept the name it had.
    expect(fileNameIn(store.getState().kept[0]?.location ?? { kind: 'nameOnly', name: '' })).toBe(
      'gradebook-in-deviceFile.greatbook.json',
    )
  })

  // A place that is no longer being kept must not carry its answer onto the next one.
  it('forgets what a place said once it is turned off', async () => {
    const onDevice = gradebookWith('Room 14')
    const file = fakePlace('deviceFile', {
      remembered: true,
      text: serializeGradebook(onDevice),
      canRename: true,
      renameRefusedBecause: 'no',
    })
    const { store } = destinations([file], { onDevice })
    await store.getState().start()
    await store.getState().rename('Room 14')

    await store.getState().turnOff('deviceFile')
    await store.getState().turnOn('deviceFile')

    expect(store.getState().kept[0]?.rename).toBeUndefined()
  })

  // The bug this exists for cost a teacher the copy they thought they had.
  //
  // The repository handed to the copy scheduler used to capture the writable once, when
  // the place was taken up. On the desktop the reference is a path, so renaming the file
  // gives it a new one -- and the captured writable went on writing to the old path,
  // recreating the file under its old name at every later save. The teacher was left with
  // two files, and the one they had just named stopped being updated.
  it('writes to the file it was renamed to, not the one it used to be', async () => {
    const onDevice = gradebookWith('Room 14')
    const file = fakePlace('deviceFile', {
      remembered: true,
      text: serializeGradebook(onDevice),
      canRename: true,
      // The desktop app, where a rename really does make a different reference.
      renameRebindsFile: true,
    })
    const { store } = destinations([file], { onDevice })
    await store.getState().start()
    const wasCalled = 'gradebook-in-deviceFile.greatbook.json'

    await store.getState().rename('Room 14')
    await store.getState().writeNow()

    expect(fileNameIn(store.getState().kept[0]?.location ?? { kind: 'nameOnly', name: '' })).toBe(
      'Room 14.greatbook.json',
    )
    // The renamed file is the one that got the write.
    expect(file.contents()).toBeDefined()
    expect(file.writes()).toBeGreaterThan(0)
    // And nothing was recreated under the name it used to have.
    expect(file.writesTo(wasCalled)).toBe(0)
    expect(file.contentsOf(wasCalled)).toBeUndefined()
  })

  // Google Drive has no dialog. Under drive.file this app sees only the gradebooks it made
  // itself, so choosing a file there means finding the same one again -- after signing the
  // teacher in to do it. The interface must not offer a choice that does not exist.
  it('says there is no other file to choose where the place has no dialog', async () => {
    const onDevice = gradebookWith('Room 14')
    const text = serializeGradebook(onDevice)
    const file = fakePlace('deviceFile', { remembered: true, text })
    const drive = fakePlace('drive', {
      remembered: true,
      text,
      canRename: true,
      teacherChoosesTheFile: false,
    })
    const { store } = destinations([file, drive], { onDevice })

    await store.getState().start()

    expect(store.getState().kept.map((one) => one.canBeChosen)).toEqual([true, false])
  })

  // The dialog opens with the name the teacher gave their gradebook, not the one the app
  // made up from the school year.
  it('offers the gradebook’s own name when a file is chosen', async () => {
    const onDevice = gradebookWith('Room 14')
    const file = fakePlace('deviceFile', {
      remembered: true,
      text: serializeGradebook(onDevice),
      canRename: true,
    })
    const { store, gradebook } = destinations([file], { onDevice })
    await store.getState().start()
    await store.getState().rename('Room 14')

    await store.getState().change('deviceFile')

    expect(gradebook.getState().gradebook?.meta.name).toBe('Room 14')
    expect(file.suggested()).toBe('Room 14.greatbook.json')
  })
})

// Naming a gradebook whose file will not take a name.
//
// Chrome is the case this exists for: it offers move() on every handle and refuses it for
// any file that came from a picker. Being told it cannot be done leaves a teacher looking
// at a file called something else, so the app asks for a file that can carry the name --
// with the name already in the box, so it is one click.
describe('a name a file will not take', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  const browserLike = (text: string) =>
    fakePlace('deviceFile', { remembered: true, text, canRename: false })

  it('offers a new file of that name, and takes it', async () => {
    const onDevice = gradebookWith('Room 14')
    const file = browserLike(serializeGradebook(onDevice))
    const { store, gradebook } = destinations([file], { onDevice })
    await store.getState().start()

    await store.getState().rename('Room 14')

    expect(file.suggested()).toBe('Room 14.greatbook.json')
    expect(store.getState().kept[0]?.rename).toEqual({
      kind: 'newFile',
      name: 'Room 14.greatbook.json',
    })
    expect(gradebook.getState().gradebook?.meta.name).toBe('Room 14')
  })

  // The teacher said no, so nothing happened -- including to the gradebook's own name,
  // which is what lets the box on screen go back to what it said before.
  it('changes nothing at all when the dialog is closed', async () => {
    const onDevice = gradebookWith('Room 14')
    const file = fakePlace('deviceFile', {
      remembered: true,
      text: serializeGradebook(onDevice),
      canRename: false,
      pickFails: true,
    })
    const { store, gradebook } = destinations([file], { onDevice })
    await store.getState().start()

    await store.getState().rename('Room 14')

    expect(gradebook.getState().gradebook?.meta.name).toBeUndefined()
    expect(store.getState().kept[0]?.rename).toBeUndefined()
    expect(fileNameIn(store.getState().kept[0]?.location ?? { kind: 'nameOnly', name: '' })).toBe(
      'gradebook-in-deviceFile.greatbook.json',
    )
  })

  // Half a rename is the state this whole area exists to prevent. Drive renames without
  // asking anything, so backing out of the file dialog afterwards would otherwise leave
  // Drive called Room 14 and everything else called what it was.
  it('puts back a copy that had already taken the name', async () => {
    const onDevice = gradebookWith('Room 14')
    const text = serializeGradebook(onDevice)
    const file = fakePlace('deviceFile', {
      remembered: true,
      text,
      canRename: false,
      pickFails: true,
    })
    const drive = fakePlace('drive', { remembered: true, text, canRename: true })
    const { store, gradebook } = destinations([file, drive], { onDevice })
    await store.getState().start()

    await store.getState().rename('Room 14')

    expect(store.getState().kept.map((one) => fileNameIn(one.location))).toEqual([
      'gradebook-in-deviceFile.greatbook.json',
      'gradebook-in-drive.greatbook.json',
    ])
    expect(gradebook.getState().gradebook?.meta.name).toBeUndefined()
  })

  it('leaves every name alone when nothing was typed', async () => {
    const onDevice = gradebookWith('Room 14')
    const drive = fakePlace('drive', {
      remembered: true,
      text: serializeGradebook(onDevice),
      canRename: true,
    })
    const { store } = destinations([drive], { onDevice })
    await store.getState().start()

    await store.getState().rename('   ')

    expect(fileNameIn(store.getState().kept[0]?.location ?? { kind: 'nameOnly', name: '' })).toBe(
      'gradebook-in-drive.greatbook.json',
    )
  })
})

describe('turning on a place that has to be signed in to', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('asks for permission before it goes looking for the gradebook', async () => {
    // The order is the bug this exists for. Finding or making the gradebook in Google
    // Drive needs a token, so asking for the file first asks Google for something it
    // refuses until the teacher has signed in -- and then the switch went back to off
    // with nothing said about why. In a browser it happened to work, because the silent
    // ask there opened a sign-in window as a side effect; taking that side effect away is
    // what made the desktop app's Drive button do nothing at all.
    const onDevice = gradebookWith('Room 14')
    const drive = fakePlace('drive', { text: serializeGradebook(onDevice), consent: 'granted' })
    const { store } = destinations([drive], { onDevice })
    await store.getState().start()

    await store.getState().turnOn('drive')

    expect(drive.asked()).toEqual(['consent', 'pick'])
    expect(store.getState().kept.map((one) => one.where)).toEqual(['drive'])
    expect(store.getState().problem).toBeUndefined()
  })

  it('says why, rather than going quiet, when signing in did not finish', async () => {
    const onDevice = gradebookWith('Room 14')
    const drive = fakePlace('drive', { consent: 'prompt' })
    const { store } = destinations([drive], { onDevice })
    await store.getState().start()

    await store.getState().turnOn('drive')

    // Nothing was looked for, because there was no permission to look with.
    expect(drive.asked()).toEqual(['consent'])
    expect(store.getState().kept).toEqual([])
    expect(store.getState().problem?.message).toContain('Sign-in did not finish')
  })

  it('says so plainly when there is no network to sign in over', async () => {
    const onDevice = gradebookWith('Room 14')
    const drive = fakePlace('drive', { consent: 'offline' })
    const { store } = destinations([drive], { onDevice })
    await store.getState().start()

    await store.getState().turnOn('drive')

    expect(store.getState().problem?.kind).toBe('offline')
    expect(store.getState().problem?.message).toContain('This computer is offline')
  })

  it('says so when the place agreed and then could not be reached', async () => {
    const onDevice = gradebookWith('Room 14')
    const drive = fakePlace('drive', { consent: 'granted', pickFails: true })
    const { store } = destinations([drive], { onDevice })
    await store.getState().start()

    await store.getState().turnOn('drive')

    expect(store.getState().kept).toEqual([])
    expect(store.getState().problem?.message).toContain('could not be reached')
  })

  it('stays quiet when a file dialog was simply closed', async () => {
    // A place with no consent step is a file on a disk, where the dialog that names the
    // file is the permission. Closing it is a teacher changing their mind, not a fault,
    // and it wants no words at all.
    const onDevice = gradebookWith('Room 14')
    const file = fakePlace('deviceFile', { pickFails: true })
    const { store } = destinations([file], { onDevice })
    await store.getState().start()

    await store.getState().turnOn('deviceFile')

    expect(file.asked()).toEqual(['pick'])
    expect(store.getState().kept).toEqual([])
    expect(store.getState().problem).toBeUndefined()
  })
})

describe('what the interface is told as the copies are written', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('hears that a copy went, without anyone having pressed anything', async () => {
    // The copies are written on their own beat. Nothing here listened for that, so the
    // status on screen was whichever one was true when the place was taken up -- and for
    // a place taken up on the way in, that is the state it was created in. A copy being
    // written perfectly well every time it came due read as "Saving shortly" for ever.
    const onDevice = gradebookWith('Room 14')
    const file = fakePlace('deviceFile', { remembered: true, text: serializeGradebook(onDevice) })
    const built = destinations([file], { onDevice })
    await built.store.getState().start()
    // Taken up on the way in, the place holds exactly what is on screen. A mark made after
    // that is what there is to send.
    built.gradebook.getState().commit((gb) => {
      const first = Object.values(gb.sections)[0]
      if (first !== undefined) first.name = 'Room 15'
    })
    const before = file.writes()

    // What the beat does, with nobody touching the interface.
    await built.copies.writeAll('asked')

    expect(file.writes()).toBe(before + 1)
    expect(built.store.getState().kept[0]?.status.kind).toBe('upToDate')
  })

  it('hears that a copy stopped working, the same way', async () => {
    const onDevice = gradebookWith('Room 14')
    const file = fakePlace('deviceFile', {
      remembered: true,
      text: serializeGradebook(onDevice),
      writeFails: new Error('the folder is not there any more'),
    })
    const built = destinations([file], { onDevice })
    await built.store.getState().start()
    built.gradebook.getState().commit((gb) => {
      const first = Object.values(gb.sections)[0]
      if (first !== undefined) first.name = 'Room 15'
    })

    await built.copies.writeAll('asked')

    expect(built.store.getState().kept[0]?.status.kind).toBe('needsYou')
  })

  // A browser can withdraw permission to a file between one opening and the next, which
  // used to be passed over in silence: the copy simply stopped being kept, and a teacher
  // whose gradebook lived in a file was left with it in this browser alone and no way to
  // find out. These say what they are told instead.

  it('names the file it may no longer write to, rather than going quiet', async () => {
    const onDevice = gradebookWith('Room 14')
    const file = fakePlace('deviceFile', {
      remembered: true,
      access: 'prompt',
      text: serializeGradebook(onDevice),
    })
    const { store } = destinations([file], { onDevice })

    await store.getState().start()

    // Not kept, because nothing may be written there. Named, because the teacher has to
    // know which gradebook has stopped being copied.
    expect(store.getState().kept).toEqual([])
    const waiting = store.getState().needsPermission
    expect(waiting).toHaveLength(1)
    expect(waiting[0]?.where).toBe('deviceFile')
    expect(fileNameIn(waiting[0]?.location ?? { kind: 'nameOnly', name: '' })).toBe(
      'gradebook-in-deviceFile.greatbook.json',
    )
  })

  it('takes the file up again, and writes to it, once permission comes back', async () => {
    // Marked here while the permission was gone, so the file is behind and is owed them.
    const inTheFile = gradebookWith('Room 13')
    const onDevice = gradebookWith('Room 14')
    const file = fakePlace('deviceFile', {
      remembered: true,
      access: 'prompt',
      text: serializeGradebook(inTheFile),
    })
    const { store } = destinations([file], { onDevice, agreed: canonicalJson(inTheFile) })
    await store.getState().start()

    await store.getState().allowAgain('deviceFile')

    expect(store.getState().needsPermission).toEqual([])
    expect(store.getState().kept.map((one) => one.where)).toEqual(['deviceFile'])
    // Written at once rather than at the next due time, so a teacher who has just given
    // permission back sees the copy catch up.
    expect(file.writes()).toBeGreaterThan(0)
  })

  it('leaves the offer where it was when the teacher closes the dialog', async () => {
    const onDevice = gradebookWith('Room 14')
    const file = fakePlace('deviceFile', {
      remembered: true,
      access: 'prompt',
      grantOnRequest: false,
      text: serializeGradebook(onDevice),
    })
    const { store } = destinations([file], { onDevice })
    await store.getState().start()

    await store.getState().allowAgain('deviceFile')

    // Declining is not an answer, so it can be taken up later.
    expect(store.getState().needsPermission).toHaveLength(1)
    expect(store.getState().kept).toEqual([])
  })

  it('makes no second gradebook beside one that is only waiting on permission', async () => {
    const onDevice = gradebookWith('Room 14')
    const file = fakePlace('deviceFile', {
      remembered: true,
      access: 'prompt',
      hasDefault: true,
      text: serializeGradebook(onDevice),
    })
    const { store } = destinations([file], { onDevice })

    await store.getState().start()

    // The file the teacher chose is still their gradebook. Answering a deferred question
    // by creating a second one beside it would be the wrong answer to it.
    expect(store.getState().kept).toEqual([])
    expect(store.getState().needsPermission).toHaveLength(1)
  })

  it('stops asking about a place the teacher turned off', async () => {
    const onDevice = gradebookWith('Room 14')
    const file = fakePlace('deviceFile', {
      remembered: true,
      access: 'prompt',
      text: serializeGradebook(onDevice),
    })
    const { store } = destinations([file], { onDevice })
    await store.getState().start()

    await store.getState().turnOff('deviceFile')

    expect(store.getState().needsPermission).toEqual([])
  })
})

describe('a name the teacher gave the gradebook on another computer', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  // The gradebook as another computer left it: named, and holding that name inside itself.
  const namedGradebook = (name: string): Gradebook => {
    const gb = gradebookWith('Room 14')
    return { ...gb, meta: { ...gb.meta, name } }
  }

  const settle = async () => {
    for (let i = 0; i < 8; i += 1) await Promise.resolve()
  }

  it('renames the copy on this computer to follow it', async () => {
    // rename() only ever reaches the copies on the computer where the name was typed. The
    // name travels inside the gradebook; the file names do not.
    const onDevice = gradebookWith('Room 14')
    const file = fakePlace('deviceFile', {
      remembered: true,
      canRename: true,
      fileName: 'Gradebook 2026-27.greatbook.json',
      text: serializeGradebook(onDevice),
    })
    const { store, gradebook } = destinations([file], { onDevice })
    await store.getState().start()

    gradebook.getState().adopt(namedGradebook('Room 5'), onDevice.meta.updatedAt)
    await settle()

    expect(fileNameIn(store.getState().kept[0]?.location ?? { kind: 'nameOnly', name: '' })).toBe(
      'Room 5.greatbook.json',
    )
  })

  it('opens no dialog for a copy that cannot be renamed, and says why on its row', async () => {
    // The hard rule. A browser that will not rename a file the teacher picked is offered a
    // save dialog by rename(), and doing that unprompted would put a file picker in front
    // of a teacher who did nothing at all.
    const onDevice = gradebookWith('Room 14')
    const file = fakePlace('deviceFile', {
      remembered: true,
      canRename: false,
      fileName: 'Gradebook 2026-27.greatbook.json',
      text: serializeGradebook(onDevice),
    })
    const { store, gradebook } = destinations([file], { onDevice })
    await store.getState().start()

    gradebook.getState().adopt(namedGradebook('Room 5'), onDevice.meta.updatedAt)
    await settle()

    expect(file.asked()).not.toContain('pick')
    expect(fileNameIn(store.getState().kept[0]?.location ?? { kind: 'nameOnly', name: '' })).toBe(
      'Gradebook 2026-27.greatbook.json',
    )
    expect(store.getState().kept[0]?.rename).toEqual({ kind: 'unsupported' })
  })

  it('leaves the copies that could follow alone when one could not', async () => {
    // The opposite of rename(), which puts every copy back if the teacher closes a dialog.
    // Nobody typed anything here, so a copy that refuses is not a reason to undo the rest.
    const onDevice = gradebookWith('Room 14')
    const canFollow = fakePlace('deviceFile', {
      remembered: true,
      canRename: true,
      fileName: 'Gradebook 2026-27.greatbook.json',
      text: serializeGradebook(onDevice),
    })
    const cannot = fakePlace('drive', {
      remembered: true,
      canRename: false,
      fileName: 'Gradebook 2026-27.greatbook.json',
      text: serializeGradebook(onDevice),
    })
    const { store, gradebook } = destinations([canFollow, cannot], { onDevice })
    await store.getState().start()

    gradebook.getState().adopt(namedGradebook('Room 5'), onDevice.meta.updatedAt)
    await settle()

    const nowCalled = (where: PlaceKind): string =>
      fileNameIn(
        store.getState().kept.find((r) => r.where === where)?.location ?? {
          kind: 'nameOnly',
          name: '',
        },
      )
    expect(nowCalled('deviceFile')).toBe('Room 5.greatbook.json')
    expect(nowCalled('drive')).toBe('Gradebook 2026-27.greatbook.json')
  })

  it('says nothing to the teacher about having done it', async () => {
    const onDevice = gradebookWith('Room 14')
    const file = fakePlace('deviceFile', {
      remembered: true,
      canRename: true,
      fileName: 'Gradebook 2026-27.greatbook.json',
      text: serializeGradebook(onDevice),
    })
    const { store, gradebook } = destinations([file], { onDevice })
    await store.getState().start()

    gradebook.getState().adopt(namedGradebook('Room 5'), onDevice.meta.updatedAt)
    await settle()

    expect(store.getState().problem).toBeUndefined()
    expect(store.getState().disagreement).toBeUndefined()
  })

  it('renames nothing when the gradebook has no name of its own', async () => {
    // The name the app makes up from the school year is a fallback, not the teacher's
    // choice, and must never be written onto their files.
    const onDevice = gradebookWith('Room 14')
    const file = fakePlace('deviceFile', {
      remembered: true,
      canRename: true,
      fileName: 'Gradebook 2026-27.greatbook.json',
      text: serializeGradebook(onDevice),
    })
    const { store, gradebook } = destinations([file], { onDevice })
    await store.getState().start()

    const unnamed = gradebookWith('Room 9')
    gradebook.getState().adopt(unnamed, onDevice.meta.updatedAt)
    await settle()

    expect(fileNameIn(store.getState().kept[0]?.location ?? { kind: 'nameOnly', name: '' })).toBe(
      'Gradebook 2026-27.greatbook.json',
    )
    expect(store.getState().kept[0]?.rename).toBeUndefined()
  })

  it('does not rename a file the teacher renamed in Drive themselves', async () => {
    // A file called something else while the gradebook's own name is unchanged is a
    // divergence to show, not to paint over -- and Settings expressly invites a teacher to
    // move and rename the file in Drive. Following a name difference rather than a name
    // change would undo that at the next launch.
    const onDevice = namedGradebook('Room 5')
    const file = fakePlace('deviceFile', {
      remembered: true,
      canRename: true,
      fileName: 'What I Called It Myself.greatbook.json',
      text: serializeGradebook(onDevice),
    })
    const { store, gradebook } = destinations([file], { onDevice })
    await store.getState().start()

    // The same name arriving again is not a change.
    gradebook.getState().adopt(namedGradebook('Room 5'), onDevice.meta.updatedAt)
    await settle()

    expect(fileNameIn(store.getState().kept[0]?.location ?? { kind: 'nameOnly', name: '' })).toBe(
      'What I Called It Myself.greatbook.json',
    )
  })

  it('does not touch the gradebook, so two computers cannot chase each other', async () => {
    const onDevice = gradebookWith('Room 14')
    const file = fakePlace('deviceFile', {
      remembered: true,
      canRename: true,
      fileName: 'Gradebook 2026-27.greatbook.json',
      text: serializeGradebook(onDevice),
    })
    const { store, gradebook } = destinations([file], { onDevice })
    await store.getState().start()

    const theirs = namedGradebook('Room 5')
    gradebook.getState().adopt(theirs, onDevice.meta.updatedAt)
    await settle()

    // Following a name changes file names and nothing else: the gradebook still says what
    // it said, and is still saved, so no write follows and there is nothing to send back.
    expect(gradebook.getState().gradebook?.meta.name).toBe('Room 5')
    expect(gradebook.getState().saveStatus.kind).toBe('saved')
  })
})

describe('two copies that both moved on, but not over the same thing', () => {
  // The ordinary two-computer afternoon: different children marked in each place. The app
  // used to stop and ask which copy to keep, and the copy the teacher did not choose was
  // theirs to dig out of an earlier copy by hand.
  const withStudentRenamed = (which: 0 | 1, firstName: string): Gradebook => {
    const gb = buildElementaryGradebook()
    const student = Object.values(gb.students)[which]
    if (student === undefined) throw new Error('the fixture has too few children in it')
    return { ...gb, students: { ...gb.students, [student.id]: { ...student, firstName } } }
  }

  it('brings them together on the way in, with no notice at all', async () => {
    const agreed = buildElementaryGradebook()
    const onDevice = withStudentRenamed(0, 'Ada')
    const theirs = withStudentRenamed(1, 'Bo')
    const file = fakePlace('drive', { remembered: true, text: serializeGradebook(theirs) })
    const { store, gradebook } = destinations([file], {
      onDevice,
      agreed: canonicalJson(agreed),
    })

    await store.getState().start()

    expect(store.getState().disagreement).toBeUndefined()
    expect(store.getState().kept.map((one) => one.where)).toEqual(['drive'])
    const names = Object.values(gradebook.getState().gradebook?.students ?? {}).map(
      (s) => s.firstName,
    )
    expect(names).toEqual(expect.arrayContaining(['Ada', 'Bo']))
  })

  it('then sends what the two add up to back to the place', async () => {
    // The merged document is in neither copy, so this is the write that settles it. Until
    // it lands, the other computer still holds only its own half.
    const agreed = buildElementaryGradebook()
    const onDevice = withStudentRenamed(0, 'Ada')
    const theirs = withStudentRenamed(1, 'Bo')
    const file = fakePlace('drive', { remembered: true, text: serializeGradebook(theirs) })
    const { store } = destinations([file], { onDevice, agreed: canonicalJson(agreed) })

    await store.getState().start()
    await store.getState().writeNow()

    const inThePlace = JSON.parse(file.contents() ?? '{}') as Gradebook
    expect(Object.values(inThePlace.students).map((s) => s.firstName)).toEqual(
      expect.arrayContaining(['Ada', 'Bo']),
    )
  })
})

describe('the copy kept before a gradebook is replaced', () => {
  // The banner has always told the teacher that a copy of what is on this computer is kept
  // before either button acts. Nothing kept one: the sentence was resting on the hourly
  // copy and the one taken when they switch away.
  const bothMovedOn = () => {
    const agreed = gradebookWith('Room 14')
    const onDevice = gradebookWith('Room 14 as marked here')
    const theirs = gradebookWith('Room 14 as marked there')
    const file = fakePlace('drive', { remembered: true, text: serializeGradebook(theirs) })
    return { agreed, onDevice, theirs, file }
  }

  it('is kept before this computer wins', async () => {
    const { agreed, onDevice, file } = bothMovedOn()
    let kept = 0
    const { store } = destinations([file], {
      onDevice,
      agreed: canonicalJson(agreed),
      keepACopyFirst: () => {
        kept += 1
        return Promise.resolve()
      },
    })
    await store.getState().start()

    await store.getState().keepWhatIsHere()

    expect(kept).toBe(1)
  })

  it('is kept before the other copy wins', async () => {
    const { agreed, onDevice, file } = bothMovedOn()
    let kept = 0
    const { store } = destinations([file], {
      onDevice,
      agreed: canonicalJson(agreed),
      keepACopyFirst: () => {
        kept += 1
        return Promise.resolve()
      },
    })
    await store.getState().start()

    await store.getState().takeWhatIsThere()

    expect(kept).toBe(1)
  })

  it('does not stop the teacher settling when it cannot be kept', async () => {
    // A disk that is full, or a folder the browser will not give up again. The copy was a
    // convenience; being unable to get past the notice is not one.
    const { agreed, onDevice, theirs, file } = bothMovedOn()
    const { store, gradebook } = destinations([file], {
      onDevice,
      agreed: canonicalJson(agreed),
      keepACopyFirst: () => Promise.reject(new Error('no room')),
    })
    await store.getState().start()

    await store.getState().takeWhatIsThere()

    expect(nameIn(gradebook.getState().gradebook)).toBe(nameIn(theirs))
    expect(store.getState().disagreement).toBeUndefined()
  })
})

describe('bringing in a Drive copy that waited on a sign-in', () => {
  // The screen before editing on a browser launch, when Drive holds newer work. A teacher
  // on 0.9.8 pressed "Bring in" over and over and the screen never went: the copy kept
  // first stamped the gradebook, so every attempt read as the teacher typing and gave up.
  const driveIsNewer = () => {
    const onDevice = gradebookWith('Room 14')
    const theirs = gradebookWith('Room 14 as marked there')
    const drive = fakePlace('drive', {
      remembered: true,
      access: 'prompt',
      text: serializeGradebook(theirs),
    })
    return { onDevice, theirs, drive }
  }

  it('brings it in on the first press when backups go to a folder', async () => {
    const { onDevice, theirs, drive } = driveIsNewer()
    const folder = memoryHistory({ shownAs: '/Users/teacher/Copies' })
    const { store, gradebook } = destinations([drive], {
      onDevice,
      agreed: canonicalJson(onDevice),
      // Read when a copy is kept, by which time it exists.
      keepACopyFirst: () => earlier.getState().keepBeforeReplacing(),
    })
    const earlier: EarlierCopiesStore = createEarlierCopiesStore({
      gradebook,
      inThisBrowser: memoryHistory(),
      support: {
        canChooseFolder: () => true,
        remembered: () => Promise.resolve(folder),
        choose: () => Promise.resolve(folder),
        forget: () => Promise.resolve(),
      },
    })
    await store.getState().start()
    await earlier.getState().start()
    expect(store.getState().needsPermission.map((one) => one.where)).toEqual(['drive'])

    await store.getState().allowAgain('drive')

    expect(store.getState().needsPermission).toEqual([])
    expect(store.getState().kept.map((one) => one.where)).toEqual(['drive'])
    expect(nameIn(gradebook.getState().gradebook)).toBe(nameIn(theirs))
    // One copy of this computer, not one for every attempt that gave up.
    expect(folder.files.size).toBe(1)
  })

  it('brings it in when a scheduled backup lands while it is being read', async () => {
    // The copy taken on opening, or on the hour, still notes when it was taken. Landing in
    // the middle of bringing Drive in is not the teacher typing.
    const { onDevice, theirs, drive } = driveIsNewer()
    let kept = 0
    const built: Built = destinations([drive], {
      onDevice,
      agreed: canonicalJson(onDevice),
      keepACopyFirst: () => {
        kept += 1
        built.gradebook.getState().markBackedUp()
        return Promise.resolve()
      },
    })
    const { store, gradebook } = built
    await store.getState().start()

    await store.getState().allowAgain('drive')

    expect(store.getState().needsPermission).toEqual([])
    expect(store.getState().kept.map((one) => one.where)).toEqual(['drive'])
    expect(nameIn(gradebook.getState().gradebook)).toBe(nameIn(theirs))
    expect(kept).toBe(1)
  })

  it('keeps the screen up while Drive is being read, and takes it down once it is in', async () => {
    // Taken down first, the screen went while Drive was read and a new one came back if the
    // read failed, without the line saying what had happened.
    const { onDevice, drive } = driveIsNewer()
    let waitingMidway: readonly PlaceKind[] = []
    const built: Built = destinations([drive], {
      onDevice,
      agreed: canonicalJson(onDevice),
      keepACopyFirst: () => {
        waitingMidway = built.store.getState().needsPermission.map((one) => one.where)
        return Promise.resolve()
      },
    })
    await built.store.getState().start()

    await built.store.getState().allowAgain('drive')

    expect(waitingMidway).toEqual(['drive'])
    expect(built.store.getState().needsPermission).toEqual([])
  })

  it('says it was brought in', async () => {
    const { onDevice, drive } = driveIsNewer()
    const { store } = destinations([drive], { onDevice, agreed: canonicalJson(onDevice) })
    await store.getState().start()

    expect(await store.getState().allowAgain('drive')).toEqual({ kind: 'broughtIn' })
  })

  it('says the sign-in did not happen when it did not', async () => {
    const onDevice = gradebookWith('Room 14')
    const drive = fakePlace('drive', {
      remembered: true,
      access: 'prompt',
      grantOnRequest: false,
      text: serializeGradebook(onDevice),
    })
    const { store } = destinations([drive], { onDevice })
    await store.getState().start()

    expect(await store.getState().allowAgain('drive')).toEqual({ kind: 'notGiven' })
    expect(store.getState().needsPermission.map((one) => one.where)).toEqual(['drive'])
  })

  it('keeps Drive waiting, and says why, when signing in worked and the read did not', async () => {
    // Taken off the list and not kept either, a teacher whose gradebook is in Drive looked
    // as though it was kept nowhere, and was asked to choose somewhere new for it.
    const { onDevice, drive } = driveIsNewer()
    const { store } = destinations([drive], { onDevice, agreed: canonicalJson(onDevice) })
    await store.getState().start()
    const opened = await drive.place.readRemembered()
    if (opened === undefined) throw new Error('the Drive copy is not remembered')
    vi.spyOn(opened.writable(), 'read').mockRejectedValue(new Error('Drive was busy'))

    const outcome = await store.getState().allowAgain('drive')

    expect(outcome.kind).toBe('notBroughtIn')
    expect(outcome.kind === 'notBroughtIn' ? outcome.problem : undefined).toBeDefined()
    expect(store.getState().needsPermission.map((one) => one.where)).toEqual(['drive'])
    expect(store.getState().kept).toEqual([])
  })
})

describe('a merge on the way in', () => {
  // Opening the laptop after an afternoon on the desktop is the commonest way two copies
  // are brought together, and it was the one path with no copy kept behind it: load()
  // decided and carried out in one step, so the pre-merge document was already written
  // over before anything knew a merge had happened.
  const bothMovedOnDisjointly = () => {
    const agreed = buildElementaryGradebook()
    const renamed = (which: 0 | 1, firstName: string): Gradebook => {
      const student = Object.values(agreed.students)[which]
      if (student === undefined) throw new Error('the fixture has too few children')
      return {
        ...agreed,
        students: { ...agreed.students, [student.id]: { ...student, firstName } },
      }
    }
    return {
      agreed,
      onDevice: renamed(0, 'Ada'),
      file: fakePlace('drive', { remembered: true, text: serializeGradebook(renamed(1, 'Bo')) }),
    }
  }

  it('keeps a copy of this computer first', async () => {
    const { agreed, onDevice, file } = bothMovedOnDisjointly()
    let kept = 0
    const { store } = destinations([file], {
      onDevice,
      agreed: canonicalJson(agreed),
      keepACopyFirst: () => {
        kept += 1
        return Promise.resolve()
      },
    })

    await store.getState().start()

    expect(kept).toBe(1)
  })

  it('keeps no copy when there was nothing to bring together', async () => {
    // A place that is merely behind, or that agrees. A copy every time the app opened
    // would be a copy a day for nothing.
    const theirs = gradebookWith('Room 14')
    const onDevice = gradebookWith('Room 14 after Wednesday')
    const file = fakePlace('deviceFile', { remembered: true, text: serializeGradebook(theirs) })
    let kept = 0
    const { store } = destinations([file], {
      onDevice,
      agreed: canonicalJson(theirs),
      keepACopyFirst: () => {
        kept += 1
        return Promise.resolve()
      },
    })

    await store.getState().start()

    expect(kept).toBe(0)
  })

  it('still takes the work up when no copy could be kept', async () => {
    const { agreed, onDevice, file } = bothMovedOnDisjointly()
    const { store, gradebook } = destinations([file], {
      onDevice,
      agreed: canonicalJson(agreed),
      keepACopyFirst: () => Promise.reject(new Error('no room')),
    })

    await store.getState().start()

    const names = Object.values(gradebook.getState().gradebook?.students ?? {}).map(
      (s) => s.firstName,
    )
    expect(names).toEqual(expect.arrayContaining(['Ada', 'Bo']))
  })
})

describe('a record left over from a pairing that is gone', () => {
  it('does not judge a newly chosen file against it', async () => {
    // The sequence that replaced an afternoon with last week. A record outlives its
    // pairing -- a remembered file whose permission was never granted, a place that got
    // stuck and was pointed somewhere else -- and the teacher then chooses a file holding
    // an older copy of the same gradebook. The record matched what is on this computer, so
    // the older file read as the side that had moved on: no disagreement, no notice, no
    // earlier copy, and the afternoon gone.
    const lastWeek = gradebookWith('Room 14')
    const thisAfternoon = gradebookWith('Room 14 as marked this afternoon')
    const file = fakePlace('deviceFile', { text: serializeGradebook(lastWeek) })
    const { store, gradebook } = destinations([file], {
      onDevice: thisAfternoon,
      // Left over, and equal to what is on this computer.
      agreed: canonicalJson(thisAfternoon),
    })
    await store.getState().start()

    await store.getState().turnOn('deviceFile')

    // The afternoon is still here. Without an agreement to be judged against, the two are
    // a first meeting rather than one side having moved on.
    expect(nameIn(gradebook.getState().gradebook)).toBe('Room 14 as marked this afternoon')
  })
})

describe('turning off a place whose copies disagree', () => {
  it('takes the notice with it', async () => {
    // It used to stay on the screen, asking a teacher to choose between two copies of a
    // gradebook they had stopped keeping, with both buttons inert: everything the two
    // needed had just been cleared.
    const agreed = gradebookWith('Room 14')
    const onDevice = gradebookWith('Room 14 as marked here')
    const theirs = gradebookWith('Room 14 as marked there')
    const file = fakePlace('drive', { remembered: true, text: serializeGradebook(theirs) })
    const { store } = destinations([file], { onDevice, agreed: canonicalJson(agreed) })
    await store.getState().start()
    expect(store.getState().disagreement).toBeDefined()

    await store.getState().turnOff('drive')

    expect(store.getState().disagreement).toBeUndefined()
    expect(store.getState().problem).toBeUndefined()
  })

  it('leaves a notice about another place alone', async () => {
    const agreed = gradebookWith('Room 14')
    const onDevice = gradebookWith('Room 14 as marked here')
    const theirs = gradebookWith('Room 14 as marked there')
    const drive = fakePlace('drive', { remembered: true, text: serializeGradebook(theirs) })
    const other = fakePlace('deviceFile', { remembered: true, text: serializeGradebook(onDevice) })
    const { store } = destinations([drive, other], { onDevice, agreed: canonicalJson(agreed) })
    await store.getState().start()
    expect(store.getState().disagreement?.where).toBe('drive')

    await store.getState().turnOff('deviceFile')

    expect(store.getState().disagreement?.where).toBe('drive')
  })
})

describe('keeping this computer when the two cannot be put together', () => {
  // The other button has refused since the audit that found it dropping rows. This one
  // went on writing, and the write is what costs them: every row only the other copy has
  // is gone, silently, because the read that would have brought them over is the read
  // that just failed.
  const bothMovedOn = () => {
    const agreed = gradebookWith('Room 14')
    const onDevice = gradebookWith('Room 14 as marked here')
    const theirs = gradebookWith('Room 14 as marked there')
    const file = fakePlace('drive', { remembered: true, text: serializeGradebook(theirs) })
    return { agreed, onDevice, file }
  }

  it('refuses rather than writing over a copy this build cannot read', async () => {
    const { agreed, onDevice, file } = bothMovedOn()
    const { store } = destinations([file], { onDevice, agreed: canonicalJson(agreed) })
    await store.getState().start()
    expect(store.getState().disagreement).toBeDefined()
    const writesBefore = file.writes()

    // The other computer updates and writes while the notice is up. Nothing in this build
    // can open what it wrote, and writing over it is the one outcome no migration undoes.
    file.changedElsewhere(
      JSON.stringify({ ...JSON.parse(serializeGradebook(onDevice)), schemaVersion: 999 }),
    )

    await store.getState().keepWhatIsHere()

    expect(file.writes()).toBe(writesBefore)
    expect(store.getState().problem).toBeDefined()
    expect(store.getState().disagreement).toBeDefined()
  })
})

describe('a Google sign-in that ran out', () => {
  it('preserves edits made while recording agreement after the local commit', async () => {
    const onDevice = gradebookWith('Room 14')
    const theirs = structuredClone(onDevice)
    const student = Object.values(theirs.students)[0]
    if (student === undefined) throw new Error('fixture changed')
    student.firstName = 'Ana'
    const drive = fakePlace('drive', {
      remembered: true,
      access: 'prompt',
      consent: 'granted',
      text: serializeGradebook(theirs),
    })
    const { store, gradebook, agreement } = destinations([drive], {
      onDevice,
      agreed: canonicalJson(onDevice),
    })
    const agreed = createMemoryBaseDocumentStore(canonicalJson(onDevice))
    let typeDuringTake = false
    agreement.set('drive', {
      ...agreed,
      write: (next) => {
        if (typeDuringTake) {
          typeDuringTake = false
          expect(gradebook.getState().replacementPending).toBe(false)
          gradebook.getState().commit((gb) => {
            const first = Object.values(gb.sections)[0]
            if (first !== undefined) first.name = 'Room 15'
          })
        }
        return agreed.write(next)
      },
    })
    await store.getState().start()
    expect(store.getState().needsPermission).toHaveLength(1)

    typeDuringTake = true
    await store.getState().allowAgain('drive')

    await vi.waitFor(() => {
      expect(drive.contents()).toContain('Room 15')
    })
    expect(drive.contents()).toContain('Ana')
    const shown = gradebook.getState().gradebook
    expect(Object.values(shown?.students ?? {})[0]?.firstName).toBe('Ana')
    expect(Object.values(shown?.sections ?? {})[0]?.name).toBe('Room 15')
  })

  it('keeps the undo history of a mark typed while an empty copy there was being filled', async () => {
    const onDevice = gradebookWith('Room 14')
    const drive = fakePlace('drive', {
      remembered: true,
      access: 'prompt',
      consent: 'granted',
    })
    const { store, gradebook, agreement } = destinations([drive], { onDevice })
    const agreed = createMemoryBaseDocumentStore()
    let typeDuringTake = false
    agreement.set('drive', {
      ...agreed,
      write: (next) => {
        if (typeDuringTake) {
          typeDuringTake = false
          gradebook.getState().commit((gb) => {
            const first = Object.values(gb.sections)[0]
            if (first !== undefined) first.name = 'Room 15'
          })
        }
        return agreed.write(next)
      },
    })
    await store.getState().start()
    expect(store.getState().needsPermission).toHaveLength(1)

    typeDuringTake = true
    await store.getState().allowAgain('drive')

    await vi.waitFor(() => {
      expect(drive.contents()).toContain('Room 15')
    })
    expect(typeDuringTake).toBe(false)
    expect(gradebook.getState().history.past.length).toBeGreaterThan(0)
  })

  it('carries on after signing in again, rather than asking which whole gradebook to keep', async () => {
    // Signing in again used to turn the place on afresh, which forgot what the two
    // copies last agreed on. Any mark not yet sent then made the two look as though both
    // had moved on, and the teacher was handed a choice between two whole gradebooks.
    const onDevice = gradebookWith('Room 14')
    const drive = fakePlace('drive', {
      remembered: true,
      consent: 'granted',
      text: serializeGradebook(onDevice),
    })
    const { store, gradebook } = destinations([drive], {
      onDevice,
      agreed: canonicalJson(onDevice),
    })
    await store.getState().start()
    await store.getState().writeNow()

    gradebook.getState().commit((gb) => {
      const first = Object.values(gb.sections)[0]
      if (first !== undefined) first.name = 'Room 15'
    })
    drive.refuseNextWrite(new PersistenceError('unavailable', 'Sign in to Google again.'))
    await store.getState().writeNow()
    expect(store.getState().kept[0]?.status.kind).toBe('needsYou')

    await store.getState().signInAgain('drive')

    expect(store.getState().disagreement).toBeUndefined()
    expect(store.getState().kept[0]?.status.kind).toBe('upToDate')
    expect(drive.contents()).toContain('Room 15')
  })
})

// The opening screen stays up until start() says it is ready, so nothing a place does may
// keep it from saying so.
describe('opening when looking at a place throws', () => {
  const throwing = (one: FakePlace, over: Partial<FakePlace['place']>): FakePlace => ({
    ...one,
    place: { ...one.place, ...over },
  })

  it('opens on the working copy when the note about a file cannot be read', async () => {
    const drive = throwing(fakePlace('drive', { remembered: true }), {
      readRemembered: () => Promise.reject(new Error('the note would not parse')),
    })
    const { store, gradebook } = destinations([drive], { onDevice: gradebookWith('Room 12') })

    await store.getState().start()

    expect(store.getState().ready).toBe(true)
    expect(nameIn(gradebook.getState().gradebook)).toBe('Room 12')
    expect(store.getState().problem?.details).toContain('the note would not parse')
  })

  it('keeps a remembered file waiting when asking about it throws', async () => {
    const plain = fakePlace('drive', { remembered: true })
    const drive = throwing(plain, {
      readRemembered: async () => {
        const file = await plain.place.readRemembered()
        if (file === undefined) throw new Error('nothing was remembered')
        return { ...file, accessTo: () => Promise.reject(new Error('the shell said no')) }
      },
    })
    const { store } = destinations([drive], { onDevice: gradebookWith('Room 12') })

    await store.getState().start()

    expect(store.getState().ready).toBe(true)
    expect(store.getState().needsPermission.map((one) => one.where)).toEqual(['drive'])
  })

  it('opens when the file the desktop app makes for itself cannot be made', async () => {
    const file = throwing(fakePlace('deviceFile', { hasDefault: true }), {
      defaultFile: () => Promise.reject(new Error('the folder could not be made')),
    })
    const { store } = destinations([file], {
      onDevice: gradebookWith('Room 12'),
      desktop: true,
    })

    await store.getState().start()

    expect(store.getState().ready).toBe(true)
    expect(store.getState().kept).toEqual([])
    expect(store.getState().problem?.details).toContain('the folder could not be made')
  })

  it('does not make a second file when it could not look for the first', async () => {
    const made: string[] = []
    const plain = fakePlace('deviceFile', { hasDefault: true })
    const file = throwing(plain, {
      readRemembered: () => Promise.reject(new Error('the note would not parse')),
      defaultFile: (name) => {
        made.push(name)
        return plain.place.defaultFile?.(name) ?? Promise.resolve(undefined)
      },
    })
    const { store } = destinations([file], { onDevice: gradebookWith('Room 12'), desktop: true })

    await store.getState().start()

    expect(store.getState().ready).toBe(true)
    expect(made).toEqual([])
  })
})
