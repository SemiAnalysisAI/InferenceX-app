'use client';

import { Download } from 'lucide-react';
import { useMemo } from 'react';
import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';

import {
  poolSubsetSeries,
  traceLanes,
  type PowerLaneKind,
  type PowerPoolRole,
  type PowerTimelineTrace,
} from '@/components/inference/utils/powerTimeline';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { InfoHelp } from '@/components/ui/option-info';
import { Stat } from '@/components/ui/stat';
import { useIsMobileViewport } from '@/hooks/useMediaQuery';
import { track } from '@/lib/analytics/analytics';
import { isPersistedBenchmarkId } from '@/lib/benchmarks/benchmark-id';
import { useLocale } from '@/lib/i18n/use-locale';
import {
  loadSwingStatsFromSeries,
  NVL72_GPUS_PER_RACK,
  type LoadSwingStats,
} from '@/lib/power/load-swing-stats';
import { cn } from '@/lib/shared/utils';

import { PowerBasisPill } from './PowerBasisPill';
import type { PowerXRole } from './powerx-role';
import { POWERX_VOCAB } from './powerx-strings';

const STRINGS = {
  en: {
    title: 'Load Swings',
    trace: 'Trace',
    peak: 'Peak',
    min: 'Min',
    preWindowP5: 'Pre-window P5',
    mean: 'Mean',
    p5p95: 'P5 / P95',
    d1: 'Max Δ1s',
    d5: 'Max Δ5s',
    up: 'Ramp up',
    down: 'Ramp down',
    volatility: 'Volatility',
    downloads: 'Download',
    csv: 'CSV (1 s trace)',
    json: 'stats (JSON)',
    csvShort: 'CSV',
    jsonShort: 'JSON',
    perGpu: 'W per GPU: the mean of each 1 s sample across the config’s GPUs.',
    perRack: `kW per NVL72 rack: the per-GPU trace × ${NVL72_GPUS_PER_RACK}, assuming every GPU swings together (an upper bound).`,
    unitGpu: 'W per GPU',
    unitRack: `kW per NVL72 rack (× ${NVL72_GPUS_PER_RACK} upper bound, assumed)`,
    definitions:
      'Peak, min and the Δ and ramp columns use the whole run; mean, P5/P95 and volatility use the validated window; pre-window P5 is the 5th percentile of the samples before that window (startup and warmup on a single-node run, otherwise up to 60 s). Nothing checks those seconds for requests, so it is not an idle reading: on AgentX it can exceed the mean, and on a fixed-sequence sweep it usually lands near the no-traffic level.',
    gaps: (count: number) => `${count} telemetry gap${count === 1 ? '' : 's'} skipped`,
    noWindow: 'window not recorded',
    fixed: '1 s DCGM samples · single node · inference only · sub-second swings not captured',
    tdp: 'TDP',
    at: (conc: number) => `c${conc}`,
    lane: POWERX_VOCAB.en.lanes,
    laneAll: POWERX_VOCAB.en.laneAll,
    aggregated: POWERX_VOCAB.en.aggregated,
    perLane:
      'Under a GPU role each row is one lane: the per-GPU mean of that pool’s GPUs only (all GPUs for the context row). Aggregated runs keep one row across every GPU.',
  },
  zh: {
    title: '负载波动',
    trace: '曲线',
    peak: '峰值',
    min: '最小值',
    preWindowP5: '窗口前 P5',
    mean: '均值',
    p5p95: 'P5 / P95',
    d1: '最大 Δ1s',
    d5: '最大 Δ5s',
    up: '上升速率',
    down: '下降速率',
    volatility: '波动率',
    downloads: '下载',
    csv: 'CSV（1 秒曲线）',
    json: '统计（JSON）',
    csvShort: 'CSV',
    jsonShort: 'JSON',
    perGpu: '每 GPU 瓦数：该配置所有 GPU 每个 1 秒采样的均值。',
    perRack: `每 NVL72 机架 kW：每 GPU 曲线 × ${NVL72_GPUS_PER_RACK}，假设全部 GPU 同步波动（上限）。`,
    unitGpu: '每 GPU 功耗（W）',
    unitRack: `每 NVL72 机架功耗（kW，× ${NVL72_GPUS_PER_RACK} 上限，假设值）`,
    definitions:
      '峰值、最小值以及 Δ 与速率列使用整个运行；均值、P5/P95 与波动率使用有效测量窗口；窗口前 P5 为该窗口之前各采样的第 5 百分位（单节点运行取启动与 warmup 阶段，其余运行取窗口前最多 60 秒）。由于不检查这些时段内是否有请求，它并非空闲读数：在 AgentX 上可能高于均值，在固定序列 sweep 上通常接近无流量水平。',
    gaps: (count: number) => `跳过 ${count} 处遥测间断`,
    noWindow: '未记录测量窗口',
    fixed: '1 秒 DCGM 采样 · 单节点 · 仅推理 · 不包含亚秒级波动',
    tdp: 'TDP',
    at: (conc: number) => `c${conc}`,
    lane: POWERX_VOCAB.zh.lanes,
    laneAll: POWERX_VOCAB.zh.laneAll,
    aggregated: POWERX_VOCAB.zh.aggregated,
    perLane:
      '选择 GPU 角色时每行对应一个分组：仅该池 GPU 的每 GPU 均值（参考行为全部 GPU）。聚合运行仍以全部 GPU 显示为一行。',
  },
} as const;

