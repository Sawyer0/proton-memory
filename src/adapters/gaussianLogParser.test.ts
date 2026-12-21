import { describe, expect, it } from 'vitest';
import {
  GaussianLogParserAdapter,
  parseGaussianLogFile,
  type GaussianProgressDetails,
} from './gaussianLogParser';
import {
  SAMPLE_ATOMS,
  buildConvergenceTable,
  buildOrientationBlock,
  buildScfAndDipole,
  makeStreamingLogFile,
} from './gaussianLogTestFixtures';
import { expectV1Reject, makeChunkedFile } from './xyzTestFixtures';

describe('gaussianLogParser streaming adapter', () => {
  it('deduplicates Input + Standard orientation in same step and parses full metadata', async () => {
    const movedAtoms = SAMPLE_ATOMS.map((a) => ({ ...a, z: a.z + 0.5 }));
    const log = [
      ' Entering Gaussian System',
      ' #p B3LYP/6-31G(d) Opt Field=Z+20',
      buildOrientationBlock('Input', SAMPLE_ATOMS),
      buildOrientationBlock('Standard', movedAtoms),
      buildScfAndDipole(-15460.123456789, 0.1234, -0.5678, 1.2345, 1.3646),
      buildConvergenceTable(false, 1),
      buildOrientationBlock('Input', SAMPLE_ATOMS),
      buildOrientationBlock('Standard', movedAtoms),
      buildScfAndDipole(-15460.223456789, 0.01, -0.02, 2.34, 2.3401),
      buildConvergenceTable(true, 2),
      ' Optimization completed.',
      ' Normal termination of Gaussian 16 at Mon Dec 21 00:00:00 2026.',
    ].join('\n');

    const dataset = await new GaussianLogParserAdapter().parse(
      makeChunkedFile(log, 'W16_CNT66_Fzp.log', 128),
      () => {},
      new AbortController().signal,
    );

    expect(dataset.format).toBe('gaussian_log');
    expect(dataset.frames).toHaveLength(2);
    expect(dataset.axialFieldZ).toBeCloseTo(0.002, 8);
    expect(dataset.frames[0].rawFieldHeader).toBe('Field=Z+20');
    expect(dataset.frames[0].atoms.map((a) => a.element)).toEqual(['C', 'H', 'O']);
    expect(dataset.frames[0].atoms[0].z).toBeCloseTo(movedAtoms[0].z, 5);
    expect(dataset.frames[0].energyHartree).toBeCloseTo(-15460.123456789, 6);
    expect(dataset.frames[0].dipoleDebye).toEqual({
      x: 0.1234,
      y: -0.5678,
      z: 1.2345,
      total: 1.3646,
    });
    expect(dataset.frames[1].energyHartree).toBeCloseTo(-15460.223456789, 6);
    expect(dataset.gaussianStatus).toEqual({
      normalTermination: true, errorTermination: false, optimizationCompleted: true,
      convergenceCriteriaMet: { maxForce: true, rmsForce: true, maxDisplacement: true, rmsDisplacement: true, allYes: true },
      isPartialOrUnconverged: false, lastStepNumber: 2,
    });
  });

  it('falls back to Input orientation when Standard orientation is absent', async () => {
    const log = [
      ' #p B3LYP/6-31G(d) Opt Field=Z-20',
      buildOrientationBlock('Input', SAMPLE_ATOMS),
      buildScfAndDipole(-1223.5, 0, 0, -1.1, 1.1),
      buildConvergenceTable(true, 1),
      ' Optimization completed.',
      ' Normal termination of Gaussian 16.',
    ].join('\n');

    const dataset = await parseGaussianLogFile(makeChunkedFile(log, 'Fzm_nosym.log'), () => {}, new AbortController().signal);
    expect(dataset.frames).toHaveLength(1);
    expect(dataset.axialFieldZ).toBeCloseTo(-0.002, 8);
    expect(dataset.frames[0].atoms).toHaveLength(3);
  });

  it('flags error termination accurately', async () => {
    const log = [
      ' #p B3LYP/6-31G(d) Opt Field=0',
      buildOrientationBlock('Standard', SAMPLE_ATOMS),
      buildScfAndDipole(-100.0, 0, 0, 0, 0),
      ' Error termination via Lnk1e in /opt/g16/l502.exe',
    ].join('\n');

    const dataset = await parseGaussianLogFile(makeChunkedFile(log, 'crashed.log'), () => {}, new AbortController().signal);
    expect(dataset.axialFieldZ).toBe(0);
    expect(dataset.gaussianStatus?.errorTermination).toBe(true);
    expect(dataset.gaussianStatus?.normalTermination).toBe(false);
    expect(dataset.gaussianStatus?.isPartialOrUnconverged).toBe(false);
  });

  it('flags wall-time incomplete run (Step 158) and tolerates truncated final table', async () => {
    const log = [
      ' #p B3LYP/6-31G(d) Opt Field=0',
      buildOrientationBlock('Standard', SAMPLE_ATOMS),
      buildScfAndDipole(-15460.0, 0, 0, 0.5, 0.5),
      buildConvergenceTable(false, 158),
      '                         Standard orientation:',
      ' ---------------------------------------------------------------------',
      ' Center     Atomic      Atomic             Coordinates (Angstroms)',
      ' Number     Number       Type             X           Y           Z',
      ' ---------------------------------------------------------------------',
      '      1          6           0       -4.123456    0.234567   -12.345678',
    ].join('\n');

    const dataset = await parseGaussianLogFile(
      makeChunkedFile(log, 'W16_CNT66_F0_restart.log'),
      () => {},
      new AbortController().signal,
    );

    expect(dataset.frames).toHaveLength(1);
    expect(dataset.gaussianStatus?.normalTermination).toBe(false);
    expect(dataset.gaussianStatus?.errorTermination).toBe(false);
    expect(dataset.gaussianStatus?.isPartialOrUnconverged).toBe(true);
    expect(dataset.gaussianStatus?.lastStepNumber).toBe(158);
  });

  it('streams a ~40 MB synthetic Gaussian log with throttled progress updates', async () => {
    const prefix = [
      ' #p B3LYP/6-31G(d) Opt Field=Z+20',
      buildOrientationBlock('Standard', SAMPLE_ATOMS),
      buildScfAndDipole(-15460.5, 0.1, 0.2, 0.3, 0.3742),
      '',
    ].join('\n');
    const suffix = [
      buildOrientationBlock('Standard', SAMPLE_ATOMS),
      buildScfAndDipole(-15460.9, 0.0, 0.0, 1.5, 1.5),
      buildConvergenceTable(true, 10),
      ' Optimization completed.',
      ' Normal termination of Gaussian 16.',
    ].join('\n');
    const fillerLine =
      ' Cycle   1  Pass 1  IDiag  1: E= -15460.123456789012  Delta-E= -0.000001234  RConv= 0.00001';

    const file = makeStreamingLogFile(
      prefix,
      fillerLine,
      40 * 1024 * 1024,
      suffix,
      'W16_CNT66_40MB.log',
    );
    const progressEvents: GaussianProgressDetails[] = [];
    const dataset = await parseGaussianLogFile(
      file,
      (details) => progressEvents.push(details),
      new AbortController().signal,
    );

    expect(file.size).toBeGreaterThan(40 * 1024 * 1024);
    expect(dataset.frames).toHaveLength(2);
    expect(dataset.gaussianStatus?.normalTermination).toBe(true);
    expect(dataset.gaussianStatus?.isPartialOrUnconverged).toBe(false);
    expect(progressEvents.length).toBeGreaterThanOrEqual(5);
    expect(progressEvents.at(-1)?.bytesRead).toBe(file.size);
  }, 30_000);

  it('rejects non-finite coordinates (NaN) under V1', async () => {
    const log = [
      '                         Standard orientation:',
      ' ---------------------------------------------------------------------',
      ' Center     Atomic      Atomic             Coordinates (Angstroms)',
      ' Number     Number       Type             X           Y           Z',
      ' ---------------------------------------------------------------------',
      '      1          8           0             NaN    0.000000     0.000000',
      ' ---------------------------------------------------------------------',
    ].join('\n');

    const err = await expectV1Reject(
      parseGaussianLogFile(
        makeChunkedFile(log, 'nan_coord.log'),
        () => {},
        new AbortController().signal,
      ),
    );
    expect(err.issue.actual).toContain('NaN');
  });

  it('reconstructs Gaussian 16 70-column wrapped route-card Field=Z-\\n 20 headers', async () => {
    const log = [
      ' ----------------------------------------------------------------------',
      ' #p HF/3-21G Opt=(MaxCycles=300) SCF=(XQC,MaxCycle=128) NoSymm Field=Z-',
      ' 20',
      ' ----------------------------------------------------------------------',
      buildOrientationBlock('Standard', SAMPLE_ATOMS),
      buildScfAndDipole(-15309.059, 0, 0, 82.168, 82.169),
      buildConvergenceTable(false, 158),
    ].join('\n');

    const dataset = await parseGaussianLogFile(makeChunkedFile(log, 'W16_CNT66_Fzm_wrapped.log'), () => {}, new AbortController().signal);

    expect(dataset.axialFieldZ).toBeCloseTo(-0.002, 8);
    expect(dataset.frames[0].rawFieldHeader).toBe('Field=Z-20');
    expect(dataset.frames[0].electricFieldZ).toBeCloseTo(-0.002, 8);
  });
});
