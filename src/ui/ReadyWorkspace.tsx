import { Suspense, lazy, useMemo, useState } from 'react';
import type { DisplayMode, SimulationDataset, SortMode } from '../domain/types';
import { sortAndStitchDatasets } from '../sorting/datasetSorter';
import type { WarningFlags } from '../state/appStateMachine';
import type { TourTarget } from '../viewer/walkthroughSteps';
import { SortDrawer } from './SortDrawer';

const ProtonWireViewer = lazy(() =>
  import('../viewer/ProtonWireViewer').then((mod) => ({
    default: mod.ProtonWireViewer,
  })),
);

interface ReadyWorkspaceProps {
  readonly datasets: readonly SimulationDataset[];
  readonly displayMode: DisplayMode;
  readonly initialSortMode: SortMode | null;
  readonly overriddenPartial: boolean;
  readonly warningFlags: WarningFlags;
  readonly restoredFromCache: boolean;
  readonly onSaveSession: (
    orderedDatasets: readonly SimulationDataset[],
    sortMode: SortMode,
  ) => Promise<boolean>;
  readonly onReset: () => void;
  readonly onViewerDisposeReady: (dispose: () => void) => void;
}

const SORT_OPTIONS: readonly { readonly value: SortMode; readonly label: string }[] = [
  { value: 'field_sweep', label: 'Field Sweep (Fzm → F0 → Fzp)' },
  { value: 'continuation_step', label: 'Continuation / Step' },
  { value: 'natural_filename', label: 'Natural Filename' },
  { value: 'manual', label: 'Manual Order' },
];

export function ReadyWorkspace({
  datasets,
  displayMode,
  initialSortMode,
  overriddenPartial,
  warningFlags,
  restoredFromCache,
  onSaveSession,
  onReset,
  onViewerDisposeReady,
}: ReadyWorkspaceProps) {
  const [sortMode, setSortMode] = useState<SortMode>(
    initialSortMode ?? 'natural_filename',
  );
  const [manualDatasets, setManualDatasets] =
    useState<readonly SimulationDataset[]>(datasets);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeTourTarget, setActiveTourTarget] = useState<TourTarget | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>(
    restoredFromCache ? 'saved' : 'idle',
  );

  const sorted = useMemo(() => {
    const source = sortMode === 'manual' ? manualDatasets : datasets;
    return sortAndStitchDatasets(source, sortMode);
  }, [datasets, manualDatasets, sortMode]);

  const handleReorder = (reordered: readonly SimulationDataset[]): void => {
    setManualDatasets(reordered);
    setSortMode('manual');
    setSaveState('idle');
  };

  const handleSaveClick = async (): Promise<void> => {
    setSaveState('saving');
    const ok = await onSaveSession(sorted.datasets, sortMode);
    setSaveState(ok ? 'saved' : 'idle');
  };

  const title =
    sorted.datasets.length === 1
      ? sorted.datasets[0].fileName
      : `${sorted.datasets.length} datasets stitched`;

  return (
    <section className="ready-workspace" aria-label="3D proton-wire workspace">
      <div
        className="ready-topbar"
        data-tour-active={activeTourTarget === 'topbar'}
      >
        <div className="ready-meta">
          <strong className="ready-title">{title}</strong>
          <span className="ready-count">
            {sorted.frames.length} frame{sorted.frames.length === 1 ? '' : 's'} ·{' '}
            {displayMode === 'water_only' ? '49 atoms' : '447 atoms'}
          </span>
          {warningFlags.v5FieldMismatch && (
            <span className="warn-chip">V5 Field Mismatch</span>
          )}
          {warningFlags.v6ProtonChain && (
            <span className="warn-chip">V6 Chain Warning</span>
          )}
          {overriddenPartial && (
            <span className="warn-chip warn-chip-partial">PARTIAL / UNCONVERGED</span>
          )}
          {restoredFromCache && (
            <span className="saved-chip">Saved locally</span>
          )}
        </div>

        <div className="ready-actions">
          <select
            className="sort-select"
            value={sortMode}
            onChange={(e) => {
              const nextMode = e.target.value as SortMode;
              if (nextMode === 'manual') {
                setManualDatasets(sorted.datasets);
              }
              setSortMode(nextMode);
              setSaveState('idle');
            }}
            aria-label="Sort mode"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="btn btn-sm"
            disabled={saveState === 'saving'}
            onClick={() => void handleSaveClick()}
          >
            {saveState === 'saved'
              ? 'Saved ✓'
              : saveState === 'saving'
                ? 'Saving…'
                : 'Save locally'}
          </button>

          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setDrawerOpen((v) => !v)}
          >
            {drawerOpen ? 'Hide files' : `Files (${sorted.datasets.length})`}
          </button>

          <button type="button" className="btn btn-sm" onClick={onReset}>
            Upload new dataset
          </button>
        </div>
      </div>

      <div className="ready-stage">
        <div className="ready-viewport">
          <Suspense
            fallback={
              <div className="screen-center">
                <p className="screen-muted">Loading 3D WebGL viewport…</p>
              </div>
            }
          >
            <ProtonWireViewer
              frames={sorted.frames}
              displayMode={displayMode}
              isWaterOnly={displayMode === 'water_only'}
              isPartialOrUnconverged={overriddenPartial}
              onDisposeReady={onViewerDisposeReady}
              onTourTargetChange={setActiveTourTarget}
            />
          </Suspense>
        </div>
        <SortDrawer
          open={drawerOpen}
          datasets={sorted.datasets}
          onReorder={handleReorder}
          onClose={() => setDrawerOpen(false)}
        />
      </div>
    </section>
  );
}