interface LoadSwingTraceRow {
  key: string;
  trace: PowerTimelineTrace;
  /** Under a GPU role: the lane this row reads; absent under All GPUs. */
  lane?: { role: PowerPoolRole; kind: PowerLaneKind; gpuCount: number };
  stats: LoadSwingStats;
  /** The chip's TDP in W, or 0 when unknown. */
  tdpWatts: number;
  color: string;
  label: string;
}

function statsDownloadUrl(
  pointId: number,
  format: 'csv' | 'json',
  rack: boolean,
  pool: PowerPoolRole | undefined,
): string {
  const params = new URLSearchParams({ id: String(pointId), format });
  if (rack) params.set('scale', 'nvl72');
  if (pool) params.set('role', pool);
  return `/api/v1/gpu-metrics-point/stats?${params.toString()}`;
}

/**
 * The load-swing statistics of the Over time traces on PowerX, under the chart; the ×72 per
 * NVL72 rack switch that scales them lives in the chart legend.
 */
export function PowerLoadSwings({
  traces,
  colorOf,
  labelOf,
  role = 'all',
  rack,
}: {
  traces: readonly PowerTimelineTrace[];
  colorOf: (trace: PowerTimelineTrace) => string;
  labelOf: (trace: PowerTimelineTrace) => string;
  /** PowerX GPU role: one row per lane (prefill, decode, and all GPUs for split). */
  role?: PowerXRole;
  /** kW per NVL72 rack, set by the chart legend's switch. */
  rack: boolean;
}) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const isPhone = useIsMobileViewport();
  // One row per trace, or per lane under a GPU role (the pool subset via `poolSubsetSeries`,
  // the same function the stats API uses); rows without samples are left out.
  const rows = useMemo<LoadSwingTraceRow[]>(
    () =>
      traces.flatMap((trace) =>
        traceLanes(trace.series, role).flatMap((lane) => {
          const series =
            lane.role === 'all' ? trace.series : poolSubsetSeries(trace.series, lane.role);
          const stats =
            series && loadSwingStatsFromSeries(series, trace.windowStartMs, trace.windowEndMs);
          if (!stats) return [];
          return [
            {
              key: role === 'all' ? trace.key : `${trace.key}:${lane.kind}:${lane.role}`,
              trace,
              lane:
                role === 'all'
                  ? undefined
                  : { role: lane.role, kind: lane.kind, gpuCount: lane.rows.length },
              stats,
              tdpWatts: HW_REGISTRY[trace.point.hwKey.split('_')[0]]?.tdp ?? 0,
              color: colorOf(trace),
              label: labelOf(trace),
            },
          ];
        }),
      ),
    [traces, colorOf, labelOf, role],
  );
  if (rows.length === 0) return null;
  // W per GPU, or kW per NVL72 rack (× 72).
  const value = (watts: number | null) => {
    if (watts === null) return '—';
    if (!rack) return `${Math.round(watts).toLocaleString('en-US')} W`;
    const kw = (watts * NVL72_GPUS_PER_RACK) / 1000;
    return `${Number(kw.toPrecision(3)).toLocaleString('en-US')} kW`;
  };
  // A per-GPU swing as a whole-number % of the chip's TDP; nothing when the TDP is unknown.
  const pctTdp = (watts: number, tdp: number) =>
    tdp > 0 ? ` · ${Math.round((watts / tdp) * 100)}% ${t.tdp}` : '';
  // One column list feeds both the desktop table and the phone cards, so they cannot drift.
  const statCells = ({ stats, tdpWatts }: LoadSwingTraceRow) => [
    { key: 'peak', label: t.peak, value: value(stats.peak) },
    { key: 'min', label: t.min, value: value(stats.min) },
    { key: 'preWindowP5', label: t.preWindowP5, value: value(stats.preWindowP5) },
    { key: 'mean', label: t.mean, value: value(stats.mean) },
    { key: 'p5p95', label: t.p5p95, value: `${value(stats.p5)} / ${value(stats.p95)}` },
    {
      key: 'd1',
      label: t.d1,
      value: `${value(stats.maxDelta1s)}${pctTdp(stats.maxDelta1s, tdpWatts)}`,
    },
    {
      key: 'd5',
      label: t.d5,
      value: `${value(stats.maxDelta5s)}${pctTdp(stats.maxDelta5s, tdpWatts)}`,
    },
    { key: 'up', label: t.up, value: `${value(stats.rampUpPerSecond)}/s` },
    { key: 'down', label: t.down, value: `${value(stats.rampDownPerSecond)}/s` },
    {
      key: 'volatility',
      label: t.volatility,
      value: stats.volatility === null ? '—' : `${(stats.volatility * 100).toFixed(1)}%`,
    },
  ];
  const laneName = (lane: NonNullable<LoadSwingTraceRow['lane']>) =>
    lane.kind === 'aggregated'
      ? t.aggregated
      : lane.role === 'all'
        ? t.laneAll(lane.gpuCount)
        : t.lane[lane.role];
  const traceName = ({ trace, color, label, stats, lane }: LoadSwingTraceRow) => (
    <>
      {/* The pinned cell wraps by default; the dot, name and concurrency stay on one line. */}
      <span className="whitespace-nowrap">
        <span
          aria-hidden
          className="mr-1.5 inline-block size-2.5 rounded-full align-middle"
          style={{ backgroundColor: color }}
        />
        <span className="font-medium">{label}</span>{' '}
        <span className="text-muted-foreground">{t.at(trace.point.conc)}</span>
      </span>
      {lane && (
        <span
          // The lane goes on its own line so the table fits the page width.
          className={cn(
            lane.kind === 'lane' ? 'ml-1' : 'ml-1 text-muted-foreground',
            'block pl-4 max-md:inline max-md:pl-0',
          )}
          data-testid="powerx-load-swings-lane"
          data-lane={lane.kind}
          data-pool={lane.role}
        >
          · {laneName(lane)}
        </span>
      )}
      {/* Notes go on their own line in the table, inline on phone cards. */}
      {stats.gapCount > 0 && (
        <span className="ml-1 block pl-4 text-muted-foreground max-md:inline max-md:pl-0">
          · {t.gaps(stats.gapCount)}
        </span>
      )}
      {stats.mean === null && (
        <span className="ml-1 block pl-4 text-muted-foreground max-md:inline max-md:pl-0">
          · {t.noWindow}
        </span>
      )}
    </>
  );
  const downloads = ({ trace, lane }: LoadSwingTraceRow) => {
    const id = trace.point.id;
    // The context and aggregated rows read every GPU, so they download the unfiltered stats.
    const pool = lane?.kind === 'lane' ? lane.role : undefined;
    return isPersistedBenchmarkId(id) ? (
      <>
        <a
          href={statsDownloadUrl(id, 'csv', rack, pool)}
          download
          data-testid="powerx-swings-csv"
          title={t.csv}
          className="inline-flex items-center gap-1 underline decoration-dotted hover:text-foreground"
          onClick={() =>
            track('inference_powerx_swings_exported', { format: 'csv', role: pool ?? 'all' })
          }
        >
          <Download className="size-3" aria-hidden />
          {t.csvShort}
        </a>
        {' · '}
        <a
          href={statsDownloadUrl(id, 'json', rack, pool)}
          download
          data-testid="powerx-swings-json"
          title={t.json}
          className="underline decoration-dotted hover:text-foreground"
          onClick={() =>
            track('inference_powerx_swings_exported', { format: 'json', role: pool ?? 'all' })
          }
        >
          {t.jsonShort}
        </a>
      </>
    ) : (
      '—'
    );
  };
  const statSort: Record<string, (stats: LoadSwingTraceRow['stats']) => number | null> = {
    peak: (stats) => stats.peak,
    min: (stats) => stats.min,
    preWindowP5: (stats) => stats.preWindowP5,
    mean: (stats) => stats.mean,
    p5p95: (stats) => stats.p95,
    d1: (stats) => stats.maxDelta1s,
    d5: (stats) => stats.maxDelta5s,
    up: (stats) => stats.rampUpPerSecond,
    down: (stats) => stats.rampDownPerSecond,
    volatility: (stats) => stats.volatility,
  };
  // Headers come from the same stat list as the cells, so their order cannot drift.
  const statColumns = statCells(rows[0]).map((head, index): DataTableColumn<LoadSwingTraceRow> => ({
    header: head.label,
    headerContent:
      head.key === 'peak' ? (
        <>
          {head.label}
          <PowerBasisPill tag="gpu" />
        </>
      ) : undefined,
    align: 'right',
    className: 'align-top whitespace-nowrap',
    cell: (row) => statCells(row)[index].value,
    sortValue: (row) => statSort[head.key](row.stats) ?? Number.NEGATIVE_INFINITY,
  }));
  const columns: DataTableColumn<LoadSwingTraceRow>[] = [
    {
      header: t.trace,
      pinned: true,
      className: 'align-top whitespace-nowrap',
      cell: (row) => traceName(row),
      sortValue: (row) => row.label,
    },
    ...statColumns,
    {
      header: t.downloads,
      className: 'no-export align-top whitespace-nowrap',
      cell: (row) => downloads(row),
    },
  ];
  return (
    <section className="min-w-0 space-y-2 px-1 pb-2" data-testid="powerx-load-swings">
      <div className="flex items-center gap-1.5">
        <h3 className="text-sm font-medium">{t.title}</h3>
        <span className="text-xs text-muted-foreground" data-testid="powerx-load-swings-unit">
          {rack ? t.unitRack : t.unitGpu}
        </span>
        <InfoHelp
          label={t.title}
          value="powerx-load-swings"
          analyticsEvent="selector_help_opened"
          align="start"
          triggerTestId="powerx-load-swings-help"
          contentTestId="powerx-load-swings-help-content"
        >
          <p>{rack ? t.perRack : t.perGpu}</p>
          {role !== 'all' && <p>{t.perLane}</p>}
          <p>{t.definitions}</p>
        </InfoHelp>
      </div>
      {isPhone ? (
        // Eleven columns cannot fit a phone, so each trace gets its own row with a two-column stat grid.
        <ul className="divide-y divide-border/30" data-testid="powerx-load-swings-cards">
          {rows.map((row) => (
            <li
              key={row.key}
              className="py-3 text-xs tabular-nums"
              data-testid="powerx-load-swings-row"
            >
              <p className="text-sm">{traceName(row)}</p>
              <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2">
                {statCells(row).map((cell) => (
                  <Stat
                    key={cell.key}
                    data-stat={cell.key}
                    label={cell.label}
                    value={cell.value}
                    valueClassName="text-xs"
                  />
                ))}
              </dl>
              <p className="no-export mt-2 text-muted-foreground">{downloads(row)}</p>
            </li>
          ))}
        </ul>
      ) : (
        <DataTable
          data={rows}
          columns={columns}
          testId="powerx-load-swings-table"
          analyticsPrefix="powerx_load_swings"
          searchable={false}
          columnPresets={false}
          paginated={false}
          rowAttributes={() => ({ 'data-testid': 'powerx-load-swings-row' })}
          scrollClassName="max-h-96"
          // Twelve columns: tighter cells and wrapping headers keep the table inside the card.
          tableClassName="min-w-[64rem] text-xs [&_td]:px-2 [&_th]:px-2 [&_th]:whitespace-normal"
        />
      )}
    </section>
  );
}

/** The fixed caveat line under the Over time chart. */
export function PowerLoadSwingsCaveat() {
  const locale = useLocale();
  return (
    <p className="px-1 text-xs text-muted-foreground" data-testid="powerx-swings-caveat">
      {STRINGS[locale].fixed}
    </p>
  );
}
