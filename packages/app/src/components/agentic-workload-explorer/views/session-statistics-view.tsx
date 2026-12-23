'use client';

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useParams } from 'next/navigation';
import { ChevronDown } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ExpandableChart } from '@/components/agentic-workload-explorer/expandable-chart';
import {
  buildHistogram,
  DistributionHistogram,
  type HistogramEntry,
} from '@/components/agentic-workload-explorer/distribution-histogram';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/agentic-workload-explorer/ui/table';
import { Badge } from '@/components/ui/badge';
import { RetryableQueryError } from '@/components/ui/retryable-query-error';
import {
  formatDollars,
  formatNumber,
  formatDuration,
  formatInteractivityCompact,
  formatPrefillSpeedCompact,
  computePrefillSpeed,
} from '@/lib/agentic-workload-explorer/format';
import { useSession } from '@/lib/agentic-workload-explorer/session-context';
import {
  type StatRow,
  buildStatRows,
  flattenStatRowsChronologically,
} from '@/lib/agentic-workload-explorer/stat-rows';
import { computeSessionCacheHitRates } from '@/lib/agentic-workload-explorer/tokens-over-time';
import { useLocale } from '@/lib/i18n/use-locale';
import { track } from '@/lib/analytics/analytics';
import {
  ShowMoreRows,
  useRowLimit,
} from '@/components/agentic-workload-explorer/conversation-view';

const STRINGS = {
  en: {
    apiCacheHitRate: 'API Cache Hit Rate',
    apiCacheHitRateSub: 'As reported by the API across every request in this session',
    theoreticalCacheHitRate: 'Theoretical Upper Bound Cache Hit Rate',
    theoreticalCacheHitRateSub: 'Assuming Infinite Cache TTL & Infinitely Large Cache',
    cacheRead: 'Cache Read',
    cacheWrite: 'Cache Write',
    output: 'Output',
    distribution: 'distribution',
    noData: 'No data',
    failedToLoad: 'Failed to load token distributions',
    tokenStatistics: 'Token Statistics',
    requestsInRange: (n: number, min: string, max: string) =>
      `${n} request${n > 1 ? 's' : ''} in range ${min}–${max}`,
    turn: (n: number) => `turn ${n}`,
    main: 'Main',
    reqNum: (n: number) => `req #${n}`,
    total: 'Total',
    nReq: (n: number) => `${n} req`,
    childRequest: (n: number) => `└ request ${n}`,
    tokens: 'tokens',
    sampleCount: (n: string) => `N = ${n}`,
    colTurn: 'Turn',
    colTimestamp: 'Timestamp (UTC)',
    colType: 'Type',
    colModel: 'Model',
    colInput: 'Input',
    colCacheRead: 'Cache Read',
    colCacheWrite: 'Cache Write',
    colOutput: 'Output',
    colCost: 'Cost',
    colTTFT: 'TTFT',
    colPrefillSpeed: 'Prefill (tok/s)',
    colTPOT: 'TPOT',
    colInteractivity: 'Interactivity (tok/s)',
    colDuration: 'Duration',
    colGap: 'Gap',
    ttft: 'TTFT',
    tpot: 'TPOT',
    interactivity: 'Interactivity',
    prefillSpeed: 'Prefill Speed',
    axisLabelTTFT: 'Time to first token',
    axisLabelTPOT: 'Time per output token (ms)',
    axisLabelInteractivity: 'Output tok/s/user',
    axisLabelPrefillSpeed: 'Input tok/s/query',
  },
  zh: {
    apiCacheHitRate: 'API 缓存命中率',
    apiCacheHitRateSub: '基于本会话所有请求的 API 报告值',
    theoreticalCacheHitRate: '理论缓存命中率上界',
    theoreticalCacheHitRateSub: '假设缓存 TTL 无限且缓存容量无限',
    cacheRead: '缓存读取',
    cacheWrite: '缓存写入',
    output: '输出',
    distribution: '分布',
    noData: '暂无数据',
    failedToLoad: 'Token 分布加载失败',
    tokenStatistics: 'Token 统计',
    requestsInRange: (n: number, min: string, max: string) => `范围 ${min}–${max} 内 ${n} 个请求`,
    turn: (n: number) => `轮次 ${n}`,
    main: '主智能体',
    reqNum: (n: number) => `请求 #${n}`,
    total: '合计',
    nReq: (n: number) => `${n} 个请求`,
    childRequest: (n: number) => `└ 请求 ${n}`,
    tokens: 'token',
    sampleCount: (n: string) => `N = ${n}`,
    colTurn: '轮次',
    colTimestamp: '时间戳 (UTC)',
    colType: '类型',
    colModel: '模型',
    colInput: '输入',
    colCacheRead: '缓存读取',
    colCacheWrite: '缓存写入',
    colOutput: '输出',
    colCost: '成本',
    colTTFT: 'TTFT',
    colPrefillSpeed: 'Prefill (tok/s)',
    colTPOT: 'TPOT',
    colInteractivity: '交互性 (tok/s)',
    colDuration: '耗时',
    colGap: '间隔',
    ttft: 'TTFT',
    tpot: 'TPOT',
    interactivity: '交互性',
    prefillSpeed: 'Prefill 速度',
    axisLabelTTFT: '首 token 延迟',
    axisLabelTPOT: '每输出 token 时间 (ms)',
    axisLabelInteractivity: 'Output tok/s/user',
    axisLabelPrefillSpeed: 'Input tok/s/query',
  },
};

