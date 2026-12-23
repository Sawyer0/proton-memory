import type { AtomRecord, SimulationFrame } from '../domain/types';

/**
 * Smooth cubic easing for natural motion: u³(10−15u+6u²)
 */
function easeCubic(t: number): number {
  const u = Math.max(0, Math.min(1, t));
  return u * u * u * (10 - 15 * u + 6 * u * u);
}

/**
 * Interpolates atom positions between two frames using cubic easing.
 * Returns a synthetic frame with smoothly interpolated positions.
 */
export function interpolateFrames(
  frameA: SimulationFrame,
  frameB: SimulationFrame,
  t: number,
): SimulationFrame {
  const easedT = easeCubic(t);

  // Interpolate atoms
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

  // Interpolate energy
  const energyHartree =
    frameA.energyHartree !== undefined && frameB.energyHartree !== undefined
      ? frameA.energyHartree + (frameB.energyHartree - frameA.energyHartree) * easedT
      : frameA.energyHartree;

  // Interpolate dipole
  const dipoleDebye =
    frameA.dipoleDebye && frameB.dipoleDebye
      ? {
          x: frameA.dipoleDebye.x + (frameB.dipoleDebye.x - frameA.dipoleDebye.x) * easedT,
          y: frameA.dipoleDebye.y + (frameB.dipoleDebye.y - frameA.dipoleDebye.y) * easedT,
          z: frameA.dipoleDebye.z + (frameB.dipoleDebye.z - frameA.dipoleDebye.z) * easedT,
          total: frameA.dipoleDebye.total + (frameB.dipoleDebye.total - frameA.dipoleDebye.total) * easedT,
        }
      : frameA.dipoleDebye;

  // Interpolate electric field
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
    // Keep proton data from frameA for now (could interpolate host transition)
  };
}

/**
 * Checks if smooth interpolation is appropriate between two frames.
 * Returns false if topology changes (atom count mismatch or large jumps).
 */
export function canInterpolate(frameA: SimulationFrame, frameB: SimulationFrame): boolean {
  if (frameA.atoms.length !== frameB.atoms.length) return false;

  // Check for large discontinuities (e.g., frame wrapping, topology changes)
  for (let i = 0; i < frameA.atoms.length; i++) {
    const a = frameA.atoms[i];
    const b = frameB.atoms[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    
    // Reject if any atom moves >3Å (likely a discontinuity)
    if (distSq > 9) return false;
  }

  return true;
}
