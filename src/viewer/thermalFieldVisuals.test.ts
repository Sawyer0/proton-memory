import { describe, expect, it } from 'vitest';
import type { SimulationFrame } from '../domain/types';
import { detectThermalRun } from './thermalFieldVisuals';

function frameFor(sourceFileName: string): SimulationFrame {
  return {
    frameIndex: 0,
    sourceFileName,
    localStepIndex: 0,
    atoms: [],
  };
}

describe('detectThermalRun', () => {
  it('detects MD runs with explicit Kelvin temperature', () => {
    expect(detectThermalRun([frameFor('O5_md_300K.xyz')])).toEqual({
      isThermal: true,
      temperatureK: 300,
    });
  });

  it('detects MD runs without guessing a temperature when omitted', () => {
    expect(detectThermalRun([frameFor('wire_md_run.xyz')])).toEqual({
      isThermal: true,
    });
  });

  it('returns false for static scans and path diagnostics', () => {
    expect(detectThermalRun([frameFor('scan_O5_O6.xyz')])).toEqual({ isThermal: false });
    expect(detectThermalRun([frameFor('path_O5_O8_stalled.xyz')])).toEqual({ isThermal: false });
  });
});
