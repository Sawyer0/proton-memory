import type { AtomRecord, SimulationFrame } from '../domain/types';

/**
 * Quintic smootherstep easing for natural motion: 6u⁵ − 15u⁴ + 10u³
 */
export function easeSmootherstep(t: number): number {
  const u = Math.max(0, Math.min(1, t));
  return u * u * u * (10 - 15 * u + 6 * u * u);
}

/**
 * Interpolates atom positions and scalar telemetry between two frames.
 * Never mutates either input frame.
 */
export function interpolateFrames(
  frameA: SimulationFrame,
  frameB: SimulationFrame,
  t: number,
): SimulationFrame {
  const easedT = easeSmootherstep(t);

  const interpolatedAtoms: AtomRecord[] = frameA.atoms.map((atomA, i) => {
    const atomB = frameB.atoms[i];
    if (!atomB) return atomA;

    return {
      ...atomA,
      x: atomA.x + (atomB.x - atomA.x) * easedT,
      y: atomA.y + (atomB.y - atomA.y) * easedT,
      z: atomA.z + (atomB.z - atomA.z) * easedT,
    };
  });

  const energyHartree =
    frameA.energyHartree !== undefined && frameB.energyHartree !== undefined
      ? frameA.energyHartree + (frameB.energyHartree - frameA.energyHartree) * easedT
      : frameA.energyHartree;

  const dipoleDebye =
    frameA.dipoleDebye && frameB.dipoleDebye
      ? {
          x: frameA.dipoleDebye.x + (frameB.dipoleDebye.x - frameA.dipoleDebye.x) * easedT,
          y: frameA.dipoleDebye.y + (frameB.dipoleDebye.y - frameA.dipoleDebye.y) * easedT,
          z: frameA.dipoleDebye.z + (frameB.dipoleDebye.z - frameA.dipoleDebye.z) * easedT,
          total:
            frameA.dipoleDebye.total +
            (frameB.dipoleDebye.total - frameA.dipoleDebye.total) * easedT,
        }
      : frameA.dipoleDebye;

  const electricFieldZ =
    frameA.electricFieldZ !== undefined && frameB.electricFieldZ !== undefined
      ? frameA.electricFieldZ + (frameB.electricFieldZ - frameA.electricFieldZ) * easedT
      : frameA.electricFieldZ;

  return {
    ...frameA,
    atoms: interpolatedAtoms,
    energyHartree,
    dipoleDebye,
    electricFieldZ,
  };
}

/**
 * Checks whether smooth interpolation is safe between two frames.
 * Rejects atom-count mismatches or single-atom jumps > 3 Å.
 */
export function canInterpolate(frameA: SimulationFrame, frameB: SimulationFrame): boolean {
  if (frameA.atoms.length !== frameB.atoms.length) return false;

  for (let i = 0; i < frameA.atoms.length; i += 1) {
    const a = frameA.atoms[i];
    const b = frameB.atoms[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    if (dx * dx + dy * dy + dz * dz > 9) return false;
  }

  return true;
}
