'use client';

import type { MetricSource, TraceServerMetrics } from '@/hooks/api/use-trace-server-metrics';
import { SegmentedToggle, type SegmentedToggleOption } from '@/components/ui/segmented-toggle';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { track } from '@/lib/analytics/analytics';
import { countersUnavailable } from '@/lib/benchmarks/server-evidence';
import { frameworkFamily } from '@/lib/catalog/framework-family';
import { useLocale } from '@/lib/i18n/use-locale';
import type { Locale } from '@/lib/i18n/i18n';

import type { StagePhase } from './phase-slice';
import { traceBlockReason } from './counter-availability';

const SOURCE_ROLE_LABEL: Record<Locale, Record<MetricSource['role'], string>> = {
  en: {
    router: 'Router',
    prefill: 'Prefill',
    decode: 'Decode',
    combined: 'Combined',
    unknown: 'Unknown',
  },
  zh: { router: '路由', prefill: '预填充', decode: '解码', combined: '合并', unknown: '未知' },
};

const TOOLBAR_STRINGS = {
  en: {
    stage: 'Stage',
    profiling: 'Profiling',
    warmup: 'Warmup',
    stageAria: 'Stage phase',
    metrics: 'Server metrics',
    sourceAria: 'Server metrics source',
    service: 'Service',
    frontend: 'Validated frontend',
    frontendNote:
      'Input and output use frontend counts checked against the client. Combined hits do not identify a cache tier.',
    aggregate: 'Server aggregate',
    physical: 'Physical work',
    prefill: 'Prefill total',
    decode: 'Decode total',
    coverage: 'Measured sources / configured workers',
    partial: 'Incomplete or unverified coverage.',
    serviceNote: 'Input and cache use prefill counters. Output uses reported decode generation.',
    atomNote: 'Input and cache use prefill counters. Output includes generation on both roles.',
    tokenSpeedNote: 'Throughput uses completed tokens. Cache hit rates use admitted prompts.',
    queue: 'Queue counts are physical tasks. One request can appear on multiple workers.',
    pooledNote: 'Service intervals unavailable. Prefill and decode work may overlap.',
    diagnosticNote: 'Physical work only. Worker counts can overlap and include KV handoffs.',
  },
  zh: {
    stage: '阶段',
    profiling: 'profiling',
    warmup: 'warmup',
    stageAria: '运行阶段',
    metrics: '服务器指标',
    sourceAria: '服务器指标来源',
    service: '服务指标',
    frontend: '已核实的前端计数',
    frontendNote: '输入和输出取自与客户端核对过的前端计数器。综合命中量无法区分 cache 层级。',
    aggregate: '服务端汇总',
    physical: '物理工作量',
    prefill: '预填充合计',
    decode: '解码合计',
    coverage: '实测数据源数 / 配置的 worker 数',
    partial: '数据不完整或覆盖范围未核实。',
    serviceNote: '输入和 cache 指标取自预填充端，输出取自解码端上报的生成量。',
    atomNote: '输入和 cache 指标取自预填充端，输出包含预填充和解码两端的生成量。',
    tokenSpeedNote: '吞吐量按已完成的 token 统计，cache 命中率按已接纳的 prompt 统计。',
    queue: '队列统计物理任务，同一请求可能出现在多个 worker 上。',
    pooledNote: '服务端分时段指标不可用，预填充和解码的工作量可能重叠。',
    diagnosticNote: '仅显示物理工作量。各 worker 的计数可能重叠，也可能包含 KV 交接。',
  },
} as const;

interface SourceOption {
  source: MetricSource;
  label: string;
  key: string;
}

export function metricScope(metrics: TraceServerMetrics | null | undefined, locale: Locale) {
  const t = TOOLBAR_STRINGS[locale];
  const meta = metrics?.meta;
  const scope = metrics?.scope ?? (meta?.disagg ? 'pooled' : 'aggregate');
  const withheld = Boolean(meta && countersUnavailable(meta));
  const counts = { prefill: 0, decode: 0, router: 0, combined: 0, unknown: 0 };
  // A legacy summary has no availability information. Do not offer unverified URL aliases.
  const descriptors = metrics?.scope && !traceBlockReason(meta) ? metrics.metricSources : [];
  const sources: SourceOption[] = descriptors.map(({ source }) => {
    const { id, role } = source;
    if (id === 'physical') return { source, label: t.physical, key: id };
    if (id === 'role:prefill') return { source, label: t.prefill, key: id };
    if (id === 'role:decode') return { source, label: t.decode, key: id };
    const index = ++counts[role];
    const label = `${SOURCE_ROLE_LABEL[locale][role]} · worker ${index}`;
    return { source, label, key: `${role}:${index}` };
  });
  const p = meta?.prefill_num_workers || null;
  const d = meta?.decode_num_workers || null;
  const prefillComplete =
    (scope === 'service' || scope === 'frontend') && counts.prefill > 0 && counts.prefill === p;
  const incomplete = !prefillComplete || counts.decode === 0 || counts.decode !== d;
  const coverage = `${t.coverage}: P ${counts.prefill}/${p ?? '?'} · D ${counts.decode}/${d ?? '?'}`;
  const family = frameworkFamily(meta?.framework);
  const label = withheld || scope === 'pooled' ? t.service : t[scope];
  return {
    scope,
    responseOnly:
      metrics?.timeslicesCount === 0 &&
      metrics.startNs === 0 &&
      metrics.endNs === 0 &&
      meta?.server_response_requests !== undefined,
    pooledGauges: scope !== 'aggregate' || withheld || meta?.server_partial_capture === 1,
    label,
    sources,
    coverage,
    incomplete,
    prefillComplete,
    family,
    withheld,
    physical: t.physical,
  };
}

