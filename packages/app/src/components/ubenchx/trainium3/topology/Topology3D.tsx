'use client';

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';

import { SCENE_COLORS } from './colors';
import { buildLayout3D } from './layout';
import { TOPOLOGY_STRUCTURE } from './measure';
import { createScene3D, type Scene3D } from './scene3d';
import { sameTarget, type SceneProps, type SceneTarget } from './scene-types';
import { highlightOf, selectionClass, type Highlight } from './view-model';

const LABELS = buildLayout3D(TOPOLOGY_STRUCTURE).labels;

const hoverHighlight = (target: SceneTarget | null): Highlight => ({
  cores: new Set(target?.kind === 'core' ? [target.core] : []),
  chips: new Set(target?.kind === 'chip' ? [target.chip] : []),
  links: new Set(target?.kind === 'link' ? [target.id] : []),
  chord: null,
});

export interface Topology3DProps extends SceneProps {
  autoRotate: boolean;
  /** Changes when the reader asks for the home view. */
  resetSignal: number;
  reducedMotion: boolean;
  /** The first frame is on screen. */
  onReady: () => void;
  /** The browser gave no WebGL context. */
  onUnavailable: () => void;
}

/**
 * The 3D model of the UltraServer. Loaded only through `next/dynamic`, so three.js is fetched
 * when this view is shown and never as part of the page's first load.
 */
export function Topology3D({
  t,
  colorMode,
  hidden,
  selection,
  externalHover,
  onPick,
  onHover,
  autoRotate,
  resetSignal,
  reducedMotion,
  onReady,
  onUnavailable,
}: Topology3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const labelRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const sceneRef = useRef<Scene3D | null>(null);
  const [hovered, setHovered] = useState<SceneTarget | null>(null);
  const [ready, setReady] = useState(false);

  const selected = useMemo(() => highlightOf(selection), [selection]);
  const hinted = useMemo(
    () => (externalHover ? highlightOf(externalHover) : hoverHighlight(hovered)),
    [externalHover, hovered],
  );

  // The scene is built once; it reads the latest callbacks and props through this ref.
  const latest = useRef({
    onPick,
    onHover,
    onReady,
    onUnavailable,
    colorMode,
    hidden,
    autoRotate,
    label: t.scene3d,
  });
  useEffect(() => {
    latest.current = {
      onPick,
      onHover,
      onReady,
      onUnavailable,
      colorMode,
      hidden,
      autoRotate,
      label: t.scene3d,
    };
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let scene: Scene3D;
    try {
      scene = createScene3D({
        container,
        labels: LABELS.map((label, index) => ({
          position: label.position,
          element: labelRefs.current[index]!,
        })),
        reducedMotion,
        onPick: (target) => latest.current.onPick(target),
        onHover: (target, position) => {
          setHovered((current) => (sameTarget(current, target) ? current : target));
          latest.current.onHover(target, position);
        },
        onReady: () => {
          setReady(true);
          latest.current.onReady();
        },
      });
    } catch {
      latest.current.onUnavailable();
      return;
    }
    scene.canvas.tabIndex = 0;
    scene.canvas.setAttribute('role', 'img');
    scene.canvas.setAttribute('aria-label', latest.current.label);
    scene.canvas.dataset.testid = 'trainium3-topology-canvas';
    scene.setLinks(latest.current.colorMode, latest.current.hidden);
    scene.setAutoRotate(latest.current.autoRotate);
    sceneRef.current = scene;
    return () => {
      sceneRef.current = null;
      setReady(false);
      scene.dispose();
    };
  }, [reducedMotion]);

  useEffect(() => {
    sceneRef.current?.canvas.setAttribute('aria-label', t.scene3d);
  }, [t]);

  useEffect(() => {
    sceneRef.current?.setLinks(colorMode, hidden);
  }, [colorMode, hidden]);

  useEffect(() => {
    sceneRef.current?.setHighlight(
      selected,
      selectionClass(selection),
      hinted,
      selectionClass(externalHover),
    );
    // The colour mode and the scene's rebuild are dependencies: raised links take the colour of
    // their mode, and a rebuilt scene starts without any.
  }, [selected, hinted, selection, externalHover, colorMode, reducedMotion]);

  useEffect(() => {
    sceneRef.current?.setAutoRotate(autoRotate);
  }, [autoRotate]);

  const lastReset = useRef(resetSignal);
  useEffect(() => {
    if (lastReset.current === resetSignal) return;
    lastReset.current = resetSignal;
    sceneRef.current?.resetView();
  }, [resetSignal]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const scene = sceneRef.current;
    if (!scene || event.target !== scene.canvas) return;
    const turn = 0.12;
    const moves: Record<string, [number, number, number]> = {
      ArrowLeft: [-turn, 0, 1],
      ArrowRight: [turn, 0, 1],
      ArrowUp: [0, -turn, 1],
      ArrowDown: [0, turn, 1],
      '+': [0, 0, 0.85],
      '=': [0, 0, 0.85],
      '-': [0, 0, 1.18],
    };
    if (moves[event.key]) {
      event.preventDefault();
      scene.nudge(...moves[event.key]);
    } else if (event.key === 'Home' || event.key === '0') {
      event.preventDefault();
      scene.resetView();
    } else if (event.key === 'Escape') {
      onPick(null);
    }
  };

  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- keys reach the focusable canvas inside
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden"
      style={{ background: SCENE_COLORS.background }}
      data-testid="trainium3-topology-3d"
      data-ready={ready}
      onKeyDown={onKeyDown}
    >
      <div className="pointer-events-none absolute inset-0 select-none" aria-hidden="true">
        {LABELS.map((label, index) => (
          <span
            key={label.key}
            ref={(element) => {
              labelRefs.current[index] = element;
            }}
            className={`absolute left-0 top-0 whitespace-nowrap rounded-sm bg-black/55 px-1.5 py-0.5 ${label.kind === 'rack' ? 'text-sm font-semibold' : 'text-xs'}`}
            style={{
              color: label.kind === 'rack' ? SCENE_COLORS.label : SCENE_COLORS.labelMuted,
              display: 'none',
            }}
          >
            {label.kind === 'rack' ? t.rack(label.index) : t.node(label.index)}
          </span>
        ))}
      </div>
    </div>
  );
}
