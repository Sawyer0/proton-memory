import type { AppMachineState } from '../state/appStateMachine';

interface IdlePlaceholderProps {
  readonly onSelectFilesClick: () => void;
}

export function IdlePlaceholder({ onSelectFilesClick }: IdlePlaceholderProps) {
  return (
    <section className="placeholder-card" aria-labelledby="idle-heading">
      <h2 id="idle-heading">Idle — Upload Screen (Placeholder)</h2>
      <p>
        Ready to accept local simulation files (<code>.xyz</code> or Gaussian 16{' '}
        <code>.log</code>). Binary <code>.chk</code> checkpoint files are out of
        scope. Streaming Web Worker parsing is scheduled for Prompts 2–3.
      </p>
      <div className="button-row">
        <button type="button" className="btn btn-primary" onClick={onSelectFilesClick}>
          Select files
        </button>
      </div>
    </section>
  );
}

interface ParsingPlaceholderProps {
  readonly state: AppMachineState;
  readonly onCancel: () => void;
}

export function ParsingPlaceholder({ state, onCancel }: ParsingPlaceholderProps) {
  return (
    <section className="placeholder-card" aria-labelledby="parsing-heading">
      <h2 id="parsing-heading">Parsing — Loading Screen (Placeholder)</h2>
      <p>
        Web Worker streaming progress UI and cancellation wiring will be
        implemented in Prompts 2, 3, and 7.
      </p>
      <dl className="meta-list">
        <dt>Queued files</dt>
        <dd>{state.pendingFiles.map((f) => f.name).join(', ') || 'none'}</dd>
        <dt>Active gate</dt>
        <dd>{state.progress?.activeGate ?? 'pending'}</dd>
        <dt>Frames parsed</dt>
        <dd>{state.progress?.framesParsed ?? 0}</dd>
      </dl>
      <div className="button-row">
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </section>
  );
}

interface ErrorPlaceholderProps {
  readonly state: AppMachineState;
  readonly onOverridePartial: () => void;
  readonly onReset: () => void;
}

export function ErrorPlaceholder({
  state,
  onOverridePartial,
  onReset,
}: ErrorPlaceholderProps) {
  return (
    <section className="placeholder-card" aria-labelledby="error-heading">
      <h2 id="error-heading">Error — Validation Gate Screen (Placeholder)</h2>
      <p>
        Structured V1–V6 error gate cards will be implemented in Prompts 4 and 7.
      </p>
      <dl className="meta-list">
        <dt>Issues</dt>
        <dd>{state.validationIssues.length}</dd>
        <dt>Can override V4</dt>
        <dd>{String(state.canOverridePartial)}</dd>
        <dt>Gates</dt>
        <dd>
          {state.validationIssues.length > 0
            ? state.validationIssues.map((i) => `${i.gateId}:${i.severity}`).join(', ')
            : 'none'}
        </dd>
      </dl>
      <div className="button-row">
        {state.canOverridePartial && (
          <button type="button" className="btn btn-primary" onClick={onOverridePartial}>
            Inspect partial frames anyway
          </button>
        )}
        <button type="button" className="btn" onClick={onReset}>
          Try different files
        </button>
      </div>
    </section>
  );
}

interface ReadyPlaceholderProps {
  readonly state: AppMachineState;
  readonly onReset: () => void;
}

export function ReadyPlaceholder({ state, onReset }: ReadyPlaceholderProps) {
  return (
    <section className="placeholder-card" aria-labelledby="ready-heading">
      <h2 id="ready-heading">Ready — 3D Viewport (Placeholder)</h2>
      <p>
        Interactive Three.js rendering, proton localization visuals, and timeline
        controls will be implemented in Prompts 6 and 7.
      </p>
      <dl className="meta-list">
        <dt>Datasets</dt>
        <dd>{state.datasets.length}</dd>
        <dt>Display mode</dt>
        <dd>{state.displayMode ?? 'unset'}</dd>
        <dt>Sort mode</dt>
        <dd>{state.sortMode ?? 'unset'}</dd>
        <dt>Frame index</dt>
        <dd>{state.frameIndex}</dd>
        <dt>Partial override</dt>
        <dd>{String(state.overriddenPartial)}</dd>
        <dt>V5 warning</dt>
        <dd>{String(state.warningFlags.v5FieldMismatch)}</dd>
        <dt>V6 warning</dt>
        <dd>{String(state.warningFlags.v6ProtonChain)}</dd>
      </dl>
      <div className="button-row">
        <button type="button" className="btn" onClick={onReset}>
          Upload new dataset
        </button>
      </div>
    </section>
  );
}
