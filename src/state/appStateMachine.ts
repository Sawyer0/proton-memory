import type {
  AppState,
  DisplayMode,
  SimulationDataset,
  SortMode,
  ValidationGateId,
  ValidationIssue,
  ValidationResult,
} from '../domain/types';

export interface PendingFileDescriptor {
  readonly name: string;
  readonly size: number;
}

export interface ParseProgress {
  readonly fileName: string;
  readonly bytesRead: number;
  readonly totalBytes: number;
  readonly framesParsed: number;
  readonly activeGate: ValidationGateId | null;
}

export interface WarningFlags {
  readonly v5FieldMismatch: boolean;
  readonly v6ProtonChain: boolean;
  readonly partialUnconverged: boolean;
}

export interface AppMachineState {
  readonly appState: AppState;
  readonly pendingFiles: readonly PendingFileDescriptor[];
  readonly datasets: readonly SimulationDataset[];
  readonly displayMode: DisplayMode | null;
  readonly sortMode: SortMode | null;
  readonly frameIndex: number;
  readonly progress: ParseProgress | null;
  readonly validation: ValidationResult | null;
  readonly validationIssues: readonly ValidationIssue[];
  readonly overriddenPartial: boolean;
  readonly canOverridePartial: boolean;
  readonly warningFlags: WarningFlags;
}

export type AppAction =
  | {
      readonly type: 'UPLOAD_FILES';
      readonly files: readonly PendingFileDescriptor[];
    }
  | {
      readonly type: 'PARSE_PROGRESS';
      readonly progress: ParseProgress;
    }
  | {
      readonly type: 'PARSE_SUCCESS';
      readonly datasets: readonly SimulationDataset[];
      readonly validation: ValidationResult;
      readonly displayMode?: DisplayMode;
      readonly sortMode?: SortMode;
    }
  | {
      readonly type: 'PARSE_FAILURE';
      readonly issues: readonly ValidationIssue[];
    }
  | {
      readonly type: 'VALIDATION_FAIL';
      readonly validation: ValidationResult;
      readonly datasets?: readonly SimulationDataset[];
      readonly displayMode?: DisplayMode;
    }
  | {
      readonly type: 'OVERRIDE_PARTIAL_FRAMES';
    }
  | {
      readonly type: 'RESET';
    };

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

function buildErrorStateFromValidation(
  base: AppMachineState,
  validation: ValidationResult,
  datasets: readonly SimulationDataset[],
  displayMode: DisplayMode | null,
): AppMachineState {
  // Fail-closed invariant: a HARD_REJECT can never be bypassed via partial-frame override.
  const canOverridePartial = validation.hasSoftBlock && !validation.hasHardReject;
  const retainedDatasets = canOverridePartial ? datasets : [];

  return {
    ...createInitialAppState(),
    appState: 'error',
    pendingFiles: base.pendingFiles,
    datasets: retainedDatasets,
    displayMode: canOverridePartial ? displayMode : null,
    validation,
    validationIssues: validation.issues,
    overriddenPartial: false,
    canOverridePartial,
    warningFlags: deriveWarningFlags(validation.issues, false),
  };
}

function markValidationOverridden(validation: ValidationResult): ValidationResult {
  return {
    ...validation,
    passed: true,
    overriddenPartial: true,
  };
}

