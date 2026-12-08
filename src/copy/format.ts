// The shapes a sentence needs when it has to agree with a number or a list.
//
// There are no words in this file, which is the point: it is the part of copy that a
// second locale keeps rather than rewrites. The rules come from Intl, which is the
// platform rather than a dependency, so a language with a `few` or a `many` form gets it
// by adding those keys, and list punctuation follows the locale instead of a hardcoded
// comma.
//
// The locale is named here once. When there is a second one it comes from a module
// instead, and nothing else in this file moves.
const locale = 'en'

const rules = new Intl.PluralRules(locale)
const conjunction = new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' })
// 'long' rather than 'narrow': narrow drops the commas in English, giving "a b c".
const units = new Intl.ListFormat(locale, { style: 'long', type: 'unit' })

// English uses `one` and `other`. Every locale has `other`, so it is the one form an
// entry must supply and the fallback when a language asks for a form this entry predates.
export type PluralForms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string }

export function plural(n: number, forms: PluralForms): string {
  return forms[rules.select(n)] ?? forms.other
}

// "1 record", "4 records". Common enough to be worth its own name.
export function count(n: number, forms: PluralForms): string {
  return `${String(n)} ${plural(n, forms)}`
}

// "a, b, and c", for a sentence naming several things.
export const list = (parts: readonly string[]): string => conjunction.format(parts)

// "a, b, c", for an enumeration inside a parenthesis, where "and" would be wrong.
export const commaList = (parts: readonly string[]): string => units.format(parts)

// Whose it is. English adds 's to every name including one already ending in s, which is
// what a teacher writing a report card does. A language that inflects replaces this.
export const possessive = (name: string): string => `${name}'s`

// The separator the grid and its hover text put between parts of a summary.
export const bullets = (parts: readonly string[]): string => parts.join(' · ')

// A name and what it is currently set to, for a control whose own text had to be cut
// short. Here rather than written with a colon in the component, because a language that
// does not use a colon for this, or puts the two the other way round, has one place to say
// so.
export const labeled = (label: string, value: string): string => `${label}: ${value}`

// Drops the parts a sentence has nothing to say about, so an entry can offer three
// clauses and render only the ones that apply.
export const present = (parts: readonly (string | undefined)[]): string[] =>
  parts.filter((part) => part !== undefined)
