import { describe, expect, it } from 'vitest';
import { appStateReducer, createInitialAppState } from './appStateMachine';
import {
  assertCleanIdleState,
  makeDataset,
  makeValidation,
  startParsing,
  v1HardRejectIssue,
  v4SoftBlockIssue,
  v5WarningIssue,
  v6WarningIssue,
} from './testFixtures';

describe('appStateMachine core transitions', () => {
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

    it('drops datasets on VALIDATION_FAIL with hard reject', () => {
      const parsing = startParsing();
      const errorState = appStateReducer(parsing, {
        type: 'VALIDATION_FAIL',
        datasets: [makeDataset()],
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
      const errorState = appStateReducer(parsing, {
        type: 'VALIDATION_FAIL',
        datasets: [makeDataset()],
        validation: makeValidation({
          passed: false,
          hasHardReject: true,
          hasSoftBlock: true,
          issues: [v1HardRejectIssue, v4SoftBlockIssue],
        }),
      });

      expect(errorState.canOverridePartial).toBe(false);
      expect(errorState.datasets).toEqual([]);
      expect(
        appStateReducer(errorState, { type: 'OVERRIDE_PARTIAL_FRAMES' }),
      ).toBe(errorState);
    });
  });
});
