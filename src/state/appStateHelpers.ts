import type {
  DisplayMode,
  SimulationDataset,
  SortMode,
  ValidationIssue,
  ValidationResult,
} from '../domain/types';
import type { AppMachineState, WarningFlags } from './appStateTypes';

export function createInitialAppState(): AppMachineState {
  return {
    appState: 'idle',
    pendingFiles: [],
    datasets: [],
    displayMode: null,
    sortMode: null,
    frameIndex: 0,
    progress: null,
    validation: null,
    validationIssues: [],
    overriddenPartial: false,
    canOverridePartial: false,
    warningFlags: {
      v5FieldMismatch: false,
      v6ProtonChain: false,
      partialUnconverged: false,
    },
  };
}

export function deriveWarningFlags(
  issues: readonly ValidationIssue[],
  overriddenPartial: boolean,
): WarningFlags {
  return {
    v5FieldMismatch: issues.some(
      (issue) => issue.gateId === 'V5' && issue.severity === 'WARNING',
    ),
    v6ProtonChain: issues.some(
      (issue) => issue.gateId === 'V6' && issue.severity === 'WARNING',
    ),
    partialUnconverged: overriddenPartial,
  };
}

export function resetAppState(): AppMachineState {
  return createInitialAppState();
}

export function buildErrorStateFromValidation(
  base: AppMachineState,
  validation: ValidationResult,
  datasets: readonly SimulationDataset[],
  displayMode: DisplayMode | null,
): AppMachineState {
  // Fail-closed invariant: a HARD_REJECT can never be bypassed via partial-frame override.
  const canOverridePartial = validation.hasSoftBlock && !validation.hasHardReject;

  return {
    ...createInitialAppState(),
    appState: 'error',
    pendingFiles: base.pendingFiles,
    datasets: canOverridePartial ? datasets : [],
    displayMode: canOverridePartial ? displayMode : null,
    validation,
    validationIssues: validation.issues,
    overriddenPartial: false,
    canOverridePartial,
    warningFlags: deriveWarningFlags(validation.issues, false),
  };
}

export function markValidationOverridden(
  validation: ValidationResult,
): ValidationResult {
  return {
    ...validation,
    passed: true,
    overriddenPartial: true,
  };
}

export function buildRestoredReadyState(
  datasets: readonly SimulationDataset[],
  validation: ValidationResult,
  displayMode: DisplayMode,
  sortMode: SortMode,
  overriddenPartial: boolean,
): AppMachineState {
  return {
    appState: 'ready',
    pendingFiles: datasets.map((d) => ({ name: d.fileName, size: d.fileSizeBytes })),
    datasets,
    displayMode,
    sortMode,
    frameIndex: 0,
    progress: null,
    validation: { ...validation, overriddenPartial },
    validationIssues: validation.issues,
    overriddenPartial,
    canOverridePartial: false,
    warningFlags: deriveWarningFlags(validation.issues, overriddenPartial),
  };
}
