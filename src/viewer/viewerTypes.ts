import type { DisplayMode, SimulationFrame } from '../domain/types';
import type { TourTarget } from './walkthroughSteps';

export type RepresentationMode = 'atoms' | 'bonds' | 'atoms_and_bonds';

export type CameraPreset = 'axial' | 'side' | 'proton';

export type PlaybackSpeed = 0.1 | 0.25 | 0.5 | 1;

export const PLAYBACK_SPEEDS: readonly PlaybackSpeed[] = [0.1, 0.25, 0.5, 1];

export const MILESTONE_OXYGENS: readonly number[] = [5, 8, 12];

export const BLOOM_LAYER = 1;

export interface FieldVisualizationOptions {
  readonly showFieldVectors: boolean;
  readonly showDipoleVector: boolean;
  readonly showFieldParticles: boolean;
  readonly showDriftVectors?: boolean;
  readonly showThermalField?: boolean;
  readonly enableInterpolation: boolean;
}

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface CameraPose {
  readonly position: Vec3;
  readonly target: Vec3;
}

export interface OhBondSegment {
  readonly oxygenPos: Vec3;
  readonly hydrogenPos: Vec3;
  readonly isPlusZ: boolean;
  readonly isExcessProton: boolean;
}

export interface AtomIndexPair {
  readonly a: number;
  readonly b: number;
}

export interface ProtonWireViewerProps {
  readonly frames: readonly SimulationFrame[];
  readonly displayMode: DisplayMode;
  readonly isWaterOnly?: boolean;
  readonly isPartialOrUnconverged?: boolean;
  readonly initialFrameIndex?: number;
  readonly onFrameChange?: (frameIndex: number) => void;
  readonly onDisposeReady?: (dispose: () => void) => void;
  readonly onTourTargetChange?: (target: TourTarget | null) => void;
  readonly replayTourTrigger?: number;
}

export interface SceneController {
  readonly updateFrame: (frame: SimulationFrame) => void;
  readonly setRepresentation: (mode: RepresentationMode) => void;
  readonly setShowArrows: (visible: boolean) => void;
  readonly setShowLabels: (visible: boolean) => void;
  readonly setFieldVisualization: (options: Partial<FieldVisualizationOptions>) => void;
  readonly setPlaying: (playing: boolean) => void;
  readonly applyCameraPreset: (preset: CameraPreset, frame: SimulationFrame) => void;
  readonly dispose: () => void;
}
