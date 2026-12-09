'use client';

import { DB_MODEL_TO_DISPLAY, DISPLAY_MODEL_TO_DB } from '@semianalysisai/inferencex-constants';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useSyncExternalStore } from 'react';

import { dedupeRowsToLatestPerConfig } from '@/components/inference/hooks/chart-data-core';
import { tokenBasisForMetric } from '@/components/inference/metric-registry';
import type { AggDataEntry, YAxisMetricKey } from '@/components/inference/types';
import { availabilityQueryOptions } from '@/hooks/api/use-availability';
import { benchmarkHistoryQueryOptions } from '@/hooks/api/use-benchmark-history';
import { benchmarkQueryOptions } from '@/hooks/api/use-benchmarks';
import type { BenchmarkRow } from '@/lib/api/api';
import { datesOfLines, linesForModels } from '@/lib/benchmarks/availability-index';
import { type TokenBasis, transformBenchmarkRows } from '@/lib/benchmarks/benchmark-transform';
import { type ChipBasis, DEFAULT_CHIP_BASIS } from '@/lib/benchmarks/chip-basis';
import { DEFAULT_TCO_BASIS, type TcoBasis } from '@/lib/catalog/constants';
import { remapInferencePoint } from '@/lib/charts/chart-utils';
import { readFeatureGateUnlocked } from '@/lib/runtime/use-feature-gate';
import { useSystemPowerModeler } from '@/lib/power/system-power-modeler';
import { formatDisplayDate } from '@/lib/shared/display-date';

import {
  getOnionChartContext,
  makeOnionConfigKey,
  type OnionChartContext,
  type OnionConfigPoint,
  publishOnionStockSnapshot,
  subscribeOnionChartContext,
} from './excalidraw-onion-store';

interface TransformSettings {
  tcoBasis: TcoBasis;
  tokenBasis: TokenBasis;
  chipBasis: ChipBasis;
}

/**
 * The transform settings the inference page uses, read from the address bar it keeps in sync
 * (g_tco, g_chips, i_tokens). The page fixes the percentile at p90 for every chart.
 */
function readTransformSettings(yMetricKey: string): TransformSettings {
  const params = new URLSearchParams(window.location.search);
  const requestedTokens: TokenBasis =
    readFeatureGateUnlocked() && params.get('i_tokens') === 'uncached' ? 'uncached' : 'total';
  return {
    tcoBasis: params.get('g_tco') === 'external' ? 'external' : DEFAULT_TCO_BASIS,
    chipBasis: params.get('g_chips') === 'total' ? 'total' : DEFAULT_CHIP_BASIS,
    tokenBasis: tokenBasisForMetric(`y_${yMetricKey}`, requestedTokens),
  };
}

const STOCK_PERCENTILE = 'p90';

function dedupeAsOfCutoff(
  rows: readonly BenchmarkRow[],
  ctx: OnionChartContext,
  dbKeys: readonly string[],
  cutoff: string,
) {
  const precSet = new Set(ctx.precisions.map((p) => p.toLowerCase()));
  const dbKeySet = new Set(dbKeys);
  const filtered = rows.filter((row) => {
    if (!row.date || row.date > cutoff) return false;
    if (dbKeySet.size > 0 && row.model && !dbKeySet.has(row.model)) return false;
    if (ctx.benchmarkType === 'agentic_traces') {
      if (row.benchmark_type !== 'agentic_traces') return false;
    } else if (
      row.benchmark_type === 'agentic_traces' ||
      row.isl !== ctx.isl ||
      row.osl !== ctx.osl
    ) {
      return false;
    }
    const prec = (row.precision ?? '').toLowerCase();
    if (precSet.size > 0 && !precSet.has(prec)) return false;
    return true;
  });
  return dedupeRowsToLatestPerConfig(filtered);
}

