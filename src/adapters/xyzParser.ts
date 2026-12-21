import type {
  AtomRecord,
  DisplayMode,
  SimulationDataset,
  SimulationFrame,
  ValidationGateId,
  ValidationResult,
} from '../domain/types';
import type { FileParserPort } from '../ports/parserPort';
import { streamTextLines } from './lineStream';
import {
  ParserValidationError,
  assertNotAborted,
  assertSupportedExtension,
  createV1Error,
  isAbortError,
} from './parserShared';
import {
  parseXyzAtomCount,
  parseXyzCommentMetadata,
  parseXyzCoordinateLine,
} from './xyzRecordParsers';

export { ParserValidationError, isAbortError };

export interface XyzProgressDetails {
  readonly bytesRead: number;
  readonly totalBytes: number;
  readonly framesParsed: number;
  readonly activeGate: ValidationGateId;
}

export type XyzDetailProgressCallback = (details: XyzProgressDetails) => void;

type ParserPhase = 'expect_count' | 'expect_comment' | 'expect_atom';

export async function parseXyzFile(
  file: File,
  onProgress: XyzDetailProgressCallback,
  signal: AbortSignal,
): Promise<SimulationDataset> {
  const fileName = file.name;
  const totalBytes = file.size;

  assertNotAborted(signal);
  assertSupportedExtension(fileName, ['.xyz'], '.xyz text coordinate file');

  if (totalBytes === 0) {
    throw createV1Error(
      fileName,
      'Non-empty .xyz file (> 0 bytes)',
      '0 bytes',
      'File is empty and contains no atomic coordinates.',
    );
  }

  const frames: SimulationFrame[] = [];
  const state: { phase: ParserPhase; expectedAtomCount: number; currentComment: string; currentAtoms: AtomRecord[] } = {
    phase: 'expect_count', expectedAtomCount: 0, currentComment: '', currentAtoms: [],
  };

  let lastProgressEmitMs = 0;
  const emitProgress = (bytesRead: number, force = false): void => {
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
    frames.push({
      frameIndex,
      sourceFileName: fileName,
      localStepIndex: frameIndex,
      atoms: state.currentAtoms,
      ...parseXyzCommentMetadata(state.currentComment),
    });
    state.currentAtoms = [];
    state.currentComment = '';
    state.expectedAtomCount = 0;
    state.phase = 'expect_count';
  };

  emitProgress(0, true);

  await streamTextLines({
    file,
    signal,
    onChunkRead: (bytesRead) => emitProgress(bytesRead, false),
    onLine: (line, lineNumber) => {
      if (state.phase === 'expect_count') {
        const trimmed = line.trim();
        if (trimmed.length === 0) {
          return;
        }
        state.expectedAtomCount = parseXyzAtomCount(
          trimmed,
          frames.length,
          lineNumber,
          fileName,
        );
        state.currentAtoms = [];
        state.phase = 'expect_comment';
        return;
      }

      if (state.phase === 'expect_comment') {
        state.currentComment = line;
        state.phase = 'expect_atom';
        return;
      }

      if (line.trim().length === 0) {
        throw createV1Error(
          fileName,
          `${state.expectedAtomCount} coordinate lines`,
          `Blank line after ${state.currentAtoms.length} atom(s) on line ${lineNumber}`,
          `Frame ${frames.length} coordinate block ended prematurely with a blank line at line ${lineNumber}.`,
          frames.length,
        );
      }

      state.currentAtoms.push(
        parseXyzCoordinateLine(
          line,
          state.currentAtoms.length,
          frames.length,
          lineNumber,
          fileName,
        ),
      );
      if (state.currentAtoms.length === state.expectedAtomCount) {
        finalizeFrame();
      }
    },
  });

  assertNotAborted(signal);

  if (state.phase === 'expect_comment') {
    throw createV1Error(
      fileName,
      `Comment line followed by ${state.expectedAtomCount} coordinate lines`,
      'Unexpected end of file after atom count line',
      `Frame ${frames.length} is truncated: missing comment line and coordinates.`,
      frames.length,
    );
  }
  if (state.phase === 'expect_atom') {
    throw createV1Error(
      fileName,
      `${state.expectedAtomCount} coordinate lines`,
      `${state.currentAtoms.length} coordinate line(s) before EOF`,
      `Frame ${frames.length} is truncated: expected ${state.expectedAtomCount} atoms, but only found ${state.currentAtoms.length}.`,
      frames.length,
    );
  }
  if (frames.length === 0) {
    throw createV1Error(fileName, 'At least 1 valid .xyz frame', '0 frames (whitespace only)', 'File contains no coordinate frames.');
  }

  emitProgress(totalBytes, true);
  const atomCount = frames[0].atoms.length;
  const displayMode: DisplayMode = atomCount === 49 ? 'water_only' : 'full_system';
  const validation: ValidationResult = {
    passed: true, hasHardReject: false, hasSoftBlock: false, hasWarnings: false, overriddenPartial: false, issues: [],
  };
  const firstField = frames.find((f) => f.electricFieldZ !== undefined)?.electricFieldZ;
  const id = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${fileName}-${Date.now()}`;

  return {
    id, fileName, fileSizeBytes: totalBytes, format: 'xyz', displayMode, atomCount,
    ...(firstField !== undefined ? { axialFieldZ: firstField } : {}),
    frames, validation,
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
      ({ bytesRead, totalBytes }) => onProgress(bytesRead, totalBytes),
      signal,
    );
  }
}