export function MetricScopeNote({
  scope,
  diagnostic,
}: {
  scope: ReturnType<typeof metricScope>;
  diagnostic: boolean;
}) {
  const t = TOOLBAR_STRINGS[useLocale()];
  const aggregate = scope.scope === 'aggregate';
  if (scope.responseOnly || (aggregate && !diagnostic)) return null;
  const note = diagnostic
    ? t.diagnosticNote
    : scope.withheld || scope.scope === 'aggregate'
      ? null
      : scope.scope === 'service' && scope.family === 'atom'
        ? t.atomNote
        : scope.scope === 'service' && scope.family === 'tokenspeed'
          ? t.tokenSpeedNote
          : t[`${scope.scope}Note`];
  return (
    <p className="text-xs text-muted-foreground" data-testid="metric-scope-note">
      {!aggregate && (
        <span className="font-medium text-foreground">
          {scope.coverage} · {scope.incomplete && t.partial}{' '}
        </span>
      )}
      {note} {t.queue}
    </p>
  );
}

export function stagePhaseLabels(locale: Locale): { profiling: string; warmup: string } {
  const t = TOOLBAR_STRINGS[locale];
  return { profiling: t.profiling, warmup: t.warmup };
}

export function MetricSourceToolbar({
  hasWarmup,
  phase,
  onPhaseChange,
  metricSources,
  defaultLabel,
  selectedSource,
  onSourceChange,
  fallbackAdapter,
}: {
  hasWarmup: boolean;
  phase: StagePhase;
  onPhaseChange: (phase: StagePhase) => void;
  metricSources: SourceOption[];
  defaultLabel: string;
  selectedSource: SourceOption | undefined;
  onSourceChange: (id: string) => void;
  fallbackAdapter: string | undefined;
}) {
  const locale = useLocale();
  const t = TOOLBAR_STRINGS[locale];
  const phaseLabels = stagePhaseLabels(locale);
  const stageOptions: SegmentedToggleOption<StagePhase>[] = [
    { value: 'profiling', label: phaseLabels.profiling, testId: 'stage-phase-profiling' },
    { value: 'warmup', label: phaseLabels.warmup, testId: 'stage-phase-warmup' },
  ];
  return (
    <div
      className="sticky top-16 z-40 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/40 bg-background/90 px-3 py-2 shadow-sm backdrop-blur"
      data-testid="metric-source-toolbar"
    >
      {hasWarmup ? (
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">{t.stage}</span>
          <SegmentedToggle
            value={phase}
            options={stageOptions}
            onValueChange={(value) => {
              onPhaseChange(value);
              track('inference_agentic_phase_changed', { phase: value });
            }}
            ariaLabel={t.stageAria}
            testId="stage-phase-toggle"
            buttonClassName="px-2.5 py-1 text-xs"
          />
        </div>
      ) : null}
      {metricSources.length > 0 ? (
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 text-xs text-muted-foreground">{t.metrics}</span>
          <Select
            value={selectedSource?.key ?? 'all'}
            onValueChange={(value) => {
              const source = metricSources.find((entry) => entry.key === value)?.source;
              onSourceChange(source?.id ?? 'all');
              track('inference_agentic_metric_source_changed', {
                source: value,
                role: source?.role ?? 'all',
                adapter: source?.adapter ?? fallbackAdapter ?? 'unknown',
              });
            }}
          >
            <SelectTrigger
              size="sm"
              className="min-w-0 max-w-72"
              aria-label={t.sourceAria}
              data-testid="metric-source-select"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{defaultLabel}</SelectItem>
              {metricSources.map(({ key, label }) => (
                <SelectItem key={key} value={key}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}
    </div>
  );
}
