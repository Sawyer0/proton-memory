import { describe, expect, it } from 'vitest';
import { validateDatasets } from './validationEngine';
import {
  buildFullSystemAtoms,
  buildWaterWireAtoms,
  makeGaussianStatus,
  makeValidationDataset,
} from './validationTestFixtures';

describe('validationEngine gates V1-V5', () => {
  describe('V1 File Integrity', () => {
    it('rejects .chk binary checkpoint files under V1 HARD_REJECT', () => {
      const ds = makeValidationDataset(buildWaterWireAtoms(), { fileName: 'run.chk' });
      const result = validateDatasets([ds], [{ name: 'run.chk', size: 1_000_000 }]);

      expect(result.validation.passed).toBe(false);
      expect(result.validation.hasHardReject).toBe(true);
      expect(result.validation.issues.some((i) => i.gateId === 'V1')).toBe(true);
    });

    it('rejects empty files and NaN coordinates under V1 HARD_REJECT', () => {
      const empty = makeValidationDataset(buildWaterWireAtoms(), { fileSizeBytes: 0 });
      const emptyRes = validateDatasets([empty], [{ name: 'sample.xyz', size: 0 }]);
      expect(emptyRes.validation.issues.some((i) => i.gateId === 'V1')).toBe(true);

      const badAtoms = buildWaterWireAtoms();
      badAtoms[0] = { ...badAtoms[0], x: Number.NaN };
      const nanRes = validateDatasets([makeValidationDataset(badAtoms)]);
      expect(nanRes.validation.hasHardReject).toBe(true);
      expect(nanRes.validation.issues.some((i) => i.gateId === 'V1')).toBe(true);
    });
  });

  describe('V2 CNT vs Water-Wire Separation', () => {
    it('passes clean 447-atom Full System and assigns all four atom roles', () => {
      const atoms = buildFullSystemAtoms({ hostOxygenIndex: 5 });
      const result = validateDatasets([
        makeValidationDataset(atoms, { fileName: 'W16_CNT66_F0.xyz' }),
      ]);

      expect(result.displayMode).toBe('full_system');
      expect(result.validation.passed).toBe(true);
      const roles = result.datasets[0].frames[0].atoms;
      expect(roles.filter((a) => a.role === 'cnt_carbon')).toHaveLength(374);
      expect(roles.filter((a) => a.role === 'cnt_cap_h')).toHaveLength(24);
      expect(roles.filter((a) => a.role === 'water_o')).toHaveLength(16);
      expect(roles.filter((a) => a.role === 'water_h')).toHaveLength(33);
    });

    it('rejects overlapping atoms (< 0.5 A) under V2 HARD_REJECT', () => {
      const atoms = buildFullSystemAtoms();
      // Place atom 1 right on top of atom 0 (distance 0.1 A < 0.5 A).
      atoms[1] = { ...atoms[0], index: 1, x: atoms[0].x + 0.1 };
      const result = validateDatasets([makeValidationDataset(atoms)]);

      expect(result.validation.hasHardReject).toBe(true);
      expect(
        result.validation.issues.some(
          (i) => i.gateId === 'V2' && i.severity === 'HARD_REJECT',
        ),
      ).toBe(true);
    });
  });

  describe('V3 Atom-Count & Mixed-Batch Consistency', () => {
    it('rejects unexpected atom counts (e.g. 50 atoms)', () => {
      const atoms = [...buildWaterWireAtoms(), { ...buildWaterWireAtoms()[0], index: 49, z: 99 }];
      const result = validateDatasets([makeValidationDataset(atoms)]);

      expect(result.validation.hasHardReject).toBe(true);
      expect(result.validation.issues.some((i) => i.gateId === 'V3')).toBe(true);
    });

    it('rejects mixed batch containing one 447-atom and one 49-atom file', () => {
      const fullDs = makeValidationDataset(buildFullSystemAtoms(), {
        id: 'full',
        fileName: 'full_447.xyz',
      });
      const waterDs = makeValidationDataset(buildWaterWireAtoms(), {
        id: 'water',
        fileName: 'water_49.xyz',
      });
      const result = validateDatasets([fullDs, waterDs]);

      expect(result.displayMode).toBeNull();
      expect(result.validation.passed).toBe(false);
      expect(result.validation.hasHardReject).toBe(true);
      expect(
        result.validation.issues.some(
          (i) =>
            i.gateId === 'V3' &&
            i.severity === 'HARD_REJECT' &&
            i.fileName === 'Multi-file batch',
        ),
      ).toBe(true);
    });
  });

  describe('V4 Gaussian Termination & Convergence', () => {
    it('passes normally terminated, fully converged Gaussian 16 log', () => {
      const ds = makeValidationDataset(buildFullSystemAtoms(), {
        fileName: 'W16_CNT66_F0.log',
        format: 'gaussian_log',
        gaussianStatus: makeGaussianStatus(),
      });
      const result = validateDatasets([ds]);

      expect(result.validation.passed).toBe(true);
      expect(result.validation.issues.filter((i) => i.gateId === 'V4')).toHaveLength(0);
    });

    it('triggers HARD_REJECT for error-terminated Gaussian run', () => {
      const ds = makeValidationDataset(buildFullSystemAtoms(), {
        fileName: 'crashed.log',
        format: 'gaussian_log',
        gaussianStatus: makeGaussianStatus({
          normalTermination: false,
          errorTermination: true,
          optimizationCompleted: false,
        }),
      });
      const result = validateDatasets([ds]);

      expect(result.validation.hasHardReject).toBe(true);
      expect(
        result.validation.issues.some(
          (i) => i.gateId === 'V4' && i.severity === 'HARD_REJECT',
        ),
      ).toBe(true);
    });

    it('triggers SOFT_BLOCK_WITH_OVERRIDE for Step 158 wall-time incomplete run', () => {
      const ds = makeValidationDataset(buildFullSystemAtoms(), {
        fileName: 'W16_CNT66_F0_restart.log',
        format: 'gaussian_log',
        gaussianStatus: makeGaussianStatus({
          normalTermination: false,
          optimizationCompleted: false,
          isPartialOrUnconverged: true,
          lastStepNumber: 158,
          convergenceCriteriaMet: { allYes: false },
        }),
      });
      const result = validateDatasets([ds]);

      expect(result.validation.passed).toBe(false);
      expect(result.validation.hasHardReject).toBe(false);
      expect(result.validation.hasSoftBlock).toBe(true);
      const v4 = result.validation.issues.find((i) => i.gateId === 'V4');
      expect(v4?.severity).toBe('SOFT_BLOCK_WITH_OVERRIDE');
      expect(v4?.actual).toContain('158');
    });
  });

  describe('V5 Electric-Field Sign Consistency', () => {
    it('emits WARNING when filename contradicts internal Field= header without flipping sign', () => {
      const atoms = buildFullSystemAtoms();
      const base = makeValidationDataset(atoms, {
        fileName: 'W16_CNT66_Fzp.log',
        format: 'gaussian_log',
        axialFieldZ: -0.002,
        gaussianStatus: makeGaussianStatus(),
      });
      const ds = {
        ...base,
        frames: [{ ...base.frames[0], rawFieldHeader: 'Field=Z-20', electricFieldZ: -0.002 }],
      };

      const result = validateDatasets([ds]);
      expect(result.validation.passed).toBe(true);
      expect(result.validation.hasWarnings).toBe(true);
      expect(
        result.validation.issues.some(
          (i) => i.gateId === 'V5' && i.severity === 'WARNING',
        ),
      ).toBe(true);
      // Never silently flip sign.
      expect(result.datasets[0].axialFieldZ).toBe(-0.002);
      expect(result.datasets[0].frames[0].electricFieldZ).toBe(-0.002);
    });
  });
});
