import type {
  AtomRecord,
  DisplayMode,
  SimulationDataset,
  ValidationGateId,
  ValidationIssue,
  ValidationResult,
  ValidationSeverity,
} from '../domain/types';

export interface FileMetadata {
  readonly name: string;
  readonly size: number;
}

export interface ValidationEngineOutput {
  readonly datasets: readonly SimulationDataset[];
  readonly displayMode: DisplayMode | null;
  readonly validation: ValidationResult;
}

export function distanceSquared3D(a: AtomRecord, b: AtomRecord): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}

export function distance3D(a: AtomRecord, b: AtomRecord): number {
  return Math.sqrt(distanceSquared3D(a, b));
}

export function buildIssue(
  gateId: ValidationGateId,
  severity: ValidationSeverity,
  fileName: string,
  expected: string,
  actual: string,
  message: string,
  frameIndex?: number,
): ValidationIssue {
  return {
    gateId,
    severity,
    fileName,
    expected,
    actual,
    message,
    ...(frameIndex !== undefined ? { frameIndex } : {}),
  };
}

export function summarizeValidation(
  issues: readonly ValidationIssue[],
  overriddenPartial = false,
): ValidationResult {
  const hasHardReject = issues.some((issue) => issue.severity === 'HARD_REJECT');
  const hasSoftBlock = issues.some(
    (issue) => issue.severity === 'SOFT_BLOCK_WITH_OVERRIDE',
  );
  const hasWarnings = issues.some((issue) => issue.severity === 'WARNING');
  const passed = !hasHardReject && (!hasSoftBlock || overriddenPartial);

  return {
    passed,
    hasHardReject,
    hasSoftBlock,
    hasWarnings,
    overriddenPartial,
    issues,
  };
}
