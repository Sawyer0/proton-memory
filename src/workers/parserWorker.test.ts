import { describe, expect, it } from 'vitest';
import { buildFrameText, makeChunkedFile } from '../adapters/xyzTestFixtures';
import {
  createParserWorkerController,
  type ParserWorkerResponse,
} from './parserWorker';

describe('parserWorker controller', () => {
  it('emits PROGRESS and SUCCESS for a valid .xyz file', async () => {
    const messages: ParserWorkerResponse[] = [];
    const worker = createParserWorkerController((msg) => messages.push(msg));
    const file = makeChunkedFile(buildFrameText(49, 'Field=Z-20'), 'Fzm_water.xyz');

    await worker.handleMessage({ type: 'PARSE_FILE', requestId: 'req-1', file });

    expect(messages.some((m) => m.type === 'PROGRESS' && m.activeGate === 'V1')).toBe(
      true,
    );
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

    await worker.handleMessage({ type: 'PARSE_FILE', requestId: 'req-chk', file });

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

    await new Promise((resolve) => setTimeout(resolve, 10));
    await worker.handleMessage({ type: 'CANCEL', requestId: 'req-cancel' });
    await parsePromise;

    expect(
      messages.some((m) => m.type === 'CANCELLED' && m.requestId === 'req-cancel'),
    ).toBe(true);
    expect(messages.some((m) => m.type === 'SUCCESS')).toBe(false);
  });
});
