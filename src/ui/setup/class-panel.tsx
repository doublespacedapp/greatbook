import { useState } from 'react'

import { common, setup, shell } from '@/copy'
import type { SectionId } from '@/domain/ids'
import { countScoresInSection } from '@/domain/query'
import { type GradeLevel, allGradeLevels, parseGradeLevel } from '@/domain/schema'
import { countParts } from '@/domain/transfer'
import { tabBarFor } from '@/domain/tabs'
import { actions, selectRoster } from '@/store'
import { leftUnfinished } from '@/store/busy-store'

import { useCommit, useGradebook, useStores } from '../app-context'
import { Button } from '../components/ui/button'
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
import { TabList } from './tab-list'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select'
import { ClassroomImportDialog } from './classroom-import-dialog'
import { GradingPeriods } from './grading-periods'
import { useCurrentSection } from '../hooks/use-current-section'
import { useHoldWhileBusy, useUnfinished } from '../hooks/use-hold-while-busy'
import { useUndoToast } from '../hooks/use-undo-toast'
import { AskBeforeLeaving, type Leaving } from '../shell/ask-before-leaving'
import { labelFor } from '../shell/tabs'
import { gradeLevelLabel } from '../lib/format'

const gradeLevels: readonly GradeLevel[] = allGradeLevels

export function ClassPanel() {
  const gb = useGradebook()
  const section = useCurrentSection()
  const commit = useCommit()
  const { prefs } = useStores()
  const undoToast = useUndoToast()
  const [importing, setImporting] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  // Whether the name box holds a name the gradebook has not been given. It is
  // uncontrolled and writes on blur, so between the first keystroke and leaving the box
  // the new name is in the element and nowhere else, and a copy landing in between
  // rebuilds the box from the document and takes it. Conditional rather than for the
  // panel's lifetime: this is on screen for as long as the teacher is in this part of
  // Setup.
  const [nameTyped, setNameTyped] = useState(false)
  useHoldWhileBusy(nameTyped)
  // The tabs left with something open on them, and the question asked before switching
  // one of them off.
  const unfinished = useUnfinished()
  const [leaving, setLeaving] = useState<Leaving | undefined>(undefined)

  const roster = selectRoster(gb, section?.id ?? ('' as SectionId))
  if (section === undefined) return null

  const counts = countParts(gb, section.id)

  const deleteClass = () => {
    const gone = section.name
    commit((d, at) => {
      actions.removeSection(d, section.id, at)
    })
    prefs.getState().setSection(null)
    setConfirmingDelete(false)
    undoToast(setup.class.deleted(gone))
  }

  return (
    <div>
      {/* No header naming the class: the bar over every Setup panel says which class this
          is. The name is still typed here, beside the grade level, because it is a field
          about the class like every other one on this panel. */}
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="section-name">{setup.class.className}</Label>
          <Input
            id="section-name"
            key={section.id}
            defaultValue={section.name}
            placeholder={setup.class.namePlaceholder}
            onChange={() => {
              setNameTyped(true)
            }}
            onBlur={(e) => {
              setNameTyped(false)
              const next = e.target.value.trim()
              if (next !== '' && next !== section.name)
                commit((d, at) => {
                  actions.updateSection(d, section.id, { name: next }, at)
                })
            }}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label>{setup.class.gradeLevel}</Label>
          <Select
            // 'none' stands for no grade level, because a Radix item cannot have an empty
            // value. parseGradeLevel reads it as no level.
            value={section.gradeLevel === undefined ? 'none' : String(section.gradeLevel)}
            onValueChange={(v) => {
              commit((d, at) => {
                actions.setGradeLevel(d, section.id, parseGradeLevel(v), at)
              })
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{setup.class.noGradeLevel}</SelectItem>
              {gradeLevels.map((g) => (
                <SelectItem key={String(g)} value={String(g)}>
                  {gradeLevelLabel(g)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <GradingPeriods section={section} />

      {/*
        Which tabs this class has, here rather than under Grading, where a single
        benchmarks switch used to sit. Nothing in the list changes a grade -- a benchmark,
        a behavior and a phone call home all stay out of every calculation on purpose --
        so Grading was the wrong shelf for any of it. What the list decides is which tabs
        this class has and in what order, which is a fact about the class.

        The same list the first-run wizard shows, so a teacher who arranged a bar there
        recognizes it here.
      */}
      <TabList
        bar={tabBarFor(section)}
        onReorder={(order) => {
          commit((d, at) => {
            actions.reorderTabs(d, section.id, order, at)
          })
        }}
        onToggle={(tab, on) => {
          const toggle = () => {
            commit((d, at) => {
              actions.setTabShown(d, section.id, tab, on, at)
            })
          }
          // A tab switched off is thrown away with whatever was left open on it, and it
          // is not on the screen to be seen going.
          if (on || !leftUnfinished(unfinished, tab)) {
            toggle()
            return
          }
          setLeaving({
            tab: labelFor(tab),
            body: shell.keptTab.leaving.switchingOff,
            confirm: shell.keptTab.leaving.switchOff,
            goBack: () => {
              prefs.getState().setView(tab)
            },
            act: toggle,
          })
        }}
      />
      <AskBeforeLeaving
        pending={leaving}
        onDone={() => {
          setLeaving(undefined)
        }}
      />

      <p className="text-muted-foreground mt-4 text-sm">
        {setup.class.contents(roster.length, counts.assignments, counts.subjects, counts.standards)}
      </p>

      {/*
        Here rather than under Students, because a grades download is not a class list: it
        brings the assignments and the marks with it, and all three belong to this class.
        It sits beside Import template for the same reason -- that is the other thing that
        fills a whole class at once.

        Free, and it used to be one of the two premium parts of the app. Getting a class in
        is how a teacher starts, and charging for the way most of them already hold their
        class made the free app worse at the one thing it has to be good at. What is paid
        for is what the app does with a class afterwards, not getting it in.
      */}
      <div className="mt-8 border-t pt-4">
        <Label>{setup.class.classroom}</Label>
        <p className="text-muted-foreground mt-1 text-sm">{setup.class.classroomBody}</p>
        <Button
          variant="outline"
          size="sm"
          className="mt-3"
          onClick={() => {
            setImporting(true)
          }}
        >
          {setup.class.classroomImport}
        </Button>
      </div>

      {importing && (
        <ClassroomImportDialog
          sectionId={section.id}
          onClose={() => {
            setImporting(false)
          }}
        />
      )}

      <div className="mt-10 border-t pt-4">
        <Button
          variant="ghost"
          size="sm"
          className="text-destructive"
          onClick={() => {
            setConfirmingDelete(true)
          }}
        >
          {setup.class.deleteClass}
        </Button>
      </div>

      <Dialog open={confirmingDelete} onOpenChange={setConfirmingDelete}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{setup.class.deleteTitle(section.name)}</DialogTitle>
            <DialogDescription>
              {setup.class.deleteBody(
                roster.length,
                counts.assignments,
                countScoresInSection(gb, section.id),
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setConfirmingDelete(false)
              }}
            >
              {common.cancel}
            </Button>
            <Button variant="destructive" onClick={deleteClass}>
              {setup.class.deleteConfirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
