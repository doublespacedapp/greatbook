// How a student is named on screen.
//
// The order of a name is a decision the domain already makes and keeps, in
// src/domain/names.ts, because sorting a roster by it is not a copy question. What is
// here is only the words wrapped around a name.
export const people = {
  // A student whose preferred name is not their first: "Alexander Chen · goes by Alex".
  // The full name leads, because it is the one on the register.
  goesBy: (full: string, preferred: string) => `${full} · goes by ${preferred}`,
}
