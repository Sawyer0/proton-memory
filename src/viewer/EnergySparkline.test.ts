import { describe, expect, it } from 'vitest';
import { computeEnergyScale } from './EnergySparkline';

describe('EnergySparkline computeEnergyScale', () => {
  it('does not clip small datasets (< 10 samples)', () => {
    const scale = computeEnergyScale([-100, -90, -101]);
    expect(scale).toEqual({ min: -101, max: -90, clipped: false });
  });

  it('clips extreme early spike so relaxation curve stays visible', () => {
    const energies = [
      -15309.059,
      -15308.992, // +0.067 Ha early spike
      -15309.008,
      -15309.059,
      -15309.06,
      -15309.061,
      -15309.062,
      -15309.063,
      -15309.0635,
      -15309.064,
      -15309.0645,
      -15309.0647,
    ];
    const scale = computeEnergyScale(energies);
    expect(scale.clipped).toBe(true);
    expect(scale.min).toBeCloseTo(-15309.0647, 4);
    expect(scale.max).toBeLessThan(-15309.0);
  });

  it('keeps full range when there is no outlier spike', () => {
    const smooth = Array.from({ length: 12 }, (_, i) => -100 - i * 0.1);
    const scale = computeEnergyScale(smooth);
    expect(scale.clipped).toBe(false);
    expect(scale.min).toBeCloseTo(-101.1, 4);
    expect(scale.max).toBeCloseTo(-100, 4);
  });
});
