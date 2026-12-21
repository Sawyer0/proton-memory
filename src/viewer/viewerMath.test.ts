import { describe, expect, it } from 'vitest';
import { validateDatasets } from '../validation/validationEngine';
import {
  buildFullSystemAtoms,
  buildWaterWireAtoms,
  makeValidationDataset,
} from '../validation/validationTestFixtures';
import {
  computeCameraPose,
  computeCntBondPairs,
  computeFrameBounds,
  computeOhBondSegments,
  isMilestoneOxygen,
  oxygenRampColorHex,
} from './viewerMath';

describe('viewerMath helpers', () => {
  it('computes O1 blue -> O8 green -> O16 amber/red gradient ramp', () => {
    const o1 = oxygenRampColorHex(1);
    const o8 = oxygenRampColorHex(8);
    const o16 = oxygenRampColorHex(16);

    // O1 blue dominates; O8 green dominates; O16 red dominates.
    expect(o1 & 0xff).toBeGreaterThan((o1 >> 16) & 0xff);
    expect((o8 >> 8) & 0xff).toBeGreaterThan(o8 & 0xff);
    expect((o16 >> 16) & 0xff).toBeGreaterThan(o16 & 0xff);
    expect(o1).not.toBe(o8);
    expect(o8).not.toBe(o16);
  });

  it('flags milestone oxygens O5, O8, and O12 only', () => {
    expect(isMilestoneOxygen(5)).toBe(true);
    expect(isMilestoneOxygen(8)).toBe(true);
    expect(isMilestoneOxygen(12)).toBe(true);
    expect(isMilestoneOxygen(1)).toBe(false);
    expect(isMilestoneOxygen(16)).toBe(false);
    expect(isMilestoneOxygen(undefined)).toBe(false);
  });

  it('computes distinct camera poses for axial, side, and Focus Proton presets', () => {
    const validated = validateDatasets([
      makeValidationDataset(buildWaterWireAtoms({ hostOxygenIndex: 12 })),
    ]);
    const frame = validated.datasets[0].frames[0];
    const bounds = computeFrameBounds(frame);
    const axial = computeCameraPose(frame, 'axial');
    const side = computeCameraPose(frame, 'side');
    const proton = computeCameraPose(frame, 'proton');
    const hostAtom = frame.atoms.find((a) => a.index === frame.proton?.hostAtomIndex)!;

    expect(axial.position.z).toBeGreaterThan(bounds.center.z + 10);
    expect(side.position.x).toBeGreaterThan(bounds.center.x + 10);
    expect(proton.target).toEqual({
      x: hostAtom.x,
      y: hostAtom.y,
      z: hostAtom.z,
    });
  });

  it('builds O-H bond segments with exact +z/-z orientation and excess-proton flags', () => {
    const validated = validateDatasets([
      makeValidationDataset(buildWaterWireAtoms({ hostOxygenIndex: 5 })),
    ]);
    const frame = validated.datasets[0].frames[0];
    const segments = computeOhBondSegments(frame);

    expect(segments).toHaveLength(33);
    expect(segments.filter((s) => s.isPlusZ)).toHaveLength(17);
    expect(segments.filter((s) => !s.isPlusZ)).toHaveLength(16);
    expect(segments.filter((s) => s.isExcessProton)).toHaveLength(1);
  });

  it('skips CNT cap hydrogens when computing O-H bonds in Full System mode', () => {
    const validated = validateDatasets([
      makeValidationDataset(buildFullSystemAtoms({ hostOxygenIndex: 8 })),
    ]);
    const frame = validated.datasets[0].frames[0];
    const segments = computeOhBondSegments(frame);
    expect(segments).toHaveLength(33);

    const cntAtoms = frame.atoms.filter(
      (a) => a.role === 'cnt_carbon' || a.role === 'cnt_cap_h',
    );
    expect(cntAtoms).toHaveLength(398);
    expect(computeCntBondPairs(cntAtoms).length).toBeGreaterThan(0);
  });
});
