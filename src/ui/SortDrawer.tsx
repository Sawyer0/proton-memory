import { useState, type DragEvent } from 'react';
import type { SimulationDataset, SortMode } from '../domain/types';

const SORT_MODES: readonly { readonly value: SortMode; readonly label: string; readonly title: string }[] = [
  { value: 'field_sweep', label: 'Field', title: 'Field Sweep (Fzm → F0 → Fzp)' },
  { value: 'continuation_step', label: 'Step', title: 'Continuation / Step' },
  { value: 'natural_filename', label: 'Name', title: 'Natural Filename' },
  { value: 'manual', label: 'Manual', title: 'Manual drag-and-drop order' },
];

interface SortDrawerProps {
  readonly open: boolean;
  readonly datasets: readonly SimulationDataset[];
  readonly sortMode: SortMode;
  readonly onSortModeChange: (mode: SortMode) => void;
  readonly onReorder: (reordered: readonly SimulationDataset[]) => void;
  readonly onClose: () => void;
}

export function SortDrawer({
  open,
  datasets,
  sortMode,
  onSortModeChange,
  onReorder,
  onClose,
}: SortDrawerProps) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  if (!open) return null;

  const moveItem = (from: number, to: number): void => {
    if (from === to || to < 0 || to >= datasets.length) return;
    const next = [...datasets];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    onReorder(next);
  };

  const handleDragStart = (index: number) => (event: DragEvent<HTMLLIElement>): void => {
    setDragIndex(index);
    event.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (event: DragEvent<HTMLLIElement>): void => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  };

  const handleDrop = (targetIndex: number) => (event: DragEvent<HTMLLIElement>): void => {
    event.preventDefault();
    if (dragIndex !== null) {
      moveItem(dragIndex, targetIndex);
    }
    setDragIndex(null);
  };

  return (
    <aside className="sort-drawer" aria-label="Dataset sort and reorder drawer">
      <header className="sort-drawer-header">
        <h3>Timeline File Order ({datasets.length})</h3>
        <button type="button" className="btn btn-sm" onClick={onClose}>
          Close
        </button>
      </header>
      {datasets.length > 1 && (
        <div className="sort-pill-row" role="group" aria-label="Sort mode">
          {SORT_MODES.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className="sort-pill"
              data-active={sortMode === opt.value}
              aria-pressed={sortMode === opt.value}
              title={opt.title}
              onClick={() => onSortModeChange(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}
      <p className="screen-footnote">
        Drag rows (or use arrows) to override automatic sorting with manual order.
      </p>
      <ol className="sort-list">
        {datasets.map((ds, idx) => (
          <li
            key={ds.id}
            className="sort-item"
            draggable
            onDragStart={handleDragStart(idx)}
            onDragOver={handleDragOver}
            onDrop={handleDrop(idx)}
            onDragEnd={() => setDragIndex(null)}
            data-dragging={dragIndex === idx}
          >
            <span className="sort-handle" aria-hidden="true">
              ⋮⋮
            </span>
            <div className="sort-item-body">
              <div className="sort-item-name">{ds.fileName}</div>
              <div className="sort-item-meta">
                {ds.frames.length} frame{ds.frames.length === 1 ? '' : 's'}
                {ds.axialFieldZ !== undefined
                  ? ` · E_z: ${ds.axialFieldZ.toFixed(4)} a.u.`
                  : ''}
              </div>
            </div>
            <div className="sort-item-actions">
              <button
                type="button"
                className="btn btn-sm"
                disabled={idx === 0}
                onClick={() => moveItem(idx, idx - 1)}
                aria-label={`Move ${ds.fileName} up`}
              >
                ↑
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={idx === datasets.length - 1}
                onClick={() => moveItem(idx, idx + 1)}
                aria-label={`Move ${ds.fileName} down`}
              >
                ↓
              </button>
            </div>
          </li>
        ))}
      </ol>
    </aside>
  );
}
