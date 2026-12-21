import type { SavedSessionSummary } from '../ports/datasetCachePort';

interface SavedSessionsListProps {
  readonly sessions: readonly SavedSessionSummary[];
  readonly cacheError: string | null;
  readonly onOpen: (id: string) => void;
  readonly onDelete: (id: string) => void;
  readonly onClearAll: () => void;
}

function formatSavedTime(timestamp: number): string {
  return new Date(timestamp).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function SavedSessionsList({
  sessions,
  cacheError,
  onOpen,
  onDelete,
  onClearAll,
}: SavedSessionsListProps) {
  if (sessions.length === 0 && !cacheError) {
    return null;
  }

  return (
    <section className="saved-panel" aria-labelledby="saved-sessions-heading">
      <header className="saved-header">
        <div>
          <h3 id="saved-sessions-heading">Saved Locally ({sessions.length})</h3>
          <p className="screen-footnote">
            Stored in your browser (IndexedDB) — instant reload, never uploaded.
          </p>
        </div>
        {sessions.length >= 2 && (
          <button type="button" className="btn btn-sm" onClick={onClearAll}>
            Clear all
          </button>
        )}
      </header>

      {cacheError && <p className="saved-error">{cacheError}</p>}

      <ul className="saved-list">
        {sessions.map((session) => (
          <li key={session.id} className="saved-item">
            <div className="saved-item-body">
              <div className="saved-item-title">{session.title}</div>
              <div className="saved-item-meta">
                {session.frameCount} frame{session.frameCount === 1 ? '' : 's'} ·{' '}
                {session.displayMode === 'water_only' ? '49 atoms' : '447 atoms'} ·{' '}
                {formatSavedTime(session.savedAt)}
              </div>
              <div className="saved-badges">
                {session.hasPartialOverride && (
                  <span className="warn-chip warn-chip-partial">PARTIAL</span>
                )}
                {session.hasWarnings && (
                  <span className="warn-chip">Warnings</span>
                )}
              </div>
            </div>
            <div className="saved-item-actions">
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => onOpen(session.id)}
              >
                Open
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onDelete(session.id)}
                aria-label={`Delete saved session ${session.title}`}
              >
                Delete
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
