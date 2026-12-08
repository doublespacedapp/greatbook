import { type Result, err, ok } from 'neverthrow'

import { integrity } from '@/copy'

import { Gradebook } from './schema'

export type ParseIssue = { path: string; message: string }

export class GradebookParseError extends Error {
  readonly issues: readonly ParseIssue[]

  constructor(issues: readonly ParseIssue[]) {
    super(
      issues.length === 1
        ? (issues[0]?.message ?? integrity.invalid)
        : integrity.problemCount(issues.length),
    )
    this.name = 'GradebookParseError'
    this.issues = issues
  }

  // A short, readable list for the interface. At most `limit` lines.
  summary(limit = 5): string {
    const lines = this.issues
      .slice(0, limit)
      .map((i) => (i.path === '' ? i.message : integrity.withPath(i.message, i.path)))
    const more = this.issues.length - lines.length
    return more > 0 ? [...lines, integrity.andMore(more)].join('\n') : lines.join('\n')
  }
}

// Validates untrusted data (a file, a browser storage read) into a Gradebook.
// Never throws: every failure is a value with the issues attached.
export function parseGradebook(input: unknown): Result<Gradebook, GradebookParseError> {
  const result = Gradebook.safeParse(input)
  if (result.success) return ok(result.data)
  const issues = result.error.issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }))
  return err(new GradebookParseError(issues))
}
