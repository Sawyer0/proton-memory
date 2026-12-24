import type { SimulationFrame } from '../domain/types';
import { EnergySparkline } from './EnergySparkline';
import { ProtonHopTrace } from './ProtonHopTrace';
import {
  computeActiveProtonDistances,
  computeDeltaEKcal,
  computeWaterRmsd,
  isElectronicEnergySeries,
} from './protonGeometryMetrics';
import { isMilestoneOxygen } from './viewerMath';
import {
  PLAYBACK_SPEEDS,
  type CameraPreset,
  type FieldVisualizationOptions,
  type PlaybackSpeed,
  type RepresentationMode,
} from './viewerTypes';
import type { TourTarget } from './walkthroughSteps';

interface ViewerHudProps {
  readonly frame: SimulationFrame;
  readonly frames: readonly SimulationFrame[];
  readonly frameIndex: number;
  readonly totalFrames: number;
  readonly showWaterOnlyBadge: boolean;
  readonly isPartialOrUnconverged: boolean;
  readonly repMode: RepresentationMode;
  readonly showArrows: boolean;
  readonly showLabels: boolean;
  readonly fieldOptions: FieldVisualizationOptions;
  readonly hasFieldData: boolean;
  readonly hasDipoleData: boolean;
  readonly hasDriftData: boolean;
  readonly activeTourTarget: TourTarget | null;
  readonly isPlaying: boolean;
  readonly speed: PlaybackSpeed;
  readonly onRepModeChange: (mode: RepresentationMode) => void;
  readonly onToggleArrows: () => void;
  readonly onToggleLabels: () => void;
  readonly onFieldOptionsChange: (options: Partial<FieldVisualizationOptions>) => void;
  readonly onCameraPreset: (preset: CameraPreset) => void;
  readonly onFrameScrub: (nextIndex: number) => void;
  readonly onTogglePlay: () => void;
  readonly onSpeedChange: (speed: PlaybackSpeed) => void;
}

