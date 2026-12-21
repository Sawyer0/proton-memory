import { describe, expect, it } from 'vitest';
import { validateDatasets } from './validationEngine';
import {
  buildWaterWireAtoms,
  makeValidationDataset,
} from './validationTestFixtures';

describe('validationEngine gate V6 proton-chain localization', () => {
  it.each([5, 8, 12])(
    'accurately localizes excess proton on benchmark oxygen O%i',
    (expectedHost) => {
      const atoms = buildWaterWireAtoms({ hostOxygenIndex: expectedHost });
      const result = validateDatasets([
        makeValidationDataset(atoms, { fileName: 'F0_ZeroField_water_traj.xyz' }),
      ]);

      expect(result.displayMode).toBe('water_only');
      expect(result.validation.passed).toBe(true);
      expect(result.validation.hasWarnings).toBe(false);

      const proton = result.datasets[0].frames[0].proton;
      expect(proton).toBeDefined();
      expect(proton?.hostOxygenIndex).toBe(expectedHost);
      expect(proton?.ambiguous).toBe(false);
      // 16 O * 2 base H (+z=16, -z=16) + 1 excess H pointing +z => +z: 17, -z: 16
      expect(proton?.ohPlusZCount).toBe(17);
      expect(proton?.ohMinusZCount).toBe(16);
      expect(proton?.maxOoGapAngstrom).toBeCloseTo(2.7, 2);

      // Verify waterIndex assigned 1..16 on oxygens.
      const oxygens = result.datasets[0].frames[0].atoms.filter(
        (a) => a.role === 'water_o',
      );
      expect(oxygens.map((o) => o.waterIndex)).toEqual(
        Array.from({ length: 16 }, (_, i) => i + 1),
      );
    },
  );

  it('emits V6 WARNING when consecutive O-O gap exceeds 3.5 A', () => {
    const atoms = buildWaterWireAtoms({
      hostOxygenIndex: 8,
      gapAfterIndex: 6,
      gapAngstrom: 4.1,
    });
    const result = validateDatasets([makeValidationDataset(atoms)]);

    expect(result.validation.passed).toBe(true);
    expect(result.validation.hasWarnings).toBe(true);
    expect(
      result.validation.issues.some(
        (i) => i.gateId === 'V6' && i.severity === 'WARNING' && i.actual.includes('4.10'),
      ),
    ).toBe(true);
    expect(result.datasets[0].frames[0].proton?.maxOoGapAngstrom).toBeCloseTo(4.1, 2);
  });

  it('flags ambiguous=true and emits V6 WARNING on Zundel-like equidistant proton tie', () => {
    const atoms = buildWaterWireAtoms({ zundelBetween: [7, 8] });
    const result = validateDatasets([makeValidationDataset(atoms)]);

    expect(result.validation.passed).toBe(true);
    expect(result.validation.hasWarnings).toBe(true);
    expect(result.datasets[0].frames[0].proton?.ambiguous).toBe(true);
    expect(
      result.validation.issues.some(
        (i) => i.gateId === 'V6' && i.severity === 'WARNING',
      ),
    ).toBe(true);
  });

  it('escalates missing water chain to V6 HARD_REJECT', () => {
    // 49 atoms with no water oxygens (all hydrogens).
    const broken = buildWaterWireAtoms().map((atom) => ({
      ...atom,
      element: 'H',
      atomicNumber: 1,
    }));
    const result = validateDatasets([makeValidationDataset(broken)]);

    expect(result.validation.hasHardReject).toBe(true);
    expect(
      result.validation.issues.some(
        (i) => i.gateId === 'V6' && i.severity === 'HARD_REJECT',
      ),
    ).toBe(true);
  });

  it('does not mutate input datasets, frames, or atoms', () => {
    const atoms = buildWaterWireAtoms({ hostOxygenIndex: 8 });
    const input = makeValidationDataset(atoms);
    validateDatasets([input]);

    expect(input.frames[0].proton).toBeUndefined();
    expect(input.frames[0].atoms[0].role).toBe('unknown');
    expect(input.frames[0].atoms[0].waterIndex).toBeUndefined();
  });
});
