'use client';

import { useTheme } from 'next-themes';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  useInferenceActions,
  useInferenceData,
  useInferenceDisplay,
  useInferenceFilters,
} from '@/components/inference/InferenceContext';
import type { RenderableGraph } from '@/components/inference/types';
import type { Locale } from '@/lib/i18n/i18n';
import { isPreviewResult, OFFICIAL_PREVIEW_SERIES } from '@/components/ui/official-preview-notice';
import { getHardwareConfig, hardwareKeyMatchesAnyBase } from '@/lib/catalog/constants';
import { getModelLabel } from '@/lib/catalog/data-mappings';
import {
  ChartFocusContext,
  CompactPreviewContext,
  type ChartFocus,
} from '@/lib/redesign/chart-focus';
import {
  curateSeries,
  metricDirection,
  summarizeSeries,
  type MetricDirection,
  type SeriesSummary,
} from '@/lib/redesign/question';
import { useUiv } from '@/lib/redesign/use-uiv';
import { isDarkTheme } from '@/lib/themes/themes';

import { QUESTION_METRICS, type QuestionMetric } from './strings';

const SHOWN_LIMIT = 5;
const MAX_CURATION_ATTEMPTS = 3;

export interface QuestionAnswer {
  direction: MetricDirection;
  /** Each chip's best setup, best first. */
  chips: SeriesSummary[];
}

export interface QuestionState {
  graph: RenderableGraph | undefined;
  loading: boolean;
  model: string;
  modelLabel: string;
  metricKey: string;
  metric: QuestionMetric | undefined;
  answer: QuestionAnswer;
  /** The curated default: the top chips the chart draws. */
  shown: SeriesSummary[];
  featured: SeriesSummary | undefined;
  /** Setups with results for this selection, and how many the chart draws now. */
  setupCount: number;
  activeCount: number;
  showAll: boolean;
  setShowAll: (showAll: boolean) => void;
  feature: (hwKey: string) => void;
  /** The reader changed the legend, so the curated default stops reapplying. */
  touch: () => void;
  label: (hwKey: string) => string;
  answerFor: (metricKey: string) => QuestionAnswer;
  /** Chips whose results are an official preview, among every series with data. */
  previewKeys: ReadonlySet<string>;
  /** The preview notices that apply to the series drawn now, one per distinct notice. */
  previewNotes: PreviewNote[];
}

export interface PreviewNote {
  id: string;
  chips: string[];
  title: Record<Locale, string>;
  detail: Record<Locale, string>;
}

const QuestionContext = createContext<QuestionState | null>(null);

/** The active redesign's view of the chart, or null on the production design. */
export function useQuestion(): QuestionState | null {
  return useContext(QuestionContext);
}

const EMPTY: QuestionAnswer = { direction: 'higher', chips: [] };

function answer(graph: RenderableGraph | undefined, metricKey: string): QuestionAnswer {
  if (!graph) return EMPTY;
  const definition = graph.chartDefinition as unknown as Record<string, unknown>;
  const path = definition[metricKey];
  if (typeof path !== 'string') return EMPTY;
  const direction = metricDirection(metricKey, definition);
  return {
    direction,
    chips: curateSeries(summarizeSeries(graph.data, path, direction), Number.POSITIVE_INFINITY),
  };
}

/**
 * Ranks the chart's series for the selected metric, limits the chart to the top five chips and
 * features one of them. It must sit inside an InferenceProvider. A nested provider (the chart
 * inside the home page) reuses the outer one.
 */