function buildConfigMap(
  rows: readonly BenchmarkRow[],
  ctx: OnionChartContext,
  dbKeys: readonly string[],
  cutoff: string,
  settings: TransformSettings,
  modelSystemPower: ReturnType<typeof useSystemPowerModeler>,
): Map<string, OnionConfigPoint> {
  const map = new Map<string, OnionConfigPoint>();
  if (!cutoff || !modelSystemPower) return map;
  const deduped = dedupeAsOfCutoff(rows, ctx, dbKeys, cutoff);
  if (deduped.length === 0) return map;
  const { chartData } = transformBenchmarkRows(
    deduped,
    STOCK_PERCENTILE,
    settings.tcoBasis,
    settings.tokenBasis,
    settings.chipBasis,
    modelSystemPower,
  );
  const metricKey = (ctx.yMetricKey || 'tpPerGpu') as YAxisMetricKey;
  const xField = (ctx.xField || 'median_intvty') as keyof AggDataEntry;
  for (const point of chartData[0] ?? []) {
    const remapped = remapInferencePoint(point, metricKey, xField);
    if (!Number.isFinite(remapped.x) || !Number.isFinite(remapped.y)) continue;
    const conc = typeof remapped.conc === 'number' ? remapped.conc : -1;
    const configKey = makeOnionConfigKey(remapped.hwKey, remapped.precision, conc);
    const baseHw = (remapped.hw ?? remapped.hwKey.split('_')[0] ?? '').toLowerCase();
    const baseFw = (remapped.framework ?? '').toLowerCase();
    const baseSeriesKey = `${baseHw}|${baseFw}|${remapped.precision.toUpperCase()}|${conc}`;
    const existing = map.get(configKey);
    if (!existing || remapped.date > existing.actualDate) {
      map.set(configKey, {
        configKey,
        baseSeriesKey,
        hwKey: remapped.hwKey,
        precision: remapped.precision.toUpperCase(),
        conc,
        rawX: remapped.x,
        rawY: remapped.y,
        actualDate: remapped.date,
      });
    }
  }
  return map;
}

