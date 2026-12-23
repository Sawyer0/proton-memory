import * as THREE from 'three';
import type { SimulationFrame } from '../domain/types';
import {
  createInstanceScratch,
  setArrowConeInstance,
  setBondCylinderInstance,
} from './sceneMeshHelpers';

const RAILS = 4;
const ARROWS_PER_RAIL = 5;
const MAX_FIELD_ARROWS = RAILS * ARROWS_PER_RAIL;
const REFERENCE_FIELD_AU = 0.002;
const COLOR_POS_Z = new THREE.Color(0x38bdf8);
const COLOR_NEG_Z = new THREE.Color(0xf472b6);

export interface ElectricFieldVisuals {
  readonly update: (frame: SimulationFrame) => void;
  readonly setVisible: (visible: boolean) => void;
  readonly dispose: () => void;
}

/**
 * Renders full shaft + arrowhead electric-field vectors along 4 axial rails
 * positioned outside the nanotube/water radius so they stay clearly visible.
 */
export function createElectricFieldVisuals(
  scene: THREE.Scene,
  initialFrame: SimulationFrame,
): ElectricFieldVisuals {
  const unitCylGeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1);
  const unitConeGeo = new THREE.ConeGeometry(0.18, 0.56, 12);
  const fieldMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });

  const shaftMesh = new THREE.InstancedMesh(unitCylGeo, fieldMat, MAX_FIELD_ARROWS);
  const headMesh = new THREE.InstancedMesh(unitConeGeo, fieldMat, MAX_FIELD_ARROWS);
  shaftMesh.visible = false;
  headMesh.visible = false;
  scene.add(shaftMesh, headMesh);

  const scratch = createInstanceScratch();
  let visible = false;

  const update = (frame: SimulationFrame): void => {
    const fieldZ = frame.electricFieldZ ?? 0;
    if (Math.abs(fieldZ) < 0.0001 || frame.atoms.length === 0) {
      shaftMesh.count = 0;
      headMesh.count = 0;
      shaftMesh.visible = false;
      headMesh.visible = false;
      return;
    }

    let minZ = Infinity;
    let maxZ = -Infinity;
    let maxRadius = 0;
    let sumX = 0;
    let sumY = 0;
    for (const a of frame.atoms) {
      if (a.z < minZ) minZ = a.z;
      if (a.z > maxZ) maxZ = a.z;
      sumX += a.x;
      sumY += a.y;
    }
    const centerX = sumX / frame.atoms.length;
    const centerY = sumY / frame.atoms.length;
    for (const a of frame.atoms) {
      const r = Math.hypot(a.x - centerX, a.y - centerY);
      if (r > maxRadius) maxRadius = r;
    }

    // Place arrows cleanly outside the outer shell (CNT ~4.1 A -> rail at ~5.8 A).
    const railRadius = Math.max(2.6, maxRadius + 1.6);
    const fieldDir = Math.sign(fieldZ);
    const normMag = Math.abs(fieldZ) / REFERENCE_FIELD_AU;
    const shaftLength = Math.max(1.8, Math.min(3.6, normMag * 2.4));
    const color = fieldDir > 0 ? COLOR_POS_Z : COLOR_NEG_Z;
    const spanZ = Math.max(10, maxZ - minZ);
    const stepZ = spanZ / ARROWS_PER_RAIL;

    let count = 0;
    for (let rail = 0; rail < RAILS; rail += 1) {
      const angle = (rail * Math.PI * 2) / RAILS + Math.PI / 4;
      const rx = centerX + Math.cos(angle) * railRadius;
      const ry = centerY + Math.sin(angle) * railRadius;

      for (let k = 0; k < ARROWS_PER_RAIL && count < MAX_FIELD_ARROWS; k += 1) {
        const midZ = minZ + stepZ * (k + 0.5);
        const startZ = midZ - fieldDir * shaftLength * 0.5;
        const endZ = midZ + fieldDir * shaftLength * 0.5;

        setBondCylinderInstance(shaftMesh, count, rx, ry, startZ, rx, ry, endZ, 0.055, scratch, color);
        setArrowConeInstance(headMesh, count, rx, ry, startZ, rx, ry, endZ, scratch, color);
        count += 1;
      }
    }

    shaftMesh.count = count;
    headMesh.count = count;
    shaftMesh.instanceMatrix.needsUpdate = true;
    headMesh.instanceMatrix.needsUpdate = true;
    if (shaftMesh.instanceColor) shaftMesh.instanceColor.needsUpdate = true;
    if (headMesh.instanceColor) headMesh.instanceColor.needsUpdate = true;
    shaftMesh.visible = visible && count > 0;
    headMesh.visible = visible && count > 0;
  };

  const setVisible = (nextVisible: boolean): void => {
    visible = nextVisible;
    const show = visible && shaftMesh.count > 0;
    shaftMesh.visible = show;
    headMesh.visible = show;
  };

  const dispose = (): void => {
    scene.remove(shaftMesh, headMesh);
    shaftMesh.dispose();
    headMesh.dispose();
    unitCylGeo.dispose();
    unitConeGeo.dispose();
    fieldMat.dispose();
  };

  update(initialFrame);
  return { update, setVisible, dispose };
}
