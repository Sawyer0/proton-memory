import { useCallback, useReducer, useRef, useState, type ChangeEvent } from 'react';
import type { SimulationDataset, SortMode } from './domain/types';
import {
  appStateReducer,
  createInitialAppState,
} from './state/appStateMachine';
import { ErrorScreen } from './ui/ErrorScreen';
import { ParsingScreen } from './ui/ParsingScreen';
import { ReadyWorkspace } from './ui/ReadyWorkspace';
import { SavedSessionsList } from './ui/SavedSessionsList';
import { UploadScreen } from './ui/UploadScreen';
import './ui/appScreens.css';
import './ui/savedSessions.css';
import './ui/responsive.css';
import { useDatasetPipeline } from './ui/useDatasetPipeline';
import { useSavedSessions } from './ui/useSavedSessions';

export function App() {
  const [state, dispatch] = useReducer(
    appStateReducer,
    undefined,
    createInitialAppState,
  );
  const [restoredFromCache, setRestoredFromCache] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const viewerDisposeRef = useRef<(() => void) | null>(null);
  const { ingestFiles, terminateWorker } = useDatasetPipeline(dispatch);
  const {
    sessions,
    cacheError,
    saveSession,
    openSession,
    deleteSession,
    clearAllSessions,
  } = useSavedSessions();

  const registerViewerDispose = useCallback((dispose: () => void) => {
    viewerDisposeRef.current = dispose;
  }, []);

  const reset = useCallback(() => {
    // Atomic teardown checklist: worker -> GPU resources -> file input -> state.
    terminateWorker();
    viewerDisposeRef.current?.();
    viewerDisposeRef.current = null;
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setRestoredFromCache(false);
    dispatch({ type: 'RESET' });
  }, [terminateWorker]);

  const handleSelectFilesClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFileChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const selected = event.target.files ? Array.from(event.target.files) : [];
      if (selected.length > 0) {
        setRestoredFromCache(false);
        void ingestFiles(selected);
      }
    },
    [ingestFiles],
  );

  const handleFilesDropped = useCallback(
    (files: readonly File[]) => {
      setRestoredFromCache(false);
      void ingestFiles(files);
    },
    [ingestFiles],
  );

  const handleOpenSaved = useCallback(
    async (id: string) => {
      const record = await openSession(id);
      if (!record) return;
      setRestoredFromCache(true);
      dispatch({
        type: 'RESTORE_SESSION',
        datasets: record.datasets,
        validation: record.validation,
        displayMode: record.displayMode,
        sortMode: record.sortMode,
        overriddenPartial: record.hasPartialOverride,
      });
    },
    [openSession],
  );

  const handleSaveSession = useCallback(
    async (orderedDatasets: readonly SimulationDataset[], sortMode: SortMode) => {
      if (!state.validation || !state.displayMode) return false;
      return saveSession(
        orderedDatasets,
        state.validation,
        state.displayMode,
        sortMode,
        state.overriddenPartial,
      );
    },
    [saveSession, state.displayMode, state.overriddenPartial, state.validation],
  );

  const handleOverridePartial = useCallback(() => {
    dispatch({ type: 'OVERRIDE_PARTIAL_FRAMES' });
  }, []);

  return (
    <div className="app-shell">
      <header className="app-header">
        <div>
          <h1 className="app-title">CNT(6,6) Proton-Wire 3D Viewer</h1>
          <p className="app-subtitle">
            100% client-side — simulation files never leave your browser
          </p>
        </div>
        <span className="state-pill" data-state={state.appState}>
          State: {state.appState}
        </span>
      </header>

      <input
        ref={fileInputRef}
        type="file"
        className="sr-only"
        accept=".xyz,.log"
        multiple
        onChange={handleFileChange}
      />

      <main className="placeholder-main">
        {state.appState === 'idle' && (
          <div
            className="idle-stack"
            data-has-saved={sessions.length > 0 || Boolean(cacheError)}
          >
            <UploadScreen
              onSelectFilesClick={handleSelectFilesClick}
              onFilesDropped={handleFilesDropped}
            />
            <SavedSessionsList
              sessions={sessions}
              cacheError={cacheError}
              onOpen={(id) => void handleOpenSaved(id)}
              onDelete={(id) => void deleteSession(id)}
              onClearAll={() => void clearAllSessions()}
            />
          </div>
        )}
        {state.appState === 'parsing' && (
          <ParsingScreen
            pendingFiles={state.pendingFiles}
            progress={state.progress}
            onCancel={reset}
          />
        )}
        {state.appState === 'error' && (
          <ErrorScreen
            issues={state.validationIssues}
            canOverridePartial={state.canOverridePartial}
            onOverridePartial={handleOverridePartial}
            onReset={reset}
          />
        )}
        {state.appState === 'ready' && state.displayMode !== null && (
          <ReadyWorkspace
            datasets={state.datasets}
            displayMode={state.displayMode}
            initialSortMode={state.sortMode}
            overriddenPartial={state.overriddenPartial}
            warningFlags={state.warningFlags}
            restoredFromCache={restoredFromCache}
            onSaveSession={handleSaveSession}
            onReset={reset}
            onViewerDisposeReady={registerViewerDispose}
          />
        )}
      </main>
    </div>
  );
}
