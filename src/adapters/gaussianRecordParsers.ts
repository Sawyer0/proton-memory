import type { AtomRecord } from '../domain/types';
import { ELEMENT_ATOMIC_NUMBERS, createV1Error } from './parserShared';

export type OrientationKind = 'standard' | 'input';

export interface DipoleMoment {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly total: number;
}

const ATOMIC_NUMBER_TO_ELEMENT: Readonly<Record<number, string>> = Object.fromEntries(
  Object.entries(ELEMENT_ATOMIC_NUMBERS).map(([symbol, num]) => [num, symbol]),
);

const ORIENTATION_HEADER = /^\s*(Standard|Input)\s+orientation:\s*$/i;
const DASHED_SEPARATOR = /^\s*-{10,}\s*$/;
const STRICT_INT = /^\d+$/;
const STRICT_FINITE_NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
const SCF_DONE_REGEX =
  /SCF\s+Done:\s*E\([^)]*\)\s*=\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/i;
const DIPOLE_HEADER_REGEX =
  /Dipole\s+moment\s*\(field-independent\s+basis,\s*Debye\):/i;
const DIPOLE_VALUES_REGEX =
  /X=\s*([^\s]+)\s+Y=\s*([^\s]+)\s+Z=\s*([^\s]+)\s+Tot=\s*([^\s]+)/i;

export function matchOrientationHeader(line: string): OrientationKind | null {
  const match = line.match(ORIENTATION_HEADER);
  if (!match) {
    return null;
  }
  return match[1].toLowerCase() === 'standard' ? 'standard' : 'input';
}

export function isDashedSeparator(line: string): boolean {
  return DASHED_SEPARATOR.test(line);
}

export function isRouteCardStart(line: string): boolean {
  return /^\s*#/.test(line);
}

export function appendRouteCardLine(buffer: string, nextLine: string): string {
  const next = nextLine.trim();
  if (next.length === 0) return buffer;
  // Gaussian 16 hard-wraps route cards near column 70 (e.g., `Field=Z-\n 20`).
  return /Field=[Zxyz]?[+-]?\d*$/i.test(buffer) ? buffer + next : `${buffer} ${next}`;
}

export function parseGaussianAtomLine(
  line: string,
  fallbackIndex: number,
  frameIndex: number,
  lineNumber: number,
  fileName: string,
): AtomRecord {
  const tokens = line.trim().split(/\s+/);
  if (tokens.length < 6) {
    throw createV1Error(
      fileName,
      '6 columns (Center Atomic Type X Y Z)',
      `${tokens.length} column(s) on line ${lineNumber}`,
      `Malformed Gaussian orientation row in frame ${frameIndex} (line ${lineNumber}).`,
      frameIndex,
    );
  }

  const [rawCenter, rawAtomicNum, , rawX, rawY, rawZ] = tokens;
  if (!STRICT_INT.test(rawCenter) || !STRICT_INT.test(rawAtomicNum)) {
    throw createV1Error(
      fileName,
      'Integer center number and atomic number',
      `Center="${rawCenter}" Atomic="${rawAtomicNum}" on line ${lineNumber}`,
      `Invalid atom indices on line ${lineNumber} of Gaussian orientation block.`,
      frameIndex,
    );
  }

  const atomicNumber = Number(rawAtomicNum);
  const centerNumber = Number(rawCenter);
  const coords: number[] = [];
  const rawCoords = [rawX, rawY, rawZ];
  const labels = ['X', 'Y', 'Z'] as const;

  for (let i = 0; i < 3; i += 1) {
    const token = rawCoords[i];
    if (!STRICT_FINITE_NUMBER.test(token) || !Number.isFinite(Number(token))) {
      throw createV1Error(
        fileName,
        'Finite Gaussian coordinate value',
        `${labels[i]}="${token}" on line ${lineNumber}`,
        `Invalid ${labels[i]} coordinate "${token}" in Gaussian log line ${lineNumber}.`,
        frameIndex,
      );
    }
    coords.push(Number(token));
  }

  return {
    index: centerNumber > 0 ? centerNumber - 1 : fallbackIndex,
    element: ATOMIC_NUMBER_TO_ELEMENT[atomicNumber] ?? `Z${atomicNumber}`,
    atomicNumber,
    x: coords[0],
    y: coords[1],
    z: coords[2],
    role: 'unknown',
  };
}

export function parseScfDoneEnergy(line: string): number | undefined {
  const match = line.match(SCF_DONE_REGEX);
  if (!match) {
    return undefined;
  }
  const energy = Number(match[1]);
  return Number.isFinite(energy) ? energy : undefined;
}

export function isDipoleHeader(line: string): boolean {
  return DIPOLE_HEADER_REGEX.test(line);
}

export function parseDipoleValuesLine(line: string): DipoleMoment | undefined {
  const match = line.match(DIPOLE_VALUES_REGEX);
  if (!match) {
    return undefined;
  }
  const values = [Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4])];
  if (!values.every(Number.isFinite)) {
    return undefined;
  }
  return { x: values[0], y: values[1], z: values[2], total: values[3] };
}
