'use client';

import { Minus, Plus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react';

import { Button } from '@/components/ui/button';
import { track } from '@/lib/analytics/analytics';

import { selectionPoints3D } from './camera';
import { SCENE_COLORS } from './colors';
import { buildLayout3D } from './layout';
import { TOPOLOGY_STRUCTURE } from './measure';
import { createScene3D, type Scene3D } from './scene3d';
import { sameTarget, type SceneProps, type SceneTarget } from './scene-types';
import { highlightOf, selectionClass, type Highlight, type Selection } from './view-model';

const LAYOUT = buildLayout3D(TOPOLOGY_STRUCTURE);
const LABELS = LAYOUT.labels;
/** How long the hint about the zoom gesture stays after a plain wheel over the scene, in ms. */
const WHEEL_HINT_MS = 2400;
/** The camera's distance is multiplied by this for one press of a zoom button or key. */
const ZOOM_IN = 0.85;
const ZOOM_OUT = 1.18;

const hoverHighlight = (target: SceneTarget | null): Highlight => ({
  cores: new Set(target?.kind === 'core' ? [target.core] : []),
  chips: new Set(target?.kind === 'chip' ? [target.chip] : []),
  links: new Set(target?.kind === 'link' ? [target.id] : []),
  chord: null,
});

export interface Topology3DProps extends SceneProps {
  autoRotate: boolean;
  /** Whether the camera goes to each new selection. */
  zoomToSelection: boolean;
  /** Width in pixels that the menu covers at the left of the scene. */
  inset: number;
  /** Changes when the reader asks for the home view. */
  resetSignal: number;
  /** Changes when the reader asks for the view before the last zoom to a selection. */
  returnSignal: number;
  /** How many views the camera can return through. */
  onViews: (count: number) => void;
  reducedMotion: boolean;
  /** The first frame is on screen. */
  onReady: () => void;
  /** The browser gave no WebGL context. */
  onUnavailable: () => void;
  /** Set to a function that puts the current frame where the PNG export picks it up. */
  captureRef: RefObject<(() => void) | null>;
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
  onPick,
  onHover,
  autoRotate,
  zoomToSelection,
  inset,
  resetSignal,
  returnSignal,
  onViews,
  reducedMotion,
  onReady,
  onUnavailable,
  captureRef,
}: Topology3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLImageElement>(null);
  const labelRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const sceneRef = useRef<Scene3D | null>(null);
  const [hovered, setHovered] = useState<SceneTarget | null>(null);
  const [ready, setReady] = useState(false);
  const [wheelHint, setWheelHint] = useState(false);
  const wheelHintTimer = useRef(0);

  const selected = useMemo(() => highlightOf(selection), [selection]);
  const hinted = useMemo(() => hoverHighlight(hovered), [hovered]);

  // The scene is built once; it reads the latest callbacks and props through this ref.
  const latest = useRef({
    onPick,
    onHover,
    onReady,
    onUnavailable,
    onViews,
    colorMode,
    hidden,
    autoRotate,
    inset,
    label: t.scene3d,
  });
  useEffect(() => {
    latest.current = {
      onPick,
      onHover,
      onReady,
      onUnavailable,
      onViews,
      colorMode,
      hidden,
      autoRotate,
      inset,
      label: t.scene3d,
    };
  });
  /** The selection the camera last went to, or was told not to go to. */
  const focused = useRef<Selection | null>(null);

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
        onPlainWheel: () => {
          setWheelHint(true);
          window.clearTimeout(wheelHintTimer.current);
          wheelHintTimer.current = window.setTimeout(() => setWheelHint(false), WHEEL_HINT_MS);
        },
        onViews: (count) => latest.current.onViews(count),
      });
    } catch {
      latest.current.onUnavailable();
      return;
    }
    scene.canvas.tabIndex = 0;
    scene.canvas.setAttribute('role', 'img');
    scene.canvas.setAttribute('aria-label', latest.current.label);
    scene.canvas.dataset.testid = 'trainium3-topology-canvas';
    // A cloned canvas is blank, so the PNG export shows the frame image in its place.
    scene.canvas.classList.add('no-export');
    scene.setLinks(latest.current.colorMode, latest.current.hidden);
    scene.setAutoRotate(latest.current.autoRotate);
    scene.setInset(latest.current.inset);
    sceneRef.current = scene;
    focused.current = null;
    return () => {
      sceneRef.current = null;
      latest.current.onViews(0);
      setReady(false);
      window.clearTimeout(wheelHintTimer.current);
      setWheelHint(false);
      // The next scene does not know what was under the pointer, so it never clears this hover.
      setHovered(null);
      latest.current.onHover(null, null);
      scene.dispose();
    };
  }, [reducedMotion]);

  useEffect(() => {
    captureRef.current = () => {
      if (sceneRef.current && frameRef.current) frameRef.current.src = sceneRef.current.snapshot();
    };
    return () => {
      captureRef.current = null;
    };
  }, [captureRef]);

  useEffect(() => {
    sceneRef.current?.canvas.setAttribute('aria-label', t.scene3d);
  }, [t]);

  useEffect(() => {
    sceneRef.current?.setLinks(colorMode, hidden);
  }, [colorMode, hidden]);

  useEffect(() => {
    // What the pointer is on is one mark, never a pair, so the hint has no chord.
    sceneRef.current?.setHighlight(selected, selectionClass(selection), hinted, null);
    // The colour mode and the scene's rebuild are dependencies: raised links take the colour of
    // their mode, and a rebuilt scene starts without any.
  }, [selected, hinted, selection, colorMode, reducedMotion]);

  useEffect(() => {
    sceneRef.current?.setAutoRotate(autoRotate);
  }, [autoRotate]);

  useEffect(() => {
    sceneRef.current?.setInset(inset);
  }, [inset]);

  // A new selection brings the camera to it. Switching the option on later does not move the
  // camera to a selection that was already made. A rebuilt scene starts from its home view.
  useEffect(() => {
    if (focused.current === selection) return;
    focused.current = selection;
    if (selection && zoomToSelection) sceneRef.current?.focus(selectionPoints3D(LAYOUT, selection));
  }, [selection, zoomToSelection, reducedMotion]);

  const lastReset = useRef(resetSignal);
  useEffect(() => {
    if (lastReset.current === resetSignal) return;
    lastReset.current = resetSignal;
    sceneRef.current?.resetView();
  }, [resetSignal]);

  const lastReturn = useRef(returnSignal);
  useEffect(() => {
    if (lastReturn.current === returnSignal) return;
    lastReturn.current = returnSignal;
    sceneRef.current?.returnToLastView();
  }, [returnSignal]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const scene = sceneRef.current;
    if (!scene || event.target !== scene.canvas) return;
    const turn = 0.12;
    const moves: Record<string, [number, number, number]> = {
      ArrowLeft: [-turn, 0, 1],
      ArrowRight: [turn, 0, 1],
      ArrowUp: [0, -turn, 1],
      ArrowDown: [0, turn, 1],
      '+': [0, 0, ZOOM_IN],
      '=': [0, 0, ZOOM_IN],
      '-': [0, 0, ZOOM_OUT],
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

  const zoom = (direction: 'in' | 'out') => {
    sceneRef.current?.nudge(0, 0, direction === 'in' ? ZOOM_IN : ZOOM_OUT);
    track('ubenchx_view_zoomed', { test: 'topology', direction });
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
      <img
        ref={frameRef}
        alt=""
        className="export-only absolute inset-0 hidden h-full w-full"
        aria-hidden="true"
      />
      <div className="pointer-events-none absolute inset-0 select-none" aria-hidden="true">
        {LABELS.map((label, index) => (
          <span
            key={label.key}
            ref={(element) => {
              labelRefs.current[index] = element;
            }}
            // `!` holds the size in the PNG export, which sets every span to 14 px.
            className={`absolute left-0 top-0 whitespace-nowrap rounded-sm bg-black/55 px-1.5 py-0.5 ${label.kind === 'rack' ? 'text-sm font-semibold' : 'text-xs!'}`}
            style={{
              color: label.kind === 'rack' ? SCENE_COLORS.label : SCENE_COLORS.labelMuted,
              display: 'none',
            }}
          >
            {label.kind === 'rack' ? t.rack(label.index) : t.node(label.index)}
          </span>
        ))}
      </div>
      {wheelHint && (
        <p
          className="no-export pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-14"
          data-testid="trainium3-topology-wheel-hint"
        >
          <span className="rounded-lg bg-card px-3 py-1.5 text-center text-xs font-medium text-card-foreground">
            {t.wheelHint}
          </span>
        </p>
      )}
      <div className="no-export absolute bottom-3 right-3 flex flex-col gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="icon-xs"
          aria-label={t.zoomIn}
          title={t.zoomIn}
          data-testid="trainium3-topology-zoom-in"
          onClick={() => zoom('in')}
        >
          <Plus />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon-xs"
          aria-label={t.zoomOut}
          title={t.zoomOut}
          data-testid="trainium3-topology-zoom-out"
          onClick={() => zoom('out')}
        >
          <Minus />
        </Button>
      </div>
    </div>
  );
}
