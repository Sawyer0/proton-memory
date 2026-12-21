import { expect } from 'vitest';
import { ParserValidationError } from './parserShared';

export function buildFrameText(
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

export function makeChunkedFile(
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

export async function expectV1Reject(
  promise: Promise<unknown>,
): Promise<ParserValidationError> {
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
