import { useEffect, useRef, type RefObject } from 'react';
import type { SimulationFrame } from '../domain/types';
import { canInterpolate, interpolateFrames } from './frameInterpolator';
import type { PlaybackSpeed, SceneController } from './viewerTypes';

const BASE_FPS = 10;

interface UseViewerPlaybackOptions {
  readonly frames: readonly SimulationFrame[];
  readonly frameIndex: number;
  readonly isPlaying: boolean;
  readonly speed: PlaybackSpeed;
  readonly enableInterpolation: boolean;
  readonly controllerRef: RefObject<SceneController | null>;
  readonly onAdvanceFrame: (nextIndex: number) => void;
}

/**
 * Drives discrete or 60fps interpolated playback without triggering React
 * state updates on every sub-frame (avoids StrictMode double-stepping and
 * 60fps EnergySparkline SVG rebuilds).
 */
export function useViewerPlayback({
  frames,
  frameIndex,
  isPlaying,
  speed,
  enableInterpolation,
  controllerRef,
  onAdvanceFrame,
}: UseViewerPlaybackOptions): void {
  const frameIndexRef = useRef(frameIndex);
  const tRef = useRef(0);

  useEffect(() => {
    frameIndexRef.current = frameIndex;
    tRef.current = 0;
  }, [frameIndex]);

  useEffect(() => {
    if (!isPlaying || frames.length <= 1) {
      tRef.current = 0;
      return undefined;
    }

    const baseIntervalMs = 1000 / (BASE_FPS * speed);

    if (!enableInterpolation) {
      const timer = window.setInterval(() => {
        const nextIdx = (frameIndexRef.current + 1) % frames.length;
        frameIndexRef.current = nextIdx;
        onAdvanceFrame(nextIdx);
      }, Math.max(16, Math.round(baseIntervalMs)));

      return () => window.clearInterval(timer);
    }

    const stepMs = 16;
    const tIncrement = stepMs / baseIntervalMs;

    const timer = window.setInterval(() => {
      const currIdx = frameIndexRef.current;
      const nextIdx = (currIdx + 1) % frames.length;
      const currFrame = frames[currIdx];
      const nextFrame = frames[nextIdx];

      const nextT = tRef.current + tIncrement;
      if (nextT >= 1) {
        tRef.current = 0;
        frameIndexRef.current = nextIdx;
        onAdvanceFrame(nextIdx);
        return;
      }

      tRef.current = nextT;
      if (currFrame && nextFrame && canInterpolate(currFrame, nextFrame)) {
        controllerRef.current?.updateFrame(interpolateFrames(currFrame, nextFrame, nextT));
      }
    }, stepMs);

    return () => window.clearInterval(timer);
  }, [isPlaying, frames, speed, enableInterpolation, controllerRef, onAdvanceFrame]);
}
