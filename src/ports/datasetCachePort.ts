import type {
  DisplayMode,
  SimulationDataset,
  SortMode,
  ValidationResult,
} from '../domain/types';

export interface SavedSessionSummary {
  readonly id: string;
  readonly title: string;
  readonly fileNames: readonly string[];
  readonly fileSizes: readonly number[];
  readonly displayMode: DisplayMode;
  readonly sortMode: SortMode;
  readonly frameCount: number;
  readonly savedAt: number;
  readonly hasPartialOverride: boolean;
  readonly hasWarnings: boolean;
}

export interface SavedSessionRecord extends SavedSessionSummary {
  readonly datasets: readonly SimulationDataset[];
  readonly validation: ValidationResult;
}

export interface DatasetCachePort {
  listSessions(): Promise<readonly SavedSessionSummary[]>;
  getSession(id: string): Promise<SavedSessionRecord | null>;
  saveSession(record: SavedSessionRecord): Promise<void>;
  deleteSession(id: string): Promise<void>;
  clearAll(): Promise<void>;
}
