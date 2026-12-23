import * as THREE from 'three';
import type { SimulationFrame } from '../domain/types';
import {
  createInstanceScratch,
  setArrowConeInstance,
  setBondCylinderInstance,
} from './sceneMeshHelpers';

const RAILS = 4;
const ARROWS_PER_RAIL = 5;
const ARC_SEGMENTS = 18;
const MAX_FIELD_ARROWS = RAILS * ARROWS_PER_RAIL;
const REFERENCE_FIELD_AU = 0.002;
const COLOR_POS_Z = new THREE.Color(0x38bdf8);
const COLOR_NEG_Z = new THREE.Color(0xf472b6);

export interface ElectricFieldVisuals {
  readonly update: (frame: SimulationFrame) => void;
  readonly animate: (deltaTimeMs: number) => void;
  readonly setVisible: (visible: boolean) => void;
  readonly dispose: () => void;
}

/**
 * Renders shaft + arrowhead electric-field vectors and subtle electric arc
 * lines along 4 axial rails outside the nanotube/water radius.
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

  const arcMat = new THREE.LineBasicMaterial({
    color: COLOR_POS_Z,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const arcGeos = Array.from({ length: RAILS }, () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((ARC_SEGMENTS + 1) * 3), 3));
    return g;
  });
  const arcLines = arcGeos.map((g) => {
    const line = new THREE.Line(g, arcMat);
    line.visible = false;
    scene.add(line);
    return line;
  });

  const scratch = createInstanceScratch();
  let visible = false, hasField = false, minZ = -15, maxZ = 15, centerX = 0, centerY = 0, railRadius = 5.8, arcClockMs = 0, pulseSec = 0;

  const rebuildArcs = (): void => {
    for (let rail = 0; rail < RAILS; rail += 1) {
      const angle = (rail * Math.PI * 2) / RAILS + Math.PI / 4;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const tx = -sinA;
      const ty = cosA;
      const arr = arcGeos[rail].attributes.position.array as Float32Array;
      for (let s = 0; s <= ARC_SEGMENTS; s += 1) {
        const u = s / ARC_SEGMENTS;
        const env = Math.sin(u * Math.PI);
        const jitter = (Math.random() - 0.5) * 0.65 * env;
        const radial = (Math.random() - 0.5) * 0.28 * env;
        const r = railRadius + radial;
        arr[s * 3] = centerX + cosA * r + tx * jitter;
        arr[s * 3 + 1] = centerY + sinA * r + ty * jitter;
        arr[s * 3 + 2] = minZ + u * (maxZ - minZ);
      }
      arcGeos[rail].attributes.position.needsUpdate = true;
    }
  };

  const syncVisibility = (): void => {
    const show = visible && hasField && shaftMesh.count > 0;
    shaftMesh.visible = show;
    headMesh.visible = show;
    for (const line of arcLines) line.visible = show;
  };

  const update = (frame: SimulationFrame): void => {
    const fieldZ = frame.electricFieldZ ?? 0;
    if (Math.abs(fieldZ) < 0.0001 || frame.atoms.length === 0) {
      hasField = false;
      shaftMesh.count = 0;
      headMesh.count = 0;
      syncVisibility();
      return;
    }

    minZ = Infinity;
    maxZ = -Infinity;
    let maxRadius = 0;
    let sumX = 0;
    let sumY = 0;
    for (const a of frame.atoms) {
      if (a.z < minZ) minZ = a.z;
      if (a.z > maxZ) maxZ = a.z;
      sumX += a.x;
      sumY += a.y;
    }
    centerX = sumX / frame.atoms.length;
    centerY = sumY / frame.atoms.length;
    for (const a of frame.atoms) {
      const r = Math.hypot(a.x - centerX, a.y - centerY);
      if (r > maxRadius) maxRadius = r;
    }

    railRadius = Math.max(2.6, maxRadius + 1.6);
    // Gaussian Field=Z±N uses the opposite sign to physical force on H+.
    const fieldDir = -Math.sign(fieldZ);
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

    hasField = true;
    shaftMesh.count = count;
    headMesh.count = count;
    shaftMesh.instanceMatrix.needsUpdate = true;
    headMesh.instanceMatrix.needsUpdate = true;
    if (shaftMesh.instanceColor) shaftMesh.instanceColor.needsUpdate = true;
    if (headMesh.instanceColor) headMesh.instanceColor.needsUpdate = true;
    arcMat.color.copy(color);
    rebuildArcs();
    syncVisibility();
  };

  const animate = (deltaTimeMs: number): void => {
    if (!visible || !hasField || deltaTimeMs <= 0) return;
    const dt = Math.min(deltaTimeMs, 50);
    pulseSec += dt / 1000;
    arcClockMs += dt;
    fieldMat.opacity = 0.64 + 0.14 * Math.sin(pulseSec * 4.5);
    arcMat.opacity = 0.3 + 0.24 * Math.abs(Math.sin(pulseSec * 9.0));
    if (arcClockMs >= 65) {
      arcClockMs = 0;
      rebuildArcs();
    }
  };

  const setVisible = (nextVisible: boolean): void => {
    visible = nextVisible;
    syncVisibility();
  };

  const dispose = (): void => {
    scene.remove(shaftMesh, headMesh);
    for (let i = 0; i < RAILS; i += 1) {
      scene.remove(arcLines[i]);
      arcGeos[i].dispose();
    }
    shaftMesh.dispose();
    headMesh.dispose();
    unitCylGeo.dispose();
    unitConeGeo.dispose();
    fieldMat.dispose();
    arcMat.dispose();
  };

  update(initialFrame);
  return { update, animate, setVisible, dispose };
}
