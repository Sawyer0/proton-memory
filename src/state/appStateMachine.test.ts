import { describe, expect, it } from 'vitest';
import type {
  SimulationDataset,
  ValidationIssue,
  ValidationResult,
} from '../domain/types';
import {
  appStateReducer,
  createInitialAppState,
  type AppMachineState,
} from './appStateMachine';

function makeValidation(
  overrides: Partial<ValidationResult> = {},
): ValidationResult {
  return {
    passed: true,
    hasHardReject: false,
    hasSoftBlock: false,
    hasWarnings: false,
    overriddenPartial: false,
    issues: [],
    ...overrides,
  };
}

function makeDataset(
  overrides: Partial<SimulationDataset> = {},
): SimulationDataset {
  return {
    id: 'ds-1',
    fileName: 'F0_ZeroField_water_traj.xyz',
    fileSizeBytes: 512_000,
    format: 'xyz',
    displayMode: 'water_only',
    atomCount: 49,
    frames: [
      {
        frameIndex: 0,
        sourceFileName: 'F0_ZeroField_water_traj.xyz',
        localStepIndex: 0,
        atoms: [],
      },
    ],
    validation: makeValidation(),
    ...overrides,
  };
}

const v4SoftBlockIssue: ValidationIssue = {
  gateId: 'V4',
  severity: 'SOFT_BLOCK_WITH_OVERRIDE',
  fileName: 'W16_CNT66_F0_restart.log',
  expected: 'Normal termination of Gaussian 16',
  actual: 'Incomplete run stopped at Step 158',
  message: 'Optimization did not finish normally due to wall-time limit.',
};

const v1HardRejectIssue: ValidationIssue = {
  gateId: 'V1',
  severity: 'HARD_REJECT',
  fileName: 'bad.chk',
  expected: '.xyz or .log text file',
  actual: 'Unsupported binary .chk file',
  message: 'Binary checkpoint files cannot be loaded in the browser.',
};

const v5WarningIssue: ValidationIssue = {
  gateId: 'V5',
  severity: 'WARNING',
  fileName: 'Fzp_test.log',
  expected: 'Field=Z+20 matching filename',
  actual: 'Field=Z-20',
  message: 'Internal Field= header contradicts filename sign label.',
};

const v6WarningIssue: ValidationIssue = {
  gateId: 'V6',
  severity: 'WARNING',
  fileName: 'F0_ZeroField_water_traj.xyz',
  expected: 'All consecutive O-O gaps <= 3.5 A',
  actual: 'Max O-O gap 3.82 A',
  message: 'Detected potential break in the 16-water proton wire.',
};

function startParsing(
  files = [{ name: 'F0_ZeroField_water_traj.xyz', size: 512_000 }],
): AppMachineState {
  return appStateReducer(createInitialAppState(), {
    type: 'UPLOAD_FILES',
    files,
  });
}

function assertCleanIdleState(state: AppMachineState): void {
  expect(state.appState).toBe('idle');
  expect(state.pendingFiles).toEqual([]);
  expect(state.datasets).toEqual([]);
  expect(state.displayMode).toBeNull();
  expect(state.sortMode).toBeNull();
  expect(state.frameIndex).toBe(0);
  expect(state.progress).toBeNull();
  expect(state.validation).toBeNull();
  expect(state.validationIssues).toEqual([]);
  expect(state.overriddenPartial).toBe(false);
  expect(state.canOverridePartial).toBe(false);
  expect(state.warningFlags).toEqual({
    v5FieldMismatch: false,
    v6ProtonChain: false,
    partialUnconverged: false,
  });
}

