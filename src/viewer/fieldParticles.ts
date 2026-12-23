import * as THREE from 'three';
import type { SimulationFrame } from '../domain/types';

const MAX_PARTICLES = 60;
const PARTICLE_SPEED = 0.045;
const PARTICLE_LIFETIME = 180;

interface Particle {
  x: number;
  y: number;
  z: number;
  vz: number;
  age: number;
  alive: boolean;
}

export interface FieldParticleSystem {
  readonly update: (frame: SimulationFrame, deltaTime: number) => void;
  readonly setVisible: (visible: boolean) => void;
  readonly dispose: () => void;
}

/**
 * Particle system showing field flow along the nanotube.
 * Particles drift in field direction with speed proportional to field strength.
 */
export function createFieldParticleSystem(
  scene: THREE.Scene,
  initialFrame: SimulationFrame,
): FieldParticleSystem {
  const particles: Particle[] = [];
  for (let i = 0; i < MAX_PARTICLES; i++) {
    particles.push({ x: 0, y: 0, z: 0, vz: 0, age: 0, alive: false });
  }

  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(MAX_PARTICLES * 3);
  const colors = new Float32Array(MAX_PARTICLES * 3);
  
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.PointsMaterial({
    size: 0.12,
    vertexColors: true,
    transparent: true,
    opacity: 0.7,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geo, mat);
  scene.add(points);

  let visible = true;
  let tubeMinZ = -15;
  let tubeMaxZ = 15;
  let tubeCenterX = 0;
  let tubeCenterY = 0;
  let tubeRadius = 3.5;

  const spawnParticle = (p: Particle, fieldDir: number): void => {
    const angle = Math.random() * Math.PI * 2;
    const r = Math.random() * tubeRadius;
    p.x = tubeCenterX + Math.cos(angle) * r;
    p.y = tubeCenterY + Math.sin(angle) * r;
    p.z = fieldDir > 0 ? tubeMinZ : tubeMaxZ;
    p.vz = fieldDir * PARTICLE_SPEED;
    p.age = 0;
    p.alive = true;
  };

  const update = (frame: SimulationFrame, deltaTime: number): void => {
    const fieldZ = frame.electricFieldZ ?? 0;
    if (Math.abs(fieldZ) < 0.0001) {
      particles.forEach(p => p.alive = false);
      geo.setDrawRange(0, 0);
      return;
    }

    // Update tube bounds
    const oxygens = frame.atoms.filter(a => a.role === 'water_o' || a.atomicNumber === 8);
    if (oxygens.length > 0) {
      tubeMinZ = Math.min(...oxygens.map(a => a.z));
      tubeMaxZ = Math.max(...oxygens.map(a => a.z));
      tubeCenterX = oxygens.reduce((sum, a) => sum + a.x, 0) / oxygens.length;
      tubeCenterY = oxygens.reduce((sum, a) => sum + a.y, 0) / oxygens.length;
    }

    const fieldDir = Math.sign(fieldZ);
    const magnitude = Math.abs(fieldZ);
    const spawnRate = Math.min(0.3, magnitude * 0.5);

    // Update existing particles
    let activeCount = 0;
    particles.forEach((p, i) => {
      if (p.alive) {
        p.z += p.vz * Math.min(deltaTime, 32);
        p.age++;

        // Kill if out of bounds or too old
        if (p.z < tubeMinZ - 2 || p.z > tubeMaxZ + 2 || p.age > PARTICLE_LIFETIME) {
          p.alive = false;
        }
      }

      // Spawn new particles
      if (!p.alive && Math.random() < spawnRate) {
        spawnParticle(p, fieldDir);
      }

      if (p.alive) {
        positions[i * 3] = p.x;
        positions[i * 3 + 1] = p.y;
        positions[i * 3 + 2] = p.z;

        // Color: cyan for +z flow, magenta for -z
        const baseColor = fieldDir > 0 ? [0.22, 0.74, 0.97] : [0.96, 0.45, 0.71];
        const fade = 1 - p.age / PARTICLE_LIFETIME;
        colors[i * 3] = baseColor[0] * fade;
        colors[i * 3 + 1] = baseColor[1] * fade;
        colors[i * 3 + 2] = baseColor[2] * fade;
        
        activeCount++;
      } else {
        colors[i * 3] = 0;
        colors[i * 3 + 1] = 0;
        colors[i * 3 + 2] = 0;
      }
    });

    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
    geo.setDrawRange(0, activeCount);
    points.visible = visible && activeCount > 0;
  };

  const setVisible = (nextVisible: boolean): void => {
    visible = nextVisible;
    points.visible = visible;
  };

  const dispose = (): void => {
    scene.remove(points);
    geo.dispose();
    mat.dispose();
  };

  return { update, setVisible, dispose };
}
