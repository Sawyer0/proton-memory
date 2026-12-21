import * as THREE from 'three';
import type { DisplayMode, SimulationFrame } from '../domain/types';
import {
  createInstanceScratch,
  setArrowConeInstance,
  setBondCylinderInstance,
  setSphereInstance,
} from './sceneMeshHelpers';
import {
  computeCntBondPairs,
  computeOhBondSegments,
  oxygenRampColorHex,
} from './viewerMath';
import {
  BLOOM_LAYER,
  type AtomIndexPair,
  type RepresentationMode,
} from './viewerTypes';

const MAX_OXYGENS = 16;
const MAX_WATER_H = 33;
const MAX_OH_BONDS = 48;
const MAX_CNT_C = 374;
const MAX_CNT_H = 24;
const MAX_CNT_BONDS = 1200;

const COLOR_PLUS_Z = new THREE.Color(0x38bdf8);
const COLOR_MINUS_Z = new THREE.Color(0xfb7185);
const COLOR_BOND_OH = new THREE.Color(0xe2e8f0);
const COLOR_BOND_PROTON = new THREE.Color(0xfef08a);

export interface SceneMeshesManager {
  readonly update: (frame: SimulationFrame) => void;
  readonly setRepresentation: (mode: RepresentationMode) => void;
  readonly setShowArrows: (visible: boolean) => void;
  readonly dispose: () => void;
}