interface StatsEntry {
  request: number;
  requestId: string;
  cacheRead: number;
  cacheWrite: number;
  output: number;
}

interface RowRing {
  el: Element;
  timer: ReturnType<typeof setTimeout>;
}

function scrollToRow(turn: number, ring: RefObject<RowRing | null>) {
  const el = document.querySelector(`#turn-${turn}`);
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (ring.current) {
      clearTimeout(ring.current.timer);
      ring.current.el.classList.remove('ring-2', 'ring-primary');
    }
    el.classList.add('ring-2', 'ring-primary');
    ring.current = {
      el,
      timer: setTimeout(() => el.classList.remove('ring-2', 'ring-primary'), 2000),
    };
  }
}

export default function StatisticsPage() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const { requests, total, loadUntil } = useSession();
  const params = useParams();
  const id = params.id as string;
  const rows = useMemo(() => buildStatRows(requests), [requests]);
  const [expandedGroups, setExpandedGroups] = useState<Set<number>>(new Set());
  const [statsEntries, setStatsEntries] = useState<StatsEntry[]>([]);
  const [statsFailed, setStatsFailed] = useState(false);
  const [selectedBucket, setSelectedBucket] = useState<{
    key: string;
    bucketIdx: number;
    entries: HistogramEntry[];
  } | null>(null);
  const [loadingRequest, setLoadingRequest] = useState<number | null>(null);
  const pendingScrollRef = useRef<HistogramEntry | null>(null);
  const ringRef = useRef<RowRing | null>(null);
  const [rowLimit, setRowLimit, showMoreRows] = useRowLimit();
  // Set together with the row limit, so the scroll runs once the row is on the page.
  const [revealed, setRevealed] = useState<{ turn: number } | null>(null);
  useEffect(() => {
    if (revealed) scrollToRow(revealed.turn, ringRef);
  }, [revealed]);

  const loadStats = useCallback(async () => {
    try {
      const r = await fetch(`/api/v1/agentic-workload-explorer/sessions/${id}/stats`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data: { entries: StatsEntry[] } = await r.json();
      setStatsEntries(data.entries);
      setStatsFailed(false);
    } catch (error) {
      console.error(error);
      setStatsFailed(true);
    }
  }, [id]);
  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  useEffect(() => {
    const target = pendingScrollRef.current;
    if (target === null) return;
    const info = findTurn(target.requestId, rows);
    if (info) {
      pendingScrollRef.current = null;
      setLoadingRequest(null);
      revealTurn(info);
    } else {
      // /stats numbers requests oldest first, which is not the row order when sorted newest first.
      loadUntil(total).catch((error) => abandonJump(target, error));
    }
  }, [requests.length]);

  function abandonJump(target: HistogramEntry, error: unknown) {
    console.error(error);
    if (pendingScrollRef.current !== target) return;
    pendingScrollRef.current = null;
    setLoadingRequest(null);
  }

  function revealTurn(info: TurnInfo) {
    const rowIndex = rows.findIndex((r) => r.turn === info.turn);
    if (rowIndex >= rowLimit) setRowLimit(rowIndex + 1);
    if (info.kind === 'subagent_group') {
      setExpandedGroups((prev) => new Set(prev).add(info.turn));
    }
    setRevealed({ turn: info.turn });
  }

  async function navigateToRequest(entry: HistogramEntry) {
    const info = findTurn(entry.requestId, rows);
    if (info) {
      pendingScrollRef.current = null;
      setLoadingRequest(null);
      revealTurn(info);
      return;
    }
    setLoadingRequest(entry.request);
    pendingScrollRef.current = entry;
    await loadUntil(total).catch((error) => abandonJump(entry, error));
  }

  function toggleGroup(turn: number) {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(turn)) next.delete(turn);
      else next.add(turn);
      return next;
    });
  }

  const totals = rows.reduce(
    (acc, r) => ({
      input: acc.input + r.input,
      cacheRead: acc.cacheRead + r.cacheRead,
      cacheWrite: acc.cacheWrite + r.cacheWrite,
      output: acc.output + r.output,
      cost: acc.cost + r.cost,
      durationMs: acc.durationMs + r.durationMs,
      ttftMs: acc.ttftMs + (r.ttftMs ?? 0),
      ttftCount: acc.ttftCount + (r.ttftMs === null ? 0 : 1),
      tpotWeightedMs:
        acc.tpotWeightedMs + (r.tpotMs !== null && r.output > 1 ? r.tpotMs * (r.output - 1) : 0),
      tpotTokenCount: acc.tpotTokenCount + (r.tpotMs !== null && r.output > 1 ? r.output - 1 : 0),
    }),
    {
      input: 0,
      cacheRead: 0,
      cacheWrite: 0,
      output: 0,
      cost: 0,
      durationMs: 0,
      ttftMs: 0,
      ttftCount: 0,
      tpotWeightedMs: 0,
      tpotTokenCount: 0,
    },
  );

  const gaps = rows.map((row, idx) => {
    if (idx === 0) return null;
    const prev = rows[idx - 1];
    const diffMs = new Date(row.timestamp).getTime() - new Date(prev.timestamp).getTime();
    return diffMs / 1000;
  });

  const tokenCharts: { title: string; key: 'cacheRead' | 'cacheWrite' | 'output' }[] = [
    { title: t.cacheRead, key: 'cacheRead' },
    { title: t.cacheWrite, key: 'cacheWrite' },
    { title: t.output, key: 'output' },
  ];

  const leaves = flattenStatRowsChronologically(rows).map((l) => l.row);
  const tpotRows = leaves.filter((r) => r.tpotMs !== null && r.tpotMs > 0);
  const timingCharts: {
    title: string;
    values: number[];
    format: (v: number) => string;
    axisLabel: string;
    sourceValues?: number[];
    sourceTransform?: (v: number) => number;
  }[] = [
    {
      title: t.ttft,
      values: leaves.filter((r) => r.ttftMs !== null).map((r) => r.ttftMs!),
      format: formatDuration,
      axisLabel: t.axisLabelTTFT,
    },
    {
      title: t.tpot,
      values: leaves.filter((r) => r.tpotMs !== null).map((r) => r.tpotMs!),
      format: (v) => `${v.toFixed(1)}ms`,
      axisLabel: t.axisLabelTPOT,
    },
    {
      title: t.interactivity,
      values: tpotRows.map((r) => 1000 / r.tpotMs!).filter((v) => v <= 200),
      format: (v) => v.toFixed(1),
      axisLabel: t.axisLabelInteractivity,
      sourceValues: tpotRows.map((r) => r.tpotMs!),
      sourceTransform: (v) => 1000 / v,
    },
    {
      title: t.prefillSpeed,
      values: leaves
        .filter(
          (r) => r.ttftMs !== null && r.ttftMs > 0 && (r.cacheRead ?? 0) + (r.cacheWrite ?? 0) > 0,
        )
        .map((r) => ((r.cacheRead ?? 0) + (r.cacheWrite ?? 0)) / (r.ttftMs! / 1000)),
      format: formatPrefillSpeedCompact,
      axisLabel: t.axisLabelPrefillSpeed,
    },
  ];

  const cacheHitRates = computeSessionCacheHitRates(requests);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <CacheHitRateCard
          label={t.apiCacheHitRate}
          value={cacheHitRates.api}
          subLabel={t.apiCacheHitRateSub}
        />
        <CacheHitRateCard
          label={t.theoreticalCacheHitRate}
          value={cacheHitRates.hash}
          subLabel={t.theoreticalCacheHitRateSub}
        />
      </div>

      {statsFailed ? (
        <RetryableQueryError
          message={t.failedToLoad}
          analyticsEvent="agentic_workload_statistics_retry_clicked"
          onRetry={loadStats}
          testId="session-statistics-query-error"
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {tokenCharts.map(({ title, key }) => {
            const indexed = statsEntries
              .map((e) => ({ request: e.request, requestId: e.requestId, value: e[key] }))
              .filter((e) => e.value > 0);
            if (indexed.length === 0) return <EmptyDistribution key={key} title={title} t={t} />;
            const buckets = buildHistogram(indexed, 50);
            const sorted = indexed.map((e) => e.value).toSorted((a, b) => a - b);
            const percentiles = ['p25', 'p50', 'p75', 'p90', 'p99'].map((label) => ({
              label,
              value: percentileOf(sorted, Number(label.slice(1))),
            }));
            const selectedIdx = selectedBucket?.key === key ? selectedBucket.bucketIdx : null;

            return (
              <ExpandableChart
                key={key}
                sharedZoom
                title={`${title} ${t.distribution}`}
                subtitle={t.sampleCount(indexed.length.toLocaleString(locale))}
              >
                {(expanded, close) => (
                  <>
                    <DistributionHistogram
                      buckets={buckets}
                      percentiles={percentiles}
                      format={formatNumber}
                      axisLabel={`${title} ${t.tokens}`}
                      total={indexed.length}
                      expanded={expanded}
                      selectedIdx={selectedIdx}
                      onBucketClick={(bi) => {
                        track('agentic_workload_statistics_bucket_selected', {
                          key,
                          bucket_index: bi,
                        });
                        setSelectedBucket(
                          selectedIdx === bi
                            ? null
                            : { key, bucketIdx: bi, entries: buckets[bi].entries },
                        );
                      }}
                    />
                    {selectedIdx !== null && selectedBucket && (
                      <div className="mt-3 border border-border/30 rounded-md p-2 bg-muted/30 max-h-48 overflow-y-auto">
                        <p className="text-3xs text-muted-foreground mb-1.5 font-medium">
                          {t.requestsInRange(
                            selectedBucket.entries.length,
                            formatNumber(buckets[selectedIdx].min),
                            formatNumber(buckets[selectedIdx].max),
                          )}
                        </p>
                        <div className="space-y-0.5">
                          {selectedBucket.entries.map((e) => {
                            const turnInfo = findTurn(e.requestId, rows);
                            const isLoading = loadingRequest === e.request;
                            return (
                              <button
                                key={e.request}
                                disabled={isLoading}
                                className="w-full flex items-center justify-between text-xs px-1.5 py-1 rounded hover:bg-muted transition-colors text-left disabled:opacity-50"
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  track('agentic_workload_statistics_request_navigated', {
                                    request: e.request,
                                  });
                                  close();
                                  void navigateToRequest(e);
                                }}
                              >
                                <span className="flex items-center gap-1.5 tabular-nums">
                                  {isLoading && (
                                    <span className="inline-block w-3 h-3 border border-current border-t-transparent rounded-full animate-spin" />
                                  )}
                                  {turnInfo ? (
                                    <>
                                      <span>{t.turn(turnInfo.turn)}</span>
                                      {turnInfo.kind === 'subagent_group' ? (
                                        <Badge variant="outline" className="text-3xs px-1 py-0">
                                          {turnInfo.label}
                                        </Badge>
                                      ) : (
                                        <span className="text-muted-foreground">{t.main}</span>
                                      )}
                                    </>
                                  ) : (
                                    <span>{t.reqNum(e.request)}</span>
                                  )}
                                </span>
                                <span className="tabular-nums">{formatNumber(e.value)}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </ExpandableChart>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {timingCharts.map(({ title, values, format, axisLabel, sourceValues, sourceTransform }) => {
          if (values.length === 0) return <EmptyDistribution key={title} title={title} t={t} />;
          const buckets = buildHistogram(
            values.map((value, request) => ({ request, value })),
            30,
          );
          const source = (sourceValues ?? values).toSorted((a, b) => a - b);
          const transform = sourceTransform ?? ((v: number) => v);
          const percentiles = ['p50', 'p75', 'p90', 'p95', 'p99'].map((label) => ({
            label,
            value: transform(percentileOf(source, Number(label.slice(1)))),
          }));

          return (
            <ExpandableChart
              key={title}
              sharedZoom
              title={`${title} ${t.distribution}`}
              subtitle={t.sampleCount(values.length.toLocaleString(locale))}
            >
              {(expanded) => (
                <DistributionHistogram
                  buckets={buckets}
                  percentiles={percentiles}
                  format={format}
                  axisLabel={axisLabel}
                  total={values.length}
                  expanded={expanded}
                />
              )}
            </ExpandableChart>
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t.tokenStatistics}</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader className="sticky top-0 z-10 bg-background">
              <TableRow>
                <TableHead className="w-16">{t.colTurn}</TableHead>
                <TableHead>{t.colTimestamp}</TableHead>
                <TableHead>{t.colType}</TableHead>
                <TableHead>{t.colModel}</TableHead>
                <TableHead className="text-right">{t.colInput}</TableHead>
                <TableHead className="text-right">{t.colCacheRead}</TableHead>
                <TableHead className="text-right">{t.colCacheWrite}</TableHead>
                <TableHead className="text-right">{t.colOutput}</TableHead>
                <TableHead className="text-right">{t.colCost}</TableHead>
                <TableHead className="text-right">{t.colTTFT}</TableHead>
                <TableHead className="text-right whitespace-nowrap">{t.colPrefillSpeed}</TableHead>
                <TableHead className="text-right">{t.colTPOT}</TableHead>
                <TableHead className="text-right whitespace-nowrap">{t.colInteractivity}</TableHead>
                <TableHead className="text-right">{t.colDuration}</TableHead>
                <TableHead className="text-right">{t.colGap}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.slice(0, rowLimit).map((row, rowIdx) => {
                const gap = gaps[rowIdx];
                const gapStr = gap === null ? '—' : `${gap.toFixed(1)}s`;
                if (row.kind === 'main') {
                  return (
                    <TableRow key={row.turn} id={`turn-${row.turn}`}>
                      <TableCell className="tabular-nums text-xs">{row.turn}</TableCell>
                      <TableCell className="tabular-nums text-xs">
                        {formatUTC(row.timestamp)}
                      </TableCell>
                      <TableCell>
                        <span className="text-xs text-muted-foreground">{t.main}</span>
                      </TableCell>
                      <TableCell className="text-xs">{row.model || '—'}</TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {formatNumber(row.input)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {row.cacheRead > 0 ? formatNumber(row.cacheRead) : '—'}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {row.cacheWrite > 0 ? formatNumber(row.cacheWrite) : '—'}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {formatNumber(row.output)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {row.cost > 0 ? formatDollars(row.cost) : '—'}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {row.ttftMs === null ? '—' : formatDuration(row.ttftMs)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs text-muted-foreground">
                        {(() => {
                          const ps = computePrefillSpeed(row.cacheRead, row.cacheWrite, row.ttftMs);
                          return ps === null ? '—' : formatPrefillSpeedCompact(ps);
                        })()}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {row.tpotMs === null ? '—' : formatDuration(row.tpotMs)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {row.tpotMs === null ? '—' : formatInteractivityCompact(row.tpotMs)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {row.durationMs > 0 ? formatDuration(row.durationMs) : '—'}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">{gapStr}</TableCell>
                    </TableRow>
                  );
                }

                const isExpanded = expandedGroups.has(row.turn);
                return (
                  <Fragment key={row.turn}>
                    <TableRow
                      id={`turn-${row.turn}`}
                      className="cursor-pointer bg-muted/30 hover:bg-muted/50"
                      onClick={() => {
                        track('agentic_workload_statistics_group_toggled', { turn: row.turn });
                        toggleGroup(row.turn);
                      }}
                    >
                      <TableCell className="tabular-nums text-xs">{row.turn}</TableCell>
                      <TableCell className="tabular-nums text-xs">
                        {formatUTC(row.timestamp)}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="text-xs">
                            {row.label}
                          </Badge>
                          <span className="text-xs text-muted-foreground">
                            {t.nReq(row.requestCount)}
                          </span>
                          <ChevronDown
                            className={`size-3.5 text-muted-foreground transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                            aria-hidden="true"
                          />
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">{row.model || '—'}</TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {formatNumber(row.input)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {row.cacheRead > 0 ? formatNumber(row.cacheRead) : '—'}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {row.cacheWrite > 0 ? formatNumber(row.cacheWrite) : '—'}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {formatNumber(row.output)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {row.cost > 0 ? formatDollars(row.cost) : '—'}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {row.ttftMs === null ? '—' : formatDuration(row.ttftMs)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs text-muted-foreground">
                        {(() => {
                          const ps = computePrefillSpeed(row.cacheRead, row.cacheWrite, row.ttftMs);
                          return ps === null ? '—' : formatPrefillSpeedCompact(ps);
                        })()}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {row.tpotMs === null ? '—' : formatDuration(row.tpotMs)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {row.tpotMs === null ? '—' : formatInteractivityCompact(row.tpotMs)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {row.durationMs > 0 ? formatDuration(row.durationMs) : '—'}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">{gapStr}</TableCell>
                    </TableRow>
                    {isExpanded &&
                      row.children.map((child, ci) => {
                        const prevTs = ci === 0 ? row.timestamp : row.children[ci - 1].timestamp;
                        const childGap =
                          (new Date(child.timestamp).getTime() - new Date(prevTs).getTime()) / 1000;
                        return (
                          <TableRow key={`${row.turn}-sub-${ci}`} className="bg-muted/30">
                            <TableCell />
                            <TableCell className="tabular-nums text-xs">
                              {formatUTC(child.timestamp)}
                            </TableCell>
                            <TableCell>
                              <span className="text-xs text-muted-foreground pl-4">
                                {t.childRequest(ci + 1)}
                              </span>
                            </TableCell>
                            <TableCell className="text-xs">{child.model || '—'}</TableCell>
                            <TableCell className="text-right tabular-nums text-xs">
                              {formatNumber(child.input)}
                            </TableCell>
                            <TableCell className="text-right tabular-nums text-xs">
                              {child.cacheRead > 0 ? formatNumber(child.cacheRead) : '—'}
                            </TableCell>
                            <TableCell className="text-right tabular-nums text-xs">
                              {child.cacheWrite > 0 ? formatNumber(child.cacheWrite) : '—'}
                            </TableCell>
                            <TableCell className="text-right tabular-nums text-xs">
                              {formatNumber(child.output)}
                            </TableCell>
                            <TableCell className="text-right tabular-nums text-xs">
                              {child.cost > 0 ? formatDollars(child.cost) : '—'}
                            </TableCell>
                            <TableCell className="text-right tabular-nums text-xs">
                              {child.ttftMs === null ? '—' : formatDuration(child.ttftMs)}
                            </TableCell>
                            <TableCell className="text-right tabular-nums text-xs text-muted-foreground">
                              {(() => {
                                const ps = computePrefillSpeed(
                                  child.cacheRead,
                                  child.cacheWrite,
                                  child.ttftMs,
                                );
                                return ps === null ? '—' : formatPrefillSpeedCompact(ps);
                              })()}
                            </TableCell>
                            <TableCell className="text-right tabular-nums text-xs">
                              {child.tpotMs === null ? '—' : formatDuration(child.tpotMs)}
                            </TableCell>
                            <TableCell className="text-right tabular-nums text-xs">
                              {child.tpotMs === null
                                ? '—'
                                : formatInteractivityCompact(child.tpotMs)}
                            </TableCell>
                            <TableCell className="text-right tabular-nums text-xs">
                              {child.durationMs > 0 ? formatDuration(child.durationMs) : '—'}
                            </TableCell>
                            <TableCell className="text-right tabular-nums text-xs">
                              {childGap.toFixed(1)}s
                            </TableCell>
                          </TableRow>
                        );
                      })}
                  </Fragment>
                );
              })}
            </TableBody>
            <TableFooter>
              <TableRow className="font-medium">
                <TableCell />
                <TableCell />
                <TableCell className="text-xs">{t.total}</TableCell>
                <TableCell />
                <TableCell className="text-right tabular-nums text-xs">
                  {formatNumber(totals.input)}
                </TableCell>
                <TableCell className="text-right tabular-nums text-xs">
                  {totals.cacheRead > 0 ? formatNumber(totals.cacheRead) : '—'}
                </TableCell>
                <TableCell className="text-right tabular-nums text-xs">
                  {totals.cacheWrite > 0 ? formatNumber(totals.cacheWrite) : '—'}
                </TableCell>
                <TableCell className="text-right tabular-nums text-xs">
                  {formatNumber(totals.output)}
                </TableCell>
                <TableCell className="text-right tabular-nums text-xs">
                  ${totals.cost.toFixed(2)}
                </TableCell>
                <TableCell className="text-right tabular-nums text-xs">
                  {totals.ttftCount > 0 ? formatDuration(totals.ttftMs / totals.ttftCount) : '—'}
                </TableCell>
                <TableCell className="text-right tabular-nums text-xs text-muted-foreground">
                  {(() => {
                    const avgTtft = totals.ttftCount > 0 ? totals.ttftMs / totals.ttftCount : null;
                    const ps = computePrefillSpeed(totals.cacheRead, totals.cacheWrite, avgTtft);
                    return ps === null ? '—' : formatPrefillSpeedCompact(ps);
                  })()}
                </TableCell>
                <TableCell className="text-right tabular-nums text-xs">
                  {totals.tpotTokenCount > 0
                    ? formatDuration(totals.tpotWeightedMs / totals.tpotTokenCount)
                    : '—'}
                </TableCell>
                <TableCell className="text-right tabular-nums text-xs">
                  {totals.tpotTokenCount > 0
                    ? formatInteractivityCompact(totals.tpotWeightedMs / totals.tpotTokenCount)
                    : '—'}
                </TableCell>
                <TableCell className="text-right tabular-nums text-xs">
                  {formatDuration(totals.durationMs)}
                </TableCell>
                <TableCell />
              </TableRow>
            </TableFooter>
          </Table>
          <ShowMoreRows
            shown={Math.min(rowLimit, rows.length)}
            total={rows.length}
            view="statistics"
            onShowMore={showMoreRows}
          />
        </CardContent>
      </Card>
    </div>
  );
}

function CacheHitRateCard({
  label,
  value,
  subLabel,
}: {
  label: string;
  value: number;
  subLabel: string;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle>{label}</CardTitle>
        <div className="text-xs text-muted-foreground">{subLabel}</div>
      </CardHeader>
      <CardContent>
        <div className="text-3xl font-medium tabular-nums text-foreground">{value.toFixed(1)}%</div>
      </CardContent>
    </Card>
  );
}

function formatUTC(ts: string): string {
  const d = new Date(ts);
  return d
    .toISOString()
    .replace('T', ' ')
    .replace(/\.\d+Z$/u, ' UTC');
}

function percentileOf(sorted: number[], p: number): number {
  return sorted[Math.min(Math.floor((p / 100) * sorted.length), sorted.length - 1)];
}

function EmptyDistribution({ title, t }: { title: string; t: (typeof STRINGS)['en'] }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle>
          {title} {t.distribution}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-xs text-muted-foreground">{t.noData}</p>
      </CardContent>
    </Card>
  );
}

interface TurnInfo {
  turn: number;
  kind: 'main' | 'subagent_group';
  label?: string;
}

function findTurn(requestId: string | undefined, rows: StatRow[]): TurnInfo | null {
  for (const row of rows) {
    if (row.kind === 'main') {
      if (row.requestId === requestId) return { turn: row.turn, kind: 'main' };
    } else if (row.children.some((c) => c.requestId === requestId)) {
      return { turn: row.turn, kind: 'subagent_group', label: row.label };
    }
  }
  return null;
}
