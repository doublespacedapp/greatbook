import { common, setup } from '@/copy'
import { type ClassBundle, type ClassLinks, type ClassParts, countParts } from '@/domain/transfer'
import type { Gradebook, Section } from '@/domain/schema'

import { Button } from '../components/ui/button'
import { Checkbox } from '../components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog'
import { Input } from '../components/ui/input'
import { Label } from '../components/ui/label'

// Duplicating a class, saving one to a file, and opening a file all move the same
// parts, so one dialog asks the same question three ways.
export type Transfer =
  | { kind: 'duplicate' }
  | { kind: 'export' }
  | { kind: 'import'; bundle: ClassBundle; fileName: string }

export function ClassTransferDialog({
  transfer,
  section,
  gradebook,
  name,
  parts,
  link,
  onName,
  onParts,
  onLink,
  onCancel,
  onConfirm,
}: {
  transfer: Transfer | undefined
  section: Section
  gradebook: Gradebook
  name: string
  parts: ClassParts
  // Which of a duplicate's parts are linked to this class's rather than copied and left
  // alone. Meaningless for the other two kinds, and held outside ClassParts for that
  // reason: ClassParts describes what a bundle carries, and a bundle written to a file
  // carries no link.
  link: ClassLinks
  onName: (name: string) => void
  onParts: (next: ClassParts) => void
  onLink: (next: ClassLinks) => void
  onCancel: () => void
  onConfirm: () => void
}) {
  // Bringing a class in counts what the file holds; taking one out counts the class.
  const counts =
    transfer?.kind === 'import' ? countBundle(transfer.bundle) : countParts(gradebook, section.id)

  const title =
    transfer === undefined
      ? ''
      : transfer.kind === 'duplicate'
        ? setup.transfer.duplicateTitle(section.name)
        : transfer.kind === 'export'
          ? setup.transfer.exportTitle(section.name)
          : setup.transfer.importTitle

  const confirmLabel =
    transfer?.kind === 'duplicate'
      ? setup.transfer.duplicate
      : transfer?.kind === 'export'
        ? setup.transfer.export
        : common.importAction

  const set = (patch: Partial<ClassParts>) => {
    onParts({ ...parts, ...patch })
  }

  // Only a duplicate can offer the link. A template written to a file cannot be linked to
  // anything: the class it is opened beside may be in another gradebook, next year, on
  // another teacher's computer.
  const linkable = transfer?.kind === 'duplicate'

  return (
    <Dialog
      open={transfer !== undefined}
      onOpenChange={(open) => {
        if (!open) onCancel()
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {/* Empty when a class is going out: the tick list below says what a template
              carries. The element stays so the dialog keeps its description. */}
          <DialogDescription>
            {transfer?.kind === 'import' ? setup.transfer.fromFile(transfer.fileName) : ''}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="transfer-name">{common.name}</Label>
            <Input
              id="transfer-name"
              value={name}
              autoFocus
              onChange={(e) => {
                onName(e.target.value)
              }}
            />
          </div>
          <PartRow
            checked={parts.subjects}
            label={setup.transfer.subjects(counts.subjects)}
            onChange={(subjects) => {
              set({ subjects })
            }}
          />
          <PartRow
            checked={parts.standards}
            label={setup.transfer.standards(counts.standards)}
            onChange={(standards) => {
              set({ standards })
            }}
          />
          <PartRow
            checked={parts.categories}
            label={setup.transfer.categories(counts.categories)}
            onChange={(categories) => {
              set({ categories })
            }}
          />
          <PartRow
            checked={parts.grading}
            label={setup.transfer.grading}
            onChange={(grading) => {
              set({ grading })
            }}
          />
          <PartRow
            checked={parts.assignments}
            label={setup.transfer.assignments(counts.assignments)}
            onChange={(assignments) => {
              set({ assignments })
            }}
          />
          {/* Indented under the part it names, one row each, and only when that part is
              actually coming. See setup.transfer.linkAssignments for the word. */}
          {linkable && parts.assignments && (
            <div className="pl-6">
              <PartRow
                checked={link.assignments}
                label={setup.transfer.linkAssignments}
                hint={setup.transfer.linkHint}
                onChange={(on) => {
                  onLink({ ...link, assignments: on })
                }}
              />
            </div>
          )}
          <PartRow
            checked={parts.benchmarks}
            label={setup.transfer.benchmarks(counts.benchmarks)}
            onChange={(benchmarks) => {
              set({ benchmarks })
            }}
          />
          {linkable && parts.benchmarks && (
            <div className="pl-6">
              <PartRow
                checked={link.benchmarks}
                label={setup.transfer.linkBenchmarks}
                hint={setup.transfer.linkHint}
                onChange={(on) => {
                  onLink({ ...link, benchmarks: on })
                }}
              />
            </div>
          )}
          <PartRow
            checked={parts.behaviors}
            label={setup.transfer.behaviors(counts.behaviors)}
            onChange={(behaviors) => {
              set({ behaviors })
            }}
          />
          <PartRow
            checked={parts.contactMethods}
            label={setup.transfer.contactMethods(counts.contactMethods)}
            onChange={(contactMethods) => {
              set({ contactMethods })
            }}
          />
          <PartRow
            checked={parts.schedule}
            label={setup.transfer.schedule(counts.schedule)}
            onChange={(schedule) => {
              set({ schedule })
            }}
          />
          <PartRow
            checked={parts.students}
            label={setup.transfer.students(counts.students)}
            onChange={(students) => {
              set({ students })
            }}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>
            {common.cancel}
          </Button>
          <Button onClick={onConfirm}>{confirmLabel}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function countBundle(bundle: ClassBundle): Record<keyof ClassParts, number> {
  return {
    subjects: bundle.subjects.length,
    standards: bundle.standards.length,
    categories: bundle.categories.length,
    grading: bundle.scales.length,
    assignments: bundle.assignments.length,
    benchmarks: bundle.benchmarks.length,
    behaviors: bundle.behaviors.length + bundle.antecedents.length,
    contactMethods: bundle.contactMethods.length,
    schedule: bundle.timeBlocks.length,
    lists: bundle.lists.length,
    students: bundle.students.length,
  }
}

function PartRow({
  checked,
  onChange,
  label,
  hint,
  disabled = false,
}: {
  checked: boolean
  onChange: (on: boolean) => void
  label: string
  hint?: string | undefined
  disabled?: boolean
}) {
  return (
    <label className={'flex items-start gap-2 text-sm ' + (disabled ? 'opacity-50' : '')}>
      <Checkbox
        checked={checked}
        disabled={disabled}
        className="mt-0.5"
        onCheckedChange={(v) => {
          onChange(v === true)
        }}
      />
      <span>
        {label}
        {hint !== undefined && <span className="text-muted-foreground block text-xs">{hint}</span>}
      </span>
    </label>
  )
}
