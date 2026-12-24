import type { AtomRecord, SimulationFrame } from '../domain/types';
import {
  MILESTONE_OXYGENS,
  type AtomIndexPair,
  type CameraPose,
  type CameraPreset,
  type OhBondSegment,
  type Vec3,
} from './viewerTypes';

const OH_BOND_CUTOFF_SQ = 1.35 * 1.35;
const CNT_BOND_CUTOFF_SQ = 1.65 * 1.65;

export function isMilestoneOxygen(waterIndex: number | undefined): boolean {
  return waterIndex !== undefined && MILESTONE_OXYGENS.includes(waterIndex);
}

/**
 * Color ramp along O1..O16: O1 blue (#2563eb) -> O8 green (#22c55e) -> O16 red/amber (#f97316).
 */
export function oxygenRampColorHex(waterIndex: number): number {
  const clamped = Math.max(1, Math.min(16, waterIndex));
  const t = (clamped - 1) / 15;

  const lerp = (a: number, b: number, u: number): number => Math.round(a + (b - a) * u);
  let r: number;
  let g: number;
  let b: number;

  if (t <= 0.5) {
    const u = t * 2;
    r = lerp(0x25, 0x22, u);
    g = lerp(0x63, 0xc5, u);
    b = lerp(0xeb, 0x5e, u);
  } else {
    const u = (t - 0.5) * 2;
    r = lerp(0x22, 0xf9, u);
    g = lerp(0xc5, 0x73, u);
    b = lerp(0x5e, 0x16, u);
  }
  return (r << 16) | (g << 8) | b;
}

export function computeFrameBounds(frame: SimulationFrame): {
  readonly center: Vec3;
  readonly spanZ: number;
  readonly radiusXY: number;
} {
  if (frame.atoms.length === 0) {
    return { center: { x: 0, y: 0, z: 0 }, spanZ: 40, radiusXY: 5 };
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const a of frame.atoms) {
    if (a.x < minX) minX = a.x;
    if (a.x > maxX) maxX = a.x;
    if (a.y < minY) minY = a.y;
    if (a.y > maxY) maxY = a.y;
    if (a.z < minZ) minZ = a.z;
    if (a.z > maxZ) maxZ = a.z;
  }

  return {
    center: {
      x: (minX + maxX) / 2,
      y: (minY + maxY) / 2,
      z: (minZ + maxZ) / 2,
    },
    spanZ: Math.max(12, maxZ - minZ),
    radiusXY: Math.max(4, Math.hypot(maxX - minX, maxY - minY) / 2),
  };
}

export function computeCameraPose(
  frame: SimulationFrame,
  preset: CameraPreset,
): CameraPose {
  const { center, spanZ, radiusXY } = computeFrameBounds(frame);

  if (preset === 'axial') {
    const dist = Math.max(spanZ * 0.95, radiusXY * 3.2);
    return {
      position: { x: center.x + 0.01, y: center.y, z: center.z + dist },
      target: center,
    };
  }

  if (preset === 'proton' && frame.proton) {
    const hostAtom = frame.atoms.find((a) => a.index === frame.proton?.hostAtomIndex);
    if (hostAtom) {
      return {
        position: { x: hostAtom.x + 9, y: hostAtom.y + 4, z: hostAtom.z + 6 },
        target: { x: hostAtom.x, y: hostAtom.y, z: hostAtom.z },
      };
    }
  }

  // 'side' profile (default full longitudinal view with extra margin for MD thermal drift)
  const dist = Math.max(spanZ * 1.32, radiusXY * 3.8);
  return {
    position: { x: center.x + dist, y: center.y + dist * 0.14, z: center.z },
    target: center,
  };
}

export function computeOhBondSegments(frame: SimulationFrame): OhBondSegment[] {
  const oxygens = frame.atoms.filter((a) => a.role === 'water_o' || a.atomicNumber === 8);
  const hydrogens = frame.atoms.filter((a) => a.role === 'water_h' || a.atomicNumber === 1);
  const excessIdx = frame.proton?.excessProtonAtomIndex;
  const segments: OhBondSegment[] = [];

  for (const h of hydrogens) {
    // Skip CNT cap hydrogens when roles are populated.
    if (h.role === 'cnt_cap_h') continue;

    let nearest: AtomRecord | null = null;
    let bestDistSq = OH_BOND_CUTOFF_SQ;

    for (const o of oxygens) {
      const dx = h.x - o.x;
      const dy = h.y - o.y;
      const dz = h.z - o.z;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq <= bestDistSq) {
        bestDistSq = dSq;
        nearest = o;
      }
    }

    if (nearest) {
      segments.push({
        oxygenPos: { x: nearest.x, y: nearest.y, z: nearest.z },
        hydrogenPos: { x: h.x, y: h.y, z: h.z },
        isPlusZ: h.z - nearest.z >= 0,
        isExcessProton: h.index === excessIdx,
      });
    }
  }
  return segments;
}

export function computeCntBondPairs(cntAtoms: readonly AtomRecord[]): AtomIndexPair[] {
  const pairs: AtomIndexPair[] = [];
  for (let i = 0; i < cntAtoms.length; i += 1) {
    const a = cntAtoms[i];
    for (let j = i + 1; j < cntAtoms.length; j += 1) {
      const b = cntAtoms[j];
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const dz = a.z - b.z;
      if (dx * dx + dy * dy + dz * dz <= CNT_BOND_CUTOFF_SQ) {
        pairs.push({ a: i, b: j });
      }
    }
  }
  return pairs;
}
