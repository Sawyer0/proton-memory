export type TourTarget =
  | 'scene'
  | 'readout'
  | 'timeline'
  | 'controls'
  | 'topbar'
  | 'guide';

export interface WalkthroughStep {
  readonly id: string;
  readonly target: TourTarget;
  readonly title: string;
  readonly body: string;
}

export const WALKTHROUGH_STORAGE_KEY = 'cnt66-walkthrough-seen';

export const WALKTHROUGH_STEPS: readonly WalkthroughStep[] = [
  {
    id: 'proton-wire',
    target: 'scene',
    title: 'Proton wire (O₁ → O₁₆)',
    body: 'Yellow glow marks the excess proton (H⁺). Drag to rotate, scroll to zoom.',
  },
  {
    id: 'telemetry',
    target: 'readout',
    title: 'Energy, dipole & field',
    body: 'Tracks SCF energy, tube dipole, E_z field, and O-H arrow tilt (+z cyan, -z rose).',
  },
  {
    id: 'playback',
    target: 'timeline',
    title: 'Play the hop',
    body: 'Press Play to watch the proton move. Drag the slider to pause on any frame.',
  },
  {
    id: 'controls',
    target: 'controls',
    title: 'Views & layers',
    body: 'Toggle atoms/bonds, arrows, or labels. Use Focus Proton to zoom onto H+.',
  },
  {
    id: 'topbar',
    target: 'topbar',
    title: 'Sort, save & switch',
    body: 'Set sort order, save locally, reorder files, or upload a new run.',
  },
  {
    id: 'guide-replay',
    target: 'guide',
    title: 'Legend & replay',
    body: 'Expand the Guide bar above the player anytime for the color key or to replay this tour.',
  },
];

export function hasSeenWalkthrough(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      window.localStorage.getItem(WALKTHROUGH_STORAGE_KEY) === 'true'
    );
  } catch {
    return false;
  }
}

export function markWalkthroughSeen(): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(WALKTHROUGH_STORAGE_KEY, 'true');
    }
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}
