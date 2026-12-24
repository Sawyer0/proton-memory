import * as THREE from 'three';
import type { SimulationFrame } from '../domain/types';

const PARTICLE_COUNT = 64;
const RING_COUNT = 3;
const RING_SEGMENTS = 36;
const COLOR_HEAT_LOW = new THREE.Color(0xf59e0b);
const COLOR_HEAT_HIGH = new THREE.Color(0xfb7185);

export interface ThermalRunInfo {
  readonly isThermal: boolean;
  readonly temperatureK?: number;
}

/**
 * Detects MD / finite-temperature runs from source filenames without inventing
 * a temperature when none is encoded.
 */
export function detectThermalRun(frames: readonly SimulationFrame[]): ThermalRunInfo {
  for (const frame of frames) {
    const name = frame.sourceFileName;
    const tempMatch = name.match(/(?:^|[^a-zA-Z0-9])(\d{2,4})K(?:[^a-zA-Z0-9]|$)/i);
    if (tempMatch) {
      const k = Number(tempMatch[1]);
      if (Number.isFinite(k) && k > 0) return { isThermal: true, temperatureK: k };
    }
    if (/(?:^|[^a-zA-Z])md(?:[^a-zA-Z]|$)/i.test(name)) {
      return { isThermal: true };
    }
  }
  return { isThermal: false };
}

interface HeatParticle { x: number; y: number; z: number; vx: number; vy: number; vz: number; phase: number; }
export interface ThermalFieldVisuals {
  readonly update: (frame: SimulationFrame) => void;
  readonly animate: (deltaTimeMs: number) => void;
  readonly setVisible: (visible: boolean) => void;
  readonly dispose: () => void;
}

/**
 * Renders warm amber/coral Brownian particles and subtle breathing heat rings
 * inside the nanotube to visualize isotropic thermal agitation (paused when playback pauses).
 */
export function createThermalFieldVisuals(
  scene: THREE.Scene,
  initialFrame: SimulationFrame,
): ThermalFieldVisuals {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(PARTICLE_COUNT * 3);
  const colors = new Float32Array(PARTICLE_COUNT * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.PointsMaterial({ size: 0.25, vertexColors: true, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false });
  const points = new THREE.Points(geo, mat);
  points.visible = false;
  scene.add(points);

  const ringMat = new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false });
  const ringGeos = Array.from({ length: RING_COUNT }, () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((RING_SEGMENTS + 1) * 3), 3));
    return g;
  });
  const ringLines = ringGeos.map((g) => {
    const line = new THREE.Line(g, ringMat);
    line.visible = false;
    scene.add(line);
    return line;
  });

  const particles: HeatParticle[] = [];
  const tempColor = new THREE.Color();
  let visible = false;
  let seeded = false;
  let minZ = -15, maxZ = 15, centerX = 0, centerY = 0, ringRadius = 4.6, clockSec = 0;

  const updateBounds = (frame: SimulationFrame): void => {
    const oxygens = frame.atoms.filter((a) => a.role === 'water_o' || a.atomicNumber === 8);
    if (oxygens.length === 0) return;
    minZ = Math.min(...oxygens.map((a) => a.z));
    maxZ = Math.max(...oxygens.map((a) => a.z));
    centerX = oxygens.reduce((s, a) => s + a.x, 0) / oxygens.length;
    centerY = oxygens.reduce((s, a) => s + a.y, 0) / oxygens.length;
    const maxR = Math.max(...frame.atoms.map((a) => Math.hypot(a.x - centerX, a.y - centerY)));
    ringRadius = Math.max(3.2, maxR + 0.55);
  };

  const seedParticles = (): void => {
    particles.length = 0;
    for (let i = 0; i < PARTICLE_COUNT; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 2.8;
      particles.push({
        x: centerX + Math.cos(a) * r,
        y: centerY + Math.sin(a) * r,
        z: minZ + Math.random() * Math.max(10, maxZ - minZ),
        vx: (Math.random() - 0.5) * 1.8,
        vy: (Math.random() - 0.5) * 1.8,
        vz: (Math.random() - 0.5) * 2.4,
        phase: Math.random() * Math.PI * 2,
      });
    }
    seeded = true;
  };

  const writeBuffers = (): void => {
    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      positions[i * 3] = p.x;
      positions[i * 3 + 1] = p.y;
      positions[i * 3 + 2] = p.z;
      const glow = 0.45 + 0.55 * Math.abs(Math.sin(clockSec * 2.8 + p.phase));
      tempColor.copy(COLOR_HEAT_LOW).lerp(COLOR_HEAT_HIGH, glow * 0.65);
      colors[i * 3] = tempColor.r * glow;
      colors[i * 3 + 1] = tempColor.g * glow;
      colors[i * 3 + 2] = tempColor.b * glow;
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;

    const spanZ = Math.max(10, maxZ - minZ);
    for (let rIdx = 0; rIdx < RING_COUNT; rIdx += 1) {
      const zBase = minZ + ((rIdx + 0.5) / RING_COUNT) * spanZ;
      const pulse = 1 + 0.04 * Math.sin(clockSec * 3.4 + rIdx * 2.1);
      const arr = ringGeos[rIdx].attributes.position.array as Float32Array;
      for (let s = 0; s <= RING_SEGMENTS; s += 1) {
        const theta = (s / RING_SEGMENTS) * Math.PI * 2;
        const rad = ringRadius * pulse + 0.08 * Math.sin(theta * 5 + clockSec * 4.5 + rIdx);
        arr[s * 3] = centerX + Math.cos(theta) * rad;
        arr[s * 3 + 1] = centerY + Math.sin(theta) * rad;
        arr[s * 3 + 2] = zBase;
      }
      ringGeos[rIdx].attributes.position.needsUpdate = true;
    }
  };

  const syncVisibility = (): void => {
    points.visible = visible;
    for (const line of ringLines) line.visible = visible;
  };

  const update = (frame: SimulationFrame): void => {
    updateBounds(frame);
    if (!seeded) seedParticles();
    if (visible) writeBuffers();
  };

  const animate = (deltaTimeMs: number): void => {
    if (!visible || deltaTimeMs <= 0) return;
    if (!seeded) seedParticles();
    const dt = Math.min(deltaTimeMs, 50) / 1000;
    clockSec += dt;
    for (const p of particles) {
      p.vx = (p.vx + (Math.random() - 0.5) * 8 * dt) * 0.96;
      p.vy = (p.vy + (Math.random() - 0.5) * 8 * dt) * 0.96;
      p.vz = (p.vz + (Math.random() - 0.5) * 10 * dt) * 0.96;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const r = Math.hypot(p.x - centerX, p.y - centerY);
      if (r > 3.1) { p.vx = -p.vx * 0.6; p.vy = -p.vy * 0.6; }
      if (p.z < minZ - 1 || p.z > maxZ + 1) p.vz = -p.vz * 0.7;
    }
    ringMat.opacity = 0.16 + 0.12 * Math.sin(clockSec * 3.1);
    writeBuffers();
  };

  const setVisible = (nextVisible: boolean): void => {
    visible = nextVisible;
    if (visible && !seeded) seedParticles();
    if (visible) writeBuffers();
    syncVisibility();
  };

  const dispose = (): void => {
    scene.remove(points);
    for (let i = 0; i < RING_COUNT; i += 1) { scene.remove(ringLines[i]); ringGeos[i].dispose(); }
    geo.dispose(); mat.dispose(); ringMat.dispose();
  };

  update(initialFrame);
  return { update, animate, setVisible, dispose };
}
