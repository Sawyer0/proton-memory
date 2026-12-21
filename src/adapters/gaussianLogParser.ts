import type {
  AtomRecord,
  DisplayMode,
  SimulationDataset,
  ValidationGateId,
  ValidationResult,
} from '../domain/types';
import type { FileParserPort } from '../ports/parserPort';
import { parseFieldHeader } from './fieldHeader';
import {
  appendRouteCardLine,
  isDashedSeparator,
  isDipoleHeader,
  isRouteCardStart,
  matchOrientationHeader,
  parseDipoleValuesLine,
  parseGaussianAtomLine,
  parseScfDoneEnergy,
  type OrientationKind,
} from './gaussianRecordParsers';
import { GaussianStatusTracker } from './gaussianStatusTracker';
import { GaussianFrameAccumulator } from './gaussianStepBuffer';
import { streamTextLines } from './lineStream';
import {
  assertNotAborted,
  assertSupportedExtension,
  createV1Error,
} from './parserShared';

export interface GaussianProgressDetails {
  readonly bytesRead: number; readonly totalBytes: number; readonly framesParsed: number; readonly activeGate: ValidationGateId;
}

export type GaussianDetailProgressCallback = (details: GaussianProgressDetails) => void;

const PROGRESS_INTERVAL_MS = 250;
const PROGRESS_BYTE_STEP = 2 * 1024 * 1024; // 2 MB

export async function parseGaussianLogFile(
  file: File,
  onProgress: GaussianDetailProgressCallback,
  signal: AbortSignal,
): Promise<SimulationDataset> {
  const fileName = file.name;
  const totalBytes = file.size;

  assertNotAborted(signal);
  assertSupportedExtension(fileName, ['.log'], 'Gaussian 16 .log text file');

  if (totalBytes === 0) {
    throw createV1Error(fileName, 'Non-empty Gaussian 16 .log file', '0 bytes', 'File is empty.');
  }

  const accumulator = new GaussianFrameAccumulator(fileName);
  const statusTracker = new GaussianStatusTracker();
  let rawFieldHeader: string | undefined;
  let axialFieldZ: number | undefined;

  let tablePhase: 'none' | 'await_header_sep' | 'in_table' = 'none';
  let tableSepCount = 0;
  let pendingKind: OrientationKind = 'standard';
  let pendingAtoms: AtomRecord[] = [];
  let expectingDipole = false;
  let routeBuffer: string | null = null;
  let lastEmitMs = 0;
  let lastEmitBytes = 0;
  const emitProgress = (bytesRead: number, force = false): void => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (
      force ||
      now - lastEmitMs >= PROGRESS_INTERVAL_MS ||
      bytesRead - lastEmitBytes >= PROGRESS_BYTE_STEP
    ) {
      lastEmitMs = now;
      lastEmitBytes = bytesRead;
      onProgress({
        bytesRead,
        totalBytes,
        framesParsed: accumulator.frames.length,
        activeGate: 'V1',
      });
    }
  };

  emitProgress(0, true);

  await streamTextLines({
    file,
    signal,
    onChunkRead: (bytesRead) => emitProgress(bytesRead, false),
    onLine: (line, lineNumber) => {
      if (tablePhase === 'await_header_sep') {
        if (isDashedSeparator(line) && ++tableSepCount >= 2) {
          tablePhase = 'in_table';
        }
        return;
      }

      if (tablePhase === 'in_table') {
        if (isDashedSeparator(line)) {
          accumulator.commitOrientation(pendingKind, pendingAtoms, axialFieldZ, rawFieldHeader);
          pendingAtoms = [];
          tablePhase = 'none';
          return;
        }
        if (line.trim().length > 0) {
          pendingAtoms.push(
            parseGaussianAtomLine(line, pendingAtoms.length, accumulator.frames.length, lineNumber, fileName),
          );
        }
        return;
      }

      if (expectingDipole) {
        const dipole = parseDipoleValuesLine(line);
        expectingDipole = false;
        if (dipole) {
          accumulator.setDipole(dipole);
          return;
        }
      }

      if (rawFieldHeader === undefined && routeBuffer !== null) {
        if (isDashedSeparator(line) || matchOrientationHeader(line) !== null || parseScfDoneEnergy(line) !== undefined) {
          const field = parseFieldHeader(routeBuffer);
          if (field) { rawFieldHeader = field.rawFieldHeader; axialFieldZ = field.electricFieldZ; }
          routeBuffer = null;
          if (isDashedSeparator(line)) return;
        } else {
          routeBuffer = appendRouteCardLine(routeBuffer, line);
          return;
        }
      }

      const orientation = matchOrientationHeader(line);
      if (orientation !== null) {
        tablePhase = 'await_header_sep';
        tableSepCount = 0;
        pendingKind = orientation;
        pendingAtoms = [];
        return;
      }

      if (rawFieldHeader === undefined) {
        if (isRouteCardStart(line)) {
          routeBuffer = line.trim();
          return;
        }
        const field = parseFieldHeader(line);
        if (field) { rawFieldHeader = field.rawFieldHeader; axialFieldZ = field.electricFieldZ; }
      }

      const scfEnergy = parseScfDoneEnergy(line);
      if (scfEnergy !== undefined) {
        accumulator.setEnergy(scfEnergy);
        return;
      }

      if (isDipoleHeader(line)) {
        expectingDipole = true;
        return;
      }

      statusTracker.inspectLine(line);
    },
  });

  assertNotAborted(signal);
  accumulator.flush(axialFieldZ, rawFieldHeader);

  if (accumulator.frames.length === 0) {
    throw createV1Error(
      fileName,
      'At least one complete Standard/Input orientation coordinate table',
      tablePhase !== 'none'
        ? 'Truncated orientation table before EOF'
        : '0 orientation blocks found',
      'No complete atomic coordinate tables were found in the Gaussian 16 .log file.',
    );
  }

  emitProgress(totalBytes, true);

  const atomCount = accumulator.frames[0].atoms.length;
  const displayMode: DisplayMode = atomCount === 49 ? 'water_only' : 'full_system';
  const validation: ValidationResult = { passed: true, hasHardReject: false, hasSoftBlock: false, hasWarnings: false, overriddenPartial: false, issues: [] };
  const id = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${fileName}-${Date.now()}`;
  return {
    id, fileName, fileSizeBytes: totalBytes, format: 'gaussian_log', displayMode, atomCount,
    ...(axialFieldZ !== undefined ? { axialFieldZ } : {}),
    gaussianStatus: statusTracker.buildStatus(), frames: accumulator.frames, validation,
  };
}

export class GaussianLogParserAdapter implements FileParserPort {
  async parse(file: File, onProgress: (b: number, t: number) => void, signal: AbortSignal): Promise<SimulationDataset> {
    return parseGaussianLogFile(file, ({ bytesRead, totalBytes }) => onProgress(bytesRead, totalBytes), signal);
  }
}
