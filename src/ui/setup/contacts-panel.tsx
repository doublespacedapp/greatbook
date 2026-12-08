import { Plus } from 'lucide-react'

import { useState } from 'react'
import { toast } from 'sonner'

import { common, setup } from '@/copy'
import type { ContactMethodId } from '@/domain/ids'
import { actions, selectContactMethods } from '@/store'

import { useCommit, useGradebook, usePrefs } from '../app-context'
import { DragHandle } from '../components/reorder'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { useCurrentSection } from '../hooks/use-current-section'
import { useHoldWhileBusy } from '../hooks/use-hold-while-busy'
import { useReorder } from '../hooks/use-reorder'
import { PageHeader } from '../components/frames'
import { AddRow } from '../components/add-row'
import { ACTION_ALIGN } from '../components/list-columns'
import { RemoveNameButton, UseCount, nameTaken } from './name-rows'

// Fixed tracks and one shared fraction, so the header, the rows and the add row all lay
// out the same. See ../components/list-columns.
const cols = 'grid-cols-[24px_minmax(0,1fr)_110px_5rem]'

// The one list a class logs contacts with: the ways it reaches families.
//
// One list where behaviors has two, because nothing comes before a phone call except the
// decision to make it. The switch that turns the tab on is not here; it sits under Class
// beside the other two, because what it decides is which tabs a class has rather than
// anything about contacts.
export function ContactsPanel() {
  const gb = useGradebook()
  const section = useCurrentSection()
  const commit = useCommit()
  const setView = usePrefs((p) => p.setView)
  const setFilters = usePrefs((p) => p.setContactFilters)
  const setLayout = usePrefs((p) => p.setContactsLayout)
  const [newMethod, setNewMethod] = useState('')
  // While there are words in the box and not otherwise. This panel is on screen for as
  // long as the teacher is looking at this part of Setup, which can be all morning, so
  // holding for its lifetime would stop the app ever taking up what another computer did.
  // What has to be held is the half-typed name, and only while it is half typed.
  useHoldWhileBusy(newMethod !== '')
  // The section can be missing for a moment while a class is being removed, and the
  // reorder hook below has to run either way: a hook skipped on one render and taken on
  // the next is the bug this shape exists to avoid.
  const sectionId = section?.id
  const methods = sectionId === undefined ? [] : selectContactMethods(gb, sectionId)

  const order = useReorder(
    methods.map((m) => m.method.id),
    (ids) => {
      commit((d, at) => {
        actions.reorderContactMethods(d, ids as ContactMethodId[], at)
      })
    },
  )

  const showContacts = (methodId: ContactMethodId) => {
    setFilters({ studentIds: [], methodIds: [methodId] })
    setLayout('list')
    setView('contacts')
  }

  if (section === undefined || sectionId === undefined) return null

  return (
    <div>
      <PageHeader title={common.contacts} />

      <h3 className="mb-2 text-sm font-semibold">{setup.contacts.methods}</h3>
      <div className="bg-card rounded-lg border">
        <div
          className={`grid ${cols} text-muted-foreground items-center gap-2 border-b px-3 py-1.5 text-xs`}
        >
          <span />
          <span>{common.name}</span>
          <span>{common.records}</span>
          <span />
        </div>
        {methods.map((m, i) => (
          <div
            key={m.method.id}
            className={`grid ${cols} data-[over]:bg-accent items-center gap-2 border-b px-3 py-1 last:border-b-0`}
            {...order.row(i)}
          >
            <DragHandle {...order.handle(i, m.method.name)} />
            <Input
              key={`${m.method.id}-${m.method.name}`}
              defaultValue={m.method.name}
              aria-label={setup.contacts.methodName}
              onBlur={(e) => {
                const name = e.target.value.trim()
                if (name === '' || name === m.method.name) return
                // Checked here so the teacher gets a sentence rather than a field that
                // quietly springs back. renameContactMethod refuses the same collision on
                // its own, and remains the guarantee; this is the message.
                if (
                  nameTaken(
                    methods.map((x) => x.method),
                    m.method.id,
                    name,
                  )
                ) {
                  toast.error(setup.contacts.methodTaken(name))
                  return
                }
                commit((d, at) => {
                  actions.renameContactMethod(d, m.method.id, name, at)
                })
              }}
            />
            <UseCount
              n={m.used}
              onShow={() => {
                showContacts(m.method.id)
              }}
            />
            <RemoveNameButton
              className={ACTION_ALIGN}
              name={m.method.name}
              used={m.used}
              onShow={() => {
                showContacts(m.method.id)
              }}
              onRemove={() => {
                commit((d, at) => {
                  actions.removeContactMethod(d, m.method.id, at)
                })
              }}
            />
          </div>
        ))}
        <AddRow cols={cols}>
          <span />
          <Input
            value={newMethod}
            placeholder={setup.contacts.newMethodPlaceholder}
            aria-label={setup.contacts.newMethod}
            onChange={(e) => {
              setNewMethod(e.target.value)
            }}
          />
          <span />
          <Button
            size="sm"
            className={ACTION_ALIGN}
            aria-label={setup.contacts.addMethod}
            disabled={newMethod.trim() === ''}
            onClick={() => {
              commit((d, at) => {
                actions.findOrCreateContactMethod(d, sectionId, newMethod, at)
              })
              setNewMethod('')
            }}
          >
            <Plus />
            {common.add}
          </Button>
        </AddRow>
      </div>
    </div>
  )
}
