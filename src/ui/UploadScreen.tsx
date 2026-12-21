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
        <h2 id="upload-heading">Drop .xyz and .log files here</h2>
        <button type="button" className="btn btn-primary" onClick={onSelectFilesClick}>
          Browse
        </button>
      </div>
    </section>
  );
}
