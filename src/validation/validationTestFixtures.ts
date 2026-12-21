import type {
  AtomRecord,
  GaussianTerminationStatus,
  SimulationDataset,
  ValidationResult,
} from '../domain/types';

const PASSING_VALIDATION: ValidationResult = {
  passed: true,
  hasHardReject: false,
  hasSoftBlock: false,
  hasWarnings: false,
  overriddenPartial: false,
  issues: [],
};

export interface WaterWireOptions {
  readonly hostOxygenIndex?: number; // 1..16
  readonly gapAfterIndex?: number; // 1..15
  readonly gapAngstrom?: number;
  readonly zundelBetween?: readonly [number, number]; // e.g. [7, 8]
}

/**
 * Builds a physically realistic 49-atom W16_H+ water wire (16 O + 33 H) aligned
 * along the z-axis with a configurable hydronium host oxygen (1..16).
 */
export function buildWaterWireAtoms(options: WaterWireOptions = {}): AtomRecord[] {
  const {
    hostOxygenIndex = 8,
    gapAfterIndex,
    gapAngstrom = 2.7,
    zundelBetween,
  } = options;

  const atoms: AtomRecord[] = [];
  const oPositions: number[] = [];
  let z = 0;

  for (let i = 1; i <= 16; i += 1) {
    oPositions.push(z);
    if (zundelBetween && i === zundelBetween[0]) {
      z += 2.2; // Close O-O pair so shared H is <= 1.3 A from both oxygens.
    } else {
      z += i === gapAfterIndex ? gapAngstrom : 2.7;
    }
  }

  for (let i = 0; i < 16; i += 1) {
    atoms.push({ index: atoms.length, element: 'O', atomicNumber: 8, x: 0, y: 0, z: oPositions[i], role: 'unknown' });
  }

  // Add 2 covalent O-H bonds per water oxygen (32 H), pointing along +z and -z.
  for (let i = 0; i < 16; i += 1) {
    const oz = oPositions[i];
    atoms.push({ index: atoms.length, element: 'H', atomicNumber: 1, x: 0.76, y: 0, z: oz + 0.59, role: 'unknown' });
    atoms.push({ index: atoms.length, element: 'H', atomicNumber: 1, x: -0.76, y: 0, z: oz - 0.59, role: 'unknown' });
  }

  // Add the single excess proton (33rd H).
  if (zundelBetween) {
    const [a, b] = zundelBetween;
    atoms.push({ index: atoms.length, element: 'H', atomicNumber: 1, x: 0.05, y: 0, z: (oPositions[a - 1] + oPositions[b - 1]) / 2, role: 'unknown' });
  } else {
    atoms.push({ index: atoms.length, element: 'H', atomicNumber: 1, x: 0, y: 1.08, z: oPositions[hostOxygenIndex - 1] + 0.35, role: 'unknown' });
  }

  return atoms;
}

/**
 * Builds a 447-atom CNT(6,6) + W16_H+ system (374 C + 24 H caps + 16 O + 33 H)
 * with no overlapping atoms (CNT shell at radius ~4.1 A).
 */
export function buildFullSystemAtoms(
  waterOptions: WaterWireOptions = {},
): AtomRecord[] {
  const atoms: AtomRecord[] = [];
  const ringRadius = 4.1;
  const carbonsPerRing = 17; // 22 rings * 17 = 374 C
  const ringCount = 22;

  for (let r = 0; r < ringCount; r += 1) {
    const rz = -3 + r * 2.2;
    for (let k = 0; k < carbonsPerRing; k += 1) {
      const angle = (2 * Math.PI * k) / carbonsPerRing;
      atoms.push({
        index: atoms.length,
        element: 'C',
        atomicNumber: 6,
        x: ringRadius * Math.cos(angle),
        y: ringRadius * Math.sin(angle),
        z: rz,
        role: 'unknown',
      });
    }
  }

  // 12 cap H on bottom ring, 12 cap H on top ring (24 total).
  for (let end = 0; end < 2; end += 1) {
    const capZ = end === 0 ? -4.1 : -3 + (ringCount - 1) * 2.2 + 1.1;
    for (let k = 0; k < 12; k += 1) {
      const angle = (2 * Math.PI * k) / 12;
      atoms.push({
        index: atoms.length,
        element: 'H',
        atomicNumber: 1,
        x: ringRadius * Math.cos(angle),
        y: ringRadius * Math.sin(angle),
        z: capZ,
        role: 'unknown',
      });
    }
  }

  const waterAtoms = buildWaterWireAtoms(waterOptions).map((atom) => ({
    ...atom,
    index: atoms.length + atom.index,
  }));
  return [...atoms, ...waterAtoms];
}

export function makeValidationDataset(
  atoms: readonly AtomRecord[],
  overrides: Partial<SimulationDataset> = {},
): SimulationDataset {
  const fileName = overrides.fileName ?? 'sample.xyz';
  return {
    id: 'test-ds',
    fileName,
    fileSizeBytes: 50_000,
    format: 'xyz',
    displayMode: atoms.length === 49 ? 'water_only' : 'full_system',
    atomCount: atoms.length,
    frames: [
      {
        frameIndex: 0,
        sourceFileName: fileName,
        localStepIndex: 0,
        atoms,
        ...(overrides.axialFieldZ !== undefined
          ? { electricFieldZ: overrides.axialFieldZ }
          : {}),
      },
    ],
    validation: PASSING_VALIDATION,
    ...overrides,
  };
}

export function makeGaussianStatus(
  overrides: Partial<GaussianTerminationStatus> = {},
): GaussianTerminationStatus {
  return {
    normalTermination: true,
    errorTermination: false,
    optimizationCompleted: true,
    convergenceCriteriaMet: {
      maxForce: true,
      rmsForce: true,
      maxDisplacement: true,
      rmsDisplacement: true,
      allYes: true,
    },
    isPartialOrUnconverged: false,
    ...overrides,
  };
}
