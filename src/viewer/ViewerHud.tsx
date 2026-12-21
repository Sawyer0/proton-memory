import type { SimulationFrame } from '../domain/types';
import { isMilestoneOxygen } from './viewerMath';
import {
  PLAYBACK_SPEEDS,
  type CameraPreset,
  type PlaybackSpeed,
  type RepresentationMode,
} from './viewerTypes';
import type { TourTarget } from './walkthroughSteps';

interface ViewerHudProps {
  readonly frame: SimulationFrame;
  readonly frameIndex: number;
  readonly totalFrames: number;
  readonly showWaterOnlyBadge: boolean;
  readonly isPartialOrUnconverged: boolean;
  readonly repMode: RepresentationMode;
  readonly showArrows: boolean;
  readonly showLabels: boolean;
  readonly showGuide: boolean;
  readonly activeTourTarget: TourTarget | null;
  readonly isPlaying: boolean;
  readonly speed: PlaybackSpeed;
  readonly onRepModeChange: (mode: RepresentationMode) => void;
  readonly onToggleArrows: () => void;
  readonly onToggleLabels: () => void;
  readonly onToggleGuide: () => void;
  readonly onCameraPreset: (preset: CameraPreset) => void;
  readonly onFrameScrub: (nextIndex: number) => void;
  readonly onTogglePlay: () => void;
  readonly onSpeedChange: (speed: PlaybackSpeed) => void;
}

export function ViewerHud({
  frame, frameIndex, totalFrames, showWaterOnlyBadge, isPartialOrUnconverged,
  repMode, showArrows, showLabels, showGuide, activeTourTarget, isPlaying, speed,
  onRepModeChange, onToggleArrows, onToggleLabels, onToggleGuide,
  onCameraPreset, onFrameScrub, onTogglePlay, onSpeedChange,
}: ViewerHudProps) {
  const hostIdx = frame.proton?.hostOxygenIndex;
  const milestoneActive = isMilestoneOxygen(hostIdx);

  return (
    <>
      <div className="viewer-banners">
        {isPartialOrUnconverged && (
          <span className="viewer-badge viewer-badge-partial">
            PARTIAL / UNCONVERGED
          </span>
        )}
        {showWaterOnlyBadge && (
          <span className="viewer-badge viewer-badge-water">
            Water-Only Mode (49 atoms — no CNT shell)
          </span>
        )}
        {milestoneActive && hostIdx !== undefined && (
          <span className="viewer-badge viewer-badge-milestone">
            Excess Proton at Milestone O<sub>{hostIdx}</sub>
          </span>
        )}
      </div>

      <aside
        className="viewer-readout"
        aria-label="Frame telemetry"
        data-tour-active={activeTourTarget === 'readout'}
      >
        <div>
          Frame {frameIndex + 1} / {totalFrames} (step {frame.localStepIndex})
        </div>
        <div>Source: {frame.sourceFileName}</div>
        {frame.proton && (
          <div>
            Host: O<sub>{frame.proton.hostOxygenIndex}</sub> | O-H +z:{' '}
            {frame.proton.ohPlusZCount}, -z: {frame.proton.ohMinusZCount}
          </div>
        )}
        {frame.energyHartree !== undefined && (
          <div>SCF: {frame.energyHartree.toFixed(6)} Ha</div>
        )}
        {frame.dipoleDebye && (
          <div>
            Dipole: {frame.dipoleDebye.total.toFixed(3)} D (Z:{' '}
            {frame.dipoleDebye.z.toFixed(3)})
          </div>
        )}
        {frame.electricFieldZ !== undefined && (
          <div>E_z: {frame.electricFieldZ.toFixed(4)} a.u.</div>
        )}
      </aside>

      <div
        className="viewer-controls-right"
        data-tour-active={activeTourTarget === 'controls'}
      >
        <div className="viewer-control-group" role="group" aria-label="Representation">
          {(
            [
              ['atoms', 'Atoms'],
              ['bonds', 'Bonds'],
              ['atoms_and_bonds', 'Atoms + Bonds'],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              className="viewer-btn"
              data-active={repMode === mode}
              onClick={() => onRepModeChange(mode)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="viewer-control-group" role="group" aria-label="Camera presets">
          <button type="button" className="viewer-btn" onClick={() => onCameraPreset('axial')}>
            Axial View
          </button>
          <button type="button" className="viewer-btn" onClick={() => onCameraPreset('side')}>
            Side Profile
          </button>
          <button type="button" className="viewer-btn" onClick={() => onCameraPreset('proton')}>
            Focus Proton
          </button>
        </div>

        <div className="viewer-control-group" role="group" aria-label="Overlays">
          <button
            type="button"
            className="viewer-btn"
            data-active={showArrows}
            onClick={onToggleArrows}
          >
            O-H Arrows
          </button>
          <button type="button" className="viewer-btn" data-active={showLabels} onClick={onToggleLabels}>
            O₁–O₁₆ Labels
          </button>
          <button
            type="button"
            className="viewer-btn"
            data-active={showGuide}
            data-tour-active={activeTourTarget === 'guide'}
            onClick={onToggleGuide}
          >
            ? Guide
          </button>
        </div>
      </div>

      <div
        className="viewer-timeline"
        role="region"
        aria-label="Timeline controls"
        data-tour-active={activeTourTarget === 'timeline'}
      >
        <button type="button" className="viewer-btn" onClick={onTogglePlay}>
          {isPlaying ? 'Pause' : 'Play'}
        </button>
        <input
          type="range"
          className="viewer-slider"
          min={0}
          max={Math.max(0, totalFrames - 1)}
          value={frameIndex}
          disabled={totalFrames <= 1}
          onChange={(e) => onFrameScrub(Number(e.target.value))}
          aria-label="Frame scrubber"
        />
        <select
          className="viewer-speed-select"
          value={speed}
          onChange={(e) => onSpeedChange(Number(e.target.value) as PlaybackSpeed)}
          aria-label="Playback speed"
        >
          {PLAYBACK_SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s}x
            </option>
          ))}
        </select>
      </div>
    </>
  );
}
