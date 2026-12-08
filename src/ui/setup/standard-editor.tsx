import { useState } from 'react'

import { common, curriculum, setup } from '@/copy'
import type { SectionId, StandardId, SubjectId } from '@/domain/ids'
import type { Standard, Subject } from '@/domain/schema'
import { withDescendants } from '@/domain/standards-tree'
import { actions, selectStandards, selectSubjectsForSection } from '@/store'

import { useCommit, useGradebook } from '../app-context'
import { EmojiPicker } from '../components/emoji-picker'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Label } from '../components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '../components/ui/sheet'
import { Switch } from '../components/ui/switch'
import { Textarea } from '../components/ui/textarea'
import { ColorPicker } from '../components/color-picker'
import { useHoldWhileBusy } from '../hooks/use-hold-while-busy'
import { useUndoToast } from '../hooks/use-undo-toast'

export type StandardDraft = Omit<Standard, 'id' | 'sortOrder'> & { id?: StandardId }

type Props = {
  sectionId: SectionId
  subject: Subject
  standard: Standard | undefined
  defaultParentId: StandardId | undefined
  onClose: () => void
  onSave: (draft: StandardDraft) => void
}

// One standard, in a side sheet so the list stays visible. The subject can be changed
// here; the standard and everything under it move together.
export function StandardEditor({
  sectionId,
  subject,
  standard,
  defaultParentId,
  onClose,
  onSave,
}: Props) {
  const gb = useGradebook()
  const commit = useCommit()
  // For as long as this is on screen. It is mounted only while open, and everything in
  // it was taken from the gradebook as it was when it opened. On the panel rather than on
  // whichever screen opened it, so a second door cannot open it unheld.
  useHoldWhileBusy(true)
  const undoToast = useUndoToast()
  const subjects = selectSubjectsForSection(gb, sectionId)
  const [code, setCode] = useState(standard?.code ?? '')
  const [label, setLabel] = useState(standard?.label ?? '')
  const [description, setDescription] = useState(standard?.description ?? '')
  const [parentId, setParentId] = useState<StandardId | undefined>(
    standard?.parentStandardId ?? defaultParentId,
  )
  const [symbol, setSymbol] = useState<string | undefined>(standard?.symbol)
  const [ownColor, setOwnColor] = useState<string | undefined>(standard?.color)
  const [targetSubjectId, setTargetSubjectId] = useState<SubjectId>(subject.id)

  // Anything in the subject can be a parent except the standard itself and what is
  // already under it.
  const below =
    standard === undefined ? new Set<StandardId>() : withDescendants(gb.standards, standard.id)
  const parents = selectStandards(gb, sectionId).filter(
    (s) => s.subjectId === subject.id && !below.has(s.id),
  )
  const usage =
    standard === undefined
      ? 0
      : Object.values(gb.assignments).filter((a) => a.standardIds.includes(standard.id)).length
  const untagIfMoved =
    standard === undefined || targetSubjectId === subject.id
      ? 0
      : Object.values(gb.assignments).filter(
          (a) => a.subjectId !== targetSubjectId && a.standardIds.some((id) => below.has(id)),
        ).length
  // A name is all a standard needs. The code is for a standard that has one.
  const valid = label.trim() !== ''

  const save = () => {
    if (!valid) return
    if (standard !== undefined && targetSubjectId !== subject.id) {
      commit((d, at) => {
        actions.moveStandardToSubject(d, standard.id, targetSubjectId, at)
      })
    }
    onSave({
      ...(standard === undefined ? {} : { id: standard.id }),
      sectionId,
      ...(code.trim() === '' ? {} : { code: code.trim() }),
      label: label.trim(),
      subjectId: targetSubjectId,
      ...(description.trim() === '' ? {} : { description: description.trim() }),
      ...(parentId === undefined || targetSubjectId !== subject.id
        ? {}
        : { parentStandardId: parentId }),
      ...(symbol === undefined ? {} : { symbol }),
      ...(ownColor === undefined ? {} : { color: ownColor }),
      ...(standard?.gradeLevels === undefined ? {} : { gradeLevels: standard.gradeLevels }),
      ...(standard?.source === undefined ? {} : { source: standard.source }),
    })
  }

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <SheetContent className="flex w-100 flex-col gap-0 sm:max-w-100">
        <SheetHeader>
          <SheetTitle>
            {standard === undefined
              ? setup.standardEditor.newTitle
              : setup.standardEditor.editTitle}
          </SheetTitle>
          <SheetDescription>{subject.name}</SheetDescription>
        </SheetHeader>
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4">
          <div className="grid grid-cols-[120px_1fr] gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="std-code">{setup.standardEditor.code}</Label>
              <Input
                id="std-code"
                placeholder={setup.standardEditor.codeOptional}
                value={code}
                onChange={(e) => {
                  setCode(e.target.value)
                }}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>{setup.standardEditor.under}</Label>
              <Select
                value={parentId ?? 'none'}
                disabled={targetSubjectId !== subject.id}
                onValueChange={(v) => {
                  setParentId(v === 'none' ? undefined : (v as StandardId))
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{setup.standardEditor.topLevel}</SelectItem>
                  {parents.map((g) => (
                    <SelectItem key={g.id} value={g.id}>
                      <span className="truncate">{curriculum.standardName(g.code, g.label)}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="std-label">{common.name}</Label>
            <Input
              id="std-label"
              value={label}
              onChange={(e) => {
                setLabel(e.target.value)
              }}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="std-desc">{setup.standardEditor.description}</Label>
            <Textarea
              id="std-desc"
              value={description}
              className="min-h-20"
              onChange={(e) => {
                setDescription(e.target.value)
              }}
            />
          </div>
          <div className="flex items-end gap-4">
            <div className="flex flex-col gap-1.5">
              <Label>{setup.standardEditor.symbol}</Label>
              <EmojiPicker
                value={symbol}
                onChange={setSymbol}
                placeholder={subject.symbol ?? common.none}
                aria-label={setup.standardEditor.standardSymbol}
              />
            </div>
            <span className="text-muted-foreground pb-2 text-xs">
              {setup.standardEditor.symbolBlank}
            </span>
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="std-own-color">{setup.standardEditor.useSubjectColor}</Label>
              <Switch
                id="std-own-color"
                checked={ownColor === undefined}
                onCheckedChange={(on) => {
                  setOwnColor(on ? undefined : subject.color)
                }}
              />
            </div>
            {ownColor !== undefined && (
              <ColorPicker
                value={ownColor}
                onChange={(c) => {
                  setOwnColor(c)
                }}
              />
            )}
          </div>
          {standard !== undefined && subjects.length > 1 && (
            <div className="flex flex-col gap-1.5 border-t pt-4">
              <Label>{common.subject}</Label>
              <Select
                value={targetSubjectId}
                onValueChange={(v) => {
                  setTargetSubjectId(v as SubjectId)
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {subjects.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.symbol !== undefined ? `${s.symbol} ` : ''}
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {targetSubjectId !== subject.id && (
                <span className="text-muted-foreground text-xs">
                  {setup.standardEditor.moves(
                    subjects.find((s) => s.id === targetSubjectId)?.name ??
                      setup.standardEditor.someSubject,
                    subject.name,
                    untagIfMoved,
                  )}
                </span>
              )}
            </div>
          )}
          {standard !== undefined && (
            <p className="text-muted-foreground text-xs">
              {setup.standardEditor.usage(
                usage,
                standard.source !== undefined &&
                  gb.frameworks[standard.source.frameworkId] !== undefined
                  ? (gb.frameworks[standard.source.frameworkId]?.name ??
                      setup.standardEditor.someFramework)
                  : undefined,
              )}
            </p>
          )}
        </div>
        <SheetFooter className="flex-row items-center justify-between border-t">
          <Button onClick={save} disabled={!valid}>
            {standard === undefined ? common.add : common.save}
          </Button>
          {standard !== undefined && (
            <Button
              variant="ghost"
              className="text-destructive"
              onClick={() => {
                commit((d, at) => {
                  actions.removeStandard(d, standard.id, at)
                })
                undoToast(
                  setup.standardEditor.deleted(
                    curriculum.standardShort(standard.code, standard.label),
                  ),
                )
                onClose()
              }}
            >
              {common.delete}
            </Button>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
