import { Suspense, lazy, useMemo, useState } from 'react';
import type { DisplayMode, SimulationDataset, SortMode, ValidationIssue } from '../domain/types';
import { sortAndStitchDatasets } from '../sorting/datasetSorter';
import type { WarningFlags } from '../state/appStateMachine';
import { ViewerLegend } from '../viewer/ViewerLegend';
import '../viewer/viewerGuide.css';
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
  readonly validationIssues: readonly ValidationIssue[];
  readonly restoredFromCache: boolean;
  readonly onSaveSession: (orderedDatasets: readonly SimulationDataset[], sortMode: SortMode) => Promise<boolean>;
  readonly onReset: () => void;
  readonly onViewerDisposeReady: (dispose: () => void) => void;
}

const SORT_MODE_LABELS: Readonly<Record<SortMode, string>> = {
  field_sweep: 'Field',
  continuation_step: 'Step',
  natural_filename: 'Name',
  manual: 'Manual',
};

export function ReadyWorkspace({
  datasets, displayMode, initialSortMode, overriddenPartial, warningFlags,
  validationIssues, restoredFromCache, onSaveSession, onReset, onViewerDisposeReady,
}: ReadyWorkspaceProps) {
  const [sortMode, setSortMode] = useState<SortMode>(initialSortMode ?? 'natural_filename');
  const [manualDatasets, setManualDatasets] = useState<readonly SimulationDataset[]>(datasets);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [replayTourTrigger, setReplayTourTrigger] = useState(0);
  const [activeTourTarget, setActiveTourTarget] = useState<TourTarget | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>(restoredFromCache ? 'saved' : 'idle');

  const sorted = useMemo(() => {
    const source = sortMode === 'manual' ? manualDatasets : datasets;
    return sortAndStitchDatasets(source, sortMode);
  }, [datasets, manualDatasets, sortMode]);

  const handleReorder = (reordered: readonly SimulationDataset[]): void => {
    setManualDatasets(reordered);
    setSortMode('manual');
    setSaveState('idle');
  };

  const handleSortModeChange = (nextMode: SortMode): void => {
    if (nextMode === 'manual') {
      setManualDatasets(sorted.datasets);
    }
    setSortMode(nextMode);
    setSaveState('idle');
  };

  const handleSaveClick = async (): Promise<void> => {
    setSaveState('saving');
    const ok = await onSaveSession(sorted.datasets, sortMode);
    setSaveState(ok ? 'saved' : 'idle');
  };

  const chainWarningTooltip = useMemo(() => {
    const details = new Set<string>();
    for (const issue of validationIssues) {
      if (issue.gateId !== 'V6' || issue.severity !== 'WARNING') continue;
      if (/shared proton tie/i.test(issue.actual)) details.add('Proton sits midway between two oxygens during a hop.');
      else if (/O-O gap/i.test(issue.actual)) details.add(`Stretched water chain (${issue.actual}).`);
      else details.add(issue.message);
    }
    return details.size > 0 ? Array.from(details).join(' ') : 'Shared proton or stretched O–O gap along the water wire.';
  }, [validationIssues]);

  const partialTooltip = useMemo(() => {
    const v4 = validationIssues.find((i) => i.gateId === 'V4' && i.severity === 'SOFT_BLOCK_WITH_OVERRIDE');
    const step = v4?.actual.match(/Step\s+\d+/i)?.[0];
    return step ? `Run stopped early (${step}) before converging.` : 'Run stopped before normal termination.';
  }, [validationIssues]);

  const fieldTooltip = useMemo(() => {
    const v5 = validationIssues.find((i) => i.gateId === 'V5' && i.severity === 'WARNING');
    return v5?.message ?? 'Filename field label differs from internal header.';
  }, [validationIssues]);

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
            {displayMode === 'water_only' ? '49 atoms' : '447 atoms'}
          </span>
          {warningFlags.v5FieldMismatch && (
            <span className="warn-chip warn-chip-tooltip" tabIndex={0} data-tooltip={fieldTooltip} aria-label={`Field Mismatch: ${fieldTooltip}`}>
              Field Mismatch
            </span>
          )}
          {warningFlags.v6ProtonChain && (
            <span className="warn-chip warn-chip-tooltip" tabIndex={0} data-tooltip={chainWarningTooltip} aria-label={`Chain Warning: ${chainWarningTooltip}`}>
              Chain Warning
            </span>
          )}
          {overriddenPartial && (
            <span className="warn-chip warn-chip-partial warn-chip-tooltip" tabIndex={0} data-tooltip={partialTooltip} aria-label={`Partial / Unconverged: ${partialTooltip}`}>
              PARTIAL / UNCONVERGED
            </span>
          )}
        </div>

        <div className="ready-actions">
          <button type="button" className="btn btn-sm legend-trigger-btn" data-active={guideOpen} aria-expanded={guideOpen} aria-label="Toggle legend" title="Show legend" onClick={() => setGuideOpen((v) => !v)}>?</button>

          <button type="button" className="btn btn-sm save-icon-btn" data-saved={saveState === 'saved'} disabled={saveState !== 'idle'} onClick={() => void handleSaveClick()} title={saveState === 'saved' ? 'Saved locally' : saveState === 'saving' ? 'Saving…' : 'Save locally'} aria-label={saveState === 'saved' ? 'Saved locally' : saveState === 'saving' ? 'Saving locally' : 'Save locally'}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
              <polyline points="17 21 17 13 7 13 7 21" />
              <polyline points="7 3 7 8 15 8" />
            </svg>
            {saveState === 'saved' && <span className="save-check-badge" aria-hidden="true">✓</span>}
          </button>

          <button type="button" className="btn btn-sm" onClick={() => setDrawerOpen((v) => !v)}>
            {drawerOpen ? 'Hide files' : sorted.datasets.length > 1 ? `Files · ${SORT_MODE_LABELS[sortMode]}` : 'Files'}
          </button>

          <button type="button" className="btn btn-sm" onClick={onReset}>Upload new dataset</button>
        </div>
      </div>

      <ViewerLegend
        open={guideOpen}
        isFullSystem={displayMode === 'full_system'}
        onStartWalkthrough={() => { setGuideOpen(false); setReplayTourTrigger((n) => n + 1); }}
      />

      <div className="ready-stage">
        <div className="ready-viewport">
          <Suspense fallback={<div className="screen-center"><p className="screen-muted">Loading 3D WebGL viewport…</p></div>}>
            <ProtonWireViewer
              frames={sorted.frames}
              displayMode={displayMode}
              isWaterOnly={displayMode === 'water_only'}
              isPartialOrUnconverged={overriddenPartial}
              onDisposeReady={onViewerDisposeReady}
              onTourTargetChange={setActiveTourTarget}
              replayTourTrigger={replayTourTrigger}
            />
          </Suspense>
        </div>
        <SortDrawer
          open={drawerOpen}
          datasets={sorted.datasets}
          sortMode={sortMode}
          onSortModeChange={handleSortModeChange}
          onReorder={handleReorder}
          onClose={() => setDrawerOpen(false)}
        />
      </div>
    </section>
  );
}
