import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ViewerHud } from './ViewerHud';
import { ViewerWalkthrough } from './ViewerWalkthrough';
import { buildProtonWireScene } from './sceneBuilder';
import { useKeyboardShortcuts } from './useKeyboardShortcuts';
import { useViewerPlayback } from './useViewerPlayback';
import { computeWaterRmsd } from './protonGeometryMetrics';
import { detectThermalRun } from './thermalFieldVisuals';
import './viewerControls.css';
import './viewerEffects.css';
import './viewerGuide.css';
import './viewerResponsive.css';
import type { CameraPreset, FieldVisualizationOptions, PlaybackSpeed, ProtonWireViewerProps, RepresentationMode, SceneController } from './viewerTypes';
import { WALKTHROUGH_STEPS, hasSeenWalkthrough, markWalkthroughSeen } from './walkthroughSteps';

export function ProtonWireViewer({
  frames, displayMode, isWaterOnly, isPartialOrUnconverged = false,
  initialFrameIndex = 0, onFrameChange, onDisposeReady, onTourTargetChange, replayTourTrigger = 0,
}: ProtonWireViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<SceneController | null>(null);

  const clampedInitial =
    frames.length > 0 ? Math.max(0, Math.min(initialFrameIndex, frames.length - 1)) : 0;

  const [frameIndex, setFrameIndex] = useState(clampedInitial);
  const [repMode, setRepMode] = useState<RepresentationMode>('atoms_and_bonds');
  const [showArrows, setShowArrows] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const hasDriftData = useMemo(() => frames.length > 1 && frames.some((f) => computeWaterRmsd(frames[0], f).maxDrift > 0.1), [frames]);
  const thermalInfo = useMemo(() => detectThermalRun(frames), [frames]);
  const [fieldOptions, setFieldOptions] = useState<FieldVisualizationOptions>({
    showFieldVectors: true, showDipoleVector: false, showFieldParticles: true, showDriftVectors: false, showThermalField: thermalInfo.isThermal, enableInterpolation: true,
  });
  const [tourOpen, setTourOpen] = useState(() => !hasSeenWalkthrough());
  const [tourStep, setTourStep] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<PlaybackSpeed>(0.5);

  const activeTourTarget = tourOpen ? WALKTHROUGH_STEPS[tourStep]?.target ?? null : null;
  useEffect(() => {
    onTourTargetChange?.(activeTourTarget);
    return () => onTourTargetChange?.(null);
  }, [activeTourTarget, onTourTargetChange]);

  const finishTour = useCallback(() => {
    setTourOpen(false);
    markWalkthroughSeen();
  }, []);
  useEffect(() => {
    if (replayTourTrigger > 0) {
      setTourStep(0);
      setTourOpen(true);
    }
  }, [replayTourTrigger]);

  const safeIndex =
    frames.length > 0 ? Math.max(0, Math.min(frameIndex, frames.length - 1)) : 0;
  const activeFrame = frames[safeIndex];
  const showWaterOnlyBadge = Boolean(isWaterOnly || displayMode === 'water_only');
  const hasFieldData = useMemo(() => frames.some((f) => Math.abs(f.electricFieldZ ?? 0) >= 0.0001), [frames]);
  const hasDipoleData = useMemo(() => frames.some((f) => f.dipoleDebye !== undefined && f.dipoleDebye.total >= 0.1), [frames]);

  const disposeScene = useCallback(() => {
    setIsPlaying(false);
    controllerRef.current?.dispose();
    controllerRef.current = null;
  }, []);

  useEffect(() => {
    onDisposeReady?.(disposeScene);
  }, [disposeScene, onDisposeReady]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || frames.length === 0) return undefined;

    const controller = buildProtonWireScene(container, displayMode, frames[0], frames);
    controllerRef.current = controller;
    controller.setRepresentation(repMode);
    controller.setShowArrows(showArrows);
    controller.setShowLabels(showLabels);
    controller.setFieldVisualization(fieldOptions);
    controller.setPlaying(isPlaying);

    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
    // Rebuild only when frames reference or displayMode changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frames, displayMode]);

  useEffect(() => {
    if (activeFrame) {
      controllerRef.current?.updateFrame(activeFrame);
      onFrameChange?.(safeIndex);
    }
  }, [activeFrame, onFrameChange, safeIndex]);

  useEffect(() => { controllerRef.current?.setRepresentation(repMode); }, [repMode]);
  useEffect(() => { controllerRef.current?.setShowArrows(showArrows); }, [showArrows]);
  useEffect(() => { controllerRef.current?.setShowLabels(showLabels); }, [showLabels]);
  useEffect(() => { controllerRef.current?.setFieldVisualization(fieldOptions); }, [fieldOptions]);
  useEffect(() => { controllerRef.current?.setPlaying(isPlaying); }, [isPlaying]);

  useViewerPlayback({
    frames,
    frameIndex: safeIndex,
    isPlaying,
    speed,
    enableInterpolation: fieldOptions.enableInterpolation,
    controllerRef,
    onAdvanceFrame: setFrameIndex,
  });

  const handleCameraPreset = useCallback(
    (preset: CameraPreset) => {
      if (activeFrame) controllerRef.current?.applyCameraPreset(preset, activeFrame);
    },
    [activeFrame],
  );
  const handleFrameScrub = useCallback((nextIndex: number) => {
    setIsPlaying(false);
    setFrameIndex(nextIndex);
  }, []);
  const handleStep = useCallback(
    (delta: number) => {
      setIsPlaying(false);
      setFrameIndex((prev) => (prev + delta + frames.length) % frames.length);
    },
    [frames.length],
  );

  useKeyboardShortcuts({
    togglePlay: () => setIsPlaying((v) => !v),
    stepForward: () => handleStep(1),
    stepBackward: () => handleStep(-1),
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
        fieldOptions={fieldOptions}
        hasFieldData={hasFieldData}
        hasDipoleData={hasDipoleData}
        hasDriftData={hasDriftData}
        hasThermalData={thermalInfo.isThermal}
        temperatureK={thermalInfo.temperatureK}
        activeTourTarget={activeTourTarget}
        isPlaying={isPlaying}
        speed={speed}
        onRepModeChange={setRepMode}
        onToggleArrows={() => setShowArrows((v) => !v)}
        onToggleLabels={() => setShowLabels((v) => !v)}
        onFieldOptionsChange={(opts) => setFieldOptions((prev) => ({ ...prev, ...opts }))}
        onCameraPreset={handleCameraPreset}
        onFrameScrub={handleFrameScrub}
        onTogglePlay={() => setIsPlaying((v) => !v)}
        onSpeedChange={setSpeed}
      />
      <ViewerWalkthrough open={tourOpen} stepIndex={tourStep} onStepChange={setTourStep} onFinish={finishTour} />
    </div>
  );
}
