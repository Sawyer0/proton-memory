import { describe, expect, it } from 'vitest';
import {
  appStateReducer,
  createInitialAppState,
  type AppMachineState,
} from './appStateMachine';
import {
  assertCleanIdleState,
  makeDataset,
  makeValidation,
  startParsing,
  v4SoftBlockIssue,
  v5WarningIssue,
  v6WarningIssue,
} from './testFixtures';

describe('appStateMachine OVERRIDE_PARTIAL_FRAMES & RESET', () => {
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
      assertCleanIdleState(appStateReducer(parsing, { type: 'RESET' }));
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

      assertCleanIdleState(appStateReducer(errorState, { type: 'RESET' }));
    });

    it('switches ready -> idle and clears override, warnings, mode, sort, and frameIndex', () => {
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
      expect(readyState.frameIndex).toBe(42);

      assertCleanIdleState(appStateReducer(readyState, { type: 'RESET' }));
    });

    it('is idempotent when called from idle', () => {
      assertCleanIdleState(
        appStateReducer(createInitialAppState(), { type: 'RESET' }),
      );
    });
  });
});
