import type { ValidationIssue, ValidationSeverity } from '../domain/types';

interface ErrorScreenProps {
  readonly issues: readonly ValidationIssue[];
  readonly canOverridePartial: boolean;
  readonly onOverridePartial: () => void;
  readonly onReset: () => void;
}

const SEVERITY_LABEL: Readonly<Record<ValidationSeverity, string>> = {
  HARD_REJECT: 'Blocked',
  SOFT_BLOCK_WITH_OVERRIDE: 'Partial',
  WARNING: 'Warning',
};

function shortIssueSummary(issue: ValidationIssue): string {
  if (issue.gateId === 'V4' && issue.severity === 'SOFT_BLOCK_WITH_OVERRIDE') {
    const step = issue.actual.match(/Step\s+\d+/i)?.[0];
    return step
      ? `Stopped at ${step} before finishing.`
      : 'Run stopped before normal termination.';
  }
  if (issue.gateId === 'V6' && /shared proton tie/i.test(issue.actual)) {
    return 'Proton sits midway between two oxygens during a hop.';
  }
  return issue.message;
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
        <h2 id="error-heading">
          {canOverridePartial ? 'Incomplete Run' : "Can't Load Files"}
        </h2>

        <div className="gate-card-list">
          {issues.map((issue, idx) => (
            <article
              key={`${issue.gateId}-${issue.fileName}-${idx}`}
              className="gate-card"
              data-severity={issue.severity}
            >
              <header className="gate-card-header">
                <span className="severity-badge" data-severity={issue.severity}>
                  {SEVERITY_LABEL[issue.severity]}
                </span>
                <span className="gate-file">{issue.fileName}</span>
              </header>
              <p className="gate-message">{shortIssueSummary(issue)}</p>
              <details className="gate-details">
                <summary>Details</summary>
                <dl className="gate-kv">
                  <dt>Gate</dt>
                  <dd>{issue.gateId}</dd>
                  <dt>Expected</dt>
                  <dd>{issue.expected}</dd>
                  <dt>Actual</dt>
                  <dd>{issue.actual}</dd>
                </dl>
              </details>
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
              View anyway
            </button>
          )}
          <button type="button" className="btn" onClick={onReset}>
            Choose other files
          </button>
        </div>
      </div>
    </section>
  );
}
