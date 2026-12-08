import { z } from 'zod'

import { Instant } from '../dates'

// A note that a row used to be here and was deliberately taken out.
//
// The gradebook records when a row was made and when it was last changed, and until this
// it recorded nothing at all about one being removed: a deleted row simply stopped
// existing. That left one question unanswerable. A row the other computer has and this
// one does not is either one the other computer added or one this computer removed, and
// those want opposite answers -- bring it over, or leave it out -- with no way to tell
// them apart from the two documents alone.
//
// What the app used instead was the copy the two last agreed on, which does answer it: a
// row in the agreed copy and gone from here was removed here. That works whenever there
// is such a record, and the whole trouble is the times there is not. It lives in this
// browser's storage, so clearing site data takes it, turning a place off clears it,
// picking the Drive file again clears it, and a build older than it never wrote one. In
// every one of those states the app could only offer a choice between two whole documents,
// and the copy not chosen was gone -- which is exactly how a teacher lost a class set of
// benchmark scores one evening in September.
//
// A note kept in the document answers the question without any of that. It travels with
// the gradebook into Drive, into a backup and onto the other computer, and it says what no
// pair of documents can say for itself.
//
// Deliberately not one of the entity maps. It has no id of its own and nothing points at
// it, so ENTITY_MAPS does not pick it up and nothing that walks a gradebook a map at a
// time treats these as rows to merge, order or prune. They are handled where they matter
// and are inert everywhere else.
export const Removal = z.object({
  // The map the row was in, as a plain string rather than the EntityMapName union.
  //
  // A note about a map this build has never heard of is a note from a newer version of the
  // app, and it has to survive being read here rather than fail the whole document: the
  // version gate is what refuses a newer document, and a note is not the place to relitigate
  // it. Read back against a map name nothing recognizes, it simply never matches anything.
  map: z.string(),
  // The row's own id, or its compound key for the maps that use one.
  entity: z.string(),
  at: Instant,
})
export type Removal = z.infer<typeof Removal>

// What a note is filed under: the map and the row together, because an id is only unique
// within its map and two maps may perfectly well use the same one.
export function removalKey(map: string, entity: string): string {
  return `${map}:${entity}`
}
