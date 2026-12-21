import type { ValidationIssue } from '../domain/types';

interface ErrorScreenProps {
  readonly issues: readonly ValidationIssue[];
  readonly canOverridePartial: boolean;
  readonly onOverridePartial: () => void;
  readonly onReset: () => void;
}

export function ErrorScreen({
  issues,
  canOverridePartial,
  onOverridePartial,
  onReset,
}: ErrorScreenProps) {
  return (
    <section className="screen-center" aria-labelledby="error-heading">
      <div className="panel-card error-panel">
        <h2 id="error-heading">Validation Blocked</h2>
        <p className="screen-muted">
          {canOverridePartial
            ? 'This Gaussian 16 run did not finish normally, but you may override the soft block to inspect its partial frames.'
            : 'One or more fail-closed validation gates rejected this upload batch.'}
        </p>

        <div className="gate-card-list">
          {issues.map((issue, idx) => (
            <article
              key={`${issue.gateId}-${issue.fileName}-${idx}`}
              className="gate-card"
              data-severity={issue.severity}
            >
              <header className="gate-card-header">
                <span className="gate-id">{issue.gateId}</span>
                <span className="severity-badge" data-severity={issue.severity}>
                  {issue.severity}
                </span>
                <span className="gate-file">{issue.fileName}</span>
              </header>
              <dl className="gate-kv">
                <dt>Expected</dt>
                <dd>{issue.expected}</dd>
                <dt>Actual</dt>
                <dd>{issue.actual}</dd>
              </dl>
              <p className="gate-message">{issue.message}</p>
            </article>
          ))}
        </div>

        <div className="button-row">
          {canOverridePartial && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={onOverridePartial}
            >
              Inspect partial frames anyway
            </button>
          )}
          <button type="button" className="btn" onClick={onReset}>
            Try different files
          </button>
        </div>
      </div>
    </section>
  );
}
