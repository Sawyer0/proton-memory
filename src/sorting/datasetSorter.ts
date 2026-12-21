import type {
  SimulationDataset,
  SimulationFrame,
  SortMode,
} from '../domain/types';
import {
  detectDefaultSortMode,
  naturalFilenameCollator,
  resolveContinuationInfo,
  resolveFieldSortKey,
} from './sortKeys';

export { detectDefaultSortMode, resolveContinuationInfo, resolveFieldSortKey };

export interface SortedTimelineResult {
  readonly sortMode: SortMode;
  readonly datasets: readonly SimulationDataset[];
  readonly frames: readonly SimulationFrame[];
}

function compareByNaturalFilename(
  a: SimulationDataset,
  b: SimulationDataset,
): number {
  return naturalFilenameCollator.compare(a.fileName, b.fileName);
}

function compareByContinuation(
  a: SimulationDataset,
  b: SimulationDataset,
): number {
  const rankDiff =
    resolveContinuationInfo(a).rank - resolveContinuationInfo(b).rank;
  if (rankDiff !== 0) {
    return rankDiff;
  }
  return compareByNaturalFilename(a, b);
}

function compareByFieldSweep(
  a: SimulationDataset,
  b: SimulationDataset,
): number {
  const fieldA = resolveFieldSortKey(a);
  const fieldB = resolveFieldSortKey(b);

  if (fieldA !== undefined && fieldB !== undefined && fieldA !== fieldB) {
    return fieldA - fieldB;
  }
  if (fieldA !== undefined && fieldB === undefined) {
    return -1;
  }
  if (fieldA === undefined && fieldB !== undefined) {
    return 1;
  }
  return compareByContinuation(a, b);
}

/**
 * Purely sorts datasets according to the requested (or auto-detected) SortMode
 * and stitches all frames into a single timeline with sequential global
 * `frameIndex` values while preserving each frame's `sourceFileName` and
 * `localStepIndex`. Never mutates input arrays or objects.
 */
export function sortAndStitchDatasets(
  datasets: readonly SimulationDataset[],
  requestedSortMode?: SortMode,
): SortedTimelineResult {
  const sortMode = requestedSortMode ?? detectDefaultSortMode(datasets);
  const orderedDatasets = [...datasets];

  if (sortMode === 'field_sweep') {
    orderedDatasets.sort(compareByFieldSweep);
  } else if (sortMode === 'continuation_step') {
    orderedDatasets.sort(compareByContinuation);
  } else if (sortMode === 'natural_filename') {
    orderedDatasets.sort(compareByNaturalFilename);
  }
  // 'manual' preserves caller-provided order verbatim.

  const stitchedFrames: SimulationFrame[] = [];
  for (const dataset of orderedDatasets) {
    for (const frame of dataset.frames) {
      stitchedFrames.push({
        ...frame,
        frameIndex: stitchedFrames.length,
        sourceFileName: frame.sourceFileName,
        localStepIndex: frame.localStepIndex,
      });
    }
  }

  return {
    sortMode,
    datasets: orderedDatasets,
    frames: stitchedFrames,
  };
}
