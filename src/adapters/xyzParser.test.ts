import { describe, expect, it } from 'vitest';
import {
  XyzParserAdapter,
  isAbortError,
  parseXyzFile,
  type XyzProgressDetails,
} from './xyzParser';
import {
  buildFrameText,
  expectV1Reject,
  makeChunkedFile,
} from './xyzTestFixtures';

describe('xyzParser streaming adapter', () => {
  it('1. parses a single-frame 447-atom .xyz file', async () => {
    const text = buildFrameText(
      447,
      'W16_CNT66 SCF Done: E(RB3LYP) = -15460.123456 A.U. Field=Z+20',
    );
    const file = makeChunkedFile(text, 'W16_CNT66_init.xyz');
    const progressEvents: XyzProgressDetails[] = [];

    const dataset = await parseXyzFile(
      file,
      (details) => progressEvents.push(details),
      new AbortController().signal,
    );

    expect(dataset.format).toBe('xyz');
    expect(dataset.displayMode).toBe('full_system');
    expect(dataset.atomCount).toBe(447);
    expect(dataset.frames).toHaveLength(1);
    expect(dataset.frames[0].atoms).toHaveLength(447);
    expect(dataset.frames[0].atoms[0].element).toBe('C');
    expect(dataset.frames[0].atoms[398].element).toBe('O');
    expect(dataset.frames[0].energyHartree).toBeCloseTo(-15460.123456, 6);
    expect(dataset.frames[0].rawFieldHeader).toBe('Field=Z+20');
    expect(dataset.frames[0].electricFieldZ).toBeCloseTo(0.002, 8);
    expect(dataset.axialFieldZ).toBeCloseTo(0.002, 8);
    expect(progressEvents.at(-1)).toMatchObject({
      bytesRead: file.size,
      totalBytes: file.size,
      framesParsed: 1,
      activeGate: 'V1',
    });
  });

  it('2. parses a single-frame 49-atom .xyz file with split UTF-8 and CRLF chunks', async () => {
    const text = buildFrameText(49, 'Energy = -1223.9876 Field=0 Ångström', '\r\n');
    const file = makeChunkedFile(text, 'F0_water_init.xyz', 7);
    const seen: Array<[number, number]> = [];

    const dataset = await new XyzParserAdapter().parse(
      file,
      (bytesRead, totalBytes) => seen.push([bytesRead, totalBytes]),
      new AbortController().signal,
    );

    expect(dataset.displayMode).toBe('water_only');
    expect(dataset.atomCount).toBe(49);
    expect(dataset.frames).toHaveLength(1);
    expect(dataset.frames[0].energyHartree).toBeCloseTo(-1223.9876, 4);
    expect(dataset.frames[0].rawFieldHeader).toBe('Field=0');
    expect(dataset.frames[0].electricFieldZ).toBe(0);
    expect(seen.at(-1)).toEqual([file.size, file.size]);
  });

  it('3. parses a concatenated multi-frame trajectory (50 frames of 49 atoms)', async () => {
    const framesText =
      Array.from({ length: 50 }, (_, idx) =>
        buildFrameText(
          49,
          `Step ${idx} Energy=-1223.${idx}`,
          idx % 2 === 0 ? '\n' : '\r\n',
          idx,
        ),
      ).join('\n') + '\n\r\n   \n';
    const file = makeChunkedFile(framesText, 'F0_ZeroField_water_traj.xyz', 1024);

    const dataset = await parseXyzFile(file, () => {}, new AbortController().signal);

    expect(dataset.displayMode).toBe('water_only');
    expect(dataset.atomCount).toBe(49);
    expect(dataset.frames).toHaveLength(50);
    expect(dataset.frames[49].frameIndex).toBe(49);
    expect(dataset.frames[49].atoms[0].x).toBeCloseTo(0.49, 4);
  });

  it('4a. immediately rejects .chk extension under V1', async () => {
    const file = makeChunkedFile(new Uint8Array([0, 255, 254, 1]), 'W16_CNT66.chk');
    const err = await expectV1Reject(
      parseXyzFile(file, () => {}, new AbortController().signal),
    );
    expect(err.issue.actual).toMatch(/\.chk/i);
  });

  it('4b. rejects non-UTF-8 binary data disguised as .xyz under V1', async () => {
    const file = makeChunkedFile(new Uint8Array([0x80, 0x81, 0xff, 0xfe]), 'bad.xyz');
    const err = await expectV1Reject(
      parseXyzFile(file, () => {}, new AbortController().signal),
    );
    expect(err.issue.actual).toMatch(/UTF-8/i);
  });

  it('4c. rejects files containing NUL / binary control bytes under V1', async () => {
    const file = makeChunkedFile(new Uint8Array([0x34, 0x0a, 0x00, 0x00]), 'nul.xyz');
    const err = await expectV1Reject(
      parseXyzFile(file, () => {}, new AbortController().signal),
    );
    expect(err.issue.actual).toMatch(/binary/i);
  });

  it('5. rejects truncated coordinate block under V1', async () => {
    const content = ['49', 'truncated', 'O 0 0 0', 'H 1 0 0', 'H 0 1 0'].join('\n');
    const err = await expectV1Reject(
      parseXyzFile(makeChunkedFile(content, 'trunc.xyz'), () => {}, new AbortController().signal),
    );
    expect(err.issue.expected).toContain('49');
    expect(err.issue.actual).toContain('3');
  });

  it('6. rejects NaN, Inf, and invalid coordinate tokens under V1', async () => {
    for (const badCoord of ['NaN', 'Inf', '-Infinity', '1.23abc']) {
      const content = ['1', 'bad', `O ${badCoord} 0.0 0.0`].join('\n');
      const err = await expectV1Reject(
        parseXyzFile(makeChunkedFile(content, 'bad.xyz'), () => {}, new AbortController().signal),
      );
      expect(err.issue.actual).toContain(badCoord);
    }
  });

  it('handles blank comment line without shifting coordinates', async () => {
    const content = ['2', '', 'O 0.0 0.0 0.0', 'H 0.96 0.0 0.0'].join('\n');
    const dataset = await parseXyzFile(
      makeChunkedFile(content, 'blank.xyz'),
      () => {},
      new AbortController().signal,
    );
    expect(dataset.frames).toHaveLength(1);
    expect(dataset.frames[0].atoms).toHaveLength(2);
  });

  it('rejects empty (0-byte) files under V1', async () => {
    const err = await expectV1Reject(
      parseXyzFile(new File([], 'empty.xyz'), () => {}, new AbortController().signal),
    );
    expect(err.issue.actual).toBe('0 bytes');
  });

  it('aborts cleanly when AbortSignal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    let caught: unknown;
    try {
      await parseXyzFile(
        makeChunkedFile(buildFrameText(49, 'ok'), 'abort.xyz'),
        () => {},
        controller.signal,
      );
    } catch (error) {
      caught = error;
    }
    expect(isAbortError(caught)).toBe(true);
  });
});
