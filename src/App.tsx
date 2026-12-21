import { useCallback, useReducer, useRef, type ChangeEvent } from 'react';
import {
  appStateReducer,
  createInitialAppState,
} from './state/appStateMachine';
import {
  ErrorPlaceholder,
  IdlePlaceholder,
  ParsingPlaceholder,
  ReadyPlaceholder,
} from './ui/PlaceholderScreens';

export function App() {
  const [state, dispatch] = useReducer(
    appStateReducer,
    undefined,
    createInitialAppState,
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const reset = useCallback(() => {
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    dispatch({ type: 'RESET' });
  }, []);

  const handleSelectFilesClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFileChange = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files ? Array.from(event.target.files) : [];
    if (selected.length === 0) {
      return;
    }
    dispatch({
      type: 'UPLOAD_FILES',
      files: selected.map((file) => ({ name: file.name, size: file.size })),
    });
  }, []);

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
          <IdlePlaceholder onSelectFilesClick={handleSelectFilesClick} />
        )}
        {state.appState === 'parsing' && (
          <ParsingPlaceholder state={state} onCancel={reset} />
        )}
        {state.appState === 'error' && (
          <ErrorPlaceholder
            state={state}
            onOverridePartial={handleOverridePartial}
            onReset={reset}
          />
        )}
        {state.appState === 'ready' && (
          <ReadyPlaceholder state={state} onReset={reset} />
        )}
      </main>
    </div>
  );
}
