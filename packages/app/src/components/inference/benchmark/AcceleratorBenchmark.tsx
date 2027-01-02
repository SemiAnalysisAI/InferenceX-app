'use client';

import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';
import * as Dialog from '@radix-ui/react-dialog';
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { useResultsBeforeNavigation } from '@/components/dashboard/navigation-order';
import { InferenceXWordmark } from '@/components/header/inferencex-wordmark';
import { AtomEngineFootnote } from '@/components/ui/atom-engine-footnote';
import { track } from '@/lib/analytics/analytics';
import { analyticsPlacement } from '@/lib/analytics/placement';
import { useDialogCloseTracking } from '@/lib/analytics/use-dialog-close-tracking';
import type { MemoryBasis } from '@/lib/benchmarks/memory-basis';
import { overlayRunColor } from '@/lib/charts/overlay-run-style';
import { useGlobalFilterSelection } from '@/providers/GlobalFilterContext';
import { benchmarkCsv } from './benchmark-csv';
import { downloadCsv } from '@/lib/export/csv-export';
import { useLocale } from '@/lib/i18n/use-locale';
import {
  isModelDeprecated,
  getModelLabel,
  getPrecisionLabel,
  type Precision,
} from '@/lib/catalog/data-mappings';
import { useInferenceActions, useInferenceDisplay, useInferenceFilters } from '../InferenceContext';
import { metricForCostTier } from '../metric-registry';
import { rankSystems } from '../utils/system-readings';
import type { InferenceData, InferencePricing } from '../types';
import { PairPicker, PairSummary } from './BenchmarkComparison';
import { ComparisonTable, Delta, PointDetails, Rates, displayDate } from './BenchmarkDetails';
import { TargetMeasurements } from './TargetMeasurements';
import { BenchmarkPlot, ink } from './BenchmarkPlot';
import { coverageChange, sampleLabels, STRINGS } from './benchmark-copy';
import {
  benchmarkCurves,
  bounds,
  bracket,
  compareAt,
  formatValue,
  percent,
  hasReading,
  overlayDate,
  pricingFor,
  reversalAtTick,
  readingsAt,
  samplingAt,
  speedRanges,
  startingSpeed,
  systems,
  sourceGroups,
  type BenchmarkRows,
  type BenchmarkSelection,
  type Curve,
  type Match,
  type Pair,
  type Pricing,
  type Reading,
} from './benchmark-data';
import { comparisonDomain, seriesSlots } from './benchmark-scale';
import { benchmarkWarnings, isNonstandardPreview } from './benchmark-warnings';
import styles from './benchmark.module.css';

interface Props {
  phoneViewport: boolean;
  activeFilters?: ReactNode;
  selection: BenchmarkSelection | null;
  onSelectionChange: (value: BenchmarkSelection) => void;
  onPricingCommit?: (metric: string, memoryBasis: MemoryBasis) => void;
  rows: BenchmarkRows;
  runIndexByUrl: Record<string, number>;
  loading: boolean;
  modelPicker: ReactNode;
  onFull: (committed: BenchmarkSelection | null) => void;
}

type Panel = 'price' | 'speed' | 'choose' | 'details' | 'point' | 'rates' | 'coverage' | 'method';
type PricingSnapshot = InferencePricing & { option: Pricing; curves: Curve[]; speed: number };
const OPTIONS: Pricing[] = ['own', 'use', 'rental', 'chip'];

function pricingMetric(option: Pricing) {
  if (option === 'chip') return 'y_tpPerGpu';
  return `y_${metricForCostTier('tokensPerDollar', option === 'rental' ? 'rental' : 'hyperscaler')}`;
}

// ChartDisplay keys the benchmark by model, filters and snapshot. Within that
// scope, remember the last visible leaders of the current run across speed edits.
function useRankingSlots(source: string, leaders: Reading[], paused: boolean) {
  const keys = leaders.map((row) => row.gpu);
  const [saved, setSaved] = useState(() => ({ source, slots: seriesSlots(keys) }));
  const slots = seriesSlots(keys, saved.source === source ? saved.slots : undefined);
  if (!paused && slots !== saved.slots) setSaved({ source, slots });
  return keys.map((gpu) => slots.indexOf(gpu));
}

