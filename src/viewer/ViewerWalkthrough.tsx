import { useEffect } from 'react';
import {
  WALKTHROUGH_STEPS,
  type WalkthroughStep,
} from './walkthroughSteps';

interface ViewerWalkthroughProps {
  readonly open: boolean;
  readonly stepIndex: number;
  readonly onStepChange: (nextIndex: number) => void;
  readonly onFinish: () => void;
}

export function ViewerWalkthrough({
  open,
  stepIndex,
  onStepChange,
  onFinish,
}: ViewerWalkthroughProps) {
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onFinish();
      } else if (event.key === 'ArrowRight') {
        if (stepIndex < WALKTHROUGH_STEPS.length - 1) onStepChange(stepIndex + 1);
        else onFinish();
      } else if (event.key === 'ArrowLeft' && stepIndex > 0) {
        onStepChange(stepIndex - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, stepIndex, onStepChange, onFinish]);

  if (!open) return null;

  const safeIndex = Math.max(0, Math.min(stepIndex, WALKTHROUGH_STEPS.length - 1));
  const step: WalkthroughStep = WALKTHROUGH_STEPS[safeIndex];
  const isFirst = safeIndex === 0;
  const isLast = safeIndex === WALKTHROUGH_STEPS.length - 1;

  return (
    <section
      key={safeIndex}
      className="tour-card"
      data-anchor={step.target}
      role="dialog"
      aria-modal="false"
      aria-label={`Walkthrough step ${safeIndex + 1} of ${WALKTHROUGH_STEPS.length}: ${step.title}`}
    >
      <header className="tour-header">
        <span className="tour-step-count">
          {safeIndex + 1}/{WALKTHROUGH_STEPS.length}
        </span>
        <strong className="tour-title">{step.title}</strong>
        <button type="button" className="tour-skip" onClick={onFinish}>
          ×
        </button>
      </header>

      <p className="tour-body">{step.body}</p>

      <footer className="tour-actions">
        <button type="button" className="tour-skip" onClick={onFinish}>
          Skip
        </button>
        <div className="tour-nav">
          {!isFirst && (
            <button
              type="button"
              className="viewer-btn"
              onClick={() => onStepChange(safeIndex - 1)}
            >
              Back
            </button>
          )}
          <button
            type="button"
            className="viewer-btn tour-next-btn"
            onClick={() => (isLast ? onFinish() : onStepChange(safeIndex + 1))}
          >
            {isLast ? 'Done' : 'Next'}
          </button>
        </div>
      </footer>
    </section>
  );
}
