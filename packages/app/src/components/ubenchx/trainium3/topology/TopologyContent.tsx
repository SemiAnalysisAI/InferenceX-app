'use client';

import { Menu, X } from 'lucide-react';
import dynamic from 'next/dynamic';
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  useSyncExternalStore,
  type Ref,
  type RefObject,
} from 'react';

import { useReducedMotion } from '@/components/inference/replay/useReducedMotion';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ChartButtons } from '@/components/ui/chart-buttons';
import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { useClientSearchParams } from '@/hooks/useClientSearch';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { track } from '@/lib/analytics/analytics';
import { exportToCsv } from '@/lib/export/csv-export';
import { useLocale } from '@/lib/i18n/use-locale';
import { replaceClientSearch } from '@/lib/routing/client-navigation';

import { UbenchxHub } from '../../UbenchxHub';
import styles from '../../ubenchx.module.css';
import { Trn3Footer } from '../Trn3Footer';
import { SCENE_COLORS } from './colors';
import { chipLabel, coreLabel, linkEnds } from './labels';
import { measureLink } from './measure';
import { TOPOLOGY_RESULT } from './result';
import type { SceneProps, SceneTarget } from './scene-types';
import { STRINGS, type TopologyStrings } from './strings';
import type { LinkClass } from './structure';
import { Topology2D } from './Topology2D';
import { TopologyLegend } from './TopologyLegend';
import { TopologyMenu } from './TopologyMenu';
import {
  formatCycles,
  formatGbps,
  hiddenFor,
  linkOf,
  parseSelection,
  pickTarget,
  selectionClass,
  selectionKey,
  showModeOf,
  topologyCsv,
  type ColorMode,
  type Selection,
  type ViewMode,
} from './view-model';

const TEST = 'topology';
const ID = 'trainium3-topology';
/** The parameter of the page's address that names the selection, as `selectionKey` writes it. */
const SELECT_PARAM = 'select';
/** From this width on the menu lies over the left of the scene; below it, under the scene. */
const WIDE_QUERY = '(min-width: 1024px)';
/** What the open menu covers at the left of a wide scene, in pixels: its 21rem and both margins. */
const MENU_INSET = 360;
/**
 * The menu is closed, opened by the reader, or opened by a selection. One that a selection
 * opened closes again when the selection is cleared, and shows the selection's details first,
 * with the view settings folded away; one the reader opened stays, with its settings unfolded.
 */
interface MenuState {
  state: 'closed' | 'open' | 'auto';
  settings: boolean;
}

// three.js is fetched only when the 3D model is shown, never as part of the page's first load.
const Topology3D = dynamic(() => import('./Topology3D').then((module) => module.Topology3D), {
  ssr: false,
});

let webglSupport: boolean | undefined;
/** Whether this browser gives a WebGL 2 context, which the 3D model needs. Asked once. */
function detectWebgl(): boolean {
  if (webglSupport !== undefined) return webglSupport;
  try {
    const context = document.createElement('canvas').getContext('webgl2');
    webglSupport = context !== null;
    context?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    webglSupport = false;
  }
  return webglSupport;
}
const subscribeNever = () => () => {};

interface Hover {
  target: SceneTarget;
  x: number;
  y: number;
  /** Open towards the left or upwards when the pointer is near the right or bottom edge. */
  flipX: boolean;
  flipY: boolean;
}

interface TooltipHandle {
  show: (hover: Hover | null) => void;
}

/**
 * The hover card of the scene. It keeps its own state, so a moving pointer redraws this card and
 * not the whole view.
 */
