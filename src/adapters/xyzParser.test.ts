import { describe, expect, it } from 'vitest';
import {
  ParserValidationError,
  XyzParserAdapter,
  isAbortError,
  parseXyzFile,
  type XyzProgressDetails,
} from './xyzParser';
import {
  createParserWorkerController,
  type ParserWorkerResponse,
} from '../workers/parserWorker';

function buildFrameText(
  atomCount: number,
  comment: string,
  lineEnding: '\n' | '\r\n' = '\n',
  frameOffset = 0,
): string {
  const lines: string[] = [String(atomCount), comment];
  for (let i = 0; i < atomCount; i += 1) {
    const element =
      atomCount === 49
        ? i < 16
          ? 'O'
          : 'H'
        : i < 374
          ? 'C'
          : i < 398
            ? 'H'
            : i < 414
              ? 'O'
              : 'H';
    const x = (i * 0.1 + frameOffset * 0.01).toFixed(4);
    const y = (Math.sin(i + frameOffset) * 2.5).toFixed(4);
    const z = (i * 0.5).toFixed(4);
    lines.push(`${element}   ${x}\t${y}   ${z}`);
  }
  return lines.join(lineEnding) + lineEnding;
}

function makeChunkedFile(
  content: string | Uint8Array,
  name: string,
  chunkSizeBytes?: number,
): File {
  const bytes: Uint8Array<ArrayBuffer> =
    typeof content === 'string'
      ? new TextEncoder().encode(content)
      : new Uint8Array(content);
  const file = new File([bytes], name, { type: 'text/plain' });

  if (!chunkSizeBytes) {
    return file;
  }

  // Override stream() to force tiny chunks so chunk-boundary bugs (CRLF, UTF-8) are exercised.
  Object.defineProperty(file, 'stream', {
    value: () =>
      new ReadableStream<Uint8Array>({
        start(controller) {
          for (let offset = 0; offset < bytes.length; offset += chunkSizeBytes) {
            controller.enqueue(
              bytes.subarray(offset, Math.min(offset + chunkSizeBytes, bytes.length)),
            );
          }
          controller.close();
        },
      }),
  });

  return file;
}

async function expectV1Reject(promise: Promise<unknown>): Promise<ParserValidationError> {
  try {
    await promise;
    throw new Error('Expected promise to reject with ParserValidationError (V1)');
  } catch (error) {
    expect(error).toBeInstanceOf(ParserValidationError);
    const validationError = error as ParserValidationError;
    expect(validationError.issue.gateId).toBe('V1');
    expect(validationError.issue.severity).toBe('HARD_REJECT');
    return validationError;
  }
}