export default function ExcalidrawOnionBridge() {
  const ctx = useSyncExternalStore(subscribeOnionChartContext, getOnionChartContext, () => null);
  const modelSystemPower = useSystemPowerModeler();
  const availabilityQuery = useQuery(availabilityQueryOptions());

  const { displayModel, dbKeys, selectedDate, prevDate } = useMemo(() => {
    const resolvedModel = ctx?.model
      ? DISPLAY_MODEL_TO_DB[ctx.model]
        ? ctx.model
        : (DB_MODEL_TO_DISPLAY[ctx.model] ?? ctx.model)
      : '';
    const resolvedDbKeys = resolvedModel
      ? (DISPLAY_MODEL_TO_DB[resolvedModel] ?? [ctx?.model ?? resolvedModel])
      : [];
    if (!resolvedModel || !ctx || !availabilityQuery.data) {
      return {
        displayModel: resolvedModel,
        dbKeys: resolvedDbKeys,
        selectedDate: ctx?.uniformSliceDate ?? '',
        prevDate: '',
      };
    }
    const precSet = new Set(ctx.precisions.map((p) => p.toLowerCase()));
    const lines = linesForModels(availabilityQuery.data, resolvedDbKeys).filter((line) => {
      if (line.hwKey === null) return false;
      if (ctx.benchmarkType === 'agentic_traces') {
        if (line.benchmark_type !== 'agentic_traces') return false;
      } else if (line.isl !== ctx.isl || line.osl !== ctx.osl) {
        return false;
      }
      if (precSet.size > 0 && !precSet.has(line.precision.toLowerCase())) return false;
      return true;
    });
    const dates = datesOfLines(availabilityQuery.data, lines);
    if (dates.length === 0) {
      return {
        displayModel: resolvedModel,
        dbKeys: resolvedDbKeys,
        selectedDate: ctx.uniformSliceDate || '',
        prevDate: '',
      };
    }
    const pickerTrim = ctx.datePickerText.trim();
    const fromPicker = pickerTrim
      ? dates.find(
          (d) =>
            formatDisplayDate(d, 'en') === pickerTrim || formatDisplayDate(d, 'zh') === pickerTrim,
        )
      : undefined;
    const fromUrl = ctx.urlRunDate && dates.includes(ctx.urlRunDate) ? ctx.urlRunDate : undefined;
    const fromUniform =
      ctx.uniformSliceDate && dates.includes(ctx.uniformSliceDate)
        ? ctx.uniformSliceDate
        : undefined;
    const resolvedSelected = fromPicker ?? fromUrl ?? fromUniform ?? dates.at(-1) ?? '';
    let resolvedPrev = '';
    for (const d of dates) {
      if (d < resolvedSelected) resolvedPrev = d;
    }
    return {
      displayModel: resolvedModel,
      dbKeys: resolvedDbKeys,
      selectedDate: resolvedSelected,
      prevDate: resolvedPrev,
    };
  }, [availabilityQuery.data, ctx]);

  const historyQuery = useQuery(
    benchmarkHistoryQueryOptions(displayModel, ctx?.isl ?? 0, ctx?.osl ?? 0, {
      benchmarkType: ctx?.benchmarkType === 'agentic_traces' ? 'agentic_traces' : undefined,
      enabled: Boolean(
        displayModel &&
        ctx &&
        (ctx.benchmarkType === 'agentic_traces' || (ctx.isl > 0 && ctx.osl > 0)),
      ),
    }),
  );

  const prevSliceQuery = useQuery(
    benchmarkQueryOptions(displayModel, prevDate, Boolean(displayModel && prevDate)),
  );

  useEffect(() => {
    if (!ctx?.model) return;
    if (availabilityQuery.isPending || !modelSystemPower) {
      publishOnionStockSnapshot({
        status: 'loading',
        model: ctx.model,
        selectedDate,
        prevDate,
        curByConfig: new Map(),
        prevByConfig: new Map(),
      });
      return;
    }
    if (!prevDate) {
      publishOnionStockSnapshot({
        status: 'no-earlier-date',
        model: ctx.model,
        selectedDate,
        prevDate: '',
        curByConfig: new Map(),
        prevByConfig: new Map(),
      });
      return;
    }
    const histRows = historyQuery.data ?? [];
    const prevRows = prevSliceQuery.data ?? [];
    if (histRows.length === 0 && prevRows.length === 0) {
      publishOnionStockSnapshot({
        status: historyQuery.isPending || prevSliceQuery.isPending ? 'loading' : 'no-earlier-date',
        model: ctx.model,
        selectedDate,
        prevDate,
        curByConfig: new Map(),
        prevByConfig: new Map(),
      });
      return;
    }
    const sourceCur = histRows.length > 0 ? histRows : prevRows;
    const prevSliceValid =
      prevRows.length > 0 && prevRows.every((r) => !r.date || r.date <= prevDate);
    const sourcePrev = histRows.length > 0 ? histRows : prevSliceValid ? prevRows : [];
    if (sourcePrev.length === 0) {
      publishOnionStockSnapshot({
        status: historyQuery.isPending ? 'loading' : 'no-earlier-date',
        model: ctx.model,
        selectedDate,
        prevDate,
        curByConfig: new Map(),
        prevByConfig: new Map(),
      });
      return;
    }
    const settings = readTransformSettings(ctx.yMetricKey);
    const curByConfig = buildConfigMap(
      sourceCur,
      ctx,
      dbKeys,
      selectedDate,
      settings,
      modelSystemPower,
    );
    const prevByConfig = buildConfigMap(
      sourcePrev,
      ctx,
      dbKeys,
      prevDate,
      settings,
      modelSystemPower,
    );
    publishOnionStockSnapshot({
      status: 'ready',
      model: displayModel || ctx.model,
      selectedDate,
      prevDate,
      curByConfig,
      prevByConfig,
    });
  }, [
    availabilityQuery.isPending,
    ctx,
    dbKeys,
    displayModel,
    historyQuery.data,
    historyQuery.isPending,
    modelSystemPower,
    prevDate,
    prevSliceQuery.data,
    prevSliceQuery.isPending,
    selectedDate,
  ]);

  return null;
}
