import type { AtomRecord, SimulationFrame } from '../domain/types';
import type { DipoleMoment, OrientationKind } from './gaussianRecordParsers';

interface StepBuffer {
  orientationSource: OrientationKind | null;
  atoms: AtomRecord[] | null;
  energyHartree?: number;
  dipoleDebye?: DipoleMoment;
}

/**
 * Accumulates per-optimization-step metadata and deduplicates `Input` vs.
 * `Standard` orientation blocks within the same step (`Standard` preferred).
 */
export class GaussianFrameAccumulator {
  readonly frames: SimulationFrame[] = [];
  private step: StepBuffer = { orientationSource: null, atoms: null };

  constructor(private readonly fileName: string) {}

  setEnergy(energyHartree: number): void {
    this.step.energyHartree = energyHartree;
  }

  setDipole(dipoleDebye: DipoleMoment): void {
    this.step.dipoleDebye = dipoleDebye;
  }

  commitOrientation(
    kind: OrientationKind,
    atoms: AtomRecord[],
    axialFieldZ?: number,
    rawFieldHeader?: string,
  ): void {
    if (atoms.length === 0) return;

    if (this.step.orientationSource === null) {
      this.step.orientationSource = kind;
      this.step.atoms = atoms;
      return;
    }
    if (
      kind === 'standard' &&
      this.step.orientationSource === 'input' &&
      this.step.energyHartree === undefined
    ) {
      this.step.orientationSource = 'standard';
      this.step.atoms = atoms;
      return;
    }
    if (
      kind === 'input' &&
      this.step.orientationSource === 'standard' &&
      this.step.energyHartree === undefined
    ) {
      return;
    }

    this.flush(axialFieldZ, rawFieldHeader);
    this.step.orientationSource = kind;
    this.step.atoms = atoms;
  }

  flush(axialFieldZ?: number, rawFieldHeader?: string): void {
    if (!this.step.atoms || this.step.atoms.length === 0) return;

    const idx = this.frames.length;
    this.frames.push({
      frameIndex: idx,
      sourceFileName: this.fileName,
      localStepIndex: idx,
      atoms: this.step.atoms,
      ...(this.step.energyHartree !== undefined
        ? { energyHartree: this.step.energyHartree }
        : {}),
      ...(this.step.dipoleDebye !== undefined
        ? { dipoleDebye: this.step.dipoleDebye }
        : {}),
      ...(axialFieldZ !== undefined ? { electricFieldZ: axialFieldZ } : {}),
      ...(rawFieldHeader !== undefined ? { rawFieldHeader } : {}),
    });
    this.step = { orientationSource: null, atoms: null };
  }
}