export function appStateReducer(
  state: AppMachineState,
  action: AppAction,
): AppMachineState {
  switch (action.type) {
    case 'RESET':
      return resetAppState();

    case 'UPLOAD_FILES': {
      if (state.appState !== 'idle' || action.files.length === 0) {
        return state;
      }

      return {
        ...createInitialAppState(),
        appState: 'parsing',
        pendingFiles: action.files.map((file) => ({
          name: file.name,
          size: file.size,
        })),
      };
    }

    case 'PARSE_PROGRESS': {
      if (state.appState !== 'parsing') {
        return state;
      }

      return {
        ...state,
        progress: action.progress,
      };
    }

    case 'PARSE_SUCCESS': {
      if (state.appState !== 'parsing') {
        return state;
      }

      const resolvedDisplayMode =
        action.displayMode ?? action.datasets[0]?.displayMode ?? null;

      // Fail-closed guard: only transition to 'ready' when validation strictly passes
      // and at least one dataset is present.
      const isEffectivelyPassed =
        action.validation.passed &&
        !action.validation.hasHardReject &&
        (!action.validation.hasSoftBlock || action.validation.overriddenPartial) &&
        action.datasets.length > 0;

      if (!isEffectivelyPassed) {
        const failureValidation: ValidationResult =
          action.datasets.length === 0 && action.validation.passed
            ? {
                passed: false,
                hasHardReject: true,
                hasSoftBlock: false,
                hasWarnings: action.validation.hasWarnings,
                overriddenPartial: false,
                issues: [
                  ...action.validation.issues,
                  {
                    gateId: 'V1',
                    severity: 'HARD_REJECT',
                    fileName: state.pendingFiles[0]?.name ?? 'unknown',
                    expected: 'At least one parsed simulation dataset',
                    actual: '0 datasets',
                    message:
                      'Parsing completed without producing any simulation dataset to render.',
                  },
                ],
              }
            : action.validation;

        return buildErrorStateFromValidation(
          state,
          failureValidation,
          action.datasets,
          resolvedDisplayMode,
        );
      }

      return {
        appState: 'ready',
        pendingFiles: state.pendingFiles,
        datasets: action.datasets,
        displayMode: resolvedDisplayMode,
        sortMode: action.sortMode ?? null,
        frameIndex: 0,
        progress: null,
        validation: action.validation,
        validationIssues: action.validation.issues,
        overriddenPartial: action.validation.overriddenPartial,
        canOverridePartial: false,
        warningFlags: deriveWarningFlags(
          action.validation.issues,
          action.validation.overriddenPartial,
        ),
      };
    }

    case 'PARSE_FAILURE': {
      if (state.appState !== 'parsing') {
        return state;
      }

      const issues: readonly ValidationIssue[] =
        action.issues.length > 0
          ? action.issues
          : [
              {
                gateId: 'V1',
                severity: 'HARD_REJECT',
                fileName: state.pendingFiles[0]?.name ?? 'unknown',
                expected: 'Valid .xyz or Gaussian 16 .log file',
                actual: 'Unparseable input',
                message: 'Parsing failed before a valid simulation dataset could be produced.',
              },
            ];

      const validation: ValidationResult = {
        passed: false,
        hasHardReject: true,
        hasSoftBlock: false,
        hasWarnings: issues.some((issue) => issue.severity === 'WARNING'),
        overriddenPartial: false,
        issues,
      };

      return buildErrorStateFromValidation(state, validation, [], null);
    }

    case 'VALIDATION_FAIL': {
      if (state.appState !== 'parsing') {
        return state;
      }

      const datasets = action.datasets ?? [];
      const resolvedDisplayMode =
        action.displayMode ?? datasets[0]?.displayMode ?? null;

      return buildErrorStateFromValidation(
        state,
        action.validation,
        datasets,
        resolvedDisplayMode,
      );
    }

    case 'OVERRIDE_PARTIAL_FRAMES': {
      if (
        state.appState !== 'error' ||
        !state.canOverridePartial ||
        state.validation === null ||
        state.validation.hasHardReject ||
        !state.validation.hasSoftBlock
      ) {
        return state;
      }

      const overriddenValidation = markValidationOverridden(state.validation);
      const overriddenDatasets = state.datasets.map((dataset) => ({
        ...dataset,
        validation: markValidationOverridden(dataset.validation),
      }));

      return {
        appState: 'ready',
        pendingFiles: state.pendingFiles,
        datasets: overriddenDatasets,
        displayMode: state.displayMode ?? overriddenDatasets[0]?.displayMode ?? null,
        sortMode: state.sortMode,
        frameIndex: 0,
        progress: null,
        validation: overriddenValidation,
        validationIssues: overriddenValidation.issues,
        overriddenPartial: true,
        canOverridePartial: false,
        warningFlags: deriveWarningFlags(overriddenValidation.issues, true),
      };
    }

    default: {
      const exhaustiveCheck: never = action;
      return exhaustiveCheck;
    }
  }
}
