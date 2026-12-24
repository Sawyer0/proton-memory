import * as THREE from 'three';
import type { SimulationFrame } from '../domain/types';

export interface ThermalDriftVisuals {
  readonly update: (frame: SimulationFrame) => void;
  readonly setVisible: (visible: boolean) => void;
  readonly dispose: () => void;
}

/**
 * Renders displacement vectors from each water oxygen's Frame-0 anchor
 * position to its current position so thermal drift is visible in 3D.
 */
export function createThermalDriftVisuals(
  scene: THREE.Scene,
  referenceFrame: SimulationFrame,
): ThermalDriftVisuals {
  const refOxygens = referenceFrame.atoms.filter(
    (a) => a.role === 'water_o' || a.atomicNumber === 8,
  );
  const count = refOxygens.length;

  const lineGeo = new THREE.BufferGeometry();
  const linePositions = new Float32Array(Math.max(1, count) * 2 * 3);
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
  const lineMat = new THREE.LineBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const lines = new THREE.LineSegments(lineGeo, lineMat);
  lines.visible = false;
  scene.add(lines);

  const anchorGeo = new THREE.BufferGeometry();
  const anchorPositions = new Float32Array(Math.max(1, count) * 3);
  for (let i = 0; i < count; i += 1) {
    anchorPositions[i * 3] = refOxygens[i].x;
    anchorPositions[i * 3 + 1] = refOxygens[i].y;
    anchorPositions[i * 3 + 2] = refOxygens[i].z;
  }
  anchorGeo.setAttribute('position', new THREE.BufferAttribute(anchorPositions, 3));
  const anchorMat = new THREE.PointsMaterial({
    color: 0xfbbf24,
    size: 0.24,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const anchors = new THREE.Points(anchorGeo, anchorMat);
  anchors.visible = false;
  scene.add(anchors);

  let visible = false;
  let hasDisplacement = false;

  const update = (frame: SimulationFrame): void => {
    if (count === 0) return;
    const curOxygens = frame.atoms.filter(
      (a) => a.role === 'water_o' || a.atomicNumber === 8,
    );
    const n = Math.min(count, curOxygens.length);
    let maxD = 0;
    for (let i = 0; i < n; i += 1) {
      const r = refOxygens[i];
      const c = curOxygens[i];
      const base = i * 6;
      linePositions[base] = r.x;
      linePositions[base + 1] = r.y;
      linePositions[base + 2] = r.z;
      linePositions[base + 3] = c.x;
      linePositions[base + 4] = c.y;
      linePositions[base + 5] = c.z;
      const d = Math.hypot(c.x - r.x, c.y - r.y, c.z - r.z);
      if (d > maxD) maxD = d;
    }
    lineGeo.setDrawRange(0, n * 2);
    lineGeo.attributes.position.needsUpdate = true;
    hasDisplacement = maxD > 0.02;
    const show = visible && hasDisplacement;
    lines.visible = show;
    anchors.visible = show;
  };

  const setVisible = (nextVisible: boolean): void => {
    visible = nextVisible;
    const show = visible && hasDisplacement;
    lines.visible = show;
    anchors.visible = show;
  };

  const dispose = (): void => {
    scene.remove(lines, anchors);
    lineGeo.dispose();
    lineMat.dispose();
    anchorGeo.dispose();
    anchorMat.dispose();
  };

  update(referenceFrame);
  return { update, setVisible, dispose };
}
