import type { GaussianTerminationStatus } from '../domain/types';

const STEP_NUMBER_REGEX = /Step\s+number\s+(\d+)/i;
const CONV_MAX_FORCE = /^\s*Maximum\s+Force\s+\S+\s+\S+\s+(YES|NO)\b/i;
const CONV_RMS_FORCE = /^\s*RMS\s+Force\s+\S+\s+\S+\s+(YES|NO)\b/i;
const CONV_MAX_DISP = /^\s*Maximum\s+Displacement\s+\S+\s+\S+\s+(YES|NO)\b/i;
const CONV_RMS_DISP = /^\s*RMS\s+Displacement\s+\S+\s+\S+\s+(YES|NO)\b/i;

export class GaussianStatusTracker {
  private normalTermination = false;
  private errorTermination = false;
  private optimizationCompleted = false;
  private sawConvergenceTable = false;
  private maxForce: boolean | undefined;
  private rmsForce: boolean | undefined;
  private maxDisplacement: boolean | undefined;
  private rmsDisplacement: boolean | undefined;
  private lastStepNumber: number | undefined;

  inspectLine(line: string): void {
    if (/Normal termination of Gaussian 16/i.test(line)) {
      this.normalTermination = true;
      return;
    }
    if (/Error termination/i.test(line)) {
      this.errorTermination = true;
      return;
    }
    if (/Optimization completed\./i.test(line)) {
      this.optimizationCompleted = true;
      return;
    }

    const stepMatch = line.match(STEP_NUMBER_REGEX);
    if (stepMatch) {
      const parsed = Number(stepMatch[1]);
      if (Number.isSafeInteger(parsed) && parsed > 0) {
        this.lastStepNumber = parsed;
      }
      return;
    }

    const mf = line.match(CONV_MAX_FORCE);
    if (mf) {
      this.sawConvergenceTable = true;
      this.maxForce = mf[1].toUpperCase() === 'YES';
      return;
    }
    const rf = line.match(CONV_RMS_FORCE);
    if (rf) {
      this.sawConvergenceTable = true;
      this.rmsForce = rf[1].toUpperCase() === 'YES';
      return;
    }
    const md = line.match(CONV_MAX_DISP);
    if (md) {
      this.sawConvergenceTable = true;
      this.maxDisplacement = md[1].toUpperCase() === 'YES';
      return;
    }
    const rd = line.match(CONV_RMS_DISP);
    if (rd) {
      this.sawConvergenceTable = true;
      this.rmsDisplacement = rd[1].toUpperCase() === 'YES';
    }
  }

  buildStatus(): GaussianTerminationStatus {
    const allYes =
      this.maxForce === true &&
      this.rmsForce === true &&
      this.maxDisplacement === true &&
      this.rmsDisplacement === true;

    const isPartialOrUnconverged = this.errorTermination
      ? false
      : !this.normalTermination ||
        (this.sawConvergenceTable && (!this.optimizationCompleted || !allYes));

    return {
      normalTermination: this.normalTermination,
      errorTermination: this.errorTermination,
      optimizationCompleted: this.optimizationCompleted,
      convergenceCriteriaMet: {
        ...(this.maxForce !== undefined ? { maxForce: this.maxForce } : {}),
        ...(this.rmsForce !== undefined ? { rmsForce: this.rmsForce } : {}),
        ...(this.maxDisplacement !== undefined
          ? { maxDisplacement: this.maxDisplacement }
          : {}),
        ...(this.rmsDisplacement !== undefined
          ? { rmsDisplacement: this.rmsDisplacement }
          : {}),
        allYes,
      },
      isPartialOrUnconverged,
      ...(this.lastStepNumber !== undefined
        ? { lastStepNumber: this.lastStepNumber }
        : {}),
    };
  }
}