function SceneTooltip({ t, ref }: { t: TopologyStrings; ref: Ref<TooltipHandle> }) {
  const [hover, setHover] = useState<Hover | null>(null);
  useImperativeHandle(ref, () => ({ show: setHover }), []);

  let title = '';
  let subtitle = '';
  let rows: { label: string; value: string }[] = [];
  if (hover?.target.kind === 'core') title = coreLabel(t, hover.target.core);
  else if (hover?.target.kind === 'chip') title = chipLabel(t, hover.target.chip);
  else if (hover) {
    const entry = linkOf(hover.target.id);
    const measurement = measureLink(entry);
    title = t.classes[entry.class];
    subtitle = linkEnds(t, entry).join(' ↔ ');
    rows = [
      { label: t.tooltipLatency, value: t.cycles(formatCycles(measurement.latencyCycles)) },
      {
        label: t.tooltipBandwidth,
        value:
          measurement.scope === 'chip'
            ? t.bandwidthChip(formatGbps(measurement.bandwidthGbps))
            : t.bandwidthCore(formatGbps(measurement.bandwidthGbps)),
      },
    ];
  }

  return (
    <>
      {hover && (
        <div
          className="no-export pointer-events-none absolute z-20 w-max max-w-64 rounded-lg border border-border bg-popover p-3 text-xs leading-5 text-popover-foreground"
          style={{
            left: hover.x,
            top: hover.y,
            transform: `translate(${hover.flipX ? 'calc(-100% - 12px)' : '12px'}, ${hover.flipY ? 'calc(-100% - 12px)' : '12px'})`,
          }}
          data-testid={`${ID}-tooltip`}
        >
          <p className="font-semibold">{title}</p>
          {subtitle && <p className="text-muted-foreground">{subtitle}</p>}
          {rows.map((row) => (
            <p key={row.label} className="mt-1">
              <span className="text-muted-foreground">{row.label}</span>
              <span className="block font-medium tabular-nums">{row.value}</span>
            </p>
          ))}
          <p className="mt-1 text-muted-foreground">{t.tooltipClick}</p>
        </div>
      )}
      <output className="sr-only" aria-live="polite">
        {hover
          ? [title, subtitle, ...rows.map((row) => `${row.label}: ${row.value}`)]
              .filter(Boolean)
              .join(t.sentenceSeparator)
          : ''}
      </output>
    </>
  );
}

/** Mounts the 3D model and reports when its first frame is on screen and when it is gone. */
function Model({
  onReadyChange,
  ...props
}: SceneProps & {
  autoRotate: boolean;
  zoomToSelection: boolean;
  inset: number;
  resetSignal: number;
  returnSignal: number;
  onViews: (count: number) => void;
  reducedMotion: boolean;
  onUnavailable: () => void;
  onReadyChange: (ready: boolean) => void;
  captureRef: RefObject<(() => void) | null>;
}) {
  useEffect(() => () => onReadyChange(false), [onReadyChange]);
  const onReady = useCallback(() => onReadyChange(true), [onReadyChange]);
  return <Topology3D {...props} onReady={onReady} />;
}

