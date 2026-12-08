import { beforeEach, describe, expect, it } from 'vitest'

import { paidOnlyPlacesHere, placesHere } from '@/store'

// Which places this app has, and which of them this teacher is allowed to use.
//
// Two functions that have to agree, because they are the same question asked twice: one
// builds the places a teacher can use and the other names the ones held back. A place
// that appeared in both would be offered and refused at once, and a place in neither
// would be a paid feature nobody is ever told about.
describe('placesHere', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('keeps Google Drive out of the free version', () => {
    expect(placesHere(false).map((place) => place.kind)).toEqual(['deviceFile'])
  })

  it('offers Google Drive once the app is paid for', () => {
    expect(placesHere(true).map((place) => place.kind)).toEqual(['deviceFile', 'drive'])
  })

  // The reason the gate is where it is, which nothing pinned before. Building the Drive
  // support reads a pointer out of localStorage and opens a database of its own, so a
  // teacher who has bought nothing would otherwise be left holding the leavings of a
  // feature they were never offered.
  it('leaves nothing behind for a teacher who has not paid', () => {
    placesHere(false)

    expect(localStorage.length).toBe(0)
  })
})

describe('paidOnlyPlacesHere', () => {
  it('names Google Drive for a teacher on the free version', () => {
    expect(paidOnlyPlacesHere(false)).toEqual(['drive'])
  })

  it('names nothing once the app is paid for, because nothing is withheld', () => {
    expect(paidOnlyPlacesHere(true)).toEqual([])
  })

  // The two halves of one answer. Whichever way premium falls, a place is either built or
  // named, and never both.
  it('never names a place that was built', () => {
    for (const premium of [true, false]) {
      const built = placesHere(premium).map((place) => place.kind)
      const withheld = paidOnlyPlacesHere(premium)

      expect(withheld.filter((where) => built.includes(where))).toEqual([])
    }
  })
})