export function AcceleratorBenchmark({
  phoneViewport,
  activeFilters,
  selection,
  onSelectionChange,
  onPricingCommit,
  rows,
  runIndexByUrl,
  loading,
  modelPicker,
  onFull,
}: Props) {
  useResultsBeforeNavigation();
  const locale = useLocale();
  const t = STRINGS[locale];
  const {
    selectedModel,
    selectedRunId,
    selectedRunDate,
    selectedPrecisions,
    bestPerSku,
    quickFilters,
  } = useInferenceFilters();
  const { tcoBasis } = useGlobalFilterSelection();
  const { selectedYAxisMetric, memoryBasis } = useInferenceDisplay();
  const { setSelectedYAxisMetric, setMemoryBasis, setPricingPreview } = useInferenceActions();
  const pricing = pricingFor(selectedYAxisMetric, memoryBasis);
  const modelName = getModelLabel(selectedModel);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const pairHeadingRef = useRef<HTMLButtonElement>(null);
  const compareRef = useRef<HTMLButtonElement>(null);
  const restorePairFocus = useRef(false);
  const lastFocus = useRef<HTMLElement | null>(null);
  const inputId = useId();
  const all = useMemo(
    () => benchmarkCurves(rows, selectedModel, runIndexByUrl),
    [rows, selectedModel, runIndexByUrl],
  );
  const groups = useMemo(() => sourceGroups(all, runIndexByUrl), [all, runIndexByUrl]);
  const { source = 'official', target = null, pair = null } = selection ?? {};
  const curves = groups.get(source)?.curves ?? [];
  const [drag, setDrag] = useState<number | null>(null);
  const [anchor, setAnchor] = useState<number | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [input, setInput] = useState('');
  const [detailGpus, setDetailGpus] = useState<string[]>([]);
  const [picked, setPicked] = useState<InferenceData | null>(null);
  const [last, setLast] = useState<PricingSnapshot | null>(null);
  const [previous, setPrevious] = useState<PricingSnapshot | null>(null);
  const range = bounds(curves);
  const { min, max } = range ?? { min: 0, max: 0 };
  const committed = last?.speed ?? target ?? startingSpeed(curves);
  // A refresh unmounts the plot before its pointer can commit or cancel.
  if (loading && drag !== null) setDrag(null);
  const speed = drag ?? committed;
  const readings = readingsAt(curves, speed);
  const ranked = rankSystems(readings);
  const names = new Map(systems(curves));
  const name = (gpu: string) => names.get(gpu) ?? HW_REGISTRY[gpu]?.label ?? gpu.toUpperCase();
  // Keep the selected pair through a price preview, including when data disappears.
  if (pair) {
    for (const gpu of [pair.subject, pair.baseline]) {
      if (!names.has(gpu))
        names.set(gpu, (last ?? previous)?.curves.find((c) => c.gpu === gpu)?.name ?? name(gpu));
    }
  }
  const selected = pair;
  const ranges = useMemo(() => speedRanges(curves, selected), [curves, selected]);
  const comparison = selected ? compareAt(readings, selected) : null;
  // Keep the range mounted through a gap during a drag. In the normal case,
  // the chart and table always refer to exactly the same set of systems.
  const gap = selected ? !comparison : ranked.length === 0;
  const fallback = gap && drag !== null ? readingsAt(curves, committed) : null;
  const activePair = fallback && selected ? compareAt(fallback, selected) : comparison;
  const plotted = activePair
    ? [activePair.subject, activePair.baseline]
    : selected
      ? []
      : fallback
        ? rankSystems(fallback)
        : ranked;
  const displayed = selected ? plotted : ranked;
  // Keep the open sheet tied to the current results. Data can refresh in
  // place without a change to the URL, price basis, speed or model.
  const inspecting = panel === 'details' || panel === 'point';
  const detail = inspecting ? displayed.filter((row) => detailGpus.includes(row.gpu)) : [];
  const pointRow =
    panel === 'point' && picked
      ? detail.find((row) => bracket(row.points, speed).includes(picked))
      : null;
  if (inspecting && (detail.length !== detailGpus.length || (panel === 'point' && !pointRow))) {
    setPanel(null);
    setPicked(null);
  }
  const warnings = benchmarkWarnings(displayed, selectedModel, locale, gap ? undefined : speed);
  const domain = selected ? comparisonDomain(curves, selected, committed) : null;
  const viewAnchor = anchor ?? domain?.anchor ?? committed;
  const leaders = plotted.slice(0, 3);
  // A pair has fixed subject/baseline roles. Neither it nor a draft price
  // should replace the ranking's colors when the reader returns.
  const rankingSlots = useRankingSlots(
    source,
    selected ? [] : leaders,
    loading || last !== null || selected !== null,
  );
  const slots = selected ? [0, 1] : rankingSlots;
  const maximum = domain?.maximum ?? Math.max(max, committed);
  const reversal =
    selected && drag === null ? reversalAtTick(curves, selected, speed, viewAnchor, maximum) : null;
  const pairName = (p: Pair) => `${name(p.subject)} ${t.vs} ${name(p.baseline)}`;
  const precision = selectedPrecisions
    .map((value) => getPrecisionLabel(value as Precision))
    .join(' / ');
  const stamp =
    source === 'official'
      ? displayDate(selectedRunDate, locale) || t.latest
      : displayDate(overlayDate(curves), locale) ||
        (curves.length > 0 ? t.multipleDates : t.unofficial);
  const status = isModelDeprecated(selectedModel)
    ? locale === 'zh'
      ? ' · 已弃用'
      : ' · Deprecated'
    : '';
  // Paired readings carry their own sampling method and run dates. The two
  // systems can differ at the same target, including exact vs estimated.
  const meta = `AgentX · ${precision}${selected ? '' : ` · ${stamp}`}${status}`;
  const byChip = pricing === 'chip';
  const units = byChip ? t.measuredChip : t.measuredDollar;
  const samples = selected ? [] : ranked.map((row) => samplingAt(row, speed));
  const { mixed, unitLabel } = sampleLabels(samples, units, t);
  const current = ranked[0];
  const prior = panel === 'price' || panel === 'rates' ? last : previous;
  const previousRanked = prior ? rankSystems(readingsAt(prior.curves, speed)) : [];
  const lost = previousRanked.filter((item) => !ranked.some((r) => r.gpu === item.gpu));
  const extra = prior
    ? ranked.filter((item) => !previousRanked.some((r) => r.gpu === item.gpu))
    : [];
  const outside = systems(curves).filter(
    ([gpu]) => !ranked.some((row) => row.gpu === gpu) && !lost.some((row) => row.gpu === gpu),
  );
  const showDifference =
    prior &&
    pricing !== prior.option &&
    (selected
      ? !comparison && Boolean(compareAt(readingsAt(prior.curves, speed), selected))
      : lost.length > 0 || extra.length > 0);
  const previousPlace = current ? previousRanked.findIndex((row) => row.gpu === current.gpu) : -1;
  const allAheadLost =
    previousPlace > 0 &&
    previousRanked.slice(0, previousPlace).every((item) => lost.includes(item));
  const difference = coverageChange(lost.length, extra.length, locale);
  const stage = useRef<HTMLElement | null>(null);
  const placement = analyticsPlacement('inference_dashboard');

  useDialogCloseTracking(panel !== null, 'inference_benchmark_sheet_closed', {
    model: selectedModel,
  });
  useLayoutEffect(() => {
    if (panel) titleRef.current?.focus({ preventScroll: true });
  }, [panel]);

  // A layout or model change can remove an open sheet without calling close().
  useLayoutEffect(() => () => setPricingPreview(null), [setPricingPreview]);

  function open(next: Panel) {
    if (!panel)
      lastFocus.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!panel && next === 'price')
      setLast({ option: pricing, curves, speed, metric: selectedYAxisMetric, memoryBasis });
    if (next === 'speed') setInput(String(speed));
    track('inference_benchmark_sheet_opened', { panel: next, model: selectedModel });
    setPanel(next);
  }

  function previewPricing(option: Pricing) {
    const basis = option === 'use' ? 'by-use' : 'provisioned';
    const metric = pricingMetric(option);
    setPricingPreview(option === last?.option ? null : { metric, memoryBasis: basis });
    track('inference_benchmark_metric_previewed', { metric, basis });
  }

  function commitPricing({ metric, memoryBasis: basis }: InferencePricing) {
    onSelectionChange({ source, pair, target: speed });
    setAnchor(null);
    if ((last?.memoryBasis ?? memoryBasis) !== basis) {
      setMemoryBasis(basis);
      track('inference_memory_basis_changed', { basis });
    }
    if (metric !== (last?.metric ?? selectedYAxisMetric)) setSelectedYAxisMetric(metric);
    onPricingCommit?.(metric, basis);
    track('inference_benchmark_metric_changed', { metric, basis });
  }

  function close(commit = false) {
    if ((panel === 'price' || panel === 'rates') && last) {
      if (commit && pricing !== last.option) {
        setPrevious(last);
        commitPricing({ metric: selectedYAxisMetric, memoryBasis });
      }
      setPricingPreview(null);
      setLast(null);
    }
    setPanel(null);
  }

  function updateSpeed(n: number, commit: boolean) {
    if (!commit) {
      setDrag(n);
      return;
    }
    setDrag(null);
    // Never strand a touch or keyboard user on a gap with no slider to return to.
    if (n === committed || !hasReading(curves, pair, n)) return;
    setAnchor(viewAnchor);
    onSelectionChange({ source, pair, target: n });
    track('inference_benchmark_speed_selected', { interactivity: n, model: selectedModel });
  }

  function inspect(item: Match | Reading) {
    setDetailGpus('subject' in item ? [item.subject.gpu, item.baseline.gpu] : [item.gpu]);
    open('details');
  }

  function changePair(next: Pair | null, nextTarget = committed) {
    restorePairFocus.current = Boolean(next);
    onSelectionChange({ source, pair: next, target: nextTarget });
    setAnchor(null);
    close();
    track('inference_benchmark_comparison_changed', {
      gpus: next ? [next.subject, next.baseline] : [],
      enabled: Boolean(next),
    });
    stage.current?.scrollIntoView({ block: 'start' });
    if (!next) requestAnimationFrame(() => compareRef.current?.focus({ preventScroll: true }));
  }

  function selectRun(next: string) {
    onSelectionChange({ source: next, pair: null, target: null });
    setAnchor(null);
    setPrevious(null);
    track('inference_benchmark_run_changed', { run_index: groups.get(next)?.runIndex ?? null });
  }

  function exportRows() {
    if (loading || (selected ? !comparison : ranked.length === 0)) return;
    const body = benchmarkCsv({
      locale,
      model: selectedModel,
      date: selectedRunDate,
      metric: selectedYAxisMetric,
      memoryBasis,
      tcoBasis,
      selectedRunId,
      selectedPrecisions,
      bestPerSku,
      quickFilters,
      curves,
      speed,
      ranked,
      comparison,
    });
    downloadCsv(`inferencex-${selectedModel}-${speed}.csv`, body);
    track('inference_benchmark_csv_downloaded', {
      metric: selectedYAxisMetric,
      interactivity: speed,
    });
  }

  const compareAction = (
    <button
      ref={compareRef}
      type="button"
      className={styles.compare}
      disabled={loading || names.size < 2}
      onClick={() => open('choose')}
    >
      <ArrowLeftRight size={16} />
      {t.compare}
    </button>
  );
  const bar = (
    <div className={styles.bar} {...placement}>
      <a
        href={locale === 'zh' ? '/zh' : '/'}
        aria-label={t.home}
        className={styles.brand}
        onClick={() => track('inference_benchmark_home_clicked')}
      >
        <InferenceXWordmark />
      </a>
      {selected ? (
        <button
          type="button"
          className={styles.compare}
          aria-label={t.ranking}
          onClick={() => changePair(null)}
        >
          <ChevronLeft size={17} /> {t.ranking}
        </button>
      ) : (
        compareAction
      )}
    </div>
  );
  // Use the top bar already owned by the site. The inline fallback also works in component tests.
  const header =
    !phoneViewport || typeof document === 'undefined'
      ? null
      : document.querySelector('#mobile-benchmark-actions');
  const prompt = speed > 0 ? `${speed} tok/s/user` : '';
  const inRange = /^\d+$/u.test(input) && Number(input) >= min && Number(input) <= max;
  const safeInput = panel === 'speed' && inRange && hasReading(curves, pair, Number(input));
  const explanation = selected ? (
    comparison ? (
      <>
        <p>{t.pairMethod}</p>
        <p>{t.changeMethod}</p>
      </>
    ) : (
      <p>{t.noPair}</p>
    )
  ) : (
    <p>{t.method}</p>
  );
  const sheetHeading =
    panel === null
      ? ''
      : {
          speed: t.target,
          price: t.price,
          choose: t.pair,
          details: detail.length === 1 ? detail[0].name : t.runs,
          point: pickTitle(),
          rates: t.rate,
          coverage: t.coverage,
          method: t.why,
        }[panel];
  function pickTitle() {
    return picked?.id ? `${t.point} ${picked.id}` : t.runDetails;
  }
  const back = panel === 'point' ? 'details' : panel === 'rates' ? 'price' : null;

  return (
    <section
      ref={stage}
      className={styles.benchmark}
      aria-label={modelName}
      data-testid="accelerator-benchmark"
      {...placement}
    >
      {phoneViewport && (header ? createPortal(bar, header) : bar)}
      <div className={styles.headline}>
        <div className={styles.heading}>
          {selected ? (
            <button
              ref={pairHeadingRef}
              type="button"
              className={styles.pairHeading}
              onClick={() => open('choose')}
            >
              {name(selected.subject)} <span>{t.vs}</span> {name(selected.baseline)}
              <ChevronDown size={20} />
            </button>
          ) : (
            modelPicker
          )}
        </div>
        <p className={styles.meta}>
          {selected && <span className={styles.compareModel}>{modelName}</span>}
          {meta}
        </p>
        {!phoneViewport &&
          (selected ? (
            <button type="button" className={styles.compare} onClick={() => changePair(null)}>
              <ChevronLeft size={17} /> {t.back}
            </button>
          ) : (
            compareAction
          ))}
        <button
          className={styles.settings}
          data-testid="benchmark-full-controls"
          type="button"
          onClick={() => onFull(loading || !range ? null : { source, pair, target: committed })}
          aria-label={t.full}
          title={t.fullNote}
        >
          <SlidersHorizontal size={17} />
          {t.full}
        </button>
      </div>
      {activeFilters}
      {!bestPerSku && <p className={styles.note}>{t.visibleOnly}</p>}
      {groups.size > 1 && (
        <div className={styles.sources} role="group" aria-label={t.sources}>
          {[...groups.entries()].map(([key, { runIndex }]) => (
            <button
              key={key}
              type="button"
              aria-pressed={source === key}
              onClick={() => selectRun(key)}
            >
              {runIndex !== null && <i style={{ background: overlayRunColor(runIndex) }} />}
              {runIndex === null ? t.official : `${t.unofficial} ${runIndex + 1}`}
            </button>
          ))}
        </div>
      )}
      <div className={styles.workspace} data-comparing={Boolean(selected)}>
        <div className={styles.chart}>
          <button
            className={styles.metric}
            type="button"
            disabled={loading}
            aria-label={`${t.price}, ${byChip ? t.throughput : t.metric}, ${t.basis[pricing]}`}
            onClick={() => open('price')}
          >
            <span>{byChip ? t.throughput : t.metric}</span>
            <span>
              {t.basis[pricing]} <ChevronDown size={15} />
            </span>
          </button>
          {!loading && showDifference && (
            <div className={styles.changeNotice}>
              <button type="button" onClick={() => open('coverage')}>
                {selected ? t.noPair : difference}
                <ChevronRight size={14} />
              </button>
              <button
                type="button"
                className={styles.link}
                onClick={() => {
                  commitPricing(prior);
                  setPrevious(null);
                }}
              >
                {t.undo}
              </button>
            </div>
          )}
          {loading && (
            <div role="status" className={styles.placeholder}>
              {curves.length > 0 ? t.updating : t.loading}
            </div>
          )}
          {!loading && (
            <>
              {activePair && phoneViewport && (
                <PairSummary comparison={comparison} prompt={prompt} />
              )}
              {plotted.length > 0 ? (
                <BenchmarkPlot
                  ranges={ranges}
                  curves={leaders.map((row, i) => ({ ...row, slot: slots[i] }))}
                  pairMode={selected !== null}
                  anchor={viewAnchor}
                  maximum={maximum}
                  committed={committed}
                  speed={speed}
                  onSpeed={updateSpeed}
                />
              ) : (
                <div className={styles.empty} role="status">
                  <p>
                    {prompt} · {selected ? t.noPair : range ? t.noReading : t.noData}
                  </p>
                  {range && !selected && (
                    <button
                      type="button"
                      className={styles.link}
                      onClick={() => {
                        updateSpeed(startingSpeed(curves), true);
                        setAnchor(null);
                      }}
                    >
                      {t.reset}
                    </button>
                  )}
                </div>
              )}
              {range && (
                <button className={styles.axis} type="button" onClick={() => open('speed')}>
                  {t.speed} (tok/s/user) <ChevronDown size={15} />
                </button>
              )}
              <span className="sr-only" aria-live="polite">
                {drag === null &&
                  selected &&
                  comparison &&
                  `${prompt}, ${pairName(selected)}, ${t.vsBase} ${comparison.baseline.name} ${percent(comparison.change)}`}
                {drag === null &&
                  !selected &&
                  current &&
                  `${prompt}, ${current.name}, ${formatValue(current.value)} ${units}`}
              </span>
            </>
          )}
        </div>
        {!loading && (
          <div className={styles.readout}>
            {activePair && !phoneViewport && (
              <PairSummary comparison={comparison} prompt={prompt} />
            )}
            {comparison ? (
              <>
                <ComparisonTable best={comparison} speed={speed} units={units} onSelect={inspect} />
                {reversal && (
                  <button
                    type="button"
                    className={styles.reversal}
                    onClick={() => updateSpeed(reversal.target, true)}
                  >
                    <span>
                      {locale === 'zh'
                        ? `速度改为 ${reversal.target} tok/s/user`
                        : `At ${reversal.target} tok/s/user`}
                    </span>
                    <span>
                      {reversal.subject} <Delta change={reversal.change} />
                      <ChevronRight size={16} />
                    </span>
                  </button>
                )}
              </>
            ) : selected ? null : (
              <>
                <div className={styles.listHeader}>
                  <button type="button" onClick={() => open('speed')} disabled={!range}>
                    {t.best} {locale === 'zh' ? '·' : t.at} {speed} <ChevronDown size={16} />
                  </button>
                  <span>{unitLabel}</span>
                </div>
                {ranked.length > 3 && (
                  <p className={styles.plotKey}>
                    {locale === 'zh'
                      ? `图表显示 ${ranked.length} 款加速器中的前 3 款`
                      : `Top 3 of ${ranked.length} accelerators plotted`}
                  </p>
                )}
                <ol className={styles.ranking} data-testid="system-ranking">
                  {samples.map(({ row: item, preview, exact }, i) => (
                    <li key={item.gpu}>
                      <button type="button" className={styles.system} onClick={() => inspect(item)}>
                        <span
                          className={styles.place}
                          style={
                            i < 3 ? { backgroundColor: ink(slots[i], item.runIndex) } : undefined
                          }
                        >
                          {i + 1}
                        </span>
                        <span className={styles.name}>
                          {item.name} {preview && <em>{t.preview}</em>}
                          <small>
                            {[
                              HW_REGISTRY[item.gpu]?.vendor,
                              selectedPrecisions.length > 1 && item.precision.toUpperCase(),
                              mixed && (exact ? t.atTarget : t.estimate),
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </small>
                        </span>
                        <span className={styles.score}>{formatValue(item.value)}</span>
                        <ChevronRight className={styles.inspect} size={16} aria-hidden />
                        {current.value > 0 && item.value >= 0 && (
                          <i aria-hidden className={styles.track}>
                            <i
                              style={{
                                width: `${(100 * item.value) / current.value}%`,
                                backgroundColor: i < 3 ? ink(slots[i], item.runIndex) : undefined,
                              }}
                            />
                          </i>
                        )}
                      </button>
                    </li>
                  ))}
                </ol>
                {outside.length > 0 && (
                  <button
                    type="button"
                    className={styles.coverage}
                    onClick={() => open('coverage')}
                  >
                    {t.missing} · {outside.length} <ChevronRight size={16} />
                  </button>
                )}
              </>
            )}
            {warnings.map(({ text, href, ref }) => (
              <p key={text} className={styles.note} role="note">
                {text}
                {href && (
                  <>
                    {' '}
                    <a href={href} target="_blank" rel="noopener noreferrer" className="underline">
                      {ref}
                    </a>
                  </>
                )}
              </p>
            ))}
            {displayed.some((c) => c.preview && !isNonstandardPreview(c)) && (
              <p className={styles.note}>{t.previewNote}</p>
            )}
            <AtomEngineFootnote labels={displayed.map((c) => c.label)} className={styles.note} />
            <div className={styles.footer}>
              <button type="button" className={styles.link} onClick={() => open('method')}>
                {bestPerSku ? t.standardSelection : t.why} <ChevronRight size={15} />
              </button>
              <button
                type="button"
                className={styles.link}
                onClick={exportRows}
                disabled={selected ? !comparison : ranked.length === 0}
              >
                {t.download} <Download size={16} />
              </button>
            </div>
          </div>
        )}
      </div>
      <Dialog.Root
        open={panel !== null}
        onOpenChange={(value) => {
          if (!value) close();
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className={styles.backdrop} />
          <Dialog.Content
            className={styles.sheet}
            data-testid="benchmark-sheet"
            {...placement}
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              titleRef.current?.focus({ preventScroll: true });
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              const trigger = restorePairFocus.current ? pairHeadingRef.current : lastFocus.current;
              restorePairFocus.current = false;
              trigger?.focus({ preventScroll: true });
            }}
          >
            <div className={styles.sheetHead}>
              <button
                type="button"
                className={styles.round}
                aria-label={
                  back
                    ? back === 'price'
                      ? t.backPricing
                      : t.backMeasurements
                    : panel === 'price'
                      ? t.cancel
                      : t.close
                }
                onClick={() => (back ? open(back) : close())}
              >
                {back ? <ChevronLeft /> : <X size={20} />}
              </button>
              <Dialog.Title ref={titleRef} tabIndex={-1}>
                {sheetHeading}
              </Dialog.Title>
              {panel === 'price' ? (
                <button
                  type="button"
                  className={styles.confirm}
                  aria-label={t.done}
                  disabled={loading}
                  onClick={() => close(true)}
                >
                  <Check />
                </button>
              ) : back ? (
                <button
                  type="button"
                  className={styles.round}
                  aria-label={t.close}
                  onClick={() => close()}
                >
                  <X size={20} />
                </button>
              ) : (
                <span />
              )}
            </div>
            <div className={styles.sheetBody} key={panel}>
              <Dialog.Description className={styles.context}>
                {modelName} · {prompt}
              </Dialog.Description>
              {panel === 'price' && (
                <>
                  <div className={styles.options} role="group" aria-label={t.price}>
                    {OPTIONS.map((option) => (
                      <button
                        key={option}
                        type="button"
                        aria-pressed={pricing === option}
                        onClick={() => previewPricing(option)}
                      >
                        <span>
                          {t.titles[option]}
                          <small>{t.descriptions[option]}</small>
                        </span>
                        {pricing === option && <Check size={20} />}
                      </button>
                    ))}
                  </div>
                  <div className={styles.summary} aria-live="polite">
                    {loading ? (
                      t.updating
                    ) : selected ? (
                      comparison ? (
                        <>
                          <div className={styles.subHead}>
                            <strong>{pairName(selected)}</strong>
                            <strong>
                              <Delta change={comparison.change} />
                            </strong>
                          </div>
                          {[comparison.subject, comparison.baseline].map((row) => (
                            <div className={styles.estimate} key={row.gpu}>
                              <span>
                                {row.name} {samplingAt(row, speed).preview && t.preview}
                              </span>
                              <span>
                                {formatValue(row.value)} {units}
                              </span>
                            </div>
                          ))}
                        </>
                      ) : (
                        t.noPair
                      )
                    ) : current ? (
                      <>
                        <div className={styles.subHead}>
                          <strong>
                            {current.name} {samplingAt(current, speed).preview && ` · ${t.preview}`}
                          </strong>
                          <strong>
                            {formatValue(current.value)} {units}
                          </strong>
                        </div>
                        <p>
                          {locale === 'zh'
                            ? `在 ${ranked.length} 款有估算值的加速器中排名第一`
                            : `First among ${ranked.length} accelerators with estimates`}
                        </p>
                        {showDifference && (
                          <p>
                            {allAheadLost && previousPlace > 1
                              ? locale === 'zh'
                                ? `此前排名靠前的 ${previousPlace} 款加速器在当前速度下均无估算值。`
                                : `The ${previousPlace} accelerators previously ahead have no estimate at this speed.`
                              : difference}
                          </p>
                        )}
                      </>
                    ) : (
                      t.noReading
                    )}
                  </div>
                  <button type="button" className={styles.link} onClick={() => open('rates')}>
                    {t.rate}
                    <ChevronRight size={16} />
                  </button>
                </>
              )}
              {panel === 'rates' && (
                <Rates
                  tcoBasis={tcoBasis}
                  pair={selected}
                  curves={curves}
                  reference={[...(last?.curves ?? []), ...(previous?.curves ?? [])]}
                />
              )}
              {panel === 'speed' && (
                <form
                  className={styles.form}
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (safeInput) {
                      updateSpeed(Number(input), true);
                      setAnchor(Number(input));
                      close();
                    }
                  }}
                >
                  <label htmlFor={inputId}>{t.speed} (tok/s/user)</label>
                  <input
                    type="text"
                    id={inputId}
                    inputMode="numeric"
                    pattern="[0-9]+"
                    value={input}
                    className={styles.textbox}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(event) => setInput(event.currentTarget.value)}
                    aria-invalid={!safeInput}
                    aria-describedby={`${inputId}-hint`}
                    required
                  />
                  <p className={styles.note} id={`${inputId}-hint`}>
                    {t.speedHelp}
                    <br />
                    {ranges.length > 0 ? (
                      <>
                        {selected ? t.commonRange : t.range}{' '}
                        {ranges
                          .map((r) => (r.min === r.max ? String(r.min) : `${r.min}–${r.max}`))
                          .join(locale === 'zh' ? '、' : ', ')}
                        {locale === 'zh' ? '。' : '.'}
                      </>
                    ) : selected ? (
                      t.noOverlap
                    ) : (
                      t.noData
                    )}
                  </p>
                  <p
                    role="status"
                    className={styles.note}
                    hidden={safeInput || !inRange || ranges.length === 0}
                  >
                    {selected ? t.noPair : t.noReading}
                  </p>
                  <button className={styles.primary} type="submit" disabled={!safeInput}>
                    {t.apply}
                  </button>
                </form>
              )}
              {panel === 'choose' && (
                <PairPicker
                  selected={selected}
                  names={names}
                  curves={curves}
                  speed={speed}
                  ranked={ranked}
                  units={units}
                  onView={changePair}
                />
              )}
              {panel === 'details' && (
                <>
                  {detail.length === 2 && (
                    <div className={styles.subHead}>
                      <strong>
                        {detail[0].name} {t.vs} {detail[1].name}
                      </strong>
                      <strong>
                        {detail.every((row) => row.points.some((p) => p.x === speed))
                          ? t.atTarget
                          : t.estimate}{' '}
                        <Delta change={detail[0].value / detail[1].value - 1} />
                      </strong>
                    </div>
                  )}
                  <TargetMeasurements
                    rows={detail}
                    speed={speed}
                    units={units}
                    onPoint={(item) => {
                      setPicked(item.point);
                      open('point');
                    }}
                  />
                </>
              )}
              {picked && pointRow && <PointDetails point={picked} row={pointRow} units={units} />}
              {panel === 'method' && (
                <div className={styles.explanation}>
                  <p>{t.definition}</p>
                  {bestPerSku && (
                    <>
                      <h3>{t.standardSelection}</h3>
                      <p>{t.scope}</p>
                    </>
                  )}
                  {explanation}
                  <p>{t.equal}</p>
                  <p>{t.sourceWarning}</p>
                </div>
              )}
              {panel === 'coverage' && (
                <div className={styles.explanation}>
                  {lost.length > 0 && (
                    <>
                      <h3>{t.noPrice}</h3>
                      <p>{lost.map((row) => row.name).join(' · ')}</p>
                    </>
                  )}
                  {extra.length > 0 && prior && (
                    <>
                      <h3>{t.basis[pricing]}</h3>
                      <p>{extra.map((row) => row.name).join(' · ')}</p>
                    </>
                  )}
                  {outside.length > 0 && (
                    <>
                      <h3>{t.missing}</h3>
                      <p>{outside.map(([, label]) => label).join(' · ')}</p>
                    </>
                  )}
                  {explanation}
                </div>
              )}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
}