describe('xyzParser streaming adapter', () => {
  it('1. parses a single-frame 447-atom .xyz file', async () => {
    const text = buildFrameText(
      447,
      'W16_CNT66 SCF Done: E(RB3LYP) = -15460.123456 A.U. Field=Z+20',
    );
    const file = makeChunkedFile(text, 'W16_CNT66_init.xyz');
    const progressEvents: XyzProgressDetails[] = [];
    const controller = new AbortController();

    const dataset = await parseXyzFile(
      file,
      (details) => progressEvents.push(details),
      controller.signal,
    );

    expect(dataset.format).toBe('xyz');
    expect(dataset.displayMode).toBe('full_system');
    expect(dataset.atomCount).toBe(447);
    expect(dataset.frames).toHaveLength(1);
    expect(dataset.frames[0].atoms).toHaveLength(447);
    expect(dataset.frames[0].atoms[0].element).toBe('C');
    expect(dataset.frames[0].atoms[0].atomicNumber).toBe(6);
    expect(dataset.frames[0].atoms[398].element).toBe('O');
    expect(dataset.frames[0].atoms[398].atomicNumber).toBe(8);
    expect(dataset.frames[0].energyHartree).toBeCloseTo(-15460.123456, 6);
    expect(dataset.frames[0].rawFieldHeader).toBe('Field=Z+20');
    expect(dataset.frames[0].electricFieldZ).toBeCloseTo(0.002, 8);
    expect(dataset.axialFieldZ).toBeCloseTo(0.002, 8);
    expect(dataset.validation.passed).toBe(true);
    expect(progressEvents.length).toBeGreaterThanOrEqual(2);
    expect(progressEvents.at(-1)).toMatchObject({
      bytesRead: file.size,
      totalBytes: file.size,
      framesParsed: 1,
      activeGate: 'V1',
    });
  });

  it('2. parses a single-frame 49-atom .xyz file via FileParserPort', async () => {
    const text = buildFrameText(49, 'Energy = -1223.9876 Field=0 Ångström', '\r\n');
    // Force 7-byte chunks to split multi-byte UTF-8 'Å' and CRLF line endings.
    const file = makeChunkedFile(text, 'F0_water_init.xyz', 7);
    const adapter = new XyzParserAdapter();
    const seen: Array<[number, number]> = [];

    const dataset = await adapter.parse(
      file,
      (bytesRead, totalBytes) => seen.push([bytesRead, totalBytes]),
      new AbortController().signal,
    );

    expect(dataset.displayMode).toBe('water_only');
    expect(dataset.atomCount).toBe(49);
    expect(dataset.frames).toHaveLength(1);
    expect(dataset.frames[0].atoms).toHaveLength(49);
    expect(dataset.frames[0].energyHartree).toBeCloseTo(-1223.9876, 4);
    expect(dataset.frames[0].rawFieldHeader).toBe('Field=0');
    expect(dataset.frames[0].electricFieldZ).toBe(0);
    expect(seen.at(-1)).toEqual([file.size, file.size]);
  });

  it('3. parses a concatenated multi-frame trajectory (50 frames of 49 atoms)', async () => {
    const framesText = Array.from({ length: 50 }, (_, idx) =>
      buildFrameText(49, `Step ${idx} Energy=-1223.${idx}`, idx % 2 === 0 ? '\n' : '\r\n', idx),
    ).join('\n') + '\n\r\n   \n';
    const file = makeChunkedFile(framesText, 'F0_ZeroField_water_traj.xyz', 1024);

    const dataset = await parseXyzFile(file, () => {}, new AbortController().signal);

    expect(dataset.displayMode).toBe('water_only');
    expect(dataset.atomCount).toBe(49);
    expect(dataset.frames).toHaveLength(50);
    expect(dataset.frames[0].frameIndex).toBe(0);
    expect(dataset.frames[0].localStepIndex).toBe(0);
    expect(dataset.frames[49].frameIndex).toBe(49);
    expect(dataset.frames[49].localStepIndex).toBe(49);
    expect(dataset.frames[49].atoms).toHaveLength(49);
    expect(dataset.frames[49].atoms[0].x).toBeCloseTo(0.49, 4);
  });

  it('4a. immediately rejects .chk extension under V1 without reading', async () => {
    const bytes = new Uint8Array([0x00, 0xff, 0xfe, 0x01]);
    const file = makeChunkedFile(bytes, 'W16_CNT66.chk');
    const err = await expectV1Reject(
      parseXyzFile(file, () => {}, new AbortController().signal),
    );
    expect(err.issue.fileName).toBe('W16_CNT66.chk');
    expect(err.issue.actual).toMatch(/\.chk/i);
  });

  it('4b. rejects binary / non-UTF-8 content disguised with .xyz extension under V1', async () => {
    const invalidUtf8 = new Uint8Array([0x80, 0x81, 0xff, 0xfe, 0x99]);
    const file = makeChunkedFile(invalidUtf8, 'disguised_binary.xyz');
    const err = await expectV1Reject(
      parseXyzFile(file, () => {}, new AbortController().signal),
    );
    expect(err.issue.actual).toMatch(/UTF-8/i);
  });

  it('4c. rejects files containing NUL / binary control bytes under V1', async () => {
    const nullBytes = new Uint8Array([0x34, 0x0a, 0x00, 0x00, 0x00]);
    const file = makeChunkedFile(nullBytes, 'null_padded.xyz');
    const err = await expectV1Reject(
      parseXyzFile(file, () => {}, new AbortController().signal),
    );
    expect(err.issue.actual).toMatch(/binary/i);
  });

  it('5. rejects truncated coordinate block under V1', async () => {
    const truncated = [
      '49',
      'truncated frame',
      'O 0.0 0.0 0.0',
      'H 0.96 0.0 0.0',
      'H -0.24 0.93 0.0',
    ].join('\n');
    const file = makeChunkedFile(truncated, 'truncated.xyz');
    const err = await expectV1Reject(
      parseXyzFile(file, () => {}, new AbortController().signal),
    );
    expect(err.issue.expected).toContain('49');
    expect(err.issue.actual).toContain('3');
  });

  it('6. rejects NaN, Inf, and invalid coordinate tokens under V1', async () => {
    for (const badCoord of ['NaN', 'Inf', '-Infinity', '1.23abc']) {
      const content = ['1', 'bad coord test', `O ${badCoord} 0.0 0.0`].join('\n');
      const file = makeChunkedFile(content, 'bad_coords.xyz');
      const err = await expectV1Reject(
        parseXyzFile(file, () => {}, new AbortController().signal),
      );
      expect(err.issue.actual).toContain(badCoord);
    }
  });

  it('handles blank comment line without shifting coordinate lines', async () => {
    const content = ['2', '', 'O 0.0 0.0 0.0', 'H 0.96 0.0 0.0'].join('\n');
    const file = makeChunkedFile(content, 'blank_comment.xyz');
    const dataset = await parseXyzFile(file, () => {}, new AbortController().signal);
    expect(dataset.frames).toHaveLength(1);
    expect(dataset.frames[0].atoms).toHaveLength(2);
  });

  it('rejects empty (0-byte) files under V1', async () => {
    const file = new File([], 'empty.xyz');
    const err = await expectV1Reject(
      parseXyzFile(file, () => {}, new AbortController().signal),
    );
    expect(err.issue.actual).toBe('0 bytes');
  });

  it('aborts cleanly when AbortSignal is already aborted', async () => {
    const file = makeChunkedFile(buildFrameText(49, 'ok'), 'abort.xyz');
    const controller = new AbortController();
    controller.abort();

    let caught: unknown;
    try {
      await parseXyzFile(file, () => {}, controller.signal);
    } catch (error) {
      caught = error;
    }
    expect(isAbortError(caught)).toBe(true);
  });
});

