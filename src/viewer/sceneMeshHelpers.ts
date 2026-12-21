import * as THREE from 'three';

const UP_AXIS = new THREE.Vector3(0, 1, 0);

export interface InstanceScratch {
  readonly matrix: THREE.Matrix4;
  readonly pos: THREE.Vector3;
  readonly dir: THREE.Vector3;
  readonly quat: THREE.Quaternion;
  readonly scale: THREE.Vector3;
  readonly color: THREE.Color;
}

export function createInstanceScratch(): InstanceScratch {
  return {
    matrix: new THREE.Matrix4(),
    pos: new THREE.Vector3(),
    dir: new THREE.Vector3(),
    quat: new THREE.Quaternion(),
    scale: new THREE.Vector3(),
    color: new THREE.Color(),
  };
}

export function setSphereInstance(
  mesh: THREE.InstancedMesh,
  index: number,
  x: number,
  y: number,
  z: number,
  radius: number,
  scratch: InstanceScratch,
  colorHex?: number,
): void {
  scratch.pos.set(x, y, z);
  scratch.quat.identity();
  scratch.scale.setScalar(radius);
  scratch.matrix.compose(scratch.pos, scratch.quat, scratch.scale);
  mesh.setMatrixAt(index, scratch.matrix);
  if (colorHex !== undefined) {
    scratch.color.setHex(colorHex);
    mesh.setColorAt(index, scratch.color);
  }
}

export function setBondCylinderInstance(
  mesh: THREE.InstancedMesh,
  index: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  radius: number,
  scratch: InstanceScratch,
  color?: THREE.Color,
): void {
  scratch.pos.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
  scratch.dir.set(bx - ax, by - ay, bz - az);
  const length = scratch.dir.length();
  if (length > 1e-5) {
    scratch.dir.divideScalar(length);
    scratch.quat.setFromUnitVectors(UP_AXIS, scratch.dir);
  } else {
    scratch.quat.identity();
  }
  scratch.scale.set(radius, length, radius);
  scratch.matrix.compose(scratch.pos, scratch.quat, scratch.scale);
  mesh.setMatrixAt(index, scratch.matrix);
  if (color) {
    mesh.setColorAt(index, color);
  }
}

export function setArrowConeInstance(
  mesh: THREE.InstancedMesh,
  index: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  scratch: InstanceScratch,
  color: THREE.Color,
): void {
  scratch.dir.set(bx - ax, by - ay, bz - az);
  const length = scratch.dir.length();
  if (length > 1e-5) {
    scratch.dir.divideScalar(length);
    scratch.quat.setFromUnitVectors(UP_AXIS, scratch.dir);
  } else {
    scratch.quat.identity();
  }
  scratch.pos.set(bx, by, bz).addScaledVector(scratch.dir, 0.22);
  scratch.scale.setScalar(1);
  scratch.matrix.compose(scratch.pos, scratch.quat, scratch.scale);
  mesh.setMatrixAt(index, scratch.matrix);
  mesh.setColorAt(index, color);
}
