import { describe, expect, it } from 'vitest';
import type { SimulationFrame } from '../domain/types';
import { resolveDipoleForFrame } from './dipoleVector';

function makeFrame(idx: number, dipoleZ?: number): SimulationFrame {
  return {
    frameIndex: idx,
    sourceFileName: 'test.log',
    localStepIndex: idx,
    atoms: [],
    ...(dipoleZ !== undefined
      ? { dipoleDebye: { x: 0, y: 0, z: dipoleZ, total: Math.abs(dipoleZ) } }
      : {}),
  };
}

describe('resolveDipoleForFrame', () => {
  it('returns exact dipole when printed on the frame', () => {
    const frames = [makeFrame(0, -82), makeFrame(1), makeFrame(2, -88)];
    expect(resolveDipoleForFrame(frames, 0)).toEqual({
      dipole: { x: 0, y: 0, z: -82, total: 82 },
      isEstimated: false,
    });
  });

  it('linearly interpolates when both initial and final dipoles exist', () => {
    const frames = [makeFrame(0, -82), makeFrame(1), makeFrame(2, -88)];
    const mid = resolveDipoleForFrame(frames, 1);
    expect(mid?.isEstimated).toBe(true);
    expect(mid?.dipole.z).toBeCloseTo(-85, 6);
    expect(mid?.dipole.total).toBeCloseTo(85, 6);
  });

  it('holds the initial dipole when only one print exists (e.g. Step 158)', () => {
    const frames = [makeFrame(0, 82.17), makeFrame(1), makeFrame(2)];
    const held = resolveDipoleForFrame(frames, 2);
    expect(held?.isEstimated).toBe(true);
    expect(held?.dipole.z).toBeCloseTo(82.17, 6);
  });

  it('returns undefined when no frame has dipole data', () => {
    expect(resolveDipoleForFrame([makeFrame(0), makeFrame(1)], 0)).toBeUndefined();
  });
});
