import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'

import { common, setup } from '@/copy'
import {
  type FrameworkDocument,
  type PackIndexEntry,
  PackIndex,
  applyImport,
  fromCase,
  fromCsv,
  fromPack,
  planImport,
} from '@/domain/frameworks'
import type { SectionId, SubjectId } from '@/domain/ids'
import { type GradeLevel, allGradeLevels, gradeLevelLabel } from '@/domain/schema'
import { selectSubjectsForSection } from '@/store'

import { useCommit, useGradebook } from '../app-context'
import { Button } from '../components/ui/button'
import { Checkbox } from '../components/ui/checkbox'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog'
import { Label } from '../components/ui/label'
import { RadioGroup, RadioGroupItem } from '../components/ui/radio-group'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select'
import { useHoldWhileBusy } from '../hooks/use-hold-while-busy'
import { pickFile, readTextFile } from '../lib/files'

type Props = {
  sectionId: SectionId
  defaultSubjectId: SubjectId
  // The grade this class teaches, if it has one. Only its standards are imported unless the
  // teacher asks for more.
  classGrade: GradeLevel | undefined
  onClose: () => void
}

// Built-in sets (Common Core Math and English Language Arts, Next Generation Science
// Standards) or a file: a CSV you made, or a CASE package from a state. Then choose
// the subject and see what will change before it does.
export function StandardsImportDialog({ sectionId, defaultSubjectId, classGrade, onClose }: Props) {
  const gb = useGradebook()
  const commit = useCommit()
  // For as long as this is on screen. It is mounted only while open, and everything in
  // it was taken from the gradebook as it was when it opened. On the panel rather than on
  // whichever screen opened it, so a second door cannot open it unheld.
  useHoldWhileBusy(true)
  const subjects = selectSubjectsForSection(gb, sectionId)
  const [packs, setPacks] = useState<PackIndexEntry[] | undefined>()
  const [picked, setPicked] = useState<string>('')
  const [loading, setLoading] = useState(false)
  const [doc, setDoc] = useState<FrameworkDocument | undefined>()
  const [problem, setProblem] = useState<string | undefined>()
  const [subjectId, setSubjectId] = useState<SubjectId>(defaultSubjectId)
  const [grades, setGrades] = useState<GradeLevel[]>([])
  const [showAllGrades, setShowAllGrades] = useState(false)

  useEffect(() => {
    let canceled = false
    fetch(`${import.meta.env.BASE_URL}frameworks/index.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((json: unknown) => {
        if (canceled) return
        const parsed = PackIndex.safeParse(json)
        setPacks(parsed.success ? parsed.data : [])
      })
      .catch(() => {
        if (!canceled) setPacks([])
      })
    return () => {
      canceled = true
    }
  }, [])

  const gradesInDoc = useMemo(() => {
    const set = new Set<GradeLevel>()
    for (const n of doc?.nodes ?? []) for (const g of n.gradeLevels ?? []) set.add(g)
    return allGradeLevels.filter((g) => set.has(g))
  }, [doc])

  const existingFramework = useMemo(
    () =>
      doc === undefined ? undefined : Object.values(gb.frameworks).find((f) => f.name === doc.name),
    [doc, gb.frameworks],
  )

  const options = {
    sectionId,
    subjectId,
    gradeLevels: grades.length === 0 ? undefined : grades,
    existingFrameworkId: existingFramework?.id,
  }
  const plan = useMemo(
    () => (doc === undefined ? undefined : planImport(gb, doc, options, gb.meta.updatedAt)),
    [doc, gb, options],
  )

  // A new document starts filtered to the class's own grade, when it has one.
  const accept = (d: FrameworkDocument) => {
    const present = new Set<GradeLevel>()
    for (const n of d.nodes) for (const g of n.gradeLevels ?? []) present.add(g)
    setDoc(d)
    setGrades(classGrade !== undefined && present.has(classGrade) ? [classGrade] : [])
    setShowAllGrades(false)
    setProblem(undefined)
  }

  const loadPack = async (file: string) => {
    setPicked(file)
    setLoading(true)
    setProblem(undefined)
    try {
      const r = await fetch(`${import.meta.env.BASE_URL}frameworks/${file}`)
      if (!r.ok) throw new Error(String(r.status))
      const result = fromPack((await r.json()) as unknown)
      result.match(accept, (e) => {
        setDoc(undefined)
        setProblem(e.message)
      })
    } catch {
      setDoc(undefined)
      setProblem(setup.standardsImport.packFailed)
    } finally {
      setLoading(false)
    }
  }

  const chooseFile = async () => {
    const file = await pickFile('.csv,.tsv,.txt,.json,text/csv,application/json')
    if (file === undefined) return
    const text = await readTextFile(file)
    const name = file.name.replace(/\.[^.]+$/, '')
    const result = file.name.toLowerCase().endsWith('.json')
      ? fromCase(safeJson(text), name)
      : fromCsv(text, name)
    result.match(
      (d) => {
        setPicked('file')
        accept(d)
      },
      (e) => {
        setProblem(e.message)
      },
    )
  }

  const run = () => {
    if (doc === undefined || plan === undefined) return
    commit((d, at) => {
      applyImport(d, planImport(d, doc, options, at))
    })
    toast(setup.standardsImport.done(plan.create.length + plan.update.length, doc.name))
    onClose()
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{setup.standardsImport.title}</DialogTitle>
          <DialogDescription>{setup.standardsImport.description}</DialogDescription>
        </DialogHeader>

        <DialogBody>
          <RadioGroup
            value={picked}
            onValueChange={(v) => {
              if (v === 'file') void chooseFile()
              else void loadPack(v)
            }}
            className="gap-1.5"
          >
            {packs === undefined && (
              <span className="text-muted-foreground text-sm">{setup.standardsImport.looking}</span>
            )}
            {packs?.map((p) => (
              <label
                key={p.file}
                className="has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent flex items-start gap-2 rounded-lg border p-2.5 text-sm"
              >
                <RadioGroupItem value={p.file} className="mt-0.5" />
                <span className="min-w-0">
                  <span className="font-medium">{p.name}</span>
                  <span className="text-muted-foreground block">
                    {setup.standardsImport.packContents(p.standards + p.groups)}
                  </span>
                </span>
              </label>
            ))}
            <label className="has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent flex items-start gap-2 rounded-lg border p-2.5 text-sm">
              <RadioGroupItem value="file" className="mt-0.5" />
              <span className="min-w-0">
                <span className="font-medium">{setup.standardsImport.file}</span>
                <span className="text-muted-foreground block">
                  {setup.standardsImport.fileHint}
                </span>
              </span>
            </label>
          </RadioGroup>
          {loading && (
            <span className="text-muted-foreground text-sm">{setup.standardsImport.loading}</span>
          )}
          {problem !== undefined && <p className="text-destructive text-sm">{problem}</p>}

          {doc !== undefined && !loading && (
            <div className="flex flex-col gap-4 border-t pt-4">
              <div className="flex flex-col gap-1.5">
                <Label>{setup.standardsImport.intoSubject}</Label>
                <Select
                  value={subjectId}
                  onValueChange={(v) => {
                    setSubjectId(v as SubjectId)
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
              </div>

              {gradesInDoc.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <Label>{setup.standardsImport.gradeLevels}</Label>
                    <button
                      type="button"
                      className="text-primary text-xs hover:underline"
                      onClick={() => {
                        setShowAllGrades(!showAllGrades)
                      }}
                    >
                      {showAllGrades ? common.done : setup.standardsImport.changeGrades}
                    </button>
                  </div>
                  {showAllGrades ? (
                    <>
                      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                        {gradesInDoc.map((g) => (
                          <label key={String(g)} className="flex items-center gap-1.5 text-sm">
                            <Checkbox
                              checked={grades.includes(g)}
                              onCheckedChange={(on) => {
                                setGrades(
                                  on === true ? [...grades, g] : grades.filter((x) => x !== g),
                                )
                              }}
                            />
                            {gradeLevelLabel(g)}
                          </label>
                        ))}
                      </div>
                      <span className="text-muted-foreground text-xs">
                        {setup.standardsImport.everyGrade}
                      </span>
                    </>
                  ) : (
                    <span className="text-muted-foreground text-sm">
                      {setup.standardsImport.importing(grades)}
                    </span>
                  )}
                </div>
              )}

              {plan !== undefined && (
                <p className="text-sm">
                  {setup.standardsImport.plan(
                    plan.create.length,
                    plan.update.length,
                    plan.unchangedCount,
                    existingFramework !== undefined,
                  )}
                </p>
              )}
              {doc.attribution !== undefined && (
                <p className="text-muted-foreground text-xs">{doc.attribution}</p>
              )}
            </div>
          )}
        </DialogBody>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {common.cancel}
          </Button>
          <Button
            disabled={
              plan === undefined || loading || plan.create.length + plan.update.length === 0
            }
            onClick={run}
          >
            {common.importAction}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}
