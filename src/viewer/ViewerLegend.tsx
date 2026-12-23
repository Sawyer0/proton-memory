interface ViewerLegendProps {
  readonly open: boolean;
  readonly isFullSystem: boolean;
  readonly onStartWalkthrough: () => void;
}

export function ViewerLegend({
  open,
  isFullSystem,
  onStartWalkthrough,
}: ViewerLegendProps) {
  return (
    <div
      className="legend-collapse"
      data-open={open}
      aria-hidden={!open}
    >
      <div className="legend-collapse-inner">
        <section className="legend-panel" aria-label="Visual legend and guide">
          <header className="legend-header legend-header-end">
            <div className="legend-actions">
              <button
                type="button"
                className="viewer-btn tour-next-btn"
                tabIndex={open ? 0 : -1}
                onClick={onStartWalkthrough}
              >
                Replay tour
              </button>
            </div>
          </header>

          <div className="legend-table-wrap">
            <table className="legend-table">
              <tbody>
                <tr>
                  <th>
                    <span className="legend-swatch swatch-ramp" aria-hidden="true" />
                    O₁ → O₁₆
                  </th>
                  <td>Water oxygens (blue → green → orange)</td>
                  <th>
                    <span className="legend-swatch swatch-proton" aria-hidden="true" />
                    H⁺ @ Oₙ
                  </th>
                  <td>Excess proton glow on hydronium host</td>
                  <th>
                    <span className="legend-swatch swatch-plusz" aria-hidden="true" />
                    O-H cones
                  </th>
                  <td>Cyan +z (right) · Rose -z (left)</td>
                </tr>
                <tr>
                  <th>
                    <span className="legend-swatch swatch-efield" aria-hidden="true" />
                    E-field
                  </th>
                  <td>Arrows, arcs &amp; particles in H⁺ force direction (cyan +z, magenta -z)</td>
                  <th>
                    <span className="legend-swatch swatch-dipole" aria-hidden="true" />
                    Dipole
                  </th>
                  <td>Solid = exact print · softer = interpolated/held</td>
                  <th>
                    <span className="legend-swatch swatch-cnt" aria-hidden="true" />
                    {isFullSystem ? 'CNT / Controls' : 'Controls'}
                  </th>
                  <td>
                    {isFullSystem ? 'Faded shell = C₃₇₄H₂₄ · ' : ''}Sparkline clips early spike
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
