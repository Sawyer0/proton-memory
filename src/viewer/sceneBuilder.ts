import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { DisplayMode, SimulationFrame } from '../domain/types';
import { createDipoleVectorVisual } from './dipoleVector';
import { createElectricFieldVisuals } from './electricFieldVisuals';
import { createFieldParticleSystem } from './fieldParticles';
import { createSceneLabelsManager } from './sceneLabels';
import { createSceneMeshesManager } from './sceneMeshes';
import { createSelectiveBloomPipeline } from './selectiveBloom';
import { createThermalDriftVisuals } from './thermalDriftVisuals';
import { createThermalFieldVisuals } from './thermalFieldVisuals';
import { computeCameraPose } from './viewerMath';
import type {
  CameraPreset,
  FieldVisualizationOptions,
  RepresentationMode,
  SceneController,
} from './viewerTypes';

export function buildProtonWireScene(
  container: HTMLElement,
  displayMode: DisplayMode,
  initialFrame: SimulationFrame,
  allFrames: readonly SimulationFrame[] = [initialFrame],
): SceneController {
  const width = Math.max(1, container.clientWidth);
  const height = Math.max(1, container.clientHeight);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0f14);

  const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 1000);
  const initialPose = computeCameraPose(initialFrame, 'side');
  camera.position.set(initialPose.position.x, initialPose.position.y, initialPose.position.z);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.target.set(initialPose.target.x, initialPose.target.y, initialPose.target.z);
  controls.update();

  // Balanced three-point lighting for clear water-oxygen depth.
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
  const keyLight = new THREE.DirectionalLight(0xffffff, 0.95);
  keyLight.position.set(18, 22, 16);
  const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.45);
  rimLight.position.set(-16, -8, -14);
  scene.add(ambientLight, keyLight, rimLight);

  const meshes = createSceneMeshesManager(scene, displayMode, initialFrame);
  const labels = createSceneLabelsManager(container, scene, width, height);
  const bloom = createSelectiveBloomPipeline(renderer, scene, camera, width, height);
  const fieldVisuals = createElectricFieldVisuals(scene, initialFrame);
  const dipoleVisual = createDipoleVectorVisual(scene, initialFrame, allFrames);
  const particles = createFieldParticleSystem(scene);
  const driftVisuals = createThermalDriftVisuals(scene, initialFrame);
  const thermalField = createThermalFieldVisuals(scene, initialFrame);
  const fieldOptions: FieldVisualizationOptions = { showFieldVectors: false, showDipoleVector: false, showFieldParticles: false, showDriftVectors: false, showThermalField: false, enableInterpolation: false };

  meshes.update(initialFrame);
  labels.update(initialFrame);

  let lastTime = performance.now();
  let currentFrame = initialFrame;
  let playing = false;

  // Smooth camera transition target (cancelled when user drags OrbitControls).
  let lerpGoalPos: THREE.Vector3 | null = null;
  let lerpGoalTarget: THREE.Vector3 | null = null;
  const onControlStart = (): void => {
    lerpGoalPos = null;
    lerpGoalTarget = null;
  };
  controls.addEventListener('start', onControlStart);

  let disposed = false;
  let rafId = 0;

  const resizeObserver =
    typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver((entries) => {
          if (disposed) return;
          const rect = entries[0]?.contentRect;
          const nextW = Math.max(1, Math.floor(rect?.width ?? container.clientWidth));
          const nextH = Math.max(1, Math.floor(rect?.height ?? container.clientHeight));
          camera.aspect = nextW / nextH;
          camera.updateProjectionMatrix();
          renderer.setSize(nextW, nextH);
          bloom.resize(nextW, nextH);
          labels.resize(nextW, nextH);
        })
      : null;
  resizeObserver?.observe(container);

  const animate = (): void => {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);

    const now = performance.now();
    const deltaTime = now - lastTime;
    lastTime = now;

    if (lerpGoalPos && lerpGoalTarget) {
      camera.position.lerp(lerpGoalPos, 0.12);
      controls.target.lerp(lerpGoalTarget, 0.12);
      if (
        camera.position.distanceTo(lerpGoalPos) < 0.05 &&
        controls.target.distanceTo(lerpGoalTarget) < 0.05
      ) {
        camera.position.copy(lerpGoalPos);
        controls.target.copy(lerpGoalTarget);
        lerpGoalPos = null;
        lerpGoalTarget = null;
      }
    }

    controls.update();
    fieldVisuals.animate(playing ? deltaTime : 0);
    thermalField.animate(playing ? deltaTime : 0);
    particles.update(currentFrame, playing ? deltaTime : 0);
    bloom.render();
    labels.renderer.render(scene, camera);
  };
  rafId = requestAnimationFrame(animate);

  const updateFrame = (frame: SimulationFrame): void => {
    if (disposed) return;
    currentFrame = frame;
    meshes.update(frame);
    labels.update(frame);
    fieldVisuals.update(frame);
    dipoleVisual.update(frame);
    driftVisuals.update(frame);
    thermalField.update(frame);
  };

  const setRepresentation = (mode: RepresentationMode): void => { if (!disposed) meshes.setRepresentation(mode); };
  const setShowArrows = (visible: boolean): void => { if (!disposed) meshes.setShowArrows(visible); };
  const setShowLabels = (visible: boolean): void => { if (!disposed) labels.setVisible(visible); };
  const setPlaying = (nextPlaying: boolean): void => { if (!disposed) playing = nextPlaying; };

  const setFieldVisualization = (options: Partial<FieldVisualizationOptions>): void => {
    if (disposed) return;
    Object.assign(fieldOptions, options);
    fieldVisuals.setVisible(fieldOptions.showFieldVectors);
    dipoleVisual.setVisible(fieldOptions.showDipoleVector);
    particles.setVisible(fieldOptions.showFieldParticles);
    driftVisuals.setVisible(Boolean(fieldOptions.showDriftVectors));
    thermalField.setVisible(Boolean(fieldOptions.showThermalField));
  };

  const applyCameraPreset = (preset: CameraPreset, frame: SimulationFrame): void => {
    if (disposed) return;
    const pose = computeCameraPose(frame, preset);
    lerpGoalPos = new THREE.Vector3(pose.position.x, pose.position.y, pose.position.z);
    lerpGoalTarget = new THREE.Vector3(pose.target.x, pose.target.y, pose.target.z);
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(rafId);
    resizeObserver?.disconnect();
    controls.removeEventListener('start', onControlStart);
    controls.dispose();
    labels.dispose();
    meshes.dispose();
    bloom.dispose();
    fieldVisuals.dispose();
    dipoleVisual.dispose();
    particles.dispose();
    driftVisuals.dispose();
    thermalField.dispose();
    scene.remove(ambientLight, keyLight, rimLight);
    renderer.dispose();
    renderer.domElement.remove();
  };

  return {
    updateFrame,
    setRepresentation,
    setShowArrows,
    setShowLabels,
    setFieldVisualization,
    setPlaying,
    applyCameraPreset,
    dispose,
  };
}
