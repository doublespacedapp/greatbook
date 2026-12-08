import { curriculum } from '@/copy'

import type { Standard, Subject } from './schema'

// How a standard and a subject are written out.
//
// One place decides, so the same fields always mean the same thing wherever they appear: a
// standard's code identifies it and its label is the statement a framework publishes, and a
// subject carries its symbol where it has one. The description holds anything extra a
// framework adds, such as an assessment boundary, and that belongs in the standards editor
// rather than in a tooltip.
//
// In the domain rather than beside the interface, which is where standardName lived. It was
// the only caller until the table needed to name a standard in a column, and a dataset is
// built in the domain -- the same move the date formatters made, for the same reason.
// src/ui/lib/standard-text.ts re-exports it, so components import it from where they always
// did.

export function standardName(standard: Pick<Standard, 'code' | 'label'>): string {
  return curriculum.standardName(standard.code, standard.label)
}

// What a standard is called where there is room for one thing: its code, or its name when
// it has no code. Every place that used to print the code alone prints this, so a standard
// a teacher wrote in without a code is never a blank chip or an empty column header.
export function standardShort(standard: Pick<Standard, 'code' | 'label'>): string {
  return curriculum.standardShort(standard.code, standard.label)
}

// "Math", or "📐 Math" where the teacher gave the subject a symbol. The symbol is part of
// how a subject reads on every other tab, so a table that left it off would be naming the
// same thing differently.
export function subjectName(subject: Subject): string {
  return subject.symbol === undefined ? subject.name : `${subject.symbol} ${subject.name}`
}
