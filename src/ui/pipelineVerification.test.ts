import { describe, expect, it } from 'vitest';
import {
  buildConvergenceTable,
  buildOrientationBlock,
  buildScfAndDipole,
} from '../adapters/gaussianLogTestFixtures';
import { parseGaussianLogFile } from '../adapters/gaussianLogParser';
import { parseXyzFile } from '../adapters/xyzParser';
import { sortAndStitchDatasets } from '../sorting/datasetSorter';
import {
  appStateReducer,
  createInitialAppState,
} from '../state/appStateMachine';
import { validateDatasets } from '../validation/validationEngine';
import {
  buildFullSystemAtoms,
  buildWaterWireAtoms,
} from '../validation/validationTestFixtures';
import { preflightCheckFiles } from './useDatasetPipeline';

function atomsToXyz(atoms: ReturnType<typeof buildWaterWireAtoms>, comment: string): string {
  const lines = [String(atoms.length), comment];
  for (const a of atoms) {
    lines.push(`${a.element} ${a.x.toFixed(6)} ${a.y.toFixed(6)} ${a.z.toFixed(6)}`);
  }
  return lines.join('\n') + '\n';
}

describe('Prompt 7 end-to-end verification checklist', () => {
  it('1. loads multi-frame 49-atom .xyz into Water-Only mode with proton localization', async () => {
    const f1 = atomsToXyz(buildWaterWireAtoms({ hostOxygenIndex: 5 }), 'Step 0 Field=0');
    const f2 = atomsToXyz(buildWaterWireAtoms({ hostOxygenIndex: 8 }), 'Step 1 Field=0');
    const file = new File([f1 + f2], 'F0_ZeroField_water_traj.xyz');

    const parsed = await parseXyzFile(file, () => {}, new AbortController().signal);
    const validated = validateDatasets([parsed], [{ name: file.name, size: file.size }]);
    expect(validated.displayMode).toBe('water_only');
    expect(validated.validation.passed).toBe(true);
    expect(validated.datasets[0].frames[0].proton?.hostOxygenIndex).toBe(5);
    expect(validated.datasets[0].frames[1].proton?.hostOxygenIndex).toBe(8);
  });

  it('3. Step 158 incomplete Gaussian run triggers V4 soft block -> override -> ready', async () => {
    const atoms = buildFullSystemAtoms({ hostOxygenIndex: 12 }).map((a) => ({
      atomicNumber: a.atomicNumber,
      x: a.x,
      y: a.y,
      z: a.z,
    }));
    const log = [
      ' #p B3LYP/6-31G(d) Opt Field=0',
      buildOrientationBlock('Standard', atoms),
      buildScfAndDipole(-15460.1, 0, 0, 0.5, 0.5),
      buildConvergenceTable(false, 158),
    ].join('\n');
    const file = new File([log], 'W16_CNT66_F0_restart.log');

    const parsed = await parseGaussianLogFile(file, () => {}, new AbortController().signal);
    const validated = validateDatasets([parsed], [{ name: file.name, size: file.size }]);

    const parsing = appStateReducer(createInitialAppState(), {
      type: 'UPLOAD_FILES',
      files: [{ name: file.name, size: file.size }],
    });
    const errored = appStateReducer(parsing, {
      type: 'VALIDATION_FAIL',
      datasets: validated.datasets,
      validation: validated.validation,
      displayMode: validated.displayMode ?? undefined,
    });
    expect(errored.appState).toBe('error');
    expect(errored.canOverridePartial).toBe(true);

    const ready = appStateReducer(errored, { type: 'OVERRIDE_PARTIAL_FRAMES' });
    expect(ready.appState).toBe('ready');
    expect(ready.overriddenPartial).toBe(true);
    expect(ready.warningFlags.partialUnconverged).toBe(true);
  });

  it('4. pre-flight rejects .chk immediately before worker parsing', () => {
    const chk = new File([new Uint8Array([0, 1, 2])], 'W16_CNT66.chk');
    const issues = preflightCheckFiles([chk]);
    expect(issues).toHaveLength(1);
    expect(issues[0].gateId).toBe('V1');
    expect(issues[0].severity).toBe('HARD_REJECT');
  });

  it('5. mixed 447 + 49 batch halts under V3 HARD_REJECT', async () => {
    const fullFile = new File([atomsToXyz(buildFullSystemAtoms(), 'full')], 'full.xyz');
    const waterFile = new File([atomsToXyz(buildWaterWireAtoms(), 'water')], 'water.xyz');
    const d1 = await parseXyzFile(fullFile, () => {}, new AbortController().signal);
    const d2 = await parseXyzFile(waterFile, () => {}, new AbortController().signal);

    const validated = validateDatasets([d1, d2]);
    expect(validated.validation.hasHardReject).toBe(true);
    expect(validated.validation.issues.some((i) => i.gateId === 'V3')).toBe(true);
  });

  it('6 & 7. auto-sorts field sweep and warns on V5 header vs filename mismatch without flipping sign', async () => {
    const atoms = atomsToXyz(buildWaterWireAtoms(), 'Field=Z-20');
    const mislabeled = await parseXyzFile(
      new File([atoms], 'W16_Fzp.xyz'),
      () => {},
      new AbortController().signal,
    );
    const zero = await parseXyzFile(
      new File([atomsToXyz(buildWaterWireAtoms(), 'Field=0')], 'W16_F0.xyz'),
      () => {},
      new AbortController().signal,
    );
    const validated = validateDatasets([zero, mislabeled]);
    expect(validated.validation.passed).toBe(true);
    expect(validated.validation.issues.some((i) => i.gateId === 'V5')).toBe(true);

    const sorted = sortAndStitchDatasets(validated.datasets);
    expect(sorted.sortMode).toBe('field_sweep');
    expect(sorted.datasets[0].axialFieldZ).toBeCloseTo(-0.002, 8);
  });

  it('8. RESET clears issues, overrides, warnings, displayMode, sortMode, and frameIndex', () => {
    const state = {
      ...createInitialAppState(),
      appState: 'ready' as const,
      displayMode: 'water_only' as const,
      sortMode: 'field_sweep' as const,
      frameIndex: 12,
      overriddenPartial: true,
      warningFlags: { v5FieldMismatch: true, v6ProtonChain: true, partialUnconverged: true },
    };
    const cleared = appStateReducer(state, { type: 'RESET' });
    expect(cleared.appState).toBe('idle');
    expect(cleared.displayMode).toBeNull();
    expect(cleared.sortMode).toBeNull();
    expect(cleared.frameIndex).toBe(0);
    expect(cleared.overriddenPartial).toBe(false);
    expect(cleared.warningFlags).toEqual({
      v5FieldMismatch: false,
      v6ProtonChain: false,
      partialUnconverged: false,
    });
  });
});
