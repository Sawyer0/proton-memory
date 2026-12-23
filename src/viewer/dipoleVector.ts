import * as THREE from 'three';
import type { SimulationFrame } from '../domain/types';

const DIPOLE_SCALE = 0.08;
const MIN_LENGTH = 1.6;
const MAX_LENGTH = 8.0;
const ARROW_SHAFT_RADIUS = 0.09;
const ARROW_HEAD_RADIUS = 0.22;
const ARROW_HEAD_LENGTH = 0.55;
const UP_AXIS = new THREE.Vector3(0, 1, 0);
const scratchDir = new THREE.Vector3();

export interface DipoleVectorVisual {
  readonly update: (frame: SimulationFrame) => void;
  readonly setVisible: (visible: boolean) => void;
  readonly dispose: () => void;
}

/**
 * Visualizes molecular dipole moment as a connected 3D arrow centered on the
 * molecule. Direction shows orientation; color shifts with magnitude.
 */
export function createDipoleVectorVisual(
  scene: THREE.Scene,
  initialFrame: SimulationFrame,
): DipoleVectorVisual {
  const shaftGeo = new THREE.CylinderGeometry(ARROW_SHAFT_RADIUS, ARROW_SHAFT_RADIUS, 1, 12);
  const headGeo = new THREE.ConeGeometry(ARROW_HEAD_RADIUS, ARROW_HEAD_LENGTH, 12);

  const dipoleMat = new THREE.MeshStandardMaterial({
    roughness: 0.4,
    metalness: 0.2,
    emissive: 0x34d399,
    emissiveIntensity: 0.35,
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
    const dipole = frame.dipoleDebye;
    if (!dipole || dipole.total < 0.1 || frame.atoms.length === 0) {
      hasValidDipole = false;
      dipoleGroup.visible = false;
      return;
    }

    hasValidDipole = true;
    const atoms = frame.atoms;
    const centerX = atoms.reduce((sum, a) => sum + a.x, 0) / atoms.length;
    const centerY = atoms.reduce((sum, a) => sum + a.y, 0) / atoms.length;
    const centerZ = atoms.reduce((sum, a) => sum + a.z, 0) / atoms.length;

    scratchDir.set(dipole.x, dipole.y, dipole.z).normalize();
    const totalLength = Math.max(MIN_LENGTH, Math.min(MAX_LENGTH, dipole.total * DIPOLE_SCALE));
    const shaftLength = Math.max(0.4, totalLength - ARROW_HEAD_LENGTH);

    // Center the arrow symmetrically on the molecular center, then rotate both
    // shaft and head along `scratchDir` so the cone base meets the shaft tip.
    dipoleGroup.position.set(centerX, centerY, centerZ);
    shaft.position.copy(scratchDir).multiplyScalar(shaftLength * 0.5);
    shaft.scale.set(1, shaftLength, 1);
    shaft.quaternion.setFromUnitVectors(UP_AXIS, scratchDir);

    head.position.copy(scratchDir).multiplyScalar(shaftLength + ARROW_HEAD_LENGTH * 0.5);
    head.quaternion.setFromUnitVectors(UP_AXIS, scratchDir);

    const hueShift = Math.min(0.33, dipole.total / 120);
    dipoleMat.color.setHSL(0.38 - hueShift, 0.75, 0.58);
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
