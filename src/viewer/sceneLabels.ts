import type { Scene } from 'three';
import {
  CSS2DObject,
  CSS2DRenderer,
} from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { SimulationFrame } from '../domain/types';
import { isMilestoneOxygen } from './viewerMath';

export interface SceneLabelsManager {
  readonly renderer: CSS2DRenderer;
  readonly update: (frame: SimulationFrame) => void;
  readonly setVisible: (visible: boolean) => void;
  readonly resize: (width: number, height: number) => void;
  readonly dispose: () => void;
}

export function createSceneLabelsManager(
  container: HTMLElement,
  scene: Scene,
  width: number,
  height: number,
): SceneLabelsManager {
  const renderer = new CSS2DRenderer();
  renderer.setSize(Math.max(1, width), Math.max(1, height));
  renderer.domElement.style.position = 'absolute';
  renderer.domElement.style.top = '0';
  renderer.domElement.style.left = '0';
  renderer.domElement.style.pointerEvents = 'none';
  renderer.domElement.style.zIndex = '1';
  renderer.domElement.className = 'proton-wire-label-layer';
  container.appendChild(renderer.domElement);

  const oxygenLabels: CSS2DObject[] = [];
  const oxygenElements: HTMLDivElement[] = [];

  for (let i = 1; i <= 16; i += 1) {
    const el = document.createElement('div');
    el.className = 'wire-css2d-label';
    const obj = new CSS2DObject(el);
    obj.visible = false;
    scene.add(obj);
    oxygenLabels.push(obj);
    oxygenElements.push(el);
  }

  let visible = true;

  const setOxygenLabelContent = (
    el: HTMLDivElement,
    wIdx: number,
    isHost: boolean,
  ): void => {
    const sub = document.createElement('sub');
    sub.textContent = String(wIdx);
    el.replaceChildren(isHost ? 'H⁺ @ O' : 'O', sub);
  };

  const update = (frame: SimulationFrame): void => {
    const oxygens = frame.atoms
      .filter((a) => a.role === 'water_o' || a.atomicNumber === 8)
      .slice()
      .sort((a, b) => (a.waterIndex ?? a.z) - (b.waterIndex ?? b.z));

    const hostIdx = frame.proton?.hostOxygenIndex;

    for (let i = 0; i < oxygenLabels.length; i += 1) {
      const labelObj = oxygenLabels[i];
      const el = oxygenElements[i];
      const atom = oxygens[i];

      if (!atom) {
        labelObj.visible = false;
        continue;
      }

      const wIdx = atom.waterIndex ?? i + 1;
      const isHost = hostIdx === wIdx;
      const isMilestone = isMilestoneOxygen(wIdx);

      labelObj.position.set(atom.x, atom.y + (isHost ? 0.95 : 0.65), atom.z);
      setOxygenLabelContent(el, wIdx, isHost);
      el.dataset.host = isHost ? 'true' : 'false';
      el.dataset.milestone = isMilestone ? 'true' : 'false';
      labelObj.visible = visible;
    }
  };

  const setVisible = (nextVisible: boolean): void => {
    visible = nextVisible;
    for (const labelObj of oxygenLabels) {
      if (!visible) {
        labelObj.visible = false;
      } else if (labelObj.element.textContent) {
        labelObj.visible = true;
      }
    }
    renderer.domElement.style.display = visible ? 'block' : 'none';
  };

  const resize = (nextWidth: number, nextHeight: number): void => {
    renderer.setSize(Math.max(1, nextWidth), Math.max(1, nextHeight));
  };

  const dispose = (): void => {
    for (const labelObj of oxygenLabels) {
      scene.remove(labelObj);
      labelObj.element.remove();
    }
    oxygenLabels.length = 0;
    oxygenElements.length = 0;
    renderer.domElement.remove();
  };

  return { renderer, update, setVisible, resize, dispose };
}
