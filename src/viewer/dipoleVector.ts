import * as THREE from 'three';
import type { SimulationFrame } from '../domain/types';

export interface DipoleValue {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly total: number;
}

export interface ResolvedDipole {
  readonly dipole: DipoleValue;
  readonly isEstimated: boolean;
}

const DIPOLE_SCALE = 0.08;
const MIN_LENGTH = 2.0;
const MAX_LENGTH = 8.5;
const ARROW_SHAFT_RADIUS = 0.1;
const ARROW_HEAD_RADIUS = 0.24;
const ARROW_HEAD_LENGTH = 0.6;
const UP_AXIS = new THREE.Vector3(0, 1, 0);
const scratchDir = new THREE.Vector3();

/**
 * Resolves a dipole for each frame: preserves exact Gaussian prints, linearly
 * interpolates between initial and final prints when both exist, and holds the
 * nearest prior print otherwise (e.g. incomplete wall-time runs like Step 158).
 */
export function resolveDipoleForFrame(
  frames: readonly SimulationFrame[],
  frameIndex: number,
): ResolvedDipole | undefined {
  const exact = frames[frameIndex]?.dipoleDebye;
  if (exact) return { dipole: exact, isEstimated: false };

  let prevIdx = -1;
  for (let i = frameIndex - 1; i >= 0; i -= 1) {
    if (frames[i].dipoleDebye) { prevIdx = i; break; }
  }
  let nextIdx = -1;
  for (let i = frameIndex + 1; i < frames.length; i += 1) {
    if (frames[i].dipoleDebye) { nextIdx = i; break; }
  }

  if (prevIdx !== -1 && nextIdx !== -1) {
    const a = frames[prevIdx].dipoleDebye!;
    const b = frames[nextIdx].dipoleDebye!;
    const t = (frameIndex - prevIdx) / (nextIdx - prevIdx);
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t;
    const z = a.z + (b.z - a.z) * t;
    return {
      dipole: { x, y, z, total: Math.hypot(x, y, z) },
      isEstimated: true,
    };
  }
  if (prevIdx !== -1) return { dipole: frames[prevIdx].dipoleDebye!, isEstimated: true };
  if (nextIdx !== -1) return { dipole: frames[nextIdx].dipoleDebye!, isEstimated: true };
  return undefined;
}

export interface DipoleVectorVisual {
  readonly update: (frame: SimulationFrame) => void;
  readonly setVisible: (visible: boolean) => void;
  readonly dispose: () => void;
}

export function createDipoleVectorVisual(
  scene: THREE.Scene,
  initialFrame: SimulationFrame,
  allFrames: readonly SimulationFrame[] = [],
): DipoleVectorVisual {
  const shaftGeo = new THREE.CylinderGeometry(ARROW_SHAFT_RADIUS, ARROW_SHAFT_RADIUS, 1, 12);
  const headGeo = new THREE.ConeGeometry(ARROW_HEAD_RADIUS, ARROW_HEAD_LENGTH, 12);

  const dipoleMat = new THREE.MeshStandardMaterial({
    roughness: 0.4,
    metalness: 0.2,
    emissive: 0x34d399,
    emissiveIntensity: 0.35,
    transparent: true,
    opacity: 1.0,
  });

  const shaft = new THREE.Mesh(shaftGeo, dipoleMat);
  const head = new THREE.Mesh(headGeo, dipoleMat);
  const dipoleGroup = new THREE.Group();
  dipoleGroup.add(shaft, head);
  dipoleGroup.visible = false;
  scene.add(dipoleGroup);

  let visible = false;
  let hasValidDipole = false;

  const update = (frame: SimulationFrame): void => {
    const resolved = frame.dipoleDebye
      ? { dipole: frame.dipoleDebye, isEstimated: false }
      : resolveDipoleForFrame(allFrames, frame.frameIndex);

    if (!resolved || resolved.dipole.total < 0.1 || frame.atoms.length === 0) {
      hasValidDipole = false;
      dipoleGroup.visible = false;
      return;
    }

    hasValidDipole = true;
    const { dipole, isEstimated } = resolved;
    const atoms = frame.atoms;
    const cx = atoms.reduce((s, a) => s + a.x, 0) / atoms.length;
    const cy = atoms.reduce((s, a) => s + a.y, 0) / atoms.length;
    const cz = atoms.reduce((s, a) => s + a.z, 0) / atoms.length;

    scratchDir.set(dipole.x, dipole.y, dipole.z).normalize();
    const totalLen = Math.max(MIN_LENGTH, Math.min(MAX_LENGTH, dipole.total * DIPOLE_SCALE));
    const shaftLen = Math.max(0.5, totalLen - ARROW_HEAD_LENGTH);

    dipoleGroup.position.set(cx, cy, cz);
    shaft.position.copy(scratchDir).multiplyScalar(shaftLen * 0.5);
    shaft.scale.set(1, shaftLen, 1);
    shaft.quaternion.setFromUnitVectors(UP_AXIS, scratchDir);
    head.position.copy(scratchDir).multiplyScalar(shaftLen + ARROW_HEAD_LENGTH * 0.5);
    head.quaternion.setFromUnitVectors(UP_AXIS, scratchDir);

    const hueShift = Math.min(0.33, dipole.total / 120);
    dipoleMat.color.setHSL(0.38 - hueShift, 0.75, 0.58);
    dipoleMat.opacity = isEstimated ? 0.72 : 1.0;
    dipoleGroup.visible = visible;
  };

  const setVisible = (nextVisible: boolean): void => {
    visible = nextVisible;
    dipoleGroup.visible = visible && hasValidDipole;
  };

  const dispose = (): void => {
    scene.remove(dipoleGroup);
    shaftGeo.dispose();
    headGeo.dispose();
    dipoleMat.dispose();
  };

  update(initialFrame);
  return { update, setVisible, dispose };
}
