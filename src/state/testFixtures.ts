import { expect } from 'vitest';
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

export function makeValidation(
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

export function makeDataset(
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

export const v4SoftBlockIssue: ValidationIssue = {
  gateId: 'V4',
  severity: 'SOFT_BLOCK_WITH_OVERRIDE',
  fileName: 'W16_CNT66_F0_restart.log',
  expected: 'Normal termination of Gaussian 16',
  actual: 'Incomplete run stopped at Step 158',
  message: 'Optimization did not finish normally due to wall-time limit.',
};

export const v1HardRejectIssue: ValidationIssue = {
  gateId: 'V1',
  severity: 'HARD_REJECT',
  fileName: 'bad.chk',
  expected: '.xyz or .log text file',
  actual: 'Unsupported binary .chk file',
  message: 'Binary checkpoint files cannot be loaded in the browser.',
};

export const v5WarningIssue: ValidationIssue = {
  gateId: 'V5',
  severity: 'WARNING',
  fileName: 'Fzp_test.log',
  expected: 'Field=Z+20 matching filename',
  actual: 'Field=Z-20',
  message: 'Internal Field= header contradicts filename sign label.',
};

export const v6WarningIssue: ValidationIssue = {
  gateId: 'V6',
  severity: 'WARNING',
  fileName: 'F0_ZeroField_water_traj.xyz',
  expected: 'All consecutive O-O gaps <= 3.5 A',
  actual: 'Max O-O gap 3.82 A',
  message: 'Detected potential break in the 16-water proton wire.',
};

export function startParsing(
  files = [{ name: 'F0_ZeroField_water_traj.xyz', size: 512_000 }],
): AppMachineState {
  return appStateReducer(createInitialAppState(), {
    type: 'UPLOAD_FILES',
    files,
  });
}

export function assertCleanIdleState(state: AppMachineState): void {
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
