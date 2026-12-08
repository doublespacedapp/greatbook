import { useState } from 'react'
import { Plus } from 'lucide-react'

import { common, lists as words } from '@/copy'
import type { ListCategoryId } from '@/domain/ids'
import { reorderWithin } from '@/domain/order'
import type { List } from '@/domain/schema'
import type { Section } from '@/domain/schema'
import { matchesText } from '@/domain/search'
import { actions, selectListCategories, selectLists, selectListsModel } from '@/store'

import { useCommit, useGradebook, usePrefs } from '../app-context'
import { Empty } from '../components/empty'
import { FilterPicker } from '../components/filter-picker'
import { FilterSelect } from '../components/filter-select'
import { Toolbar } from '../components/frames'
import { LayoutSwitch } from '../components/layout-switch'
import { KeptPart } from '../shell/kept-view'
import { SearchInput } from '../components/search-input'
import { Button } from '../components/ui/button'
import { useCurrentSection } from '../hooks/use-current-section'
import { anchor } from '../tour/anchors'
import { TourHelp } from '../tour/tour-help'
import { ListGroups } from './list-groups'
import { ListPanel } from './list-panel'
import { ListsGrid } from './lists-grid'

// The columns a class keeps for itself.
//
// The guard is out here so the hooks below always run, which is the shape ScheduleView
// uses: a class has to be selected before there is anything to draw, and a component that
// returned early from inside would change its own hook count.
export function ListsView() {
  const section = useCurrentSection()
  if (section === undefined) return null
  return <Lists section={section} />
}

type PanelState = { kind: 'closed' } | { kind: 'new' } | { kind: 'editing'; list: List }

function Lists({ section }: { section: Section }) {
  const gb = useGradebook()
  const commit = useCommit()
  const layout = usePrefs((p) => p.listsLayout)
  const setLayout = usePrefs((p) => p.setListsLayout)
  const filters = usePrefs((p) => p.listFilters)
  const setFilters = usePrefs((p) => p.setListFilters)
  const [panel, setPanel] = useState<PanelState>({ kind: 'closed' })

  const model = selectListsModel(gb, section.id)
  const lists = selectLists(gb, section.id)
  // Which column the grouped view draws. Exactly one is always showing, so null means
  // whichever comes first -- settled here rather than written back, so a class whose first
  // column is removed still opens on one.
  const showing = lists.find((l) => l.id === filters.listId) ?? lists[0]

  // The columns the grid draws: those in a chosen category, where any are chosen, and those
  // the search finds by name, note or category. A list filed under nothing is left out once
  // a category is chosen, because it is not in the one asked for. The students stay: the
  // search is for finding a list, and every list is about every student.
  const categories = selectListCategories(gb, section.id)
  const shown = model.columns.filter(
    (l) =>
      (filters.categoryIds.length === 0 ||
        (l.categoryId !== undefined && filters.categoryIds.includes(l.categoryId))) &&
      matchesText(filters.search, [
        l.name,
        l.note,
        l.categoryId === undefined ? undefined : gb.listCategories[l.categoryId]?.name,
      ]),
  )
  const narrowed = shown.length !== model.columns.length

  // Built once and handed to whichever shape is showing, which is the rule every tab's
  // create action follows: it carries a plus, it is reachable from both, and it does not
  // rename itself once the class has a column.
  const add = (
    <Button
      size="sm"
      {...anchor('lists-add')}
      onClick={() => {
        setPanel({ kind: 'new' })
      }}
    >
      <Plus className="size-4" aria-hidden />
      {words.add}
    </Button>
  )

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <Toolbar>
          <LayoutSwitch value={layout} onChange={setLayout} label={words.showAs} />
          {/* Only on the grid, because the grouped view is one list at a time, chosen by
              name below, and has nothing for these to narrow. The categories only once the
              class has some, since a picker with nothing in it is a control that does
              nothing. */}
          {layout === 'grid' && lists.length > 0 && (
            <SearchInput
              value={filters.search}
              onChange={(search) => {
                setFilters({ search })
              }}
            />
          )}
          {layout === 'grid' && categories.length > 0 && (
            <FilterPicker
              label={common.category}
              forms={common.counted.categories}
              chosen={filters.categoryIds}
              onChange={(next) => {
                setFilters({ categoryIds: [...next] as ListCategoryId[] })
              }}
              options={categories.map(({ category }) => ({
                value: category.id,
                label: category.name,
              }))}
            />
          )}
          {/* Only in the grouped view, because the grid shows every column at once and
              there would be nothing for it to choose. */}
          {layout === 'list' && showing !== undefined && (
            <FilterSelect
              label={words.whichList}
              value={showing.id}
              options={lists.map((l) => ({ value: l.id, label: l.name }))}
              onChange={(listId) => {
                setFilters({ listId: listId as List['id'] })
              }}
            />
          )}
          <div className="flex-1" />
          {add}
          <TourHelp view="lists" label={common.whatThisTabIsFor} />
        </Toolbar>

        {lists.length === 0 ? (
          <Empty title={words.empty.title} body={words.empty.body} action={add} />
        ) : layout === 'grid' && shown.length === 0 ? (
          <Empty title={words.empty.noMatch} />
        ) : layout === 'list' && showing === undefined ? (
          <Empty title={words.empty.title} body={words.empty.body} action={add} />
        ) : null}
        {/* Both kept once seen, and off the screen while there is nothing to draw in
            them: see KeptPart. */}
        <KeptPart name="grid" shown={layout === 'grid' && shown.length > 0}>
          <ListsGrid
            model={narrowed ? { ...model, columns: shown } : model}
            onEditList={(list) => {
              setPanel({ kind: 'editing', list })
              // And the grouped view follows, so switching to it shows the list the teacher
              // was just working on rather than whichever it last showed.
              setFilters({ listId: list.id })
            }}
            onWrote={(listId) => {
              setFilters({ listId })
            }}
            onReorderColumns={(ids) => {
              // Every column named, the hidden ones where they were, so a drag on a
              // narrowed grid cannot give a hidden list the same place as a shown one.
              const all = reorderWithin(
                model.columns.map((l) => l.id),
                ids,
              )
              commit((d, at) => {
                actions.reorderLists(d, section.id, all, at)
              })
            }}
          />
        </KeptPart>
        <KeptPart name="list" shown={layout === 'list' && showing !== undefined}>
          {showing !== undefined && <ListGroups list={showing} />}
        </KeptPart>
      </div>

      {panel.kind !== 'closed' && (
        <ListPanel
          // Keyed by the column, so opening a second one while the panel is open remounts
          // the form on it. Without this the boxes kept the first column's name and kind --
          // the panel holds them in state, and state survives a prop change -- so pressing
          // Save renamed the second column to the first one's name and set it to the first
          // one's kind, which clears every answer in it.
          key={panel.kind === 'editing' ? panel.list.id : 'new'}
          sectionId={section.id}
          list={panel.kind === 'editing' ? panel.list : undefined}
          onClose={() => {
            setPanel({ kind: 'closed' })
          }}
          onMade={(listId) => {
            // Opening the grouped view on the column just made, so a teacher who added one
            // from the grouped side is looking at it rather than at whichever came first.
            setFilters({ listId })
          }}
        />
      )}
    </div>
  )
}
