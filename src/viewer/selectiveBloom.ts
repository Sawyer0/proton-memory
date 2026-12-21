import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { BLOOM_LAYER } from './viewerTypes';

const MIX_VERTEX_SHADER = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const MIX_FRAGMENT_SHADER = `
  uniform sampler2D baseTexture;
  uniform sampler2D bloomTexture;
  varying vec2 vUv;
  void main() {
    gl_FragColor = (texture2D(baseTexture, vUv) + vec4(1.0) * texture2D(bloomTexture, vUv));
  }
`;

export interface SelectiveBloomPipeline {
  readonly render: () => void;
  readonly resize: (width: number, height: number) => void;
  readonly dispose: () => void;
}

/**
 * Dual-composer selective Unreal Bloom matching Three.js's official
 * `webgl_postprocessing_unreal_bloom_selective` pattern: only objects on
 * `BLOOM_LAYER` (the excess-proton host halo and proton marker) bloom.
 */
export function createSelectiveBloomPipeline(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
): SelectiveBloomPipeline {
  const bloomLayer = new THREE.Layers();
  bloomLayer.set(BLOOM_LAYER);

  const darkMaterial = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const savedMaterials = new Map<string, THREE.Material | THREE.Material[]>();
  const savedBackground = new THREE.Color();

  const renderScene = new RenderPass(scene, camera);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(Math.max(1, width), Math.max(1, height)),
    0.85, // strength: soft halo around proton host without blowing out scene
    0.55, // radius
    0.15, // threshold
  );

  const bloomComposer = new EffectComposer(renderer);
  bloomComposer.renderToScreen = false;
  bloomComposer.addPass(renderScene);
  bloomComposer.addPass(bloomPass);

  const mixMaterial = new THREE.ShaderMaterial({
    uniforms: {
      baseTexture: { value: null },
      bloomTexture: { value: bloomComposer.renderTarget2.texture },
    },
    vertexShader: MIX_VERTEX_SHADER,
    fragmentShader: MIX_FRAGMENT_SHADER,
  });

  const mixPass = new ShaderPass(mixMaterial, 'baseTexture');
  mixPass.needsSwap = true;

  const outputPass = new OutputPass();

  const finalComposer = new EffectComposer(renderer);
  finalComposer.addPass(renderScene);
  finalComposer.addPass(mixPass);
  finalComposer.addPass(outputPass);

  const darkenNonBloomed = (obj: THREE.Object3D): void => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && !bloomLayer.test(mesh.layers)) {
      savedMaterials.set(mesh.uuid, mesh.material);
      mesh.material = darkMaterial;
    }
  };

  const restoreMaterial = (obj: THREE.Object3D): void => {
    const mesh = obj as THREE.Mesh;
    const original = savedMaterials.get(mesh.uuid);
    if (original !== undefined) {
      mesh.material = original;
      savedMaterials.delete(mesh.uuid);
    }
  };

  const render = (): void => {
    const prevBg = scene.background;
    if (prevBg instanceof THREE.Color) {
      savedBackground.copy(prevBg);
      scene.background = new THREE.Color(0x000000);
    }
    scene.traverse(darkenNonBloomed);
    bloomComposer.render();
    scene.traverse(restoreMaterial);
    if (prevBg instanceof THREE.Color) {
      scene.background = savedBackground;
    }
    finalComposer.render();
  };

  const resize = (nextWidth: number, nextHeight: number): void => {
    const w = Math.max(1, nextWidth);
    const h = Math.max(1, nextHeight);
    bloomComposer.setSize(w, h);
    bloomPass.resolution.set(w, h);
    finalComposer.setSize(w, h);
  };

  const dispose = (): void => {
    savedMaterials.clear();
    darkMaterial.dispose();
    mixMaterial.dispose();
    bloomPass.dispose();
    outputPass.dispose();
    bloomComposer.renderTarget1.dispose();
    bloomComposer.renderTarget2.dispose();
    finalComposer.renderTarget1.dispose();
    finalComposer.renderTarget2.dispose();
    bloomComposer.dispose();
    finalComposer.dispose();
  };

  return { render, resize, dispose };
}
