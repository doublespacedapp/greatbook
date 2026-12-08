import { Plus } from 'lucide-react'

import { assignments, common, grid } from '@/copy'
import type { StandardId } from '@/domain/ids'
import type { Gradebook, Scale, Section, Standard } from '@/domain/schema'
import {
  masteryScaleFor,
  selectCategories,
  selectSubjectsForSection,
  selectTaggedStandards,
  selectTerms,
} from '@/store'

import { useGradebook, usePrefs } from '../app-context'
import { Toolbar } from '../components/frames'
import { FilterPicker } from '../components/filter-picker'
import { DateFilter } from '../components/date-filter'
import { resolveRange } from '../lib/date-range'
import { subjectsChosen } from '../lib/grade-filters'
import { Button } from '../components/ui/button'
import { depthOf } from '@/domain/standards-tree'
import { standardName, standardShort } from '../lib/standard-text'
import { PrintButton } from '../print/print-button'
import { anchor } from '../tour/anchors'
import { TourHelp } from '../tour/tour-help'
import { DisplayMenu } from './display-menu'

type Props = {
  section: Section
  onAddAssignment: () => void
  // Printing, which the view owns because the sheet it mounts is the view's. See usePrint.
  printing: boolean
  onPrint: () => void
  // The grid/list switch, which belongs to the tab rather than to the grid, so the tab
  // hands it in and it sits ahead of the filters.
  leading?: React.ReactNode
  // The Comment button, or the place the score grid draws it into.
  comment?: React.ReactNode
}

// One row: which of the tab's two shapes is showing, then what is shown, then how it
// looks, then the one thing this screen is for.
//
// The filters stay out where they can be read at a glance. The color settings are behind
// Display, together with the key for the shading, because a key is not a control and a
// class with two level scales printed enough swatches to push the filters onto a second
// line.
export function GridToolbar({
  section,
  onAddAssignment,
  printing,
  onPrint,
  leading,
  comment,
}: Props) {
  const gb = useGradebook()
  const filters = usePrefs((p) => p.gradeFilters)
  const setFilters = usePrefs((p) => p.setGradeFilters)
  const rangeChoice = usePrefs((p) => p.shared.range)
  const setShared = usePrefs((p) => p.setShared)
  const headerColor = usePrefs((p) => p.headerColor)
  const setHeaderColor = usePrefs((p) => p.setHeaderColor)
  const shade = usePrefs((p) => p.shadeByPerformance)
  const setShade = usePrefs((p) => p.setShadeByPerformance)
  const hints = usePrefs((p) => p.cellHints)
  const setHints = usePrefs((p) => p.setCellHints)

  const terms = selectTerms(gb, section.id)
  const subjects = selectSubjectsForSection(gb, section.id)
  const standards = selectTaggedStandards(gb, section.id).filter(
    (s) => filters.subjectIds.length === 0 || filters.subjectIds.includes(s.subjectId),
  )
  const categories = selectCategories(gb, section.id)
  const legendScales = shadingScales(gb, section)

  return (
    // min-height, not a fixed height: when the window is narrow the controls wrap to
    // a second line, and a fixed height would hide that line behind the grid.
    <Toolbar className="print:hidden">
      {leading}
      <DateFilter
        terms={terms}
        range={resolveRange(rangeChoice, terms)}
        tourAnchor="grid-filters"
        onChange={(range) => {
          setShared({ range })
        }}
      />
      {subjects.length > 1 && (
        <FilterPicker
          label={common.subject}
          forms={common.counted.subjects}
          tourAnchor="grid-filters"
          chosen={filters.subjectIds}
          onChange={(next) => {
            setFilters(subjectsChosen(gb.standards, next, filters.standardIds))
          }}
          options={subjects.map((s) => ({ value: s.id, label: s.name }))}
        />
      )}
      <FilterPicker
        label={common.standard}
        forms={common.counted.standards}
        tourAnchor="grid-filters"
        chosen={filters.standardIds}
        hover={standardAt(gb.standards, filters.standardIds)}
        onChange={(next) => {
          setFilters({ standardIds: next })
        }}
        options={standards.map((s) => ({
          value: s.id,
          label: s.code === undefined ? s.label : `${s.code}  ${s.label}`,
          // The code alone on the trigger, where the whole wording does not fit.
          short: standardShort(s),
          indent: depthOf(gb.standards, s.id),
        }))}
      />
      <FilterPicker
        label={common.category}
        forms={common.counted.categories}
        tourAnchor="grid-filters"
        chosen={filters.categoryIds}
        onChange={(next) => {
          setFilters({ categoryIds: next })
        }}
        options={categories.map((c) => ({ value: c.id, label: c.name }))}
      />
      <div className="flex-1" />
      {comment}
      <PrintButton printing={printing} onPrint={onPrint} />
      <DisplayMenu
        headerColor={headerColor}
        onHeaderColor={setHeaderColor}
        shade={shade}
        onShade={setShade}
        hints={hints}
        onHints={setHints}
        scales={legendScales}
      />
      <Button size="sm" {...anchor('grid-add-assignment')} onClick={onAddAssignment}>
        <Plus />
        {assignments.add}
      </Button>
      <TourHelp view="grid" label={grid.toolbar.help} />
    </Toolbar>
  )
}

// Every scale a cell in this class can be shaded against: the class's own level scale,
// which points and percents are matched to, and any other scale an assignment is scored
// on directly. Showing only the class's scale left a legend that did not explain the
// colors in front of the teacher.
function shadingScales(gb: Gradebook, section: Section): Scale[] {
  const out: Scale[] = []
  const add = (scale: Scale | undefined) => {
    if (scale !== undefined && !out.some((s) => s.id === scale.id)) out.push(scale)
  }
  add(masteryScaleFor(gb, section))
  for (const a of Object.values(gb.assignments)) {
    if (a.sectionId === section.id && a.scoreType.kind === 'masteryLevel')
      add(gb.scales[a.scoreType.scaleId])
  }
  return out
}

// The full wording of the standard a filter is set to, for the trigger's hover. Only where
// it is set to one: the hover exists because a code is not a sentence, and several codes
// are not one sentence either. The trigger says how many, which is the whole of what there
// is to say.
function standardAt(
  standards: Record<string, Standard>,
  ids: readonly StandardId[],
): string | undefined {
  if (ids.length !== 1) return undefined
  const standard = standards[ids[0] ?? '']
  return standard === undefined ? undefined : standardName(standard)
}