export function QuestionProvider({
  enabled = true,
  children,
}: {
  enabled?: boolean;
  children: ReactNode;
}) {
  const outer = useContext(QuestionContext);
  const outerFocus = useContext(ChartFocusContext);
  const uiv = useUiv();
  const active = enabled && uiv !== 0 && outer === null;
  const { resolvedTheme } = useTheme();
  const { graphs, hwTypesWithData, loading } = useInferenceData();
  const { selectedModel, activeHwTypes, selectedGPUs } = useInferenceFilters();
  const { selectedYAxisMetric, selectedXAxisMode } = useInferenceDisplay();
  const { setHwFilter, selectAllHwTypes } = useInferenceActions();

  const graph = useMemo(() => {
    if (!active) return undefined;
    const wanted = selectedXAxisMode === 'interactivity' ? 'interactivity' : 'e2e';
    return graphs.find((candidate) => candidate.chartDefinition.chartType === wanted) ?? graphs[0];
  }, [active, graphs, selectedXAxisMode]);

  const current = useMemo(() => answer(graph, selectedYAxisMetric), [graph, selectedYAxisMetric]);
  const shown = useMemo(() => current.chips.slice(0, SHOWN_LIMIT), [current]);
  const [featuredKey, setFeaturedKey] = useState<string | null>(null);
  const [showAll, setShowAllState] = useState(false);
  const featured = current.chips.find((series) => series.hwKey === featuredKey) ?? current.chips[0];

  const signature = `${selectedModel}|${selectedYAxisMetric}|${selectedXAxisMode}|${[...hwTypesWithData].toSorted().join(',')}`;
  const touchedRef = useRef<string | null>(null);
  const attemptsRef = useRef({ signature: '', count: 0 });
  const wantedKey = shown.map((series) => series.hwKey).join(',');
  const comparing = selectedGPUs.length > 0;

  // The context resets hardware to its own default when the selection changes, so the curated
  // set is applied again until the two agree or the reader takes over.
  useEffect(() => {
    if (!active || showAll || comparing || !wantedKey) return;
    if (touchedRef.current === signature) return;
    const wanted = wantedKey.split(',');
    if (wanted.length === activeHwTypes.size && wanted.every((key) => activeHwTypes.has(key))) {
      return;
    }
    if (attemptsRef.current.signature !== signature) {
      attemptsRef.current = { signature, count: 0 };
    }
    if (attemptsRef.current.count >= MAX_CURATION_ATTEMPTS) return;
    attemptsRef.current.count += 1;
    setHwFilter(wanted);
  }, [active, showAll, comparing, wantedKey, signature, activeHwTypes, setHwFilter]);

  const touch = useCallback(() => {
    touchedRef.current = signature;
  }, [signature]);

  const setShowAll = useCallback(
    (next: boolean) => {
      setShowAllState(next);
      touchedRef.current = null;
      attemptsRef.current = { signature: '', count: 0 };
      if (next) selectAllHwTypes();
    },
    [selectAllHwTypes],
  );

  const feature = useCallback(
    (hwKey: string) => {
      setFeaturedKey(hwKey);
      if (activeHwTypes.has(hwKey)) return;
      touchedRef.current = signature;
      setHwFilter([...activeHwTypes, hwKey]);
    },
    [activeHwTypes, signature, setHwFilter],
  );

  const label = useCallback(
    (hwKey: string) => getHardwareConfig(hwKey, selectedModel).label,
    [selectedModel],
  );
  const answerFor = useCallback((metricKey: string) => answer(graph, metricKey), [graph]);

  const previewKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const point of graph?.data ?? []) if (isPreviewResult(point)) keys.add(point.hwKey);
    return keys;
  }, [graph]);
  const previewNotes = useMemo(() => {
    const notes: PreviewNote[] = [];
    for (const { id, baseGpuKeys, strings } of OFFICIAL_PREVIEW_SERIES) {
      const chips = new Set<string>();
      for (const hwKey of previewKeys) {
        if (activeHwTypes.has(hwKey) && hardwareKeyMatchesAnyBase(hwKey, baseGpuKeys)) {
          chips.add(label(hwKey));
        }
      }
      if (chips.size === 0) continue;
      // Most previews share one notice, so their chips share one footnote line.
      const same = notes.find(
        (note) => note.title.en === strings.en.title && note.detail.en === strings.en.chartDetail,
      );
      if (same) {
        same.chips.push(...chips);
      } else {
        notes.push({
          id,
          chips: [...chips],
          title: { en: strings.en.title, zh: strings.zh.title },
          detail: { en: strings.en.chartDetail, zh: strings.zh.chartDetail },
        });
      }
    }
    return notes;
  }, [previewKeys, activeHwTypes, label]);

  const state = useMemo<QuestionState | null>(
    () =>
      active
        ? {
            graph,
            loading: loading && !graph,
            model: selectedModel,
            modelLabel: getModelLabel(selectedModel),
            metricKey: selectedYAxisMetric,
            metric: QUESTION_METRICS.find((metric) => metric.key === selectedYAxisMetric),
            answer: current,
            shown,
            featured,
            setupCount: hwTypesWithData.size,
            activeCount: activeHwTypes.size,
            showAll,
            setShowAll,
            feature,
            touch,
            label,
            answerFor,
            previewKeys,
            previewNotes,
          }
        : null,
    [
      active,
      graph,
      loading,
      selectedModel,
      selectedYAxisMetric,
      current,
      shown,
      featured,
      hwTypesWithData,
      activeHwTypes,
      showAll,
      setShowAll,
      feature,
      touch,
      label,
      answerFor,
      previewKeys,
      previewNotes,
    ],
  );

  const featuredHwKey = featured?.hwKey;
  const focus = useMemo<ChartFocus | null>(
    () =>
      active && featuredHwKey && !showAll && !comparing
        ? {
            featured: featuredHwKey,
            muted: isDarkTheme(resolvedTheme) ? '#737b85' : '#9aa1a9',
          }
        : null,
    [active, featuredHwKey, showAll, comparing, resolvedTheme],
  );

  return (
    <QuestionContext.Provider value={outer ?? state}>
      <ChartFocusContext.Provider value={outer ? outerFocus : focus}>
        <CompactPreviewContext.Provider value={outer !== null || active}>
          {children}
        </CompactPreviewContext.Provider>
      </ChartFocusContext.Provider>
    </QuestionContext.Provider>
  );
}
