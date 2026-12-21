interface ViewerLegendProps {
  readonly open: boolean;
  readonly isFullSystem: boolean;
  readonly onClose: () => void;
  readonly onStartWalkthrough: () => void;
}

export function ViewerLegend({
  open,
  isFullSystem,
  onClose,
  onStartWalkthrough,
}: ViewerLegendProps) {
  if (!open) return null;

  return (
    <aside className="legend-panel" aria-label="Visual legend and guide">
      <header className="legend-header">
        <h3>What You&apos;re Seeing</h3>
        <button type="button" className="viewer-btn" onClick={onClose}>
          Close
        </button>
      </header>

      <ul className="legend-list">
        <li>
          <span className="legend-swatch swatch-ramp" aria-hidden="true" />
          <span>
            <strong>O₁ → O₈ → O₁₆</strong> water oxygens ordered along the tube axis
            (blue → green → orange).
          </span>
        </li>
        <li>
          <span className="legend-swatch swatch-proton" aria-hidden="true" />
          <span>
            <strong>Glowing halo (H⁺ @ Oₙ)</strong> marks the active excess proton on
            a hydronium (H₃O⁺) host.
          </span>
        </li>
        <li>
          <span className="legend-swatch swatch-plusz" aria-hidden="true" />
          <span>
            <strong>Cyan arrow cone</strong>: O-H bond pointing toward <code>+z</code>{' '}
            (right).
          </span>
        </li>
        <li>
          <span className="legend-swatch swatch-minusz" aria-hidden="true" />
          <span>
            <strong>Rose arrow cone</strong>: O-H bond pointing toward <code>-z</code>{' '}
            (left).
          </span>
        </li>
        {isFullSystem && (
          <li>
            <span className="legend-swatch swatch-cnt" aria-hidden="true" />
            <span>
              <strong>Faded grey shell</strong>: CNT(6,6) nanotube (374 C + 24 H caps).
            </span>
          </li>
        )}
      </ul>

      <dl className="legend-terms">
        <dt>SCF (Ha)</dt>
        <dd>Total quantum energy (lower = more stable).</dd>
        <dt>Dipole (D)</dt>
        <dd>Charge separation; Z is along the tube axis.</dd>
        <dt>E_z (a.u.)</dt>
        <dd>Applied axial electric field (+ or - direction).</dd>
        <dt>V6 warning</dt>
        <dd>Shared Zundel O···H+···O state or O-O gap &gt; 3.5 Å.</dd>
      </dl>

      <p className="legend-controls">
        Mouse: drag to orbit · scroll to zoom · right-drag to pan.
      </p>

      <button
        type="button"
        className="viewer-btn tour-next-btn legend-tour-btn"
        onClick={onStartWalkthrough}
      >
        Replay walkthrough
      </button>
    </aside>
  );
}
