import type { ValidationIssue, ValidationResult } from '../domain/types';
import {
  buildErrorStateFromValidation,
  buildRestoredReadyState,
  createInitialAppState,
  deriveWarningFlags,
  markValidationOverridden,
  resetAppState,
} from './appStateHelpers';
import type { AppAction, AppMachineState } from './appStateTypes';

export { createInitialAppState, deriveWarningFlags, resetAppState };
export type {
  AppAction,
  AppMachineState,
  ParseProgress,
  PendingFileDescriptor,
  WarningFlags,
} from './appStateTypes';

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

    case 'PARSE_PROGRESS':
      return state.appState !== 'parsing'
        ? state
        : { ...state, progress: action.progress };

    case 'PARSE_SUCCESS': {
      if (state.appState !== 'parsing') {
        return state;
      }
      const resolvedDisplayMode =
        action.displayMode ?? action.datasets[0]?.displayMode ?? null;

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

      return buildErrorStateFromValidation(
        state,
        {
          passed: false,
          hasHardReject: true,
          hasSoftBlock: false,
          hasWarnings: issues.some((issue) => issue.severity === 'WARNING'),
          overriddenPartial: false,
          issues,
        },
        [],
        null,
      );
    }

    case 'VALIDATION_FAIL': {
      if (state.appState !== 'parsing') {
        return state;
      }
      const datasets = action.datasets ?? [];
      return buildErrorStateFromValidation(
        state,
        action.validation,
        datasets,
        action.displayMode ?? datasets[0]?.displayMode ?? null,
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

    case 'RESTORE_SESSION':
      if (state.appState !== 'idle' || action.datasets.length === 0) return state;
      return buildRestoredReadyState(action.datasets, action.validation, action.displayMode, action.sortMode, action.overriddenPartial);

    default: {
      const exhaustiveCheck: never = action;
      return exhaustiveCheck;
    }
  }
}
