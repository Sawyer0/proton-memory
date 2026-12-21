import { useEffect } from 'react';

export interface KeyboardShortcutHandlers {
  readonly togglePlay: () => void;
  readonly stepForward: () => void;
  readonly stepBackward: () => void;
  readonly focusProton: () => void;
  readonly toggleLabels: () => void;
  readonly toggleArrows: () => void;
}

export function useKeyboardShortcuts(handlers: KeyboardShortcutHandlers, enabled = true): void {
  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent): void => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) return;

      switch (e.key) {
        case ' ':
          e.preventDefault();
          handlers.togglePlay();
          break;
        case 'ArrowRight':
          e.preventDefault();
          handlers.stepForward();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          handlers.stepBackward();
          break;
        case 'f':
        case 'F':
          e.preventDefault();
          handlers.focusProton();
          break;
        case 'l':
        case 'L':
          e.preventDefault();
          handlers.toggleLabels();
          break;
        case 'a':
        case 'A':
          e.preventDefault();
          handlers.toggleArrows();
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handlers, enabled]);
}
