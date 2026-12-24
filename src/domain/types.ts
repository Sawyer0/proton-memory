export type AppState = 'idle' | 'parsing' | 'error' | 'ready';

export type DisplayMode = 'full_system' | 'water_only';

export type SourceFileFormat = 'xyz' | 'gaussian_log';

export type ValidationGateId = 'V1' | 'V2' | 'V3' | 'V4' | 'V5' | 'V6';

export type ValidationSeverity =
  | 'HARD_REJECT'
  | 'SOFT_BLOCK_WITH_OVERRIDE'
  | 'WARNING';

export type SortMode =
  | 'field_sweep'
  | 'continuation_step'
  | 'natural_filename'
  | 'manual';

export interface AtomRecord {
  readonly index: number;              // 0-based atom index in frame
  readonly element: 'C' | 'H' | 'O' | string;
  readonly atomicNumber: number;       // 6 (C), 1 (H), 8 (O)
  readonly x: number;                  // Angstroms
  readonly y: number;                  // Angstroms
  readonly z: number;                  // Angstroms
  readonly role: 'cnt_carbon' | 'cnt_cap_h' | 'water_o' | 'water_h' | 'unknown';
  readonly waterIndex?: number;        // 1..16 for O1..O16 and assigned hydrogens
}

export interface ProtonLocalization {
  readonly hostOxygenIndex: number;    // 1..16 (e.g., 5, 8, 12)
  readonly hostAtomIndex: number;      // 0-based AtomRecord index of host O
  readonly excessProtonAtomIndex: number;
  readonly ohPlusZCount: number;       // count of O-H bonds oriented along +z
  readonly ohMinusZCount: number;      // count of O-H bonds oriented along -z
  readonly maxOoGapAngstrom: number;   // largest consecutive O-O distance
  readonly ambiguous: boolean;         // true if host assignment is ambiguous (e.g. Zundel-like tie)
}

export interface SimulationFrame {
  readonly frameIndex: number;         // global frame index after stitching
  readonly sourceFileName: string;
  readonly localStepIndex: number;     // step/frame index within source file
  readonly atoms: readonly AtomRecord[];
  readonly energyHartree?: number;     // SCF Done energy (Gaussian .log) or xTB energy
  readonly gnorm?: number;             // Gradient norm from xTB comment lines
  readonly dipoleDebye?: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly total: number;
  };
  readonly electricFieldZ?: number;    // normalized axial E-field in atomic units (signed)
  readonly rawFieldHeader?: string;    // verbatim Field= header string if present
  readonly proton?: ProtonLocalization;
}

export interface GaussianTerminationStatus {
  readonly normalTermination: boolean;
  readonly errorTermination: boolean;
  readonly optimizationCompleted: boolean;
  readonly convergenceCriteriaMet: {
    readonly maxForce?: boolean;
    readonly rmsForce?: boolean;
    readonly maxDisplacement?: boolean;
    readonly rmsDisplacement?: boolean;
    readonly allYes: boolean;
  };
  readonly isPartialOrUnconverged: boolean;
  readonly lastStepNumber?: number;
}

export interface SimulationDataset {
  readonly id: string;
  readonly fileName: string;
  readonly fileSizeBytes: number;
  readonly format: SourceFileFormat;
  readonly displayMode: DisplayMode;
  readonly atomCount: number;
  readonly axialFieldZ?: number;
  readonly fieldLabelFromName?: string;
  readonly fieldSignConventionNote?: string;
  readonly continuationRank?: number;
  readonly gaussianStatus?: GaussianTerminationStatus;
  readonly frames: readonly SimulationFrame[];
  readonly validation: ValidationResult;
}

export interface ValidationIssue {
  readonly gateId: ValidationGateId;
  readonly severity: ValidationSeverity;
  readonly fileName: string;
  readonly expected: string;
  readonly actual: string;
  readonly message: string;            // plain-English explanation
  readonly frameIndex?: number;
}

export interface ValidationResult {
  readonly passed: boolean;            // true when zero HARD_REJECT and zero un-overridden SOFT_BLOCK
  readonly hasHardReject: boolean;
  readonly hasSoftBlock: boolean;      // true if V4 incomplete/wall-time-stopped
  readonly hasWarnings: boolean;
  readonly overriddenPartial: boolean; // set true only after explicit user override
  readonly issues: readonly ValidationIssue[];
}
