import type {
  AppState,
  DisplayMode,
  SimulationDataset,
  SortMode,
  ValidationGateId,
  ValidationIssue,
  ValidationResult,
} from '../domain/types';

export interface PendingFileDescriptor {
  readonly name: string;
  readonly size: number;
}

export interface ParseProgress {
  readonly fileName: string;
  readonly bytesRead: number;
  readonly totalBytes: number;
  readonly framesParsed: number;
  readonly activeGate: ValidationGateId | null;
}

export interface WarningFlags {
  readonly v5FieldMismatch: boolean;
  readonly v6ProtonChain: boolean;
  readonly partialUnconverged: boolean;
}

export interface AppMachineState {
  readonly appState: AppState;
  readonly pendingFiles: readonly PendingFileDescriptor[];
  readonly datasets: readonly SimulationDataset[];
  readonly displayMode: DisplayMode | null;
  readonly sortMode: SortMode | null;
  readonly frameIndex: number;
  readonly progress: ParseProgress | null;
  readonly validation: ValidationResult | null;
  readonly validationIssues: readonly ValidationIssue[];
  readonly overriddenPartial: boolean;
  readonly canOverridePartial: boolean;
  readonly warningFlags: WarningFlags;
}

export type AppAction =
  | {
      readonly type: 'UPLOAD_FILES';
      readonly files: readonly PendingFileDescriptor[];
    }
  | {
      readonly type: 'PARSE_PROGRESS';
      readonly progress: ParseProgress;
    }
  | {
      readonly type: 'PARSE_SUCCESS';
      readonly datasets: readonly SimulationDataset[];
      readonly validation: ValidationResult;
      readonly displayMode?: DisplayMode;
      readonly sortMode?: SortMode;
    }
  | {
      readonly type: 'PARSE_FAILURE';
      readonly issues: readonly ValidationIssue[];
    }
  | {
      readonly type: 'VALIDATION_FAIL';
      readonly validation: ValidationResult;
      readonly datasets?: readonly SimulationDataset[];
      readonly displayMode?: DisplayMode;
    }
  | {
      readonly type: 'OVERRIDE_PARTIAL_FRAMES';
    }
  | {
      readonly type: 'RESTORE_SESSION';
      readonly datasets: readonly SimulationDataset[];
      readonly validation: ValidationResult;
      readonly displayMode: DisplayMode;
      readonly sortMode: SortMode;
      readonly overriddenPartial: boolean;
    }
  | {
      readonly type: 'RESET';
    };
