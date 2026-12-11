'use client';

import { RotateCcw } from 'lucide-react';
import dynamic from 'next/dynamic';
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  useSyncExternalStore,
  type Ref,
} from 'react';

import { useReducedMotion } from '@/components/inference/replay/useReducedMotion';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ChartButtons } from '@/components/ui/chart-buttons';
import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { LabelWithTooltip } from '@/components/ui/label-with-tooltip';
import { Switch } from '@/components/ui/switch';
import { useClientSearchParams } from '@/hooks/useClientSearch';
import { track } from '@/lib/analytics/analytics';
import { exportToCsv } from '@/lib/export/csv-export';
import { useLocale } from '@/lib/i18n/use-locale';

import { UbenchxHub } from '../../UbenchxHub';
import { Trn3Footer } from '../Trn3Footer';
import { Trn3Select } from '../Trn3Select';
import { SCENE_COLORS } from './colors';
import { chipLabel, coreLabel, linkEnds } from './labels';
import {
  HEATMAP_SIZE,
  measureLink,
  offScaleLatencyRange,
  TOPOLOGY_EXTRAS,
  type HeatmapKind,
} from './measure';
import { TOPOLOGY_RESULT } from './result';
import type { SceneProps, SceneTarget } from './scene-types';
import { STRINGS, type TopologyStrings } from './strings';
import type { LinkClass } from './structure';
import { Topology2D } from './Topology2D';
import { TopologyHeatmap } from './TopologyHeatmap';
import { RampLegend, TopologyLegend } from './TopologyLegend';
import { TopologyPanel } from './TopologyPanel';
import {
  COLOR_MODES,
  contextChip,
  formatCycles,
  formatGbps,
  hiddenFor,
  linkOf,
  pickTarget,
  selectionClass,
  selectionKey,
  SHOW_MODES,
  showModeOf,
  topologyCsv,
  type ColorMode,
  type Selection,
  type ShowMode,
  type ViewMode,
} from './view-model';

