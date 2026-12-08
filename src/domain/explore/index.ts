import type { Gradebook } from '../schema'
import { buildBehaviorEpisodes, buildBehaviorRecords } from './builders/behaviors'
import { buildBenchmarkResults } from './builders/benchmarks'
import { buildMinutesMissed, buildScheduledBlocks, buildServiceWeeks } from './builders/schedule'
import { buildScores } from './builders/scores'
import { buildStandardLevels } from './builders/standard-levels'
import { type Dataset, type DatasetId, type ExploreInput } from './dataset'

export * from './dataset'
export * from './field'
export * from './filter'
export * from './sort'
export * from './pivot'
export * from './summary'
export * from './table'
export * from './csv'
export * from './sheet'

// Every body of figures the viewer offers, in the order it offers them.
//
// Grades first because that is the source the tab opens on, then the rest in the order the
// tab's own strip names them.
//
// The three drawn from the timetable are not offered. A row per block per school day is a
// restatement of the timetable a teacher already wrote, and the two that come off it --
// time out of class and teaching missed -- are questions the schedule cards answer on the
// card. Nobody asked a question of them that sorting and narrowing helped with.
//
// Left built rather than deleted: the builders are what the schedule agreement tests hold
// the compute functions against, and that is worth keeping whether or not a picker offers
// them. Putting one back is one line here.
export const DATASET_IDS: readonly DatasetId[] = [
  'scores',
  'standardLevels',
  'benchmarkResults',
  'behaviorRecords',
]

// One way in, so the dialog holds an id and nothing else.
//
// A record rather than a switch so that adding a dataset is one line here and the type
// insists the line exists: a new DatasetId will not compile until it has a builder.
const builders: Record<DatasetId, (gb: Gradebook, input: ExploreInput) => Dataset> = {
  scores: buildScores,
  standardLevels: buildStandardLevels,
  benchmarkResults: buildBenchmarkResults,
  behaviorRecords: buildBehaviorRecords,
  behaviorEpisodes: buildBehaviorEpisodes,
  scheduledBlocks: buildScheduledBlocks,
  serviceWeeks: buildServiceWeeks,
  minutesMissed: buildMinutesMissed,
}

export function buildDataset(gb: Gradebook, id: DatasetId, input: ExploreInput): Dataset {
  return builders[id](gb, input)
}
