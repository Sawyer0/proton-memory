import type {
  DisplayMode,
  SimulationDataset,
  SimulationFrame,
  ValidationIssue,
} from '../domain/types';
import { analyzeProtonChainV6 } from './gateProtonChain';
import { assignRolesAndCheckV2 } from './gateSeparation';
import {
  validateV4GaussianStatus,
  validateV5ElectricField,
} from './gatesFieldAndStatus';
import {
  FULL_SYSTEM_ATOM_COUNT,
  WATER_ONLY_ATOM_COUNT,
  validateV1Integrity,
  validateV3TopologyAndBatch,
} from './gatesIntegrity';
import {
  buildIssue,
  summarizeValidation,
  type FileMetadata,
  type ValidationEngineOutput,
} from './validationHelpers';

export type { FileMetadata, ValidationEngineOutput };

function dedupeFrameIssues(issues: readonly ValidationIssue[]): readonly ValidationIssue[] {
  const seen = new Set<string>();
  return issues.filter((issue) => {
    const key = `${issue.gateId}:${issue.severity}:${issue.fileName}:${issue.expected}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function validateDatasets(
  datasets: readonly SimulationDataset[],
  fileMetadata?: readonly FileMetadata[],
): ValidationEngineOutput {
  if (datasets.length === 0) {
    const emptyIssue = buildIssue(
      'V1',
      'HARD_REJECT',
      'upload batch',
      'At least 1 valid .xyz or .log file',
      '0 files',
      'No datasets were provided for validation.',
    );
    return {
      datasets: [],
      displayMode: null,
      validation: summarizeValidation([emptyIssue]),
    };
  }

  const batchV3Issues = validateV3TopologyAndBatch(datasets);
  const rootIssues: ValidationIssue[] = [...batchV3Issues];
  const enrichedDatasets: SimulationDataset[] = [];

  for (let i = 0; i < datasets.length; i += 1) {
    const dataset = datasets[i];
    const meta = fileMetadata?.[i];
    const datasetIssues: ValidationIssue[] = [];

    const v1Issues = validateV1Integrity(dataset, meta);
    datasetIssues.push(...v1Issues);

    const v4Issues = validateV4GaussianStatus(dataset);
    datasetIssues.push(...v4Issues);

    const v5Result = validateV5ElectricField(dataset);
    datasetIssues.push(...v5Result.issues);

    const isValidAtomCount =
      dataset.atomCount === FULL_SYSTEM_ATOM_COUNT ||
      dataset.atomCount === WATER_ONLY_ATOM_COUNT;
    const isFullSystem = dataset.atomCount === FULL_SYSTEM_ATOM_COUNT;
    const displayMode: DisplayMode =
      dataset.atomCount === WATER_ONLY_ATOM_COUNT ? 'water_only' : 'full_system';

    const hasDatasetV1HardReject = v1Issues.some((x) => x.severity === 'HARD_REJECT');
    const enrichedFrames: SimulationFrame[] = [];
    const frameIssues: ValidationIssue[] = [];

    if (!hasDatasetV1HardReject && isValidAtomCount) {
      for (const frame of dataset.frames) {
        const v2Result = assignRolesAndCheckV2(
          frame.atoms,
          isFullSystem,
          dataset.fileName,
          frame.frameIndex,
        );
        frameIssues.push(...v2Result.issues);

        const v6Result = analyzeProtonChainV6(
          v2Result.atoms,
          dataset.fileName,
          frame.frameIndex,
        );
        frameIssues.push(...v6Result.issues);

        enrichedFrames.push({
          ...frame,
          atoms: v6Result.atoms,
          ...(v6Result.proton ? { proton: v6Result.proton } : {}),
        });
      }
    }

    const dedupedFrameIssues = dedupeFrameIssues(frameIssues);
    datasetIssues.push(...dedupedFrameIssues);

    const datasetV3Issues = batchV3Issues.filter(
      (issue) => issue.fileName === dataset.fileName || issue.fileName === 'Multi-file batch',
    );
    const datasetValidation = summarizeValidation([
      ...datasetIssues,
      ...datasetV3Issues,
    ]);

    rootIssues.push(...datasetIssues);
    enrichedDatasets.push({
      ...dataset,
      displayMode,
      ...(v5Result.fieldLabelFromName !== undefined
        ? { fieldLabelFromName: v5Result.fieldLabelFromName }
        : {}),
      ...(v5Result.fieldSignConventionNote !== undefined
        ? { fieldSignConventionNote: v5Result.fieldSignConventionNote }
        : {}),
      frames: enrichedFrames.length > 0 ? enrichedFrames : dataset.frames,
      validation: datasetValidation,
    });
  }

  const hasUniformMode =
    !batchV3Issues.some((issue) => issue.fileName === 'Multi-file batch') &&
    enrichedDatasets.every((d) => d.displayMode === enrichedDatasets[0].displayMode);

  return {
    datasets: enrichedDatasets,
    displayMode: hasUniformMode ? enrichedDatasets[0].displayMode : null,
    validation: summarizeValidation(rootIssues),
  };
}
