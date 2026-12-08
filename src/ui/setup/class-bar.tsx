import { Plus } from 'lucide-react'

import { useState } from 'react'

import { setup } from '@/copy'
import { todayLocal } from '@/domain/dates'
import type { SectionId } from '@/domain/ids'
import {
  ALL_PARTS,
  type ClassLinks,
  type ClassParts,
  NO_LINKS,
  classFileName,
  deserializeClass,
  extractClass,
  serializeClass,
} from '@/domain/transfer'
import { actions } from '@/store'

import { useCommit, useGradebook, useStores } from '../app-context'
import { Toolbar } from '../components/frames'
import { Button } from '../components/ui/button'
import { ClassTransferDialog, type Transfer } from './class-transfer-dialog'
import { useCurrentSection } from '../hooks/use-current-section'
import { downloadText, pickFile, readTextFile } from '../lib/files'

// The bar across the top of the Class panel: which class is being set up, and the four
// things that move a whole class about.
//
// On this panel and no other. It stood over all ten for a while, so that a teacher halfway
// through the standards tree could duplicate the class without going back. What that bought
// in practice was four buttons about the whole class standing above a panel about its
// categories, on every panel -- and the one a stray click costs most, Add class, is the one
// a teacher is least likely to want while editing one. Duplicating, exporting, importing
// and adding are things done to a class rather than to a part of it, and Class is where a
// class is edited.
//
// Beside the rail and not across it, so the rail stays the full height of the page and
// reads as the one list it is.
export function ClassBar() {
  const gb = useGradebook()
  const section = useCurrentSection()
  const commit = useCommit()
  const { prefs } = useStores()
  const [transfer, setTransfer] = useState<Transfer | undefined>()
  const [name, setName] = useState('')
  const [parts, setParts] = useState<ClassParts>({ ...ALL_PARTS })
  // Off by default: a teacher who ignores the row gets two separate classes, which is
  // what Duplicate has always meant.
  const [link, setLink] = useState<ClassLinks>(NO_LINKS)
  const [fileError, setFileError] = useState<string | undefined>()

  if (section === undefined) return null

  const open = (kind: 'duplicate' | 'export') => {
    setName(kind === 'duplicate' ? setup.class.copyName(section.name) : section.name)
    setParts({ ...ALL_PARTS })
    setLink(NO_LINKS)
    setTransfer({ kind })
  }

  const openFile = async () => {
    setFileError(undefined)
    const file = await pickFile('.json,application/json')
    if (file === undefined) return
    const text = await readTextFile(file)
    const parsed = deserializeClass(text)
    if (parsed.isErr()) {
      setFileError(parsed.error.message)
      return
    }
    const bundle = parsed.value
    setName(bundle.section.name)
    setParts({ ...ALL_PARTS })
    setTransfer({ kind: 'import', bundle, fileName: file.name })
  }

  const run = () => {
    if (transfer === undefined) return
    const chosen = name.trim() === '' ? section.name : name.trim()
    switch (transfer.kind) {
      case 'duplicate': {
        let created: SectionId | undefined
        commit((d, at) => {
          created = actions.duplicateSection(d, section.id, { name: chosen, link, ...parts }, at)
        })
        if (created !== undefined) prefs.getState().setSection(created)
        break
      }
      case 'export': {
        const bundle = extractClass(gb, section.id, parts, gb.meta.updatedAt)
        if (bundle !== undefined) {
          bundle.section.name = chosen
          downloadText(classFileName(chosen, todayLocal()), serializeClass(bundle))
        }
        break
      }
      case 'import': {
        let created: SectionId | undefined
        commit((d, at) => {
          created = actions.addSectionFromBundle(d, transfer.bundle, { name: chosen, ...parts }, at)
        })
        if (created !== undefined) prefs.getState().setSection(created)
        break
      }
      default: {
        const never: never = transfer
        throw new Error(`Unhandled transfer ${String(never)}`)
      }
    }
    setTransfer(undefined)
  }

  return (
    <>
      <Toolbar>
        {/* Said, not typed. The name is edited in the panel below, beside the grade level
            and everything else about the class; here it is only what tells a teacher which
            class the four buttons beside it would act on. */}
        <h2 className="truncate text-sm font-semibold">{section.name}</h2>
        <div className="flex-1" />
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            open('duplicate')
          }}
        >
          {setup.class.duplicate}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            open('export')
          }}
        >
          {setup.class.exportTemplate}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            void openFile()
          }}
        >
          {setup.class.importTemplate}
        </Button>
        <Button
          size="sm"
          onClick={() => {
            prefs.getState().setView('newClass')
          }}
        >
          <Plus />
          {setup.class.addClass}
        </Button>
      </Toolbar>

      {fileError !== undefined && (
        <p className="text-destructive border-b px-4 py-2 text-sm">{fileError}</p>
      )}

      <ClassTransferDialog
        transfer={transfer}
        section={section}
        gradebook={gb}
        name={name}
        parts={parts}
        link={link}
        onName={setName}
        onParts={setParts}
        onLink={setLink}
        onCancel={() => {
          setTransfer(undefined)
        }}
        onConfirm={run}
      />
    </>
  )
}
