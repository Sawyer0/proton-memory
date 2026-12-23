import { useCallback, useEffect, useRef, useState } from 'react';
import { canInterpolate, interpolateFrames } from './frameInterpolator';
import { ViewerHud } from './ViewerHud';
import { ViewerLegend } from './ViewerLegend';
import { ViewerWalkthrough } from './ViewerWalkthrough';
import { buildProtonWireScene } from './sceneBuilder';
import { useKeyboardShortcuts } from './useKeyboardShortcuts';
import './viewerControls.css';
import './viewerGuide.css';
import './viewerResponsive.css';
import type { CameraPreset, FieldVisualizationOptions, PlaybackSpeed, ProtonWireViewerProps, RepresentationMode, SceneController } from './viewerTypes';
import {
  WALKTHROUGH_STEPS,
  hasSeenWalkthrough,
  markWalkthroughSeen,
} from './walkthroughSteps';

const BASE_FPS = 10;

export function ProtonWireViewer({
  frames,
  displayMode,
  isWaterOnly,
  isPartialOrUnconverged = false,
  initialFrameIndex = 0,
  onFrameChange,
  onDisposeReady,
  onTourTargetChange,
}: ProtonWireViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<SceneController | null>(null);

  const clampedInitial =
    frames.length > 0
      ? Math.max(0, Math.min(initialFrameIndex, frames.length - 1))
      : 0;

  const [frameIndex, setFrameIndex] = useState(clampedInitial);
  const [repMode, setRepMode] = useState<RepresentationMode>('atoms_and_bonds');
  const [showArrows, setShowArrows] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [showGuide, setShowGuide] = useState(false);
  const [fieldOptions, setFieldOptions] = useState<FieldVisualizationOptions>({
    showFieldVectors: false,
    showDipoleVector: false,
    showFieldParticles: false,
    enableInterpolation: true,
  });
  const [tourOpen, setTourOpen] = useState(() => !hasSeenWalkthrough());
  const [tourStep, setTourStep] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<PlaybackSpeed>(1);
  const [interpolationT, setInterpolationT] = useState(0);

  const activeTourTarget = tourOpen ? WALKTHROUGH_STEPS[tourStep]?.target ?? null : null;
  useEffect(() => {
    onTourTargetChange?.(activeTourTarget);
    return () => onTourTargetChange?.(null);
  }, [activeTourTarget, onTourTargetChange]);
  const finishTour = useCallback(() => {
    setTourOpen(false);
    markWalkthroughSeen();
  }, []);
  const startTour = useCallback(() => {
    setShowGuide(false);
    setTourStep(0);
    setTourOpen(true);
  }, []);

  const safeIndex =
    frames.length > 0 ? Math.max(0, Math.min(frameIndex, frames.length - 1)) : 0;
  
  // Compute active frame with optional interpolation
  const rawFrame = frames[safeIndex];
  const nextFrameIndex = safeIndex + 1 < frames.length ? safeIndex + 1 : safeIndex;
  const nextFrame = frames[nextFrameIndex];
  
  const shouldInterpolate = 
    fieldOptions.enableInterpolation && 
    isPlaying && 
    safeIndex !== nextFrameIndex &&
    canInterpolate(rawFrame, nextFrame);

  const activeFrame = shouldInterpolate
    ? interpolateFrames(rawFrame, nextFrame, interpolationT)
    : rawFrame;

  const showWaterOnlyBadge = Boolean(isWaterOnly || displayMode === 'water_only');

  const disposeScene = useCallback(() => {
    setIsPlaying(false);
    controllerRef.current?.dispose();
    controllerRef.current = null;
  }, []);

  useEffect(() => {
    onDisposeReady?.(disposeScene);
  }, [disposeScene, onDisposeReady]);

  // Mount/reconfigure Three.js scene when dataset displayMode or frame array changes.
  useEffect(() => {
    const container = containerRef.current;
    if (!container || frames.length === 0) {
      return undefined;
    }

    const controller = buildProtonWireScene(container, displayMode, frames[0]);
    controllerRef.current = controller;
    controller.setRepresentation(repMode);
    controller.setShowArrows(showArrows);
    controller.setShowLabels(showLabels);

    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
    // Intentionally rebuild only when frames reference or displayMode changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frames, displayMode]);

  useEffect(() => {
    if (activeFrame) {
      controllerRef.current?.updateFrame(activeFrame);
      onFrameChange?.(safeIndex);
    }
  }, [activeFrame, onFrameChange, safeIndex]);

  useEffect(() => {
    controllerRef.current?.setRepresentation(repMode);
  }, [repMode]);

  useEffect(() => {
    controllerRef.current?.setShowArrows(showArrows);
  }, [showArrows]);

  useEffect(() => {
    controllerRef.current?.setShowLabels(showLabels);
  }, [showLabels]);

  useEffect(() => {
    controllerRef.current?.setFieldVisualization(fieldOptions);
  }, [fieldOptions]);

  // Playback timer with smooth interpolation support
  useEffect(() => {
    if (!isPlaying || frames.length <= 1) {
      setInterpolationT(0);
      return undefined;
    }

    const baseIntervalMs = 1000 / (BASE_FPS * speed);
    const interpolationEnabled = fieldOptions.enableInterpolation;
    
    // With interpolation: update at 60fps, advance frame when t >= 1
    // Without interpolation: jump frames at base rate
    const updateMs = interpolationEnabled ? 16 : Math.max(16, Math.round(baseIntervalMs));
    const tIncrement = interpolationEnabled ? (16 / baseIntervalMs) : 1;

    const timer = window.setInterval(() => {
      if (interpolationEnabled) {
        setInterpolationT((prev) => {
          const nextT = prev + tIncrement;
          if (nextT >= 1) {
            setFrameIndex((idx) => (idx + 1) % frames.length);
            return 0;
          }
          return nextT;
        });
      } else {
        setInterpolationT(0);
        setFrameIndex((idx) => (idx + 1) % frames.length);
      }
    }, updateMs);

    return () => {
      window.clearInterval(timer);
    };
  }, [isPlaying, frames.length, speed, fieldOptions.enableInterpolation]);

  const handleCameraPreset = useCallback(
    (preset: CameraPreset) => {
      if (activeFrame) {
        controllerRef.current?.applyCameraPreset(preset, activeFrame);
      }
    },
    [activeFrame],
  );

  const handleFrameScrub = useCallback((nextIndex: number) => {
    setIsPlaying(false);
    setFrameIndex(nextIndex);
    setInterpolationT(0);
  }, []);

  const handleStepForward = useCallback(() => {
    setIsPlaying(false);
    setFrameIndex((prev) => (prev + 1) % frames.length);
    setInterpolationT(0);
  }, [frames.length]);

  const handleStepBackward = useCallback(() => {
    setIsPlaying(false);
    setFrameIndex((prev) => (prev - 1 + frames.length) % frames.length);
    setInterpolationT(0);
  }, [frames.length]);

  useKeyboardShortcuts({
    togglePlay: () => setIsPlaying((v) => !v),
    stepForward: handleStepForward,
    stepBackward: handleStepBackward,
    focusProton: () => {
      if (activeFrame) controllerRef.current?.applyCameraPreset('proton', activeFrame);
    },
    toggleLabels: () => setShowLabels((v) => !v),
    toggleArrows: () => setShowArrows((v) => !v),
  });

  if (!activeFrame) {
    return (
      <div className="proton-viewer-root" aria-label="Empty 3D viewport">
        <div className="viewer-banners">
          <span className="viewer-badge viewer-badge-partial">No frames to render</span>
        </div>
      </div>
    );
  }

  return (
    <div className="proton-viewer-root" aria-label="ProtonViz">
      <div ref={containerRef} className="proton-viewer-canvas" />
      <ViewerHud
        frame={activeFrame}
        frames={frames}
        frameIndex={safeIndex}
        totalFrames={frames.length}
        showWaterOnlyBadge={showWaterOnlyBadge}
        isPartialOrUnconverged={isPartialOrUnconverged}
        repMode={repMode}
        showArrows={showArrows}
        showLabels={showLabels}
        showGuide={showGuide}
        fieldOptions={fieldOptions}
        activeTourTarget={activeTourTarget}
        isPlaying={isPlaying}
        speed={speed}
        onRepModeChange={setRepMode}
        onToggleArrows={() => setShowArrows((v) => !v)}
        onToggleLabels={() => setShowLabels((v) => !v)}
        onToggleGuide={() => setShowGuide((v) => !v)}
        onFieldOptionsChange={(opts) => setFieldOptions((prev) => ({ ...prev, ...opts }))}
        onCameraPreset={handleCameraPreset}
        onFrameScrub={handleFrameScrub}
        onTogglePlay={() => setIsPlaying((v) => !v)}
        onSpeedChange={setSpeed}
      />
      <ViewerLegend
        open={showGuide}
        isFullSystem={displayMode === 'full_system'}
        onClose={() => setShowGuide(false)}
        onStartWalkthrough={startTour}
      />
      <ViewerWalkthrough
        open={tourOpen}
        stepIndex={tourStep}
        onStepChange={setTourStep}
        onFinish={finishTour}
      />
    </div>
  );
}
