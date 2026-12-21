import { useCallback, useReducer, useRef, type ChangeEvent } from 'react';
import {
  appStateReducer,
  createInitialAppState,
} from './state/appStateMachine';
import { ErrorScreen } from './ui/ErrorScreen';
import { ParsingScreen } from './ui/ParsingScreen';
import { ReadyWorkspace } from './ui/ReadyWorkspace';
import { UploadScreen } from './ui/UploadScreen';
import './ui/appScreens.css';
import { useDatasetPipeline } from './ui/useDatasetPipeline';

export function App() {
  const [state, dispatch] = useReducer(
    appStateReducer,
    undefined,
    createInitialAppState,
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const viewerDisposeRef = useRef<(() => void) | null>(null);
  const { ingestFiles, terminateWorker } = useDatasetPipeline(dispatch);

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
    dispatch({ type: 'RESET' });
  }, [terminateWorker]);

  const handleSelectFilesClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFileChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const selected = event.target.files ? Array.from(event.target.files) : [];
      if (selected.length > 0) {
        void ingestFiles(selected);
      }
    },
    [ingestFiles],
  );

  const handleFilesDropped = useCallback(
    (files: readonly File[]) => {
      void ingestFiles(files);
    },
    [ingestFiles],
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
          <UploadScreen
            onSelectFilesClick={handleSelectFilesClick}
            onFilesDropped={handleFilesDropped}
          />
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
            onReset={reset}
            onViewerDisposeReady={registerViewerDispose}
          />
        )}
      </main>
    </div>
  );
}
