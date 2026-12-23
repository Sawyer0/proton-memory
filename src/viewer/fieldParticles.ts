import * as THREE from 'three';
import type { SimulationFrame } from '../domain/types';

const MAX_PARTICLES = 60;
const REFERENCE_FIELD_AU = 0.002;
const PARTICLE_LIFETIME_SEC = 4.0;
const BASE_SPEED_A_PER_SEC = 10.0;

interface Particle {
  x: number;
  y: number;
  z: number;
  vz: number;
  ageSec: number;
  alive: boolean;
}

export interface FieldParticleSystem {
  readonly update: (frame: SimulationFrame, deltaTimeMs: number) => void;
  readonly setVisible: (visible: boolean) => void;
  readonly dispose: () => void;
}

/**
 * Particle system showing field flow along the nanotube.
 * Uses compacted vertex buffers so `setDrawRange` never clips live particles.
 */
export function createFieldParticleSystem(scene: THREE.Scene): FieldParticleSystem {
  const particles: Particle[] = Array.from({ length: MAX_PARTICLES }, () => ({
    x: 0,
    y: 0,
    z: 0,
    vz: 0,
    ageSec: 0,
    alive: false,
  }));

  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(MAX_PARTICLES * 3);
  const colors = new Float32Array(MAX_PARTICLES * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.PointsMaterial({
    size: 0.22,
    vertexColors: true,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const points = new THREE.Points(geo, mat);
  points.visible = false;
  scene.add(points);

  let visible = false;
  let tubeMinZ = -15;
  let tubeMaxZ = 15;
  let tubeCenterX = 0;
  let tubeCenterY = 0;
  const tubeRadius = 3.5;

  const spawnParticle = (p: Particle, fieldDir: number, speed: number, randomZ = false): void => {
    const angle = Math.random() * Math.PI * 2;
    const r = Math.random() * tubeRadius;
    p.x = tubeCenterX + Math.cos(angle) * r;
    p.y = tubeCenterY + Math.sin(angle) * r;
    p.z = randomZ ? tubeMinZ + Math.random() * (tubeMaxZ - tubeMinZ) : fieldDir > 0 ? tubeMinZ : tubeMaxZ;
    p.vz = fieldDir * speed;
    p.ageSec = randomZ ? Math.random() * (PARTICLE_LIFETIME_SEC * 0.7) : 0;
    p.alive = true;
  };

  let seeded = false;

  const update = (frame: SimulationFrame, deltaTimeMs: number): void => {
    const fieldZ = frame.electricFieldZ ?? 0;
    if (!visible || Math.abs(fieldZ) < 0.0001) {
      geo.setDrawRange(0, 0);
      points.visible = false;
      return;
    }

    const oxygens = frame.atoms.filter((a) => a.role === 'water_o' || a.atomicNumber === 8);
    if (oxygens.length > 0) {
      tubeMinZ = Math.min(...oxygens.map((a) => a.z));
      tubeMaxZ = Math.max(...oxygens.map((a) => a.z));
      tubeCenterX = oxygens.reduce((sum, a) => sum + a.x, 0) / oxygens.length;
      tubeCenterY = oxygens.reduce((sum, a) => sum + a.y, 0) / oxygens.length;
    }

    const dtSec = Math.min(Math.max(deltaTimeMs, 0), 50) / 1000;
    // Gaussian Field=Z±N uses the opposite sign to physical force on H+.
    const fieldDir = -Math.sign(fieldZ);
    const normField = Math.min(2, Math.abs(fieldZ) / REFERENCE_FIELD_AU);
    const speed = BASE_SPEED_A_PER_SEC + 8 * normField;
    const spawnProb = Math.min(0.45, 0.08 + 0.14 * normField);

    if (!seeded) {
      for (let i = 0; i < 24; i += 1) spawnParticle(particles[i], fieldDir, speed, true);
      seeded = true;
    }
    const baseR = fieldDir > 0 ? 0.22 : 0.96;
    const baseG = fieldDir > 0 ? 0.74 : 0.45;
    const baseB = fieldDir > 0 ? 0.97 : 0.71;

    let activeCount = 0;
    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      const p = particles[i];
      if (p.alive) {
        p.z += p.vz * dtSec;
        p.ageSec += dtSec;
        if (p.z < tubeMinZ - 2 || p.z > tubeMaxZ + 2 || p.ageSec > PARTICLE_LIFETIME_SEC) {
          p.alive = false;
        }
      }
      if (dtSec > 0 && !p.alive && Math.random() < spawnProb) {
        spawnParticle(p, fieldDir, speed);
      }
      if (p.alive) {
        const writeIdx = activeCount * 3;
        positions[writeIdx] = p.x;
        positions[writeIdx + 1] = p.y;
        positions[writeIdx + 2] = p.z;
        const fade = Math.max(0, 1 - p.ageSec / PARTICLE_LIFETIME_SEC);
        colors[writeIdx] = baseR * fade;
        colors[writeIdx + 1] = baseG * fade;
        colors[writeIdx + 2] = baseB * fade;
        activeCount += 1;
      }
    }

    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
    geo.setDrawRange(0, activeCount);
    points.visible = visible && activeCount > 0;
  };

  const setVisible = (nextVisible: boolean): void => {
    visible = nextVisible;
    if (!visible) {
      seeded = false;
      for (const p of particles) p.alive = false;
      geo.setDrawRange(0, 0);
      points.visible = false;
    }
  };

  const dispose = (): void => {
    scene.remove(points);
    geo.dispose();
    mat.dispose();
  };

  return { update, setVisible, dispose };
}
