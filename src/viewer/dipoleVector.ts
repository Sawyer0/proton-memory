import * as THREE from 'three';
import type { SimulationFrame } from '../domain/types';

const DIPOLE_SCALE = 0.8;
const ARROW_SHAFT_RADIUS = 0.08;
const ARROW_HEAD_RADIUS = 0.16;
const ARROW_HEAD_LENGTH = 0.4;

export interface DipoleVectorVisual {
  readonly update: (frame: SimulationFrame) => void;
  readonly setVisible: (visible: boolean) => void;
  readonly dispose: () => void;
}

/**
 * Visualizes molecular dipole moment as a 3D arrow.
 * Direction shows dipole orientation, color shows magnitude.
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
    emissiveIntensity: 0.3,
  });

  const shaft = new THREE.Mesh(shaftGeo, dipoleMat);
  const head = new THREE.Mesh(headGeo, dipoleMat);
  const dipoleGroup = new THREE.Group();
  dipoleGroup.add(shaft, head);

  scene.add(dipoleGroup);

  let visible = true;

  const update = (frame: SimulationFrame): void => {
    const dipole = frame.dipoleDebye;
    if (!dipole || dipole.total < 0.1) {
      dipoleGroup.visible = false;
      return;
    }

    // Find molecular center
    const atoms = frame.atoms;
    const centerX = atoms.reduce((sum, a) => sum + a.x, 0) / atoms.length;
    const centerY = atoms.reduce((sum, a) => sum + a.y, 0) / atoms.length;
    const centerZ = atoms.reduce((sum, a) => sum + a.z, 0) / atoms.length;

    // Dipole direction and magnitude
    const dir = new THREE.Vector3(dipole.x, dipole.y, dipole.z).normalize();
    const length = Math.min(6, dipole.total * DIPOLE_SCALE);
    const shaftLength = length - ARROW_HEAD_LENGTH;

    // Position shaft and head
    dipoleGroup.position.set(centerX, centerY, centerZ);
    
    shaft.position.set(0, shaftLength / 2, 0);
    shaft.scale.set(1, shaftLength, 1);
    shaft.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);

    head.position.copy(dir).multiplyScalar(shaftLength);
    head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);

    // Color by magnitude
    const hue = Math.min(0.33, dipole.total / 20); // Green to cyan
    dipoleMat.color.setHSL(0.33 - hue, 0.7, 0.6);

    dipoleGroup.visible = visible;
  };

  const setVisible = (nextVisible: boolean): void => {
    visible = nextVisible;
    dipoleGroup.visible = visible;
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
