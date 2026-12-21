import type { AtomRecord } from '../domain/types';
import {
  ELEMENT_ATOMIC_NUMBERS,
  createV1Error,
  normalizeElement,
} from './parserShared';

const STRICT_POSITIVE_INT = /^\d+$/;
const STRICT_ELEMENT = /^[A-Za-z]{1,2}$/;
const STRICT_FINITE_NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

export function parseXyzAtomCount(
  trimmedLine: string,
  frameIndex: number,
  lineNumber: number,
  fileName: string,
): number {
  if (!STRICT_POSITIVE_INT.test(trimmedLine)) {
    throw createV1Error(
      fileName,
      'Positive integer atom count on frame header line',
      `"${trimmedLine}" on line ${lineNumber}`,
      `Invalid atom count "${trimmedLine}" at start of frame ${frameIndex} (line ${lineNumber}).`,
      frameIndex,
    );
  }
  const count = Number(trimmedLine);
  if (!Number.isSafeInteger(count) || count <= 0) {
    throw createV1Error(
      fileName,
      'Positive safe integer atom count',
      `"${trimmedLine}" on line ${lineNumber}`,
      `Atom count "${trimmedLine}" in frame ${frameIndex} (line ${lineNumber}) must be a positive integer.`,
      frameIndex,
    );
  }
  return count;
}

export function parseXyzCommentMetadata(comment: string): {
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
  const energyMatch =
    scfMatch ??
    comment.match(
      /(?:^|[\s,;])(?:energy|e)\s*[:=]\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/i,
    );
  if (energyMatch) {
    const parsedEnergy = Number(energyMatch[1]);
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

export function parseXyzCoordinateLine(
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
    if (!STRICT_FINITE_NUMBER.test(token) || !Number.isFinite(Number(token))) {
      throw createV1Error(
        fileName,
        'Finite decimal or scientific coordinate number',
        `${labels[i]}="${token}" on line ${lineNumber}`,
        `Invalid ${labels[i]} coordinate "${token}" in frame ${frameIndex} (line ${lineNumber}). NaN, Inf, and non-numeric values are rejected.`,
        frameIndex,
      );
    }
    parsedCoords.push(Number(token));
  }

  const element = normalizeElement(rawElement);
  return {
    index: atomIndex,
    element,
    atomicNumber: ELEMENT_ATOMIC_NUMBERS[element] ?? 0,
    x: parsedCoords[0],
    y: parsedCoords[1],
    z: parsedCoords[2],
    role: 'unknown',
  };
}
