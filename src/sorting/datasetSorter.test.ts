import { describe, expect, it } from 'vitest';
import type { SimulationDataset, ValidationResult } from '../domain/types';
import {
  detectDefaultSortMode,
  sortAndStitchDatasets,
} from './datasetSorter';

const PASS_VALIDATION: ValidationResult = {
  passed: true,
  hasHardReject: false,
  hasSoftBlock: false,
  hasWarnings: false,
  overriddenPartial: false,
  issues: [],
};

function makeDs(
  fileName: string,
  frameCount: number,
  overrides: Partial<SimulationDataset> = {},
): SimulationDataset {
  return {
    id: fileName,
    fileName,
    fileSizeBytes: 1024,
    format: 'gaussian_log',
    displayMode: 'full_system',
    atomCount: 447,
    frames: Array.from({ length: frameCount }, (_, idx) => ({
      frameIndex: idx,
      sourceFileName: fileName,
      localStepIndex: idx,
      atoms: [],
      ...(overrides.axialFieldZ !== undefined
        ? { electricFieldZ: overrides.axialFieldZ }
        : {}),
    })),
    validation: PASS_VALIDATION,
    ...overrides,
  };
}

describe('datasetSorter', () => {
  it('auto-detects field_sweep and orders negative -> zero -> positive using Field= headers', () => {
    const fzp = makeDs('run_a.log', 2, { axialFieldZ: 0.002 });
    const f0 = makeDs('run_b.log', 2, { axialFieldZ: 0 });
    const fzm = makeDs('run_c.log', 2, { axialFieldZ: -0.002 });

    expect(detectDefaultSortMode([fzp, f0, fzm])).toBe('field_sweep');
    const result = sortAndStitchDatasets([fzp, f0, fzm]);

    expect(result.sortMode).toBe('field_sweep');
    expect(result.datasets.map((d) => d.fileName)).toEqual([
      'run_c.log',
      'run_b.log',
      'run_a.log',
    ]);
    expect(result.frames.map((f) => f.frameIndex)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(result.frames.map((f) => `${f.sourceFileName}:${f.localStepIndex}`)).toEqual([
      'run_c.log:0',
      'run_c.log:1',
      'run_b.log:0',
      'run_b.log:1',
      'run_a.log:0',
      'run_a.log:1',
    ]);
  });

  it('falls back to filename field labels (Fzm -> F0 -> Fzp / Z-20 -> F0 -> Z+20)', () => {
    const fzp = makeDs('W16_CNT66_Fzp.xyz', 1, { format: 'xyz' });
    const fzm = makeDs('W16_CNT66_Fzm.xyz', 1, { format: 'xyz' });
    const f0 = makeDs('W16_CNT66_F0.xyz', 1, { format: 'xyz' });

    const result = sortAndStitchDatasets([fzp, f0, fzm]);
    expect(result.sortMode).toBe('field_sweep');
    expect(result.datasets.map((d) => d.fileName)).toEqual([
      'W16_CNT66_Fzm.xyz',
      'W16_CNT66_F0.xyz',
      'W16_CNT66_Fzp.xyz',
    ]);

    const zPos = makeDs('wire_Z+20.xyz', 1, { format: 'xyz' });
    const zNeg = makeDs('wire_Z-20.xyz', 1, { format: 'xyz' });
    const zZero = makeDs('wire_F0.xyz', 1, { format: 'xyz' });
    expect(
      sortAndStitchDatasets([zPos, zZero, zNeg]).datasets.map((d) => d.fileName),
    ).toEqual(['wire_Z-20.xyz', 'wire_F0.xyz', 'wire_Z+20.xyz']);
  });

  it('prioritizes internal Field= header over contradictory filename label', () => {
    const mislabeledPos = makeDs('W16_CNT66_Fzp.log', 1, { axialFieldZ: -0.002 });
    const zero = makeDs('W16_CNT66_F0.log', 1, { axialFieldZ: 0 });
    const result = sortAndStitchDatasets([zero, mislabeledPos], 'field_sweep');

    expect(result.datasets.map((d) => d.fileName)).toEqual([
      'W16_CNT66_Fzp.log',
      'W16_CNT66_F0.log',
    ]);
  });

  it('auto-detects continuation_step and stitches restart chains sequentially', () => {
    const restart2 = makeDs('W16_CNT66_F0_restart2.log', 2, { axialFieldZ: 0 });
    const base = makeDs('W16_CNT66_F0.log', 3, { axialFieldZ: 0 });
    const restart1 = makeDs('W16_CNT66_F0_restart.log', 2, { axialFieldZ: 0 });

    const input = [restart2, base, restart1];
    expect(detectDefaultSortMode(input)).toBe('continuation_step');

    const result = sortAndStitchDatasets(input);
    expect(result.sortMode).toBe('continuation_step');
    expect(result.datasets.map((d) => d.fileName)).toEqual([
      'W16_CNT66_F0.log',
      'W16_CNT66_F0_restart.log',
      'W16_CNT66_F0_restart2.log',
    ]);
    expect(result.frames).toHaveLength(7);
    expect(result.frames.map((f) => f.frameIndex)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(result.frames[3]).toMatchObject({
      frameIndex: 3,
      sourceFileName: 'W16_CNT66_F0_restart.log',
      localStepIndex: 0,
    });
    expect(result.frames[6]).toMatchObject({
      frameIndex: 6,
      sourceFileName: 'W16_CNT66_F0_restart2.log',
      localStepIndex: 1,
    });
  });

  it('orders Step1 -> Step2 -> Step10 numerically', () => {
    const s10 = makeDs('Step10.log', 1, { axialFieldZ: 0 });
    const s2 = makeDs('Step2.log', 1, { axialFieldZ: 0 });
    const s1 = makeDs('Step1.log', 1, { axialFieldZ: 0 });

    const result = sortAndStitchDatasets([s10, s2, s1]);
    expect(result.sortMode).toBe('continuation_step');
    expect(result.datasets.map((d) => d.fileName)).toEqual([
      'Step1.log',
      'Step2.log',
      'Step10.log',
    ]);
  });

  it('falls back to natural_filename sort (file_2 before file_10)', () => {
    const f10 = makeDs('traj_10.xyz', 1, { format: 'xyz' });
    const f2 = makeDs('traj_2.xyz', 1, { format: 'xyz' });
    const f1 = makeDs('traj_1.xyz', 1, { format: 'xyz' });

    const result = sortAndStitchDatasets([f10, f2, f1]);
    expect(result.sortMode).toBe('natural_filename');
    expect(result.datasets.map((d) => d.fileName)).toEqual([
      'traj_1.xyz',
      'traj_2.xyz',
      'traj_10.xyz',
    ]);
  });

  it('preserves user-supplied order in manual mode and never mutates inputs', () => {
    const fzm = makeDs('W16_Fzm.log', 1, { axialFieldZ: -0.002 });
    const f0 = makeDs('W16_F0.log', 1, { axialFieldZ: 0 });
    const fzp = makeDs('W16_Fzp.log', 1, { axialFieldZ: 0.002 });

    const manualInput = [fzp, fzm, f0];
    const snapshot = [...manualInput];
    const result = sortAndStitchDatasets(manualInput, 'manual');

    expect(result.sortMode).toBe('manual');
    expect(result.datasets.map((d) => d.fileName)).toEqual([
      'W16_Fzp.log',
      'W16_Fzm.log',
      'W16_F0.log',
    ]);
    expect(result.frames.map((f) => f.frameIndex)).toEqual([0, 1, 2]);
    // Immutability check: input array and original frame indices remain untouched.
    expect(manualInput).toEqual(snapshot);
    expect(fzm.frames[0].frameIndex).toBe(0);
    expect(f0.frames[0].frameIndex).toBe(0);
  });
});
