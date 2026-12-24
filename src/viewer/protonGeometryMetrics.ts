import type { AtomRecord, SimulationFrame } from '../domain/types';

export const HARTREE_TO_KCAL_MOL = 627.509474;

export interface ActiveProtonDistances {
  readonly primaryOxygenIndex: number;
  readonly primaryDist: number;
  readonly secondaryOxygenIndex?: number;
  readonly secondaryDist?: number;
}

export interface WaterDriftStats {
  readonly rmsd: number;
  readonly maxDrift: number;
}

function dist3(a: AtomRecord, b: AtomRecord): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/**
 * Finds the two shortest O-H distances around the active excess proton so
 * Zundel midpoints (e.g. O5-H 1.23 A / O6-H 1.24 A) are directly readable.
 */
export function computeActiveProtonDistances(
  frame: SimulationFrame,
): ActiveProtonDistances | undefined {
  const proton = frame.proton;
  if (!proton) return undefined;

  const hAtom = frame.atoms.find((a) => a.index === proton.excessProtonAtomIndex);
  if (!hAtom) return undefined;

  const oxygens = frame.atoms
    .filter((a) => a.role === 'water_o' || a.atomicNumber === 8)
    .sort((a, b) => (a.waterIndex ?? 0) - (b.waterIndex ?? 0));
  if (oxygens.length === 0) return undefined;

  const ranked = oxygens
    .map((o, idx) => ({
      oxygenIndex: o.waterIndex ?? idx + 1,
      dist: dist3(o, hAtom),
    }))
    .sort((a, b) => a.dist - b.dist);

  const primary = ranked[0];
  const secondary = ranked[1];
  return {
    primaryOxygenIndex: primary.oxygenIndex,
    primaryDist: primary.dist,
    ...(secondary && secondary.dist <= 2.2
      ? { secondaryOxygenIndex: secondary.oxygenIndex, secondaryDist: secondary.dist }
      : {}),
  };
}

/**
 * Computes water-oxygen RMSD and maximum single-oxygen displacement relative
 * to the reference frame (Frame 0) to quantify thermal drift.
 */
export function computeWaterRmsd(
  referenceFrame: SimulationFrame | undefined,
  currentFrame: SimulationFrame,
): WaterDriftStats {
  if (!referenceFrame || referenceFrame === currentFrame) {
    return { rmsd: 0, maxDrift: 0 };
  }

  const refO = referenceFrame.atoms.filter((a) => a.role === 'water_o' || a.atomicNumber === 8);
  const curO = currentFrame.atoms.filter((a) => a.role === 'water_o' || a.atomicNumber === 8);
  const count = Math.min(refO.length, curO.length);
  if (count === 0) return { rmsd: 0, maxDrift: 0 };

  let sumSq = 0;
  let maxDrift = 0;
  for (let i = 0; i < count; i += 1) {
    const d = dist3(refO[i], curO[i]);
    sumSq += d * d;
    if (d > maxDrift) maxDrift = d;
  }

  return { rmsd: Math.sqrt(sumSq / count), maxDrift };
}

export function isElectronicEnergySeries(frames: readonly SimulationFrame[]): boolean {
  return frames.some((f) => f.energyHartree !== undefined && Math.abs(f.energyHartree) >= 50);
}

/**
 * Returns relative ΔE in kcal/mol against Frame 0 for Hartree runs, making
 * subtle proton-transfer barriers (e.g. +0.029 kcal/mol) immediately legible.
 */
export function computeDeltaEKcal(
  frames: readonly SimulationFrame[],
  currentIndex: number,
): number | undefined {
  if (!isElectronicEnergySeries(frames)) return undefined;
  const e0 = frames.find((f) => f.energyHartree !== undefined)?.energyHartree;
  const cur = frames[currentIndex]?.energyHartree;
  if (e0 === undefined || cur === undefined) return undefined;
  return (cur - e0) * HARTREE_TO_KCAL_MOL;
}
