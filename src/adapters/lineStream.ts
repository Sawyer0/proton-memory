import {
  assertNotAborted,
  createV1Error,
  hasBinaryControlBytes,
} from './parserShared';

export interface StreamTextLinesOptions {
  readonly file: File;
  readonly signal: AbortSignal;
  readonly onLine: (line: string, lineNumber: number) => void;
  readonly onChunkRead?: (bytesRead: number, totalBytes: number) => void;
}

export async function streamTextLines({
  file,
  signal,
  onLine,
  onChunkRead,
}: StreamTextLinesOptions): Promise<void> {
  const fileName = file.name;
  const totalBytes = file.size;
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const reader = file.stream().getReader();

  const onAbort = (): void => {
    void reader.cancel().catch(() => {
      // Ignore stream cancellation errors when aborting.
    });
  };
  signal.addEventListener('abort', onAbort, { once: true });

  let bytesRead = 0;
  let remainder = '';
  let lineNumber = 0;

  const consumeTextChunk = (text: string, isFinal: boolean): void => {
    const combined = remainder + text;
    if (combined.length === 0) {
      return;
    }

    let start = 0;
    let i = 0;

    while (i < combined.length) {
      const ch = combined.charCodeAt(i);
      if (ch === 10 /* \n */) {
        lineNumber += 1;
        onLine(combined.slice(start, i), lineNumber);
        i += 1;
        start = i;
      } else if (ch === 13 /* \r */) {
        if (i + 1 < combined.length) {
          lineNumber += 1;
          onLine(combined.slice(start, i), lineNumber);
          i += combined.charCodeAt(i + 1) === 10 ? 2 : 1;
          start = i;
        } else if (isFinal) {
          lineNumber += 1;
          onLine(combined.slice(start, i), lineNumber);
          i += 1;
          start = i;
        } else {
          // Wait for next chunk in case '\r' is the first half of a split '\r\n'.
          break;
        }
      } else {
        i += 1;
      }
    }

    remainder = combined.slice(start);
    if (isFinal && remainder.length > 0) {
      lineNumber += 1;
      onLine(remainder, lineNumber);
      remainder = '';
    }
  };

  try {
    while (true) {
      assertNotAborted(signal);
      const { value, done } = await reader.read();
      assertNotAborted(signal);

      if (done) {
        break;
      }

      bytesRead += value.byteLength;

      if (hasBinaryControlBytes(value)) {
        throw createV1Error(
          fileName,
          'Valid UTF-8 plain-text file',
          'Binary control bytes detected',
          'File contains binary control bytes and cannot be parsed as UTF-8 text.',
        );
      }

      let decoded: string;
      try {
        decoded = decoder.decode(value, { stream: true });
      } catch {
        throw createV1Error(
          fileName,
          'Valid UTF-8 encoded text',
          'Invalid UTF-8 byte sequence',
          'File contains non-UTF-8 binary data (for example, an accidental .chk file) and was rejected.',
        );
      }

      consumeTextChunk(decoded, false);
      onChunkRead?.(bytesRead, totalBytes);
    }

    let trailingDecoded: string;
    try {
      trailingDecoded = decoder.decode();
    } catch {
      throw createV1Error(
        fileName,
        'Valid UTF-8 encoded text',
        'Incomplete UTF-8 byte sequence at end of file',
        'File ends with a truncated or invalid UTF-8 byte sequence.',
      );
    }

    consumeTextChunk(trailingDecoded, true);
  } catch (error) {
    try {
      await reader.cancel();
    } catch {
      // Ignore cancel errors while unwinding original parse/abort error.
    }
    throw error;
  } finally {
    signal.removeEventListener('abort', onAbort);
    reader.releaseLock();
  }
}
