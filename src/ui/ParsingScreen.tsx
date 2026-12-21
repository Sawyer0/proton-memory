import type { ParseProgress, PendingFileDescriptor } from '../state/appStateMachine';

interface ParsingScreenProps {
  readonly pendingFiles: readonly PendingFileDescriptor[];
  readonly progress: ParseProgress | null;
  readonly onCancel: () => void;
}

function formatMb(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(2);
}

export function ParsingScreen({
  pendingFiles,
  progress,
  onCancel,
}: ParsingScreenProps) {
  const fallbackTotal = pendingFiles.reduce((sum, f) => sum + f.size, 0);
  const totalBytes = progress?.totalBytes || fallbackTotal;
  const bytesRead = progress?.bytesRead ?? 0;
  const pct =
    totalBytes > 0 ? Math.min(100, Math.round((bytesRead / totalBytes) * 100)) : 0;

  return (
    <section className="screen-center" aria-labelledby="parsing-heading">
      <div className="panel-card">
        <h2 id="parsing-heading">Parsing Simulation Dataset…</h2>
        <p className="screen-muted">
          Streaming locally inside a dedicated Web Worker so the interface stays
          responsive.
        </p>

        <div
          className="progress-track"
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="progress-fill" style={{ width: `${pct}%` }} />
        </div>

        <dl className="meta-list">
          <dt>Active file</dt>
          <dd>{progress?.fileName ?? pendingFiles[0]?.name ?? 'Initializing…'}</dd>
          <dt>Bytes processed</dt>
          <dd>
            {formatMb(bytesRead)} MB / {formatMb(totalBytes)} MB ({pct}%)
          </dd>
          <dt>Frames extracted</dt>
          <dd>{progress?.framesParsed ?? 0}</dd>
          <dt>Active gate</dt>
          <dd>{progress?.activeGate ?? 'V1'}</dd>
        </dl>

        <div className="button-row">
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </section>
  );
}
