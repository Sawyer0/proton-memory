import { describe, expect, it } from 'vitest';
import type { SimulationFrame } from '../domain/types';
import {
  computeActiveProtonDistances,
  computeDeltaEKcal,
  computeWaterRmsd,
  isElectronicEnergySeries,
} from './protonGeometryMetrics';

function makeFrame(idx: number, o5x: number, hx: number, energy?: number): SimulationFrame {
  return {
    frameIndex: idx,
    sourceFileName: 'test.xyz',
    localStepIndex: idx,
    energyHartree: energy,
    atoms: [
      { index: 0, element: 'O', atomicNumber: 8, x: o5x, y: 0, z: 0, role: 'water_o', waterIndex: 5 },
      { index: 1, element: 'O', atomicNumber: 8, x: 2.5, y: 0, z: 0, role: 'water_o', waterIndex: 6 },
      { index: 2, element: 'H', atomicNumber: 1, x: hx, y: 0, z: 0, role: 'water_h', waterIndex: 5 },
    ],
    proton: {
      hostOxygenIndex: 5,
      hostAtomIndex: 0,
      excessProtonAtomIndex: 2,
      ohPlusZCount: 1,
      ohMinusZCount: 0,
      maxOoGapAngstrom: 2.5,
      ambiguous: false,
    },
  };
}

describe('protonGeometryMetrics', () => {
  it('computes the two shortest O-H distances for a Zundel midpoint', () => {
    const res = computeActiveProtonDistances(makeFrame(0, 0, 1.23));
    expect(res).toEqual({
      primaryOxygenIndex: 5,
      primaryDist: 1.23,
      secondaryOxygenIndex: 6,
      secondaryDist: 1.27,
    });
  });

  it('computes water-oxygen RMSD and max drift relative to frame 0', () => {
    const f0 = makeFrame(0, 0, 1.0);
    const f1 = makeFrame(1, 0.4, 1.4);
    const stats = computeWaterRmsd(f0, f1);
    expect(stats.maxDrift).toBeCloseTo(0.4, 5);
    expect(stats.rmsd).toBeCloseTo(Math.sqrt((0.16 + 0) / 2), 5);
  });

  it('distinguishes Hartree electronic energies from relative kcal/mol series', () => {
    const hartreeFrames = [makeFrame(0, 0, 1.0, -897.7727), makeFrame(1, 0, 1.23, -897.77265)];
    expect(isElectronicEnergySeries(hartreeFrames)).toBe(true);
    expect(computeDeltaEKcal(hartreeFrames, 1)).toBeCloseTo(0.0314, 2);

    const relativeFrames = [makeFrame(0, 0, 1.0, 0), makeFrame(1, 0, 1.0, 14.63)];
    expect(isElectronicEnergySeries(relativeFrames)).toBe(false);
    expect(computeDeltaEKcal(relativeFrames, 1)).toBeUndefined();
  });
});
