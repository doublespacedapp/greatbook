// The three lists a class logs with: the behaviors, what led up to them, and what was done
// about them.
//
// The words a record is written and read in live in src/copy/behaviors.ts, beside the tab
// that says them. What is here is only the setting up of the vocabulary, which is a
// different job and a different screen.
export const behaviorNames = {
  behaviorName: 'Behavior name',
  newBehavior: 'New behavior',
  newBehaviorPlaceholder: 'New behavior',
  // The accessible name of the kind picker in the add row of the behaviors list.
  newBehaviorKind: 'Kind for new behavior',
  addBehavior: 'Add behavior',
  // The error toast when a behavior is added or renamed to a name the list already holds.
  // The store refuses the same collision on its own; this is the message.
  behaviorTaken: (name: string) => `A behavior named "${name}" already exists.`,

  antecedents: 'Antecedents',
  antecedentName: 'Antecedent name',
  newAntecedent: 'New antecedent',
  newAntecedentPlaceholder: 'New antecedent',
  addAntecedent: 'Add antecedent',
  // The error toast when an antecedent is added or renamed to a name the list already holds.
  antecedentTaken: (name: string) => `An antecedent named "${name}" already exists.`,

  consequences: 'Consequences',
  consequenceName: 'Consequence name',
  newConsequence: 'New consequence',
  newConsequencePlaceholder: 'New consequence',
  addConsequence: 'Add consequence',
  // The error toast when a consequence is added or renamed to a name the list already holds.
  consequenceTaken: (name: string) => `A consequence named "${name}" already exists.`,
}
