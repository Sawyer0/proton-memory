import type { SimulationFrame } from '../domain/types';
import { MILESTONE_OXYGENS } from './viewerTypes';

interface EnergySparklineProps {
  readonly frames: readonly SimulationFrame[];
  readonly currentIndex: number;
  readonly width?: number;
  readonly height?: number;
}

export function EnergySparkline({ frames, currentIndex, width = 280, height = 48 }: EnergySparklineProps) {
  const energies = frames.map(f => f.energyHartree).filter((e): e is number => e !== undefined);
  if (energies.length < 2) return null;

  const minE = Math.min(...energies);
  const maxE = Math.max(...energies);
  const range = maxE - minE || 1;
  const pad = 4;
  const plotW = width - pad * 2;
  const plotH = height - pad * 2;

  const points: string[] = [];
  energies.forEach((e, i) => {
    const x = pad + (i / (energies.length - 1)) * plotW;
    const y = pad + (1 - (e - minE) / range) * plotH;
    points.push(i === 0 ? 'M' : 'L');
    points.push(x.toFixed(1) + ',' + y.toFixed(1));
  });

  const milestoneFrames = frames
    .map((f, i) => ({ i, hostIdx: f.proton?.hostOxygenIndex }))
    .filter(f => MILESTONE_OXYGENS.includes(f.hostIdx ?? -1));

  return (
    <svg className="energy-sparkline" width={width} height={height} aria-label="Energy plot">
      <path d={points.join(' ')} fill="none" stroke="#38bdf8" strokeWidth="1.5" />
      {milestoneFrames.map(m => (
        <circle
          key={m.i}
          cx={pad + (m.i / (energies.length - 1)) * plotW}
          cy={height / 2}
          r="2.5"
          fill="#fde047"
        />
      ))}
      <line
        x1={pad + (currentIndex / (energies.length - 1)) * plotW}
        y1={pad}
        x2={pad + (currentIndex / (energies.length - 1)) * plotW}
        y2={height - pad}
        stroke="#f87171"
        strokeWidth="1"
        opacity="0.7"
      />
    </svg>
  );
}