describe('appStateMachine', () => {
  it('initializes to a clean idle state', () => {
    assertCleanIdleState(createInitialAppState());
  });

  describe('UPLOAD_FILES', () => {
    it('transitions idle -> parsing and records file descriptors', () => {
      const initial = createInitialAppState();
      const files = [{ name: 'sample.xyz', size: 1024 }];
      const next = appStateReducer(initial, { type: 'UPLOAD_FILES', files });

      expect(next.appState).toBe('parsing');
      expect(next.pendingFiles).toEqual(files);
      expect(initial.appState).toBe('idle');
    });

    it('ignores empty file lists and stays in idle', () => {
      const initial = createInitialAppState();
      const next = appStateReducer(initial, { type: 'UPLOAD_FILES', files: [] });
      expect(next).toBe(initial);
    });

    it('ignores UPLOAD_FILES when not in idle', () => {
      const parsing = startParsing();
      const next = appStateReducer(parsing, {
        type: 'UPLOAD_FILES',
        files: [{ name: 'other.xyz', size: 100 }],
      });
      expect(next).toBe(parsing);
    });
  });

  describe('PARSE_PROGRESS', () => {
    it('updates progress while parsing and ignores outside parsing', () => {
      const parsing = startParsing();
      const progress = {
        fileName: 'F0_ZeroField_water_traj.xyz',
        bytesRead: 256_000,
        totalBytes: 512_000,
        framesParsed: 12,
        activeGate: 'V1' as const,
      };
      const updated = appStateReducer(parsing, {
        type: 'PARSE_PROGRESS',
        progress,
      });
      expect(updated.appState).toBe('parsing');
      expect(updated.progress).toEqual(progress);

      const idle = createInitialAppState();
      expect(
        appStateReducer(idle, { type: 'PARSE_PROGRESS', progress }),
      ).toBe(idle);
    });
  });

  describe('PARSE_SUCCESS', () => {
    it('transitions parsing -> ready when validation passed', () => {
      const parsing = startParsing();
      const dataset = makeDataset({ displayMode: 'water_only' });
      const validation = makeValidation({
        passed: true,
        hasWarnings: true,
        issues: [v5WarningIssue, v6WarningIssue],
      });

      const ready = appStateReducer(parsing, {
        type: 'PARSE_SUCCESS',
        datasets: [dataset],
        validation,
        sortMode: 'field_sweep',
      });

      expect(ready.appState).toBe('ready');
      expect(ready.displayMode).toBe('water_only');
      expect(ready.sortMode).toBe('field_sweep');
      expect(ready.frameIndex).toBe(0);
      expect(ready.overriddenPartial).toBe(false);
      expect(ready.warningFlags).toEqual({
        v5FieldMismatch: true,
        v6ProtonChain: true,
        partialUnconverged: false,
      });
    });

    it('fails closed to error when validation.passed is false', () => {
      const parsing = startParsing();
      const dataset = makeDataset({ displayMode: 'full_system', atomCount: 447 });
      const validation = makeValidation({
        passed: false,
        hasSoftBlock: true,
        issues: [v4SoftBlockIssue],
      });

      const errorState = appStateReducer(parsing, {
        type: 'PARSE_SUCCESS',
        datasets: [dataset],
        validation,
      });

      expect(errorState.appState).toBe('error');
      expect(errorState.canOverridePartial).toBe(true);
      expect(errorState.overriddenPartial).toBe(false);
      expect(errorState.datasets).toEqual([dataset]);
    });

    it('fails closed to error when passed=true but datasets is empty', () => {
      const parsing = startParsing();
      const errorState = appStateReducer(parsing, {
        type: 'PARSE_SUCCESS',
        datasets: [],
        validation: makeValidation({ passed: true }),
      });

      expect(errorState.appState).toBe('error');
      expect(errorState.canOverridePartial).toBe(false);
      expect(errorState.validation?.hasHardReject).toBe(true);
    });
  });

  describe('PARSE_FAILURE & VALIDATION_FAIL', () => {
    it('transitions parsing -> error on PARSE_FAILURE with hard reject', () => {
      const parsing = startParsing([{ name: 'bad.chk', size: 1_000_000 }]);
      const errorState = appStateReducer(parsing, {
        type: 'PARSE_FAILURE',
        issues: [v1HardRejectIssue],
      });

      expect(errorState.appState).toBe('error');
      expect(errorState.canOverridePartial).toBe(false);
      expect(errorState.overriddenPartial).toBe(false);
      expect(errorState.validation?.hasHardReject).toBe(true);
      expect(errorState.validationIssues).toEqual([v1HardRejectIssue]);
      expect(errorState.datasets).toEqual([]);
    });

    it('transitions parsing -> error on VALIDATION_FAIL with hard reject and drops datasets', () => {
      const parsing = startParsing();
      const dataset = makeDataset();
      const errorState = appStateReducer(parsing, {
        type: 'VALIDATION_FAIL',
        datasets: [dataset],
        validation: makeValidation({
          passed: false,
          hasHardReject: true,
          issues: [v1HardRejectIssue],
        }),
      });

      expect(errorState.appState).toBe('error');
      expect(errorState.canOverridePartial).toBe(false);
      expect(errorState.datasets).toEqual([]);
    });

    it('blocks override when both SOFT_BLOCK and HARD_REJECT are present', () => {
      const parsing = startParsing();
      const dataset = makeDataset();
      const errorState = appStateReducer(parsing, {
        type: 'VALIDATION_FAIL',
        datasets: [dataset],
        validation: makeValidation({
          passed: false,
          hasHardReject: true,
          hasSoftBlock: true,
          issues: [v1HardRejectIssue, v4SoftBlockIssue],
        }),
      });

      expect(errorState.appState).toBe('error');
      expect(errorState.canOverridePartial).toBe(false);
      expect(errorState.datasets).toEqual([]);

      const afterOverrideAttempt = appStateReducer(errorState, {
        type: 'OVERRIDE_PARTIAL_FRAMES',
      });
      expect(afterOverrideAttempt).toBe(errorState);
    });
  });

  describe('OVERRIDE_PARTIAL_FRAMES', () => {
    it('switches error -> ready with overriddenPartial=true for V4 soft block', () => {
      const parsing = startParsing([
        { name: 'W16_CNT66_F0_restart.log', size: 39_700_000 },
      ]);
      const softValidation = makeValidation({
        passed: false,
        hasHardReject: false,
        hasSoftBlock: true,
        hasWarnings: true,
        overriddenPartial: false,
        issues: [v4SoftBlockIssue, v5WarningIssue],
      });
      const partialDataset = makeDataset({
        fileName: 'W16_CNT66_F0_restart.log',
        format: 'gaussian_log',
        displayMode: 'full_system',
        atomCount: 447,
        validation: softValidation,
      });

      const errorState = appStateReducer(parsing, {
        type: 'VALIDATION_FAIL',
        datasets: [partialDataset],
        validation: softValidation,
      });

      expect(errorState.appState).toBe('error');
      expect(errorState.canOverridePartial).toBe(true);
      expect(errorState.overriddenPartial).toBe(false);

      const readyState = appStateReducer(errorState, {
        type: 'OVERRIDE_PARTIAL_FRAMES',
      });

      expect(readyState.appState).toBe('ready');
      expect(readyState.overriddenPartial).toBe(true);
      expect(readyState.canOverridePartial).toBe(false);
      expect(readyState.displayMode).toBe('full_system');
      expect(readyState.frameIndex).toBe(0);
      expect(readyState.validation?.passed).toBe(true);
      expect(readyState.validation?.overriddenPartial).toBe(true);
      expect(readyState.datasets[0]?.validation.overriddenPartial).toBe(true);
      expect(readyState.datasets[0]?.validation.passed).toBe(true);
      expect(readyState.warningFlags).toEqual({
        v5FieldMismatch: true,
        v6ProtonChain: false,
        partialUnconverged: true,
      });
      // Immutability check
      expect(errorState.appState).toBe('error');
      expect(partialDataset.validation.overriddenPartial).toBe(false);
    });

    it('is ignored outside error state', () => {
      const idle = createInitialAppState();
      expect(
        appStateReducer(idle, { type: 'OVERRIDE_PARTIAL_FRAMES' }),
      ).toBe(idle);

      const parsing = startParsing();
      expect(
        appStateReducer(parsing, { type: 'OVERRIDE_PARTIAL_FRAMES' }),
      ).toBe(parsing);
    });
  });

  describe('RESET', () => {
    it('switches parsing -> idle and clears all state', () => {
      const parsing = appStateReducer(startParsing(), {
        type: 'PARSE_PROGRESS',
        progress: {
          fileName: 'sample.log',
          bytesRead: 100,
          totalBytes: 1000,
          framesParsed: 2,
          activeGate: 'V4',
        },
      });
      const resetState = appStateReducer(parsing, { type: 'RESET' });
      assertCleanIdleState(resetState);
    });

    it('switches error -> idle and clears validation issues, override, and warnings', () => {
      const errorState = appStateReducer(startParsing(), {
        type: 'VALIDATION_FAIL',
        datasets: [makeDataset()],
        validation: makeValidation({
          passed: false,
          hasSoftBlock: true,
          hasWarnings: true,
          issues: [v4SoftBlockIssue, v5WarningIssue, v6WarningIssue],
        }),
      });
      expect(errorState.appState).toBe('error');
      expect(errorState.validationIssues.length).toBe(3);

      const resetState = appStateReducer(errorState, { type: 'RESET' });
      assertCleanIdleState(resetState);
    });

    it('switches ready -> idle and clears override flag, V5/V6 warnings, displayMode, sortMode, and frameIndex', () => {
      const softValidation = makeValidation({
        passed: false,
        hasSoftBlock: true,
        hasWarnings: true,
        issues: [v4SoftBlockIssue, v5WarningIssue, v6WarningIssue],
      });
      const errorState = appStateReducer(startParsing(), {
        type: 'VALIDATION_FAIL',
        datasets: [
          makeDataset({
            displayMode: 'full_system',
            atomCount: 447,
            validation: softValidation,
          }),
        ],
        validation: softValidation,
      });
      const readyState: AppMachineState = {
        ...appStateReducer(errorState, { type: 'OVERRIDE_PARTIAL_FRAMES' }),
        sortMode: 'continuation_step',
        frameIndex: 42,
      };

      expect(readyState.appState).toBe('ready');
      expect(readyState.overriddenPartial).toBe(true);
      expect(readyState.warningFlags.v5FieldMismatch).toBe(true);
      expect(readyState.warningFlags.v6ProtonChain).toBe(true);
      expect(readyState.displayMode).toBe('full_system');
      expect(readyState.sortMode).toBe('continuation_step');
      expect(readyState.frameIndex).toBe(42);

      const resetState = appStateReducer(readyState, { type: 'RESET' });
      assertCleanIdleState(resetState);
    });

    it('is idempotent when called from idle', () => {
      const resetState = appStateReducer(createInitialAppState(), {
        type: 'RESET',
      });
      assertCleanIdleState(resetState);
    });
  });
});
