import type { SimulationFrame } from '../domain/types';
import { MILESTONE_OXYGENS } from './viewerTypes';

interface EnergySparklineProps {
  readonly frames: readonly SimulationFrame[];
  readonly currentIndex: number;
  readonly width?: number;
  readonly height?: number;
}

export function EnergySparkline({
  frames,
  currentIndex,
  width = 280,
  height = 48,
}: EnergySparklineProps) {
  const energyPoints = frames
    .map((f, i) => ({ i, energy: f.energyHartree }))
    .filter((p): p is { i: number; energy: number } => p.energy !== undefined);
  if (energyPoints.length < 2) return null;

  const energies = energyPoints.map((p) => p.energy);
  const minE = Math.min(...energies);
  const maxE = Math.max(...energies);
  const range = maxE - minE || 1;
  const pad = 4;
  const plotW = width - pad * 2;
  const plotH = height - pad * 2;
  const maxFrameIdx = Math.max(1, frames.length - 1);

  const xForFrame = (idx: number): number => pad + (idx / maxFrameIdx) * plotW;
  const yForEnergy = (e: number): number => pad + (1 - (e - minE) / range) * plotH;

  const pathData = energyPoints
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${xForFrame(p.i).toFixed(1)},${yForEnergy(p.energy).toFixed(1)}`)
    .join(' ');

  const milestonePoints = energyPoints.filter((p) =>
    MILESTONE_OXYGENS.includes(frames[p.i]?.proton?.hostOxygenIndex ?? -1),
  );
  const cursorX = xForFrame(Math.max(0, Math.min(currentIndex, frames.length - 1)));

  return (
    <svg className="energy-sparkline" width={width} height={height} aria-label="Energy plot">
      <path d={pathData} fill="none" stroke="#38bdf8" strokeWidth="1.5" />
      {milestonePoints.map((p) => (
        <circle
          key={p.i}
          cx={xForFrame(p.i)}
          cy={yForEnergy(p.energy)}
          r="2.5"
          fill="#fde047"
        />
      ))}
      <line
        x1={cursorX}
        y1={pad}
        x2={cursorX}
        y2={height - pad}
        stroke="#f87171"
        strokeWidth="1"
        opacity="0.7"
      />
    </svg>
  );
}