describe('parserWorker controller', () => {
  it('emits PROGRESS and SUCCESS for a valid .xyz file', async () => {
    const messages: ParserWorkerResponse[] = [];
    const worker = createParserWorkerController((msg) => messages.push(msg));
    const file = makeChunkedFile(buildFrameText(49, 'Field=Z-20'), 'Fzm_water.xyz');

    await worker.handleMessage({
      type: 'PARSE_FILE',
      requestId: 'req-1',
      file,
    });

    expect(messages.some((m) => m.type === 'PROGRESS' && m.activeGate === 'V1')).toBe(true);
    const success = messages.find((m) => m.type === 'SUCCESS');
    expect(success).toBeDefined();
    if (success?.type === 'SUCCESS') {
      expect(success.requestId).toBe('req-1');
      expect(success.dataset.atomCount).toBe(49);
      expect(success.dataset.axialFieldZ).toBeCloseTo(-0.002, 8);
    }
  });

  it('emits immediate V1 ERROR for .chk files', async () => {
    const messages: ParserWorkerResponse[] = [];
    const worker = createParserWorkerController((msg) => messages.push(msg));
    const file = makeChunkedFile(new Uint8Array([0, 1, 2]), 'huge.chk');

    await worker.handleMessage({
      type: 'PARSE_FILE',
      requestId: 'req-chk',
      file,
    });

    expect(messages).toHaveLength(1);
    expect(messages[0].type).toBe('ERROR');
    if (messages[0].type === 'ERROR') {
      expect(messages[0].issues[0].gateId).toBe('V1');
      expect(messages[0].issues[0].severity).toBe('HARD_REJECT');
    }
  });

  it('emits CANCELLED when CANCEL arrives mid-parse', async () => {
    const messages: ParserWorkerResponse[] = [];
    const worker = createParserWorkerController((msg) => messages.push(msg));
    const bytes = new TextEncoder().encode(buildFrameText(49, 'streaming'));

    let releaseSecondChunk: (() => void) | undefined;
    let streamCancelled = false;
    const slowFile = new File([bytes], 'slow.xyz');
    Object.defineProperty(slowFile, 'stream', {
      value: () =>
        new ReadableStream<Uint8Array>({
          async start(controller) {
            controller.enqueue(bytes.subarray(0, 10));
            await new Promise<void>((resolve) => {
              releaseSecondChunk = resolve;
            });
            if (!streamCancelled) {
              controller.enqueue(bytes.subarray(10));
              controller.close();
            }
          },
          cancel() {
            streamCancelled = true;
            releaseSecondChunk?.();
          },
        }),
    });

    const parsePromise = worker.handleMessage({
      type: 'PARSE_FILE',
      requestId: 'req-cancel',
      file: slowFile,
    });

    // Yield once so first chunk is queued and activeAbortController is registered.
    await new Promise((resolve) => setTimeout(resolve, 10));
    await worker.handleMessage({ type: 'CANCEL', requestId: 'req-cancel' });
    await parsePromise;

    expect(messages.some((m) => m.type === 'CANCELLED' && m.requestId === 'req-cancel')).toBe(
      true,
    );
    expect(messages.some((m) => m.type === 'SUCCESS')).toBe(false);
  });
});
