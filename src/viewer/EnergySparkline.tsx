import type { SimulationFrame } from '../domain/types';
import { MILESTONE_OXYGENS } from './viewerTypes';

interface EnergySparklineProps {
  readonly frames: readonly SimulationFrame[];
  readonly currentIndex: number;
  readonly width?: number;
  readonly height?: number;
}

export interface EnergyScale {
  readonly min: number;
  readonly max: number;
  readonly clipped: boolean;
}

/**
 * Computes a readable y-axis range by clipping extreme early optimization
 * spikes (90th percentile) when at least 10 energy samples are present.
 */
export function computeEnergyScale(energies: readonly number[]): EnergyScale {
  const sorted = [...energies].sort((a, b) => a - b);
  const rawMin = sorted[0];
  const rawMax = sorted[sorted.length - 1];

  if (sorted.length < 10) {
    return { min: rawMin, max: rawMax, clipped: false };
  }

  const p90Idx = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * 0.9));
  const p90 = sorted[p90Idx];
  // Require a strong outlier spike (>3x the core range) so real scan/barrier curves stay unclipped.
  const clipped = rawMax - p90 > (p90 - rawMin) * 3.0 && p90 > rawMin;

  return {
    min: rawMin,
    max: clipped ? p90 : rawMax,
    clipped,
  };
}

export function EnergySparkline({
  frames,
  currentIndex,
  width = 280,
  height = 50,
}: EnergySparklineProps) {
  const energyPoints = frames
    .map((f, i) => ({ i, energy: f.energyHartree }))
    .filter((p): p is { i: number; energy: number } => p.energy !== undefined);
  if (energyPoints.length < 2) return null;

  const { min: minE, max: maxE, clipped } = computeEnergyScale(
    energyPoints.map((p) => p.energy),
  );
  const range = maxE - minE || 1;
  const padX = 5;
  const padY = 6;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;
  const maxFrameIdx = Math.max(1, frames.length - 1);

  const xForFrame = (idx: number): number => padX + (idx / maxFrameIdx) * plotW;
  const yForEnergy = (e: number): number => {
    const norm = Math.max(0, Math.min(1, (e - minE) / range));
    return padY + (1 - norm) * plotH;
  };

  const pathData = energyPoints
    .map(
      (p, idx) =>
        `${idx === 0 ? 'M' : 'L'} ${xForFrame(p.i).toFixed(1)},${yForEnergy(p.energy).toFixed(1)}`,
    )
    .join(' ');

  // Only mark the frame where H+ arrives on a milestone oxygen (avoid overlapping yellow bars).
  const milestoneTransitions = energyPoints.filter((p) => {
    const host = frames[p.i]?.proton?.hostOxygenIndex;
    const prevHost = p.i > 0 ? frames[p.i - 1]?.proton?.hostOxygenIndex : undefined;
    return MILESTONE_OXYGENS.includes(host ?? -1) && host !== prevHost;
  });

  const cursorX = xForFrame(Math.max(0, Math.min(currentIndex, frames.length - 1)));
  const currentEnergy = frames[currentIndex]?.energyHartree;
  const cursorY = currentEnergy !== undefined ? yForEnergy(currentEnergy) : null;

  return (
    <svg
      className="energy-sparkline"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      data-clipped={clipped}
      aria-label="Energy plot"
    >
      <text x={width - padX - 1} y={padY + 6} textAnchor="end" fill="rgba(148, 163, 184, 0.72)" fontSize="9" fontWeight="600">E</text>
      <title>
        {clipped
          ? 'SCF energy (early spike clipped so relaxation curve stays visible)'
          : 'SCF energy across frames'}
      </title>
      <line
        x1={padX}
        y1={height - padY}
        x2={width - padX}
        y2={height - padY}
        stroke="rgba(148, 163, 184, 0.2)"
        strokeWidth="1"
      />
      <path d={pathData} fill="none" stroke="#38bdf8" strokeWidth="1.6" strokeLinejoin="round" />
      {milestoneTransitions.map((p) => (
        <circle
          key={p.i}
          cx={xForFrame(p.i)}
          cy={yForEnergy(p.energy)}
          r="3"
          fill="#fde047"
          stroke="#0b0f14"
          strokeWidth="1"
        />
      ))}
      <line
        x1={cursorX}
        y1={padY - 2}
        x2={cursorX}
        y2={height - padY + 2}
        stroke="#f87171"
        strokeWidth="1"
        opacity="0.8"
      />
      {cursorY !== null && (
        <circle cx={cursorX} cy={cursorY} r="2.2" fill="#f87171" />
      )}
    </svg>
  );
}
