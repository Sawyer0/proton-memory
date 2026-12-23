import { describe, expect, it } from 'vitest';
import type { SimulationFrame } from '../domain/types';
import {
  canInterpolate,
  easeSmootherstep,
  interpolateFrames,
} from './frameInterpolator';

function makeFrame(zOffset: number, energy: number, fieldZ: number, dipoleZ: number): SimulationFrame {
  return {
    frameIndex: 0,
    sourceFileName: 'test.log',
    localStepIndex: 0,
    atoms: [
      { index: 0, element: 'O', atomicNumber: 8, x: 0, y: 0, z: zOffset, role: 'water_o', waterIndex: 1 },
      { index: 1, element: 'H', atomicNumber: 1, x: 0.96, y: 0, z: zOffset, role: 'water_h', waterIndex: 1 },
    ],
    energyHartree: energy,
    dipoleDebye: { x: 0, y: 0, z: dipoleZ, total: Math.abs(dipoleZ) },
    electricFieldZ: fieldZ,
  };
}

describe('frameInterpolator', () => {
  it('computes clamped quintic smootherstep values', () => {
    expect(easeSmootherstep(-0.5)).toBe(0);
    expect(easeSmootherstep(0)).toBe(0);
    expect(easeSmootherstep(0.5)).toBeCloseTo(0.5, 6);
    expect(easeSmootherstep(1)).toBe(1);
    expect(easeSmootherstep(2)).toBe(1);
  });

  it('allows interpolation for small motion and rejects topology changes or >3A jumps', () => {
    const a = makeFrame(0, -100, 0.002, 80);
    const smallMove = makeFrame(0.5, -101, 0.002, 82);
    const bigJump = makeFrame(3.5, -102, 0.002, 85);
    const diffCount: SimulationFrame = { ...a, atoms: a.atoms.slice(0, 1) };

    expect(canInterpolate(a, smallMove)).toBe(true);
    expect(canInterpolate(a, bigJump)).toBe(false);
    expect(canInterpolate(a, diffCount)).toBe(false);
  });

  it('interpolates positions, energy, dipole, and field without mutating inputs', () => {
    const a = makeFrame(0, -100, -0.002, -80);
    const b = makeFrame(2, -110, 0.002, 80);

    const mid = interpolateFrames(a, b, 0.5);
    expect(mid.atoms[0].z).toBeCloseTo(1, 6);
    expect(mid.energyHartree).toBeCloseTo(-105, 6);
    expect(mid.dipoleDebye?.z).toBeCloseTo(0, 6);
    expect(mid.electricFieldZ).toBeCloseTo(0, 6);

    // Immutability check.
    expect(a.atoms[0].z).toBe(0);
    expect(b.atoms[0].z).toBe(2);
    expect(a.energyHartree).toBe(-100);
  });
});
