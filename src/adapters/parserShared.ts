import type { ValidationIssue } from '../domain/types';

export class ParserValidationError extends Error {
  readonly issue: ValidationIssue;

  constructor(issue: ValidationIssue) {
    super(issue.message);
    this.name = 'ParserValidationError';
    this.issue = issue;
  }
}

export const ELEMENT_ATOMIC_NUMBERS: Readonly<Record<string, number>> = {
  H: 1,
  C: 6,
  N: 7,
  O: 8,
  S: 16,
  F: 9,
  Cl: 17,
  Na: 11,
  K: 19,
  Ca: 20,
  Mg: 12,
};

export function createV1Issue(
  fileName: string,
  expected: string,
  actual: string,
  message: string,
  frameIndex?: number,
): ValidationIssue {
  return {
    gateId: 'V1',
    severity: 'HARD_REJECT',
    fileName,
    expected,
    actual,
    message,
    ...(frameIndex !== undefined ? { frameIndex } : {}),
  };
}

export function createV1Error(
  fileName: string,
  expected: string,
  actual: string,
  message: string,
  frameIndex?: number,
): ParserValidationError {
  return new ParserValidationError(
    createV1Issue(fileName, expected, actual, message, frameIndex),
  );
}

export function createAbortError(): Error {
  if (typeof DOMException !== 'undefined') {
    return new DOMException('Parsing aborted by caller.', 'AbortError');
  }
  const error = new Error('Parsing aborted by caller.');
  error.name = 'AbortError';
  return error;
}

export function isAbortError(error: unknown): boolean {
  return (
    (typeof DOMException !== 'undefined' &&
      error instanceof DOMException &&
      error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

export function assertNotAborted(signal: AbortSignal): void {
  if (signal.aborted) {
    throw createAbortError();
  }
}

export function getFileExtension(fileName: string): string {
  const lastDot = fileName.lastIndexOf('.');
  if (lastDot === -1 || lastDot === fileName.length - 1) {
    return '';
  }
  return fileName.slice(lastDot).toLowerCase();
}

export function assertSupportedExtension(
  fileName: string,
  allowedExtensions: readonly string[],
  expectedLabel: string,
): string {
  const ext = getFileExtension(fileName);
  if (ext === '.chk') {
    throw createV1Error(
      fileName,
      expectedLabel,
      'Binary .chk checkpoint file',
      'Binary Gaussian checkpoint (.chk) files are out of scope and rejected before reading.',
    );
  }
  if (!allowedExtensions.includes(ext)) {
    throw createV1Error(
      fileName,
      expectedLabel,
      ext || 'no file extension',
      `Unsupported file extension "${ext || '(none)'}".`,
    );
  }
  return ext;
}

export function hasBinaryControlBytes(chunk: Uint8Array): boolean {
  for (let i = 0; i < chunk.length; i += 1) {
    const byte = chunk[i];
    // Reject NUL and non-whitespace ASCII control bytes (preserve TAB 9, LF 10, CR 13).
    if (
      byte === 0 ||
      (byte >= 1 && byte <= 8) ||
      (byte >= 11 && byte <= 12) ||
      (byte >= 14 && byte <= 31)
    ) {
      return true;
    }
  }
  return false;
}

export function normalizeElement(raw: string): string {
  if (raw.length === 1) {
    return raw.toUpperCase();
  }
  return raw[0].toUpperCase() + raw.slice(1).toLowerCase();
}
