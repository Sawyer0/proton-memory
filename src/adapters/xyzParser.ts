import type {
  AtomRecord,
  DisplayMode,
  SimulationDataset,
  SimulationFrame,
  ValidationGateId,
  ValidationIssue,
  ValidationResult,
} from '../domain/types';
import type { FileParserPort } from '../ports/parserPort';

export interface XyzProgressDetails {
  readonly bytesRead: number;
  readonly totalBytes: number;
  readonly framesParsed: number;
  readonly activeGate: ValidationGateId;
}

export type XyzDetailProgressCallback = (details: XyzProgressDetails) => void;

export class ParserValidationError extends Error {
  readonly issue: ValidationIssue;

  constructor(issue: ValidationIssue) {
    super(issue.message);
    this.name = 'ParserValidationError';
    this.issue = issue;
  }
}

const STRICT_POSITIVE_INT = /^\d+$/;
const STRICT_ELEMENT = /^[A-Za-z]{1,2}$/;
const STRICT_FINITE_NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

const ELEMENT_ATOMIC_NUMBERS: Readonly<Record<string, number>> = {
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

function createV1Error(
  fileName: string,
  expected: string,
  actual: string,
  message: string,
  frameIndex?: number,
): ParserValidationError {
  return new ParserValidationError({
    gateId: 'V1',
    severity: 'HARD_REJECT',
    fileName,
    expected,
    actual,
    message,
    ...(frameIndex !== undefined ? { frameIndex } : {}),
  });
}

function createAbortError(): Error {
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

function assertNotAborted(signal: AbortSignal): void {
  if (signal.aborted) {
    throw createAbortError();
  }
}

function getFileExtension(fileName: string): string {
  const lastDot = fileName.lastIndexOf('.');
  if (lastDot === -1 || lastDot === fileName.length - 1) {
    return '';
  }
  return fileName.slice(lastDot).toLowerCase();
}

function assertSupportedXyzExtension(fileName: string): void {
  const ext = getFileExtension(fileName);
  if (ext === '.chk') {
    throw createV1Error(
      fileName,
      '.xyz text coordinate file',
      'Binary .chk checkpoint file',
      'Binary Gaussian checkpoint (.chk) files are out of scope and rejected before reading.',
    );
  }
  if (ext !== '.xyz') {
    throw createV1Error(
      fileName,
      '.xyz text coordinate file',
      ext || 'no file extension',
      `Unsupported file extension "${ext || '(none)'}" for the .xyz parser adapter.`,
    );
  }
}

function hasBinaryControlBytes(chunk: Uint8Array): boolean {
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

function normalizeElement(raw: string): string {
  if (raw.length === 1) {
    return raw.toUpperCase();
  }
  return raw[0].toUpperCase() + raw.slice(1).toLowerCase();
}

function parseCommentMetadata(comment: string): {
  energyHartree?: number;
  rawFieldHeader?: string;
  electricFieldZ?: number;
} {
  let energyHartree: number | undefined;
  let rawFieldHeader: string | undefined;
  let electricFieldZ: number | undefined;

  const scfMatch = comment.match(
    /SCF\s+Done:\s*E\([^)]*\)\s*=\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/i,
  );
  const genericEnergyMatch =
    scfMatch ??
    comment.match(
      /(?:^|[\s,;])(?:energy|e)\s*[:=]\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/i,
    );
  if (genericEnergyMatch) {
    const parsedEnergy = Number(genericEnergyMatch[1]);
    if (Number.isFinite(parsedEnergy)) {
      energyHartree = parsedEnergy;
    }
  }

  const fieldMatch = comment.match(/\bField\s*=\s*([^\s,;]+)/i);
  if (fieldMatch) {
    rawFieldHeader = fieldMatch[0];
    const valueToken = fieldMatch[1];

    // Gaussian Field=Z+20 means +20 * 10^-4 a.u. (+0.0020 a.u.); Field=0 means 0.
    const zFieldMatch = valueToken.match(/^Z([+-]?\d+(?:\.\d+)?)$/i);
    if (zFieldMatch) {
      const scaled = Number(zFieldMatch[1]) * 1e-4;
      if (Number.isFinite(scaled)) {
        electricFieldZ = scaled;
      }
    } else if (/^[+-]?0+(?:\.0+)?$/.test(valueToken)) {
      electricFieldZ = 0;
    }
  }

  return {
    ...(energyHartree !== undefined ? { energyHartree } : {}),
    ...(rawFieldHeader !== undefined ? { rawFieldHeader } : {}),
    ...(electricFieldZ !== undefined ? { electricFieldZ } : {}),
  };
}

function parseCoordinateLine(
  line: string,
  atomIndex: number,
  frameIndex: number,
  lineNumber: number,
  fileName: string,
): AtomRecord {
  const tokens = line.trim().split(/\s+/);
  if (tokens.length < 4) {
    throw createV1Error(
      fileName,
      '4 columns (element x y z)',
      `${tokens.length} column(s) on line ${lineNumber}: "${line.trim()}"`,
      `Malformed coordinate line in frame ${frameIndex} (line ${lineNumber}): expected element and X Y Z coordinates.`,
      frameIndex,
    );
  }

  const [rawElement, rawX, rawY, rawZ] = tokens;
  if (!STRICT_ELEMENT.test(rawElement)) {
    throw createV1Error(
      fileName,
      'Element symbol (1–2 ASCII letters)',
      `"${rawElement}" on line ${lineNumber}`,
      `Invalid element symbol "${rawElement}" in frame ${frameIndex} (line ${lineNumber}).`,
      frameIndex,
    );
  }

  const coords = [rawX, rawY, rawZ];
  const labels = ['X', 'Y', 'Z'] as const;
  const parsedCoords: number[] = [];

  for (let i = 0; i < 3; i += 1) {
    const token = coords[i];
    if (!STRICT_FINITE_NUMBER.test(token)) {
      throw createV1Error(
        fileName,
        'Finite decimal or scientific coordinate number',
        `${labels[i]}="${token}" on line ${lineNumber}`,
        `Invalid ${labels[i]} coordinate "${token}" in frame ${frameIndex} (line ${lineNumber}). NaN, Inf, and non-numeric values are rejected.`,
        frameIndex,
      );
    }
    const value = Number(token);
    if (!Number.isFinite(value)) {
      throw createV1Error(
        fileName,
        'Finite coordinate value',
        `${labels[i]}="${token}" on line ${lineNumber}`,
        `Non-finite ${labels[i]} coordinate "${token}" in frame ${frameIndex} (line ${lineNumber}).`,
        frameIndex,
      );
    }
    parsedCoords.push(value);
  }

  const element = normalizeElement(rawElement);
  const atomicNumber = ELEMENT_ATOMIC_NUMBERS[element] ?? 0;

  return {
    index: atomIndex,
    element,
    atomicNumber,
    x: parsedCoords[0],
    y: parsedCoords[1],
    z: parsedCoords[2],
    role: 'unknown',
  };
}

type ParserPhase = 'expect_count' | 'expect_comment' | 'expect_atom';

export async function parseXyzFile(
  file: File,
  onProgress: XyzDetailProgressCallback,
  signal: AbortSignal,
): Promise<SimulationDataset> {
  const fileName = file.name;
  const totalBytes = file.size;

  assertNotAborted(signal);
  assertSupportedXyzExtension(fileName);

  if (totalBytes === 0) {
    throw createV1Error(
      fileName,
      'Non-empty .xyz file (> 0 bytes)',
      '0 bytes',
      'File is empty and contains no atomic coordinates.',
    );
  }

  const decoder = new TextDecoder('utf-8', { fatal: true });
  const reader = file.stream().getReader();
  const onAbort = (): void => {
    void reader.cancel().catch(() => {
      // Ignore stream cancellation errors when aborting.
    });
  };
  signal.addEventListener('abort', onAbort, { once: true });

  const frames: SimulationFrame[] = [];
  let bytesRead = 0;
  let remainder = '';
  let lineNumber = 0;

  const parserState: {
    phase: ParserPhase;
    expectedAtomCount: number;
    currentComment: string;
    currentAtoms: AtomRecord[];
  } = {
    phase: 'expect_count',
    expectedAtomCount: 0,
    currentComment: '',
    currentAtoms: [],
  };
  let lastProgressEmitMs = 0;

  const emitProgress = (force = false): void => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (force || now - lastProgressEmitMs >= 100) {
      lastProgressEmitMs = now;
      onProgress({
        bytesRead,
        totalBytes,
        framesParsed: frames.length,
        activeGate: 'V1',
      });
    }
  };

  const finalizeFrame = (): void => {
    const frameIndex = frames.length;
    const meta = parseCommentMetadata(parserState.currentComment);
    frames.push({
      frameIndex,
      sourceFileName: fileName,
      localStepIndex: frameIndex,
      atoms: parserState.currentAtoms,
      ...meta,
    });
    parserState.currentAtoms = [];
    parserState.currentComment = '';
    parserState.expectedAtomCount = 0;
    parserState.phase = 'expect_count';
  };

  const processLine = (line: string): void => {
    lineNumber += 1;

    if (parserState.phase === 'expect_count') {
      const trimmed = line.trim();
      if (trimmed.length === 0) {
        return; // Allow leading/inter-frame/trailing blank lines.
      }
      if (!STRICT_POSITIVE_INT.test(trimmed)) {
        throw createV1Error(
          fileName,
          'Positive integer atom count on frame header line',
          `"${trimmed}" on line ${lineNumber}`,
          `Invalid atom count "${trimmed}" at start of frame ${frames.length} (line ${lineNumber}).`,
          frames.length,
        );
      }
      const count = Number(trimmed);
      if (!Number.isSafeInteger(count) || count <= 0) {
        throw createV1Error(
          fileName,
          'Positive safe integer atom count',
          `"${trimmed}" on line ${lineNumber}`,
          `Atom count "${trimmed}" in frame ${frames.length} (line ${lineNumber}) must be a positive integer.`,
          frames.length,
        );
      }
      parserState.expectedAtomCount = count;
      parserState.currentAtoms = [];
      parserState.phase = 'expect_comment';
      return;
    }

    if (parserState.phase === 'expect_comment') {
      parserState.currentComment = line;
      parserState.phase = 'expect_atom';
      return;
    }

    // parserState.phase === 'expect_atom'
    if (line.trim().length === 0) {
      throw createV1Error(
        fileName,
        `${parserState.expectedAtomCount} coordinate lines`,
        `Blank line after ${parserState.currentAtoms.length} atom(s) on line ${lineNumber}`,
        `Frame ${frames.length} coordinate block ended prematurely with a blank line at line ${lineNumber}.`,
        frames.length,
      );
    }

    const atom = parseCoordinateLine(
      line,
      parserState.currentAtoms.length,
      frames.length,
      lineNumber,
      fileName,
    );
    parserState.currentAtoms.push(atom);

    if (parserState.currentAtoms.length === parserState.expectedAtomCount) {
      finalizeFrame();
    }
  };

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
        processLine(combined.slice(start, i));
        i += 1;
        start = i;
      } else if (ch === 13 /* \r */) {
        if (i + 1 < combined.length) {
          processLine(combined.slice(start, i));
          i += combined.charCodeAt(i + 1) === 10 ? 2 : 1;
          start = i;
        } else if (isFinal) {
          processLine(combined.slice(start, i));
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
      processLine(remainder);
      remainder = '';
    }
  };

  emitProgress(true);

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
          'Valid UTF-8 plain-text .xyz coordinates',
          'Binary control bytes detected',
          'File contains binary control bytes and cannot be parsed as a UTF-8 .xyz file.',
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
      emitProgress(false);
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

  assertNotAborted(signal);

  if (parserState.phase === 'expect_comment') {
    throw createV1Error(
      fileName,
      `Comment line followed by ${parserState.expectedAtomCount} coordinate lines`,
      'Unexpected end of file after atom count line',
      `Frame ${frames.length} is truncated: missing comment line and coordinates.`,
      frames.length,
    );
  }

  if (parserState.phase === 'expect_atom') {
    throw createV1Error(
      fileName,
      `${parserState.expectedAtomCount} coordinate lines`,
      `${parserState.currentAtoms.length} coordinate line(s) before EOF`,
      `Frame ${frames.length} is truncated: expected ${parserState.expectedAtomCount} atoms, but only found ${parserState.currentAtoms.length}.`,
      frames.length,
    );
  }

  if (frames.length === 0) {
    throw createV1Error(
      fileName,
      'At least 1 valid .xyz frame',
      '0 frames (whitespace only)',
      'File contains no coordinate frames.',
    );
  }

  emitProgress(true);

  const atomCount = frames[0].atoms.length;
  const displayMode: DisplayMode = atomCount === 49 ? 'water_only' : 'full_system';
  const validation: ValidationResult = {
    passed: true,
    hasHardReject: false,
    hasSoftBlock: false,
    hasWarnings: false,
    overriddenPartial: false,
    issues: [],
  };

  const firstFrameWithField = frames.find(
    (frame) => frame.electricFieldZ !== undefined,
  );

  return {
    id:
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${fileName}-${Date.now()}`,
    fileName,
    fileSizeBytes: totalBytes,
    format: 'xyz',
    displayMode,
    atomCount,
    ...(firstFrameWithField?.electricFieldZ !== undefined
      ? { axialFieldZ: firstFrameWithField.electricFieldZ }
      : {}),
    frames,
    validation,
  };
}

export class XyzParserAdapter implements FileParserPort {
  async parse(
    file: File,
    onProgress: (bytesRead: number, totalBytes: number) => void,
    signal: AbortSignal,
  ): Promise<SimulationDataset> {
    return parseXyzFile(
      file,
      ({ bytesRead, totalBytes }) => {
        onProgress(bytesRead, totalBytes);
      },
      signal,
    );
  }
}
