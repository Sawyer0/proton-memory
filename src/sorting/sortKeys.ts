import type { SimulationDataset, SortMode } from '../domain/types';
import { extractFieldLabelFromName } from '../validation/gatesFieldAndStatus';

export const naturalFilenameCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

export interface ContinuationInfo {
  readonly rank: number;
  readonly hasIndicator: boolean;
}

/**
 * Resolves the signed numeric axial E-field sort key.
 * Priority: internal `Field=` numeric header, then filename label fallback.
 * Never flips or alters the sign of the internal header value.
 */
export function resolveFieldSortKey(
  dataset: SimulationDataset,
): number | undefined {
  const headerField =
    dataset.axialFieldZ ??
    dataset.frames.find((frame) => frame.electricFieldZ !== undefined)
      ?.electricFieldZ;
  if (headerField !== undefined && Number.isFinite(headerField)) {
    return headerField;
  }

  const nameField = extractFieldLabelFromName(dataset.fileName);
  if (!nameField || nameField.sign === 'ambiguous') {
    return undefined;
  }
  if (nameField.sign === 0) {
    return 0;
  }

  const zMagnitudeMatch = nameField.label.match(/z([+-]\d+(?:\.\d+)?)/i);
  if (zMagnitudeMatch) {
    const scaled = Number(zMagnitudeMatch[1]) * 1e-4;
    if (Number.isFinite(scaled)) {
      return scaled;
    }
  }

  // Symbolic fallback labels without explicit magnitude (Fzm / Fzp).
  return nameField.sign * 1e-3;
}

/**
 * Resolves deterministic continuation/restart order from explicit metadata or
 * filename patterns (`F0` -> `F0_restart` -> `F0_restart2`, `Step1` -> `Step2`).
 */
export function resolveContinuationInfo(
  dataset: SimulationDataset,
): ContinuationInfo {
  if (dataset.continuationRank !== undefined) {
    return { rank: dataset.continuationRank, hasIndicator: true };
  }

  const name = dataset.fileName;

  const restartWithNum = name.match(/(?:^|[^a-z0-9])restart[\s_-]*(\d+)(?:[^a-z0-9]|$)/i);
  if (restartWithNum) {
    return { rank: Number(restartWithNum[1]), hasIndicator: true };
  }

  if (/(?:^|[^a-z0-9])restart(?:[^a-z0-9]|$)/i.test(name)) {
    return { rank: 1, hasIndicator: true };
  }

  const stepMatch = name.match(/(?:^|[^a-z0-9])(?:step|part|leg)[\s_-]*(\d+)(?:[^a-z0-9]|$)/i);
  if (stepMatch) {
    return { rank: Number(stepMatch[1]), hasIndicator: true };
  }

  return { rank: 0, hasIndicator: false };
}

/**
 * Selects the default SortMode:
 * 1. Distinct axial E-fields -> 'field_sweep'
 * 2. Shared/same field with continuation indicators -> 'continuation_step'
 * 3. Otherwise -> 'natural_filename'
 */
export function detectDefaultSortMode(
  datasets: readonly SimulationDataset[],
): SortMode {
  if (datasets.length <= 1) {
    return 'natural_filename';
  }

  const resolvedFields = datasets.map(resolveFieldSortKey);
  const definedFields = resolvedFields.filter((v): v is number => v !== undefined);
  const uniqueFields = new Set(definedFields.map((v) => v.toFixed(8)));

  if (uniqueFields.size >= 2) {
    return 'field_sweep';
  }

  const hasContinuationIndicator = datasets.some(
    (dataset) => resolveContinuationInfo(dataset).hasIndicator,
  );
  if (hasContinuationIndicator && uniqueFields.size <= 1) {
    return 'continuation_step';
  }

  return 'natural_filename';
}
