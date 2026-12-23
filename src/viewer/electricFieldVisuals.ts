import * as THREE from 'three';
import type { SimulationFrame } from '../domain/types';
import { createInstanceScratch, setArrowConeInstance } from './sceneMeshHelpers';

const MAX_FIELD_ARROWS = 20;
const ARROW_SPACING_Z = 2.5;
const FIELD_STRENGTH_SCALE = 8.0;

export interface ElectricFieldVisuals {
  readonly update: (frame: SimulationFrame) => void;
  readonly setVisible: (visible: boolean) => void;
  readonly dispose: () => void;
}

/**
 * Visualizes electric field as arrows along the nanotube axis.
 * Arrow direction and color indicate field polarity; arrow length shows magnitude.
 */
export function createElectricFieldVisuals(
  scene: THREE.Scene,
  initialFrame: SimulationFrame,
): ElectricFieldVisuals {
  const unitConeGeo = new THREE.ConeGeometry(0.15, 0.6, 12);
  const fieldMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.75 });
  const fieldArrows = new THREE.InstancedMesh(unitConeGeo, fieldMat, MAX_FIELD_ARROWS);
  
  const scratch = createInstanceScratch();
  let visible = true;

  scene.add(fieldArrows);

  const update = (frame: SimulationFrame): void => {
    const fieldZ = frame.electricFieldZ ?? 0;
    if (Math.abs(fieldZ) < 0.0001) {
      fieldArrows.count = 0;
      return;
    }

    // Find tube bounds
    const oxygens = frame.atoms.filter(a => a.role === 'water_o' || a.atomicNumber === 8);
    if (oxygens.length === 0) {
      fieldArrows.count = 0;
      return;
    }

    const minZ = Math.min(...oxygens.map(a => a.z));
    const maxZ = Math.max(...oxygens.map(a => a.z));
    const centerX = oxygens.reduce((sum, a) => sum + a.x, 0) / oxygens.length;
    const centerY = oxygens.reduce((sum, a) => sum + a.y, 0) / oxygens.length;

    // Field direction: positive field points +z, negative points -z
    const fieldDir = Math.sign(fieldZ);
    const magnitude = Math.abs(fieldZ);
    const arrowLength = Math.min(1.2, magnitude * FIELD_STRENGTH_SCALE);

    // Color: cyan for +z, magenta for -z
    const color = fieldDir > 0 ? new THREE.Color(0x38bdf8) : new THREE.Color(0xf472b6);

    let count = 0;
    for (let z = minZ + ARROW_SPACING_Z; z < maxZ && count < MAX_FIELD_ARROWS; z += ARROW_SPACING_Z) {
      const baseX = centerX;
      const baseY = centerY;
      const tipX = baseX;
      const tipY = baseY;
      const tipZ = z + arrowLength * fieldDir;

      setArrowConeInstance(fieldArrows, count, baseX, baseY, z, tipX, tipY, tipZ, scratch, color);
      count++;
    }

    fieldArrows.count = count;
    fieldArrows.instanceMatrix.needsUpdate = true;
    if (fieldArrows.instanceColor) fieldArrows.instanceColor.needsUpdate = true;
    fieldArrows.visible = visible && count > 0;
  };

  const setVisible = (nextVisible: boolean): void => {
    visible = nextVisible;
    fieldArrows.visible = visible && fieldArrows.count > 0;
  };

  const dispose = (): void => {
    scene.remove(fieldArrows);
    fieldArrows.dispose();
    unitConeGeo.dispose();
    fieldMat.dispose();
  };

  update(initialFrame);
  return { update, setVisible, dispose };
}
