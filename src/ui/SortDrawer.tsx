import { useState, type DragEvent } from 'react';
import type { SimulationDataset } from '../domain/types';

interface SortDrawerProps {
  readonly open: boolean;
  readonly datasets: readonly SimulationDataset[];
  readonly onReorder: (reordered: readonly SimulationDataset[]) => void;
  readonly onClose: () => void;
}

export function SortDrawer({
  open,
  datasets,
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
