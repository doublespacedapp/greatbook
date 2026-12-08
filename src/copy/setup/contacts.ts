// The one list a class logs contacts with: the ways it reaches families.
//
// The words a contact is written and read in live in src/copy/contacts.ts, beside the tab
// that says them. What is here is only the setting up of the vocabulary, which is a
// different job and a different screen.
export const contactNames = {
  methods: 'Methods',

  methodName: 'Method name',
  newMethod: 'New method',
  // The placeholder in the add row's name box, under the methods list.
  newMethodPlaceholder: 'New method',
  addMethod: 'Add method',
  // The error toast when a method is added or renamed to a name the list already holds.
  // The store refuses the same collision on its own; this is the message.
  methodTaken: (name: string) => `A method named "${name}" already exists.`,
}
