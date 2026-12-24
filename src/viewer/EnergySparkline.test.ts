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

  it('does not clip uphill barriers or gentle scans in short trajectories', () => {
    const stalledPath = [0, -10.6653, -8.7331, -6.1663, -3.4766, -1.7131, 0.1122, -3.3889, -5.6662, -5.5174, -3.992, -2.0126, -1.4572, 14.6323];
    expect(computeEnergyScale(stalledPath).clipped).toBe(false);

    const scan = [-897.7714, -897.7719, -897.7727, -897.7727, -897.7727, -897.7727, -897.7728, -897.7729, -897.773, -897.773, -897.7728, -897.7732];
    expect(computeEnergyScale(scan).clipped).toBe(false);
  });
});
