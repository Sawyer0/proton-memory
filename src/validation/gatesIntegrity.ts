import type { SimulationDataset, ValidationIssue } from '../domain/types';
import { buildIssue, type FileMetadata } from './validationHelpers';

export const FULL_SYSTEM_ATOM_COUNT = 447;
export const WATER_ONLY_ATOM_COUNT = 49;

function getExt(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return idx === -1 || idx === fileName.length - 1
    ? ''
    : fileName.slice(idx).toLowerCase();
}

export function validateV1Integrity(
  dataset: SimulationDataset,
  fileMeta?: FileMetadata,
): readonly ValidationIssue[] {
  const issues: ValidationIssue[] = dataset.validation.issues.filter(
    (issue) => issue.gateId === 'V1',
  );
  const fileName = fileMeta?.name ?? dataset.fileName;
  const size = fileMeta?.size ?? dataset.fileSizeBytes;
  const ext = getExt(fileName);

  if (ext === '.chk') {
    issues.push(
      buildIssue(
        'V1',
        'HARD_REJECT',
        fileName,
        '.xyz or Gaussian 16 .log file',
        'Binary .chk checkpoint file',
        'Binary Gaussian checkpoint (.chk) files are rejected.',
      ),
    );
    return issues;
  }
  if (ext !== '.xyz' && ext !== '.log') {
    issues.push(
      buildIssue(
        'V1',
        'HARD_REJECT',
        fileName,
        '.xyz or .log file extension',
        ext || 'no extension',
        `Unsupported file extension "${ext || '(none)'}". Only .xyz and .log are accepted.`,
      ),
    );
    return issues;
  }
  if (size <= 0) {
    issues.push(
      buildIssue(
        'V1',
        'HARD_REJECT',
        fileName,
        'Non-empty file (> 0 bytes)',
        '0 bytes',
        'File is empty and contains no simulation data.',
      ),
    );
    return issues;
  }
  if (dataset.frames.length === 0) {
    issues.push(
      buildIssue(
        'V1',
        'HARD_REJECT',
        fileName,
        'At least 1 valid coordinate frame',
        '0 frames',
        'No coordinate frames were extracted from the file.',
      ),
    );
    return issues;
  }

  for (const frame of dataset.frames) {
    if (frame.atoms.length === 0) {
      issues.push(
        buildIssue(
          'V1',
          'HARD_REJECT',
          fileName,
          'Non-empty coordinate table',
          '0 atoms',
          `Frame ${frame.frameIndex} is truncated and contains no atoms.`,
          frame.frameIndex,
        ),
      );
      break;
    }
    const invalidAtom = frame.atoms.find(
      (a) => !Number.isFinite(a.x) || !Number.isFinite(a.y) || !Number.isFinite(a.z),
    );
    if (invalidAtom) {
      issues.push(
        buildIssue(
          'V1',
          'HARD_REJECT',
          fileName,
          'Finite X, Y, Z coordinates',
          `Non-finite coordinate at atom index ${invalidAtom.index}`,
          `Frame ${frame.frameIndex} contains NaN or Infinite coordinates.`,
          frame.frameIndex,
        ),
      );
      break;
    }
  }
  return issues;
}

export function validateV3TopologyAndBatch(
  datasets: readonly SimulationDataset[],
): readonly ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const countsSeen = new Set<number>();

  for (const dataset of datasets) {
    const count = dataset.atomCount;
    if (count !== FULL_SYSTEM_ATOM_COUNT && count !== WATER_ONLY_ATOM_COUNT) {
      issues.push(
        buildIssue(
          'V3',
          'HARD_REJECT',
          dataset.fileName,
          '447 atoms (Full System) or 49 atoms (Water-Only)',
          `${count} atoms`,
          `Unexpected atom count (${count}). Only 447-atom Full System or 49-atom Water-Only files are supported.`,
        ),
      );
      continue;
    }
    countsSeen.add(count);

    const mismatchFrame = dataset.frames.find((f) => f.atoms.length !== count);
    if (mismatchFrame) {
      issues.push(
        buildIssue(
          'V3',
          'HARD_REJECT',
          dataset.fileName,
          `${count} atoms in every frame`,
          `${mismatchFrame.atoms.length} atoms in frame ${mismatchFrame.frameIndex}`,
          `Inconsistent atom count in frame ${mismatchFrame.frameIndex} of ${dataset.fileName}.`,
          mismatchFrame.frameIndex,
        ),
      );
    }
  }

  if (countsSeen.has(FULL_SYSTEM_ATOM_COUNT) && countsSeen.has(WATER_ONLY_ATOM_COUNT)) {
    const summary = datasets.map((d) => `${d.fileName} (${d.atomCount})`).join(', ');
    issues.push(
      buildIssue(
        'V3',
        'HARD_REJECT',
        'Multi-file batch',
        'Uniform topology (all 447-atom or all 49-atom)',
        `Mixed topologies: ${summary}`,
        'Cannot mix 447-atom Full System and 49-atom Water-Only files in the same timeline.',
      ),
    );
  }
  return issues;
}