export function TopologyContent() {
  const locale = useLocale();
  const t = STRINGS[locale];

  const [colorMode, setColorMode] = useState<ColorMode>('class');
  const [hidden, setHidden] = useState<ReadonlySet<LinkClass>>(() => new Set());
  const [viewChoice, setViewChoice] = useState<ViewMode | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  // Auto-rotate is off until the reader asks for it: a model at rest draws nothing.
  const [autoRotate, setAutoRotate] = useState(false);
  const [zoomToSelection, setZoomToSelection] = useState(true);
  const [resetSignal, setResetSignal] = useState(0);
  const [returnSignal, setReturnSignal] = useState(0);
  const [views, setViews] = useState(0);
  const [menu, setMenu] = useState<MenuState>({ state: 'closed', settings: true });
  const [modelReady, setModelReady] = useState(false);
  const [modelFailed, setModelFailed] = useState(false);

  const viewportRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<TooltipHandle>(null);
  const captureRef = useRef<(() => void) | null>(null);

  // The schematic is the first render and the fallback: with `?view=2d`, under reduced motion,
  // and wherever WebGL 2 is missing. A choice in the View control overrides the first two.
  const params = useClientSearchParams();
  const reducedMotion = useReducedMotion();
  const webgl = useSyncExternalStore<boolean | null>(subscribeNever, detectWebgl, () => null);
  const asked2d = params.get('view') === '2d';
  const autoView: ViewMode = asked2d || reducedMotion || webgl !== true ? '2d' : '3d';
  const view = viewChoice ?? autoView;
  const modelMounted = view === '3d' && webgl === true && !modelFailed;
  const modelShown = modelMounted && modelReady;
  const modelLoading = modelMounted && !modelReady;
  // A fallback that stays gets a line of its own; loading is brief and takes the hint's line.
  const notice = modelMounted
    ? null
    : view === '3d' && (webgl === false || modelFailed)
      ? t.noWebgl
      : viewChoice === null && reducedMotion && webgl === true && !asked2d
        ? t.reducedMotion
        : null;

  const selectionRef = useRef(selection);
  const select = useCallback((next: Selection | null, source: string) => {
    selectionRef.current = next;
    setSelection(next);
    tooltipRef.current?.show(null);
    // The selection is part of the page's address, so a link opens the view on it. A selection
    // that came from the address is already there.
    const search = new URLSearchParams(window.location.search);
    const wanted = next ? selectionKey(next) : null;
    if (source !== 'address' && search.get(SELECT_PARAM) !== wanted) {
      if (wanted) search.set(SELECT_PARAM, wanted);
      else search.delete(SELECT_PARAM);
      replaceClientSearch(search);
    }
    // The details of a selection are in the menu, so a selection opens it.
    setMenu((current) => {
      if (next) return current.state === 'closed' ? { state: 'auto', settings: false } : current;
      return current.state === 'auto' ? { state: 'closed', settings: true } : current;
    });
    if (next)
      track('ubenchx_topology_selected', {
        test: TEST,
        kind: next.kind,
        link_class: selectionClass(next) ?? 'none',
        source,
      });
  }, []);

  // The address names the selection when the page opens with one, and when Back or Forward moves
  // to another: `?select=pair:0-6`. Anything that is not a selection of this UltraServer is none.
  const addressed = params.get(SELECT_PARAM);
  useEffect(() => {
    const next = parseSelection(addressed);
    if (selectionKey(next) !== selectionKey(selectionRef.current)) select(next, 'address');
  }, [addressed, select]);

  const onPick = useCallback(
    (target: SceneTarget | null) => select(pickTarget(selectionRef.current, target), 'scene'),
    [select],
  );

  const menuOpen = menu.state !== 'closed';
  const wide = useMediaQuery(WIDE_QUERY);
  const inset = menuOpen && wide ? MENU_INSET : 0;
  // The schematic is drawn beside the menu, so its positions start that far from the left edge.
  const sceneLeft = modelShown ? 0 : inset;

  const onHover = useCallback(
    (target: SceneTarget | null, position: { x: number; y: number } | null) => {
      const box = viewportRef.current;
      const x = position ? position.x + sceneLeft : 0;
      tooltipRef.current?.show(
        target && position && box
          ? {
              target,
              x,
              y: position.y,
              flipX: x > box.clientWidth * 0.6,
              flipY: position.y > box.clientHeight * 0.6,
            }
          : null,
      );
    },
    [sceneLeft],
  );

  const onPanelSelect = useCallback((next: Selection | null) => select(next, 'panel'), [select]);

  const toggleClass = (name: LinkClass) => {
    const next = new Set(hidden);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    setHidden(next);
    track('ubenchx_legend_toggled', { test: TEST, series: name, enabled: !next.has(name) });
  };

  const scene: SceneProps = {
    t,
    colorMode,
    hidden,
    selection,
    onPick,
    onHover,
  };

  const csv = () => {
    const table = topologyCsv();
    exportToCsv(`InferenceX_${ID}`, table.headers, table.rows, [
      t.csvNote,
      ...TOPOLOGY_RESULT.metadata.sources.map((source) => source.url),
    ]);
  };

  return (
    <div className="flex flex-col gap-4" role="group" aria-label={t.aria}>
      {/* The view's own controls are in the menu of the scene. */}
      <UbenchxHub hardware="trainium3" current={TEST} />

      <section className={styles.result}>
        <figure className="relative min-w-0" data-testid={`${ID}-figure`}>
          <Card className="relative">
            <ChartButtons
              chartId={ID}
              analyticsPrefix="ubenchx"
              hideZoomReset
              hidePngAspectRatio
              onExportPng={() => captureRef.current?.()}
              onExportCsv={csv}
              exportFileName={`InferenceX_${ID}`}
              className="md:absolute md:z-10 md:mb-0"
            />
            <div id={ID} data-export-width="live" className="min-w-0">
              <figcaption className="md:pr-24">
                <Heading as="h2" level="card">
                  {t.title}
                  <HeadingQualifier>{t.qualifier}</HeadingQualifier>
                </Heading>
              </figcaption>

              <div className="mt-3 min-w-0">
                <div
                  className="overflow-hidden rounded-xl border border-border bg-card"
                  data-testid={`${ID}-scene`}
                  data-view={modelShown ? '3d' : '2d'}
                  data-color-mode={colorMode}
                >
                  <div className="relative">
                    <div
                      ref={viewportRef}
                      className="relative h-80 sm:h-[34rem] lg:h-[38rem]"
                      style={{ background: SCENE_COLORS.background }}
                    >
                      {modelMounted && (
                        <div className="absolute inset-0">
                          <Model
                            {...scene}
                            autoRotate={autoRotate && !reducedMotion}
                            zoomToSelection={zoomToSelection}
                            inset={inset}
                            resetSignal={resetSignal}
                            returnSignal={returnSignal}
                            onViews={setViews}
                            reducedMotion={reducedMotion}
                            onUnavailable={() => setModelFailed(true)}
                            onReadyChange={setModelReady}
                            captureRef={captureRef}
                          />
                        </div>
                      )}
                      {!modelShown && (
                        <div className="absolute inset-y-0 right-0" style={{ left: inset }}>
                          <Topology2D {...scene} />
                        </div>
                      )}
                      <SceneTooltip t={t} ref={tooltipRef} />
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        className="no-export absolute left-3 top-3 z-10 rounded-lg shadow-none"
                        aria-expanded={menuOpen}
                        aria-controls={`${ID}-menu`}
                        data-testid={`${ID}-menu-toggle`}
                        onClick={() => {
                          setMenu({ state: menuOpen ? 'closed' : 'open', settings: true });
                          track('ubenchx_topology_menu_toggled', {
                            test: TEST,
                            enabled: !menuOpen,
                          });
                        }}
                      >
                        {menuOpen ? <X /> : <Menu />}
                        {t.menu}
                      </Button>
                    </div>
                    {menuOpen && (
                      <TopologyMenu
                        t={t}
                        colorMode={colorMode}
                        onColorMode={setColorMode}
                        showMode={showModeOf(hidden)}
                        onShowMode={(mode) => setHidden(hiddenFor(mode))}
                        view={view}
                        onView={(value) => {
                          setViewChoice(value);
                          setModelFailed(false);
                        }}
                        modelMounted={modelMounted}
                        reducedMotion={reducedMotion}
                        autoRotate={autoRotate}
                        onAutoRotate={setAutoRotate}
                        zoomToSelection={zoomToSelection}
                        onZoomToSelection={setZoomToSelection}
                        views={views}
                        onReturn={() => setReturnSignal((value) => value + 1)}
                        onReset={() => setResetSignal((value) => value + 1)}
                        settingsOpen={menu.settings}
                        onSettingsOpen={(settings) => setMenu({ ...menu, settings })}
                        selection={selection}
                        onSelect={onPanelSelect}
                      />
                    )}
                  </div>
                  {notice && (
                    <p
                      className="no-export bg-muted px-3 py-2 text-xs leading-4 text-muted-foreground"
                      role="status"
                      data-testid={`${ID}-notice`}
                    >
                      {notice}
                    </p>
                  )}
                  <TopologyLegend
                    t={t}
                    colorMode={colorMode}
                    hidden={hidden}
                    onToggle={toggleClass}
                    onReset={() => {
                      setHidden(new Set());
                      track('ubenchx_legend_filter_reset', { test: TEST });
                    }}
                  />
                </div>
                <p
                  className="no-export mt-2 text-xs leading-4 text-muted-foreground"
                  data-testid={`${ID}-instructions`}
                >
                  {modelLoading ? t.loading3d : modelShown ? t.instructions3d : t.instructions2d}
                </p>
              </div>

              <Trn3Footer result={TOPOLOGY_RESULT} />
              <div className="max-h-0 overflow-hidden" aria-hidden="true">
                <div id={`${ID}-export`} className="p-4" />
              </div>
            </div>
          </Card>
        </figure>
      </section>
    </div>
  );
}
