import type { SimulationFrame } from '../domain/types';
import { oxygenRampColorHex } from './viewerMath';

interface ProtonHopTraceProps {
  readonly frames: readonly SimulationFrame[];
  readonly currentIndex: number;
  readonly onSelectFrame: (frameIndex: number) => void;
  readonly width?: number;
  readonly height?: number;
}

function hexToCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

/**
 * Compact clickable timeline plotting the active hydronium oxygen (O1..O16)
 * across every frame so thermal drift, back-hops, and stalls are visible at a glance.
 */
export function ProtonHopTrace({
  frames,
  currentIndex,
  onSelectFrame,
  width = 280,
  height = 34,
}: ProtonHopTraceProps) {
  const points = frames
    .map((f, i) => ({ i, host: f.proton?.hostOxygenIndex }))
    .filter((p): p is { i: number; host: number } => p.host !== undefined);
  if (points.length < 2) return null;

  const hosts = points.map((p) => p.host);
  const minO = Math.min(...hosts);
  const maxO = Math.max(...hosts);
  const spanO = Math.max(1, maxO - minO);
  const padX = 5;
  const padY = 6;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;
  const maxIdx = Math.max(1, frames.length - 1);

  const xFor = (idx: number): number => padX + (idx / maxIdx) * plotW;
  const yFor = (o: number): number => padY + (1 - (o - minO) / spanO) * plotH;

  const pathData = points
    .map((p, k) => `${k === 0 ? 'M' : 'L'} ${xFor(p.i).toFixed(1)},${yFor(p.host).toFixed(1)}`)
    .join(' ');
  const cursorX = xFor(Math.max(0, Math.min(currentIndex, maxIdx)));
  const activeHost = frames[currentIndex]?.proton?.hostOxygenIndex;

  const handleClick = (e: React.MouseEvent<SVGSVGElement>): void => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left - padX) / (rect.width - padX * 2)));
    onSelectFrame(Math.round(ratio * maxIdx));
  };

  return (
    <svg
      className="proton-hop-trace"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Proton hop trace O${minO} to O${maxO}`}
      onClick={handleClick}
    >
      <text x={padX + 1} y={padY + 6} fill="rgba(148, 163, 184, 0.72)" fontSize="9" fontWeight="600">H⁺</text>
      <path d={pathData} fill="none" stroke="rgba(148, 163, 184, 0.5)" strokeWidth="1.25" />
      {points.map((p) => (
        <circle
          key={p.i}
          cx={xFor(p.i)}
          cy={yFor(p.host)}
          r={p.i === currentIndex ? 3 : 1.7}
          fill={hexToCss(oxygenRampColorHex(p.host))}
        />
      ))}
      <line x1={cursorX} y1={padY - 2} x2={cursorX} y2={height - padY + 2} stroke="#fb7185" strokeWidth="1.2" />
      {activeHost !== undefined && (
        <title>{`Fr ${currentIndex + 1}/${frames.length} · H+ @ O${activeHost} (click to jump)`}</title>
      )}
    </svg>
  );
}
