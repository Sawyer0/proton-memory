import { useState, type DragEvent } from 'react';

interface UploadScreenProps {
  readonly onSelectFilesClick: () => void;
  readonly onFilesDropped: (files: readonly File[]) => void;
}

export function UploadScreen({
  onSelectFilesClick,
  onFilesDropped,
}: UploadScreenProps) {
  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    event.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    const dropped = Array.from(event.dataTransfer.files);
    if (dropped.length > 0) {
      onFilesDropped(dropped);
    }
  };

  return (
    <section className="screen-center" aria-labelledby="upload-heading">
      <div
        className="dropzone"
        data-dragging={isDragging}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <h2 id="upload-heading">Drop CNT(6,6) proton-wire files here</h2>
        <p className="screen-muted">
          100% browser-side parsing and WebGL visualization. Simulation files never
          leave your machine.
        </p>

        <div className="format-badges">
          <span className="fmt-badge fmt-badge-ok">Accepted: .xyz, .log</span>
          <span className="fmt-badge fmt-badge-block">Blocked: .chk</span>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={onSelectFilesClick}
        >
          Browse simulation files
        </button>

        <p className="screen-footnote">
          Supports single-frame &amp; multi-frame <code>.xyz</code> trajectories and
          Gaussian 16 <code>.log</code> outputs (9.7–40 MB+). Binary <code>.chk</code>{' '}
          checkpoint files are rejected immediately before reading.
        </p>
      </div>
    </section>
  );
}