export function ViewerHud({
  frame, frames, frameIndex, totalFrames, showWaterOnlyBadge, isPartialOrUnconverged,
  repMode, showArrows, showLabels, fieldOptions, hasFieldData, hasDipoleData, hasDriftData, activeTourTarget, isPlaying, speed,
  onRepModeChange, onToggleArrows, onToggleLabels, onFieldOptionsChange,
  onCameraPreset, onFrameScrub, onTogglePlay, onSpeedChange,
}: ViewerHudProps) {
  const hostIdx = frame.proton?.hostOxygenIndex;
  const milestoneActive = isMilestoneOxygen(hostIdx);
  const isElectronic = isElectronicEnergySeries(frames);
  const energyUnit = isElectronic ? 'Ha' : 'kcal/mol';
  const deltaEKcal = computeDeltaEKcal(frames, frameIndex);
  const protonDists = computeActiveProtonDistances(frame);
  const drift = computeWaterRmsd(frames[0], frame);

  return (
    <>
      <div className="viewer-banners">
        {isPartialOrUnconverged && (
          <span className="viewer-badge viewer-badge-partial">Partial</span>
        )}
        {showWaterOnlyBadge && (
          <span className="viewer-badge viewer-badge-water">49 atoms</span>
        )}
        {milestoneActive && hostIdx !== undefined && (
          <span className="viewer-badge viewer-badge-milestone">
            H⁺ @ O<sub>{hostIdx}</sub>
          </span>
        )}
      </div>

      <aside className="viewer-readout" aria-label="Frame telemetry" data-tour-active={activeTourTarget === 'readout'}>
        <div className="readout-row">
          <span>Fr {frameIndex + 1}/{totalFrames}</span>
          {frame.energyHartree !== undefined && (
            <span>
              {frame.energyHartree.toFixed(4)} {energyUnit}
              {deltaEKcal !== undefined && ` (${deltaEKcal >= 0 ? '+' : ''}${deltaEKcal.toFixed(2)} kcal)`}
            </span>
          )}
        </div>
        {frame.proton && (
          <div className="readout-row">
            <span>O<sub>{frame.proton.hostOxygenIndex}</sub> · +z:{frame.proton.ohPlusZCount} −z:{frame.proton.ohMinusZCount}</span>
            {protonDists && (
              <span>
                O<sub>{protonDists.primaryOxygenIndex}</sub>–H {protonDists.primaryDist.toFixed(2)}
                {protonDists.secondaryOxygenIndex !== undefined && protonDists.secondaryDist !== undefined
                  ? <> · O<sub>{protonDists.secondaryOxygenIndex}</sub> {protonDists.secondaryDist.toFixed(2)} Å</>
                  : ' Å'}
              </span>
            )}
          </div>
        )}
        {(hasDriftData || frame.gnorm !== undefined) && (
          <div className="readout-row">
            {hasDriftData && <span>Drift {drift.rmsd.toFixed(2)} Å RMSD</span>}
            {frame.gnorm !== undefined && <span>gnorm {frame.gnorm.toFixed(3)}</span>}
          </div>
        )}
        <EnergySparkline frames={frames} currentIndex={frameIndex} />
        <ProtonHopTrace frames={frames} currentIndex={frameIndex} onSelectFrame={onFrameScrub} />
      </aside>

      <div className="viewer-controls-right" data-tour-active={activeTourTarget === 'controls'}>
        <div className="viewer-control-group" role="group" aria-label="Representation">
          {(['atoms', 'bonds', 'atoms_and_bonds'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              className="viewer-btn"
              data-active={repMode === mode}
              onClick={() => onRepModeChange(mode)}
            >
              {mode === 'atoms' ? 'Atoms' : mode === 'bonds' ? 'Bonds' : 'Both'}
            </button>
          ))}
        </div>

        <div className="viewer-control-group" role="group" aria-label="Camera">
          <button type="button" className="viewer-btn" onClick={() => onCameraPreset('axial')}>Axial</button>
          <button type="button" className="viewer-btn" onClick={() => onCameraPreset('side')}>Side</button>
          <button type="button" className="viewer-btn" onClick={() => onCameraPreset('proton')}>Proton</button>
        </div>

        <div className="viewer-control-group" role="group" aria-label="Overlays">
          <button type="button" className="viewer-btn" data-active={showArrows} onClick={onToggleArrows}>Arrows</button>
          <button type="button" className="viewer-btn" data-active={showLabels} onClick={onToggleLabels}>Labels</button>
          {hasDriftData && (
            <button
              type="button"
              className="viewer-btn"
              data-active={Boolean(fieldOptions.showDriftVectors)}
              onClick={() => onFieldOptionsChange({ showDriftVectors: !fieldOptions.showDriftVectors })}
              title="Show water-oxygen thermal drift from Frame 0"
            >
              Drift
            </button>
          )}
        </div>

        {(hasFieldData || hasDipoleData) && (
          <div className="viewer-control-group" role="group" aria-label="Field viz">
            {hasFieldData && (
              <button
                type="button"
                className="viewer-btn"
                data-active={fieldOptions.showFieldVectors || fieldOptions.showFieldParticles}
                onClick={() => {
                  const next = !(fieldOptions.showFieldVectors || fieldOptions.showFieldParticles);
                  onFieldOptionsChange({ showFieldVectors: next, showFieldParticles: next });
                }}
              >
                E-field
              </button>
            )}
            {hasDipoleData && (
              <button
                type="button"
                className="viewer-btn"
                data-active={fieldOptions.showDipoleVector}
                onClick={() => onFieldOptionsChange({ showDipoleVector: !fieldOptions.showDipoleVector })}
              >
                Dipole
              </button>
            )}
          </div>
        )}
      </div>

      <div className="viewer-timeline" role="region" aria-label="Timeline" data-tour-active={activeTourTarget === 'timeline'}>
        <button type="button" className="viewer-btn" onClick={onTogglePlay}>{isPlaying ? '⏸' : '▶'}</button>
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
          aria-label="Speed"
        >
          {PLAYBACK_SPEEDS.map((s) => <option key={s} value={s}>{s}x</option>)}
        </select>
      </div>
    </>
  );
}