export function createSceneMeshesManager(
  scene: THREE.Scene,
  displayMode: DisplayMode,
  firstFrame: SimulationFrame,
): SceneMeshesManager {
  const isFullSystem = displayMode === 'full_system';
  const scratch = createInstanceScratch();
  const disposables: Array<{ dispose: () => void }> = [];

  const unitSphereGeo = new THREE.SphereGeometry(1, 20, 16);
  const unitCylGeo = new THREE.CylinderGeometry(1, 1, 1, 10, 1);
  const unitConeGeo = new THREE.ConeGeometry(0.11, 0.28, 10);
  disposables.push(unitSphereGeo, unitCylGeo, unitConeGeo);

  const oxygenMat = new THREE.MeshStandardMaterial({ roughness: 0.28, metalness: 0.08 });
  const waterHMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.45, metalness: 0.05 });
  const bondMat = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.05 });
  const arrowMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.92 });
  const haloMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.35, depthWrite: false });
  const protonCoreMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
  disposables.push(oxygenMat, waterHMat, bondMat, arrowMat, haloMat, protonCoreMat);

  const oxygenMesh = new THREE.InstancedMesh(unitSphereGeo, oxygenMat, MAX_OXYGENS);
  const waterHMesh = new THREE.InstancedMesh(unitSphereGeo, waterHMat, MAX_WATER_H);
  const ohBondMesh = new THREE.InstancedMesh(unitCylGeo, bondMat, MAX_OH_BONDS);
  const arrowMesh = new THREE.InstancedMesh(unitConeGeo, arrowMat, MAX_OH_BONDS);
  const hostHaloMesh = new THREE.Mesh(unitSphereGeo, haloMat);
  const protonCoreMesh = new THREE.Mesh(unitSphereGeo, protonCoreMat);

  // Only the active excess-proton host halo and core join BLOOM_LAYER for selective bloom.
  hostHaloMesh.layers.enable(BLOOM_LAYER);
  protonCoreMesh.layers.enable(BLOOM_LAYER);
  hostHaloMesh.scale.setScalar(0.92);
  protonCoreMesh.scale.setScalar(0.34);

  scene.add(oxygenMesh, waterHMesh, ohBondMesh, arrowMesh, hostHaloMesh, protonCoreMesh);

  let cntCMesh: THREE.InstancedMesh | null = null;
  let cntHMesh: THREE.InstancedMesh | null = null;
  let cntBondMesh: THREE.InstancedMesh | null = null;
  let cntPairs: readonly AtomIndexPair[] = [];

  if (isFullSystem) {
    const cntMat = new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.2, depthWrite: false });
    const cntWireMat = new THREE.MeshBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.16, depthWrite: false });
    disposables.push(cntMat, cntWireMat);

    cntCMesh = new THREE.InstancedMesh(unitSphereGeo, cntMat, MAX_CNT_C);
    cntHMesh = new THREE.InstancedMesh(unitSphereGeo, cntMat, MAX_CNT_H);
    cntBondMesh = new THREE.InstancedMesh(unitCylGeo, cntWireMat, MAX_CNT_BONDS);
    const initialCnt = firstFrame.atoms.filter((a) => a.role === 'cnt_carbon' || a.role === 'cnt_cap_h');
    cntPairs = computeCntBondPairs(initialCnt).slice(0, MAX_CNT_BONDS);
    scene.add(cntCMesh, cntHMesh, cntBondMesh);
  }

  let repMode: RepresentationMode = 'atoms_and_bonds';
  let arrowsVisible = true;

  const applyVisibility = (): void => {
    const showAtoms = repMode !== 'bonds';
    const showBonds = repMode !== 'atoms';
    oxygenMesh.visible = showAtoms;
    waterHMesh.visible = showAtoms;
    ohBondMesh.visible = showBonds;
    arrowMesh.visible = arrowsVisible;
    if (cntCMesh) cntCMesh.visible = showAtoms;
    if (cntHMesh) cntHMesh.visible = showAtoms;
    if (cntBondMesh) cntBondMesh.visible = showBonds;
  };

  const update = (frame: SimulationFrame): void => {
    const oxygens = frame.atoms
      .filter((a) => a.role === 'water_o' || a.atomicNumber === 8)
      .slice()
      .sort((a, b) => (a.waterIndex ?? a.z) - (b.waterIndex ?? b.z));
    const waterHs = frame.atoms.filter((a) => a.role === 'water_h' || (!isFullSystem && a.atomicNumber === 1));

    oxygenMesh.count = Math.min(oxygens.length, MAX_OXYGENS);
    for (let i = 0; i < oxygenMesh.count; i += 1) {
      const o = oxygens[i];
      const isHost = frame.proton?.hostAtomIndex === o.index;
      setSphereInstance(oxygenMesh, i, o.x, o.y, o.z, isHost ? 0.52 : 0.42, scratch, oxygenRampColorHex(o.waterIndex ?? i + 1));
    }
    oxygenMesh.instanceMatrix.needsUpdate = true;
    if (oxygenMesh.instanceColor) oxygenMesh.instanceColor.needsUpdate = true;

    waterHMesh.count = Math.min(waterHs.length, MAX_WATER_H);
    for (let i = 0; i < waterHMesh.count; i += 1) {
      const h = waterHs[i];
      setSphereInstance(waterHMesh, i, h.x, h.y, h.z, h.index === frame.proton?.excessProtonAtomIndex ? 0.28 : 0.22, scratch);
    }
    waterHMesh.instanceMatrix.needsUpdate = true;

    const segments = computeOhBondSegments(frame);
    const bondCount = Math.min(segments.length, MAX_OH_BONDS);
    ohBondMesh.count = bondCount;
    arrowMesh.count = bondCount;
    for (let i = 0; i < bondCount; i += 1) {
      const s = segments[i];
      setBondCylinderInstance(ohBondMesh, i, s.oxygenPos.x, s.oxygenPos.y, s.oxygenPos.z, s.hydrogenPos.x, s.hydrogenPos.y, s.hydrogenPos.z, s.isExcessProton ? 0.09 : 0.065, scratch, s.isExcessProton ? COLOR_BOND_PROTON : COLOR_BOND_OH);
      setArrowConeInstance(arrowMesh, i, s.oxygenPos.x, s.oxygenPos.y, s.oxygenPos.z, s.hydrogenPos.x, s.hydrogenPos.y, s.hydrogenPos.z, scratch, s.isPlusZ ? COLOR_PLUS_Z : COLOR_MINUS_Z);
    }
    ohBondMesh.instanceMatrix.needsUpdate = true;
    if (ohBondMesh.instanceColor) ohBondMesh.instanceColor.needsUpdate = true;
    arrowMesh.instanceMatrix.needsUpdate = true;
    if (arrowMesh.instanceColor) arrowMesh.instanceColor.needsUpdate = true;

    const hostAtom = frame.atoms.find((a) => a.index === frame.proton?.hostAtomIndex);
    const excessAtom = frame.atoms.find((a) => a.index === frame.proton?.excessProtonAtomIndex);
    hostHaloMesh.visible = hostAtom !== undefined;
    if (hostAtom) hostHaloMesh.position.set(hostAtom.x, hostAtom.y, hostAtom.z);
    protonCoreMesh.visible = excessAtom !== undefined;
    if (excessAtom) protonCoreMesh.position.set(excessAtom.x, excessAtom.y, excessAtom.z);

    if (cntCMesh && cntHMesh && cntBondMesh) {
      const cntC = frame.atoms.filter((a) => a.role === 'cnt_carbon');
      const cntH = frame.atoms.filter((a) => a.role === 'cnt_cap_h');
      const cntAll = frame.atoms.filter((a) => a.role === 'cnt_carbon' || a.role === 'cnt_cap_h');
      cntCMesh.count = Math.min(cntC.length, MAX_CNT_C);
      for (let i = 0; i < cntCMesh.count; i += 1) setSphereInstance(cntCMesh, i, cntC[i].x, cntC[i].y, cntC[i].z, 0.26, scratch);
      cntCMesh.instanceMatrix.needsUpdate = true;
      cntHMesh.count = Math.min(cntH.length, MAX_CNT_H);
      for (let i = 0; i < cntHMesh.count; i += 1) setSphereInstance(cntHMesh, i, cntH[i].x, cntH[i].y, cntH[i].z, 0.16, scratch);
      cntHMesh.instanceMatrix.needsUpdate = true;
      cntBondMesh.count = Math.min(cntPairs.length, MAX_CNT_BONDS);
      for (let i = 0; i < cntBondMesh.count; i += 1) {
        const a = cntAll[cntPairs[i].a];
        const b = cntAll[cntPairs[i].b];
        if (a && b) setBondCylinderInstance(cntBondMesh, i, a.x, a.y, a.z, b.x, b.y, b.z, 0.04, scratch);
      }
      cntBondMesh.instanceMatrix.needsUpdate = true;
    }
    applyVisibility();
  };

  const dispose = (): void => {
    const meshes: THREE.Object3D[] = [oxygenMesh, waterHMesh, ohBondMesh, arrowMesh, hostHaloMesh, protonCoreMesh];
    if (cntCMesh) meshes.push(cntCMesh);
    if (cntHMesh) meshes.push(cntHMesh);
    if (cntBondMesh) meshes.push(cntBondMesh);
    for (const mesh of meshes) {
      scene.remove(mesh);
      if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
    }
    for (const item of disposables) item.dispose();
  };

  return {
    update,
    setRepresentation: (mode) => {
      repMode = mode;
      applyVisibility();
    },
    setShowArrows: (visible) => {
      arrowsVisible = visible;
      applyVisibility();
    },
    dispose,
  };
}
