import type {
  DisplayMode,
  SimulationDataset,
  SortMode,
  ValidationResult,
} from '../domain/types';
import type {
  SavedSessionRecord,
  SavedSessionSummary,
} from '../ports/datasetCachePort';

export const MAX_SAVED_SESSIONS = 10;

export function toSessionSummary(record: SavedSessionRecord): SavedSessionSummary {
  return {
    id: record.id,
    title: record.title,
    fileNames: record.fileNames,
    fileSizes: record.fileSizes,
    displayMode: record.displayMode,
    sortMode: record.sortMode,
    frameCount: record.frameCount,
    savedAt: record.savedAt,
    hasPartialOverride: record.hasPartialOverride,
    hasWarnings: record.hasWarnings,
  };
}

/**
 * Deterministic key from file names + byte sizes + sort order so re-saving
 * the exact same snapshot updates in place instead of creating duplicates.
 */
export function buildSessionId(
  datasets: readonly SimulationDataset[],
  displayMode: DisplayMode,
): string {
  const parts = datasets
    .map((d) => `${d.fileName}:${d.fileSizeBytes}`)
    .join('|');
  return `${displayMode}::${parts}`;
}

export function buildSavedSessionRecord(
  datasets: readonly SimulationDataset[],
  validation: ValidationResult,
  displayMode: DisplayMode,
  sortMode: SortMode,
  overriddenPartial: boolean,
  savedAt: number = Date.now(),
): SavedSessionRecord {
  const fileNames = datasets.map((d) => d.fileName);
  const fileSizes = datasets.map((d) => d.fileSizeBytes);
  const frameCount = datasets.reduce((sum, d) => sum + d.frames.length, 0);
  const title =
    datasets.length === 1
      ? datasets[0].fileName
      : `${datasets.length} files (${datasets[0].fileName}…)`;

  return {
    id: buildSessionId(datasets, displayMode),
    title,
    fileNames,
    fileSizes,
    displayMode,
    sortMode,
    frameCount,
    savedAt,
    hasPartialOverride: overriddenPartial,
    hasWarnings: validation.hasWarnings,
    datasets,
    validation: {
      ...validation,
      overriddenPartial,
    },
  };
}

export function sortSummariesNewestFirst(
  summaries: readonly SavedSessionSummary[],
): SavedSessionSummary[] {
  return [...summaries].sort((a, b) => b.savedAt - a.savedAt);
}

export function selectIdsToPrune(
  summaries: readonly SavedSessionSummary[],
  maxSessions: number = MAX_SAVED_SESSIONS,
): string[] {
  const ordered = sortSummariesNewestFirst(summaries);
  return ordered.slice(Math.max(0, maxSessions)).map((s) => s.id);
}