const TEST = 'topology';
const ID = 'trainium3-topology';
const VIEWS: readonly ViewMode[] = ['3d', '2d'];
const HEATMAPS = Object.keys(HEATMAP_SIZE) as HeatmapKind[];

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
          className="pointer-events-none absolute z-20 w-max max-w-64 rounded-md border border-border bg-popover p-2.5 text-xs leading-4 text-popover-foreground shadow-md"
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
  resetSignal: number;
  reducedMotion: boolean;
  onUnavailable: () => void;
  onReadyChange: (ready: boolean) => void;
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
  const [heatmap, setHeatmap] = useState<HeatmapKind>('chip');
  const [selection, setSelection] = useState<Selection | null>(null);
  const [heatHover, setHeatHover] = useState<Selection | null>(null);
  const [autoRotate, setAutoRotate] = useState(true);
  const [resetSignal, setResetSignal] = useState(0);
  const [modelReady, setModelReady] = useState(false);
  const [modelFailed, setModelFailed] = useState(false);

  const viewportRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<TooltipHandle>(null);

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

  const select = useCallback((next: Selection | null, source: string) => {
    setSelection(next);
    setHeatHover(null);
    tooltipRef.current?.show(null);
    // A selected chip opens its own matrix.
    if (next?.kind === 'chip') setHeatmap('chip');
    if (next)
      track('ubenchx_topology_selected', {
        test: TEST,
        kind: next.kind,
        link_class: selectionClass(next) ?? 'none',
        source,
      });
  }, []);

  const selectionRef = useRef(selection);
  useEffect(() => {
    selectionRef.current = selection;
  }, [selection]);
  const onPick = useCallback(
    (target: SceneTarget | null) => select(pickTarget(selectionRef.current, target), 'scene'),
    [select],
  );

  const onHover = useCallback(
    (target: SceneTarget | null, position: { x: number; y: number } | null) => {
      const box = viewportRef.current;
      tooltipRef.current?.show(
        target && position && box
          ? {
              target,
              x: position.x,
              y: position.y,
              flipX: position.x > box.clientWidth * 0.6,
              flipY: position.y > box.clientHeight * 0.6,
            }
          : null,
      );
    },
    [],
  );

  const onHeatHover = useCallback((next: Selection | null) => {
    setHeatHover((current) => (selectionKey(current) === selectionKey(next) ? current : next));
  }, []);
  const onHeatSelect = useCallback((next: Selection) => select(next, 'heatmap'), [select]);
  const onPanelSelect = useCallback((next: Selection | null) => select(next, 'panel'), [select]);

  const toggleClass = (name: LinkClass) => {
    const next = new Set(hidden);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    setHidden(next);
    track('ubenchx_legend_toggled', { test: TEST, series: name, enabled: !next.has(name) });
  };

  const showMode = showModeOf(hidden);
  const showOptions: ShowMode[] =
    showMode === 'custom' ? [...SHOW_MODES, 'custom'] : [...SHOW_MODES];

  const scene: SceneProps = {
    t,
    colorMode,
    hidden,
    selection,
    externalHover: heatHover,
    onPick,
    onHover,
  };

  const context = contextChip(selection);
  const scales = TOPOLOGY_EXTRAS.heatmap_scales;
  const offScale = offScaleLatencyRange();
  const csv = () => {
    const table = topologyCsv();
    exportToCsv(`InferenceX_${ID}`, table.headers, table.rows, [
      t.csvNote,
      ...TOPOLOGY_RESULT.metadata.sources.map((source) => source.url),
    ]);
  };

  return (
    <div className="flex flex-col gap-4" role="group" aria-label={t.aria}>
      <UbenchxHub
        hardware="trainium3"
        current={TEST}
        chartControls={
          <>
            <Trn3Select
              id={`${ID}-color`}
              label={t.colorBy}
              tooltip={t.colorByTooltip}
              value={colorMode}
              options={COLOR_MODES.map((value) => ({ value, label: t.colorModes[value] }))}
              onChange={setColorMode}
              test={TEST}
              control="color_by"
            />
            <Trn3Select
              id={`${ID}-show`}
              label={t.show}
              tooltip={t.showTooltip}
              value={showMode}
              options={showOptions.map((value) => ({ value, label: t.showModes[value] }))}
              onChange={(value) => {
                if (value !== 'custom') setHidden(hiddenFor(value));
              }}
              test={TEST}
              control="show_links"
            />
            <Trn3Select
              id={`${ID}-view`}
              label={t.view}
              tooltip={t.viewTooltip}
              value={view}
              options={VIEWS.map((value) => ({ value, label: t.views[value] }))}
              onChange={(value) => {
                setViewChoice(value);
                setModelFailed(false);
              }}
              test={TEST}
              control="view"
            />
            <Trn3Select
              id={`${ID}-matrix`}
              label={t.heatmap}
              tooltip={t.heatmapTooltip}
              value={heatmap}
              options={HEATMAPS.map((value) => ({ value, label: t.heatmaps[value] }))}
              onChange={setHeatmap}
              test={TEST}
              control="heatmap"
            />
            <div className="flex min-w-0 flex-col space-y-1.5 sm:col-span-2">
              <LabelWithTooltip
                htmlFor={`${ID}-auto-rotate`}
                label={t.autoRotate}
                tooltip={t.autoRotateTooltip}
              />
              <div className="flex min-h-9 flex-wrap items-center gap-3">
                <Switch
                  id={`${ID}-auto-rotate`}
                  data-testid={`${ID}-auto-rotate`}
                  checked={autoRotate && modelMounted && !reducedMotion}
                  disabled={!modelMounted || reducedMotion}
                  onCheckedChange={(enabled) => {
                    setAutoRotate(enabled);
                    track('ubenchx_control_changed', {
                      test: TEST,
                      control: 'auto_rotate',
                      enabled,
                    });
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  data-testid={`${ID}-reset-view`}
                  disabled={!modelMounted}
                  onClick={() => {
                    setResetSignal((value) => value + 1);
                    track('ubenchx_view_reset', { test: TEST });
                  }}
                >
                  <RotateCcw />
                  {t.resetView}
                </Button>
              </div>
            </div>
          </>
        }
      />

      <section>
        <figure className="relative min-w-0" data-testid={`${ID}-figure`}>
          <Card className="relative">
            <ChartButtons
              chartId={ID}
              analyticsPrefix="ubenchx"
              hideZoomReset
              hideImageExport
              onExportCsv={csv}
              exportFileName={`InferenceX_${ID}`}
              className="md:absolute md:right-6 md:top-6 md:z-10 md:mb-0"
            />
            <figcaption className="md:pr-24">
              <Heading as="h2" level="card">
                {t.title}
                <HeadingQualifier>{t.qualifier}</HeadingQualifier>
              </Heading>
            </figcaption>

            <div className="mt-4 grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
              <div className="min-w-0">
                <div
                  className="overflow-hidden rounded-lg"
                  style={{ background: SCENE_COLORS.background }}
                  id={ID}
                  data-testid={`${ID}-scene`}
                  data-view={modelShown ? '3d' : '2d'}
                  data-color-mode={colorMode}
                >
                  <div ref={viewportRef} className="relative h-80 sm:h-[34rem] lg:h-[38rem]">
                    {modelMounted && (
                      <div className="absolute inset-0">
                        <Model
                          {...scene}
                          autoRotate={autoRotate && !reducedMotion}
                          resetSignal={resetSignal}
                          reducedMotion={reducedMotion}
                          onUnavailable={() => setModelFailed(true)}
                          onReadyChange={setModelReady}
                        />
                      </div>
                    )}
                    {!modelShown && (
                      <div className="absolute inset-0">
                        <Topology2D {...scene} />
                      </div>
                    )}
                    <SceneTooltip t={t} ref={tooltipRef} />
                  </div>
                  {notice && (
                    <p
                      className="px-3 py-2 text-xs leading-4"
                      style={{
                        color: SCENE_COLORS.label,
                        borderTop: `1px solid ${SCENE_COLORS.chip}`,
                      }}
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
                  className="mt-2 text-xs leading-4 text-muted-foreground"
                  data-testid={`${ID}-instructions`}
                >
                  {modelLoading ? t.loading3d : modelShown ? t.instructions3d : t.instructions2d}
                </p>
              </div>
              <div className="relative min-w-0">
                <div className="flex min-h-0 flex-col lg:absolute lg:inset-0">
                  <TopologyPanel t={t} selection={selection} onSelect={onPanelSelect} />
                </div>
              </div>
            </div>

            <Trn3Footer
              result={TOPOLOGY_RESULT}
              notes={[t.notes.classMeasurement, t.notes.separate, t.notes.article]}
              methodology={t.methodology}
            />
          </Card>
        </figure>
      </section>

      <section>
        <figure className="relative min-w-0" data-testid={`${ID}-heatmap-figure`}>
          <Card>
            <figcaption>
              <Heading as="h2" level="card">
                {t.heatmapTitles[heatmap]}
                <HeadingQualifier>
                  {heatmap === 'chip'
                    ? t.heatmapContext.chip(chipLabel(t, context))
                    : heatmap === 'node'
                      ? t.heatmapContext.node(context >> 4)
                      : t.heatmapContext.ultraserver}
                </HeadingQualifier>
              </Heading>
            </figcaption>
            <div className="mt-4 grid min-w-0 items-start gap-x-8 gap-y-4 lg:grid-cols-[minmax(0,40rem)_minmax(0,1fr)]">
              <TopologyHeatmap
                key={heatmap}
                t={t}
                kind={heatmap}
                context={context}
                selection={selection}
                onHover={onHeatHover}
                onSelect={onHeatSelect}
              />
              <div className="min-w-0 space-y-3">
                <div className="grid gap-3" data-testid={`${ID}-heatmap-scales`}>
                  {heatmap === 'chip' ? (
                    <RampLegend
                      t={t}
                      scale="core_latency_cycles"
                      domain={scales.core_latency_cycles}
                      title={t.heatmapScales.core_latency_cycles}
                    />
                  ) : (
                    <>
                      <RampLegend
                        t={t}
                        scale="chip_latency_cycles"
                        domain={scales.chip_latency_cycles}
                        title={t.heatmapScales.chip_latency_cycles}
                        note={
                          heatmap === 'ultraserver'
                            ? t.offScale(formatCycles(offScale.min), formatCycles(offScale.max))
                            : undefined
                        }
                      />
                      <RampLegend
                        t={t}
                        scale="chip_bandwidth_gbps"
                        domain={scales.chip_bandwidth_gbps}
                        title={t.heatmapScales.chip_bandwidth_gbps}
                      />
                      <p className="text-xs leading-4 text-muted-foreground">{t.scaleSeparate}</p>
                    </>
                  )}
                </div>
                <div
                  className="max-w-[80ch] space-y-1.5 text-xs leading-5 text-muted-foreground"
                  data-testid={`${ID}-heatmap-notes`}
                >
                  <p>{t.heatmapCaptions[heatmap]}</p>
                  {heatmap === 'chip' && <p>{t.articleNote}</p>}
                  {heatmap === 'node' && <p>{t.trainium3nNote}</p>}
                  <p>{t.heatmapInstructions}</p>
                </div>
              </div>
            </div>
          </Card>
        </figure>
      </section>
    </div>
  );
}
