import * as THREE from 'three';
import type { SimulationFrame } from '../domain/types';
import { createInstanceScratch, setArrowConeInstance } from './sceneMeshHelpers';

const MAX_FIELD_ARROWS = 20;
const ARROW_SPACING_Z = 2.5;
const REFERENCE_FIELD_AU = 0.002;
const COLOR_POS_Z = new THREE.Color(0x38bdf8);
const COLOR_NEG_Z = new THREE.Color(0xf472b6);

export interface ElectricFieldVisuals {
  readonly update: (frame: SimulationFrame) => void;
  readonly setVisible: (visible: boolean) => void;
  readonly dispose: () => void;
}

/**
 * Visualizes axial electric field as instanced arrows along the nanotube axis.
 * Polarity sets direction and color (+z cyan, -z magenta); length reflects
 * magnitude normalized to the 0.002 a.u. Stampede3 reference field.
 */
export function createElectricFieldVisuals(
  scene: THREE.Scene,
  initialFrame: SimulationFrame,
): ElectricFieldVisuals {
  const unitConeGeo = new THREE.ConeGeometry(0.18, 0.72, 12);
  const fieldMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.78 });
  const fieldArrows = new THREE.InstancedMesh(unitConeGeo, fieldMat, MAX_FIELD_ARROWS);
  fieldArrows.visible = false;

  const scratch = createInstanceScratch();
  let visible = false;

  scene.add(fieldArrows);

  const update = (frame: SimulationFrame): void => {
    const fieldZ = frame.electricFieldZ ?? 0;
    if (Math.abs(fieldZ) < 0.0001) {
      fieldArrows.count = 0;
      fieldArrows.visible = false;
      return;
    }

    const oxygens = frame.atoms.filter((a) => a.role === 'water_o' || a.atomicNumber === 8);
    if (oxygens.length === 0) {
      fieldArrows.count = 0;
      fieldArrows.visible = false;
      return;
    }

    const minZ = Math.min(...oxygens.map((a) => a.z));
    const maxZ = Math.max(...oxygens.map((a) => a.z));
    const centerX = oxygens.reduce((sum, a) => sum + a.x, 0) / oxygens.length;
    const centerY = oxygens.reduce((sum, a) => sum + a.y, 0) / oxygens.length;

    const fieldDir = Math.sign(fieldZ);
    const normMag = Math.abs(fieldZ) / REFERENCE_FIELD_AU;
    const arrowLength = Math.max(0.6, Math.min(2.0, normMag * 1.1));
    const color = fieldDir > 0 ? COLOR_POS_Z : COLOR_NEG_Z;

    let count = 0;
    for (let z = minZ + ARROW_SPACING_Z; z < maxZ && count < MAX_FIELD_ARROWS; z += ARROW_SPACING_Z) {
      setArrowConeInstance(
        fieldArrows,
        count,
        centerX,
        centerY,
        z,
        centerX,
        centerY,
        z + arrowLength * fieldDir,
        scratch,
        color,
      );
      count += 1;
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
