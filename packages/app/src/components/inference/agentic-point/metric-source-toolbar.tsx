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
import { counterStatus, countersUnavailable } from '@/lib/benchmarks/server-evidence';
import { frameworkFamily } from '@/lib/catalog/framework-family';
import { useLocale } from '@/lib/i18n/use-locale';
import type { Locale } from '@/lib/i18n/i18n';

import type { StagePhase } from './phase-slice';
import { traceBlockReason } from './counter-availability';
import { InfoHelp } from '@/components/ui/option-info';
import { METRIC_HELP } from './metric-help';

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
    worker: 'Worker and role totals',
    prefill: 'Prefill total',
    decode: 'Decode total',
    serviceChoice: 'Service · count prompts once',
    unavailableChoice: 'Service · rates unavailable',
    coverage: 'Reporting endpoints / configured workers',
    unknown: 'The configuration omits a worker count.',
    different: 'Endpoint counts differ from the configuration.',
    mismatch:
      'Service rates are hidden because server token counts disagree with the completed profiling requests.',
    missing: 'Service rates are hidden because token or request counts are missing.',
    unverified:
      'Service rates are hidden because the server totals could not be verified against completed requests.',
    serviceNote: 'Input and cache use prefill counters. Output uses reported decode generation.',
    atomNote: 'Input and cache use prefill counters. Output includes generation on both roles.',
    tokenSpeedNote: 'Throughput uses completed tokens. Cache hit rates use admitted prompts.',
    queue: 'Queue depth counts running and waiting tasks per worker, not unique client requests.',
    pooledNote:
      'The run totals are verified, but the samples do not show which prompts each stage counted. Service rates are hidden to avoid double counting.',
    diagnosticNote:
      'Worker counts can include the same prompt at prefill and again when decode receives its KV cache.',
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
    worker: 'worker 与阶段合计',
    prefill: '预填充合计',
    decode: '解码合计',
    serviceChoice: '服务指标 · 每条 prompt 只计一次',
    unavailableChoice: '服务指标 · 暂无吞吐率',
    coverage: '上报数据的端点数 / 配置的 worker 数',
    unknown: '配置中缺少 worker 数量。',
    different: '上报数据的端点数与配置的 worker 数不一致。',
    mismatch: '服务端的 token 计数与 profiling 阶段已完成请求的用量不符，因此不显示服务吞吐率。',
    missing: '缺少 token 数或请求数，因此不显示服务吞吐率。',
    unverified: '无法用已完成的请求核实服务端总量，因此不显示服务吞吐率。',
    serviceNote: '输入和 cache 指标取自预填充端，输出取自解码端上报的生成量。',
    atomNote: '输入和 cache 指标取自预填充端，输出包含预填充和解码两端的生成量。',
    tokenSpeedNote: '吞吐量按已完成的 token 统计，cache 命中率按已接纳的 prompt 统计。',
    queue: '队列深度统计各 worker 上正在运行和等待的任务，不按客户端请求去重。',
    pooledNote:
      '已核实整次运行的总量，但无法从分时段采样中判断两个阶段各自统计了哪些 prompt。为避免重复计数，不显示服务吞吐率。',
    diagnosticNote: '预填充端统计过的 prompt，在解码端接收 KV cache 时可能再次计入。',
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
  // Older API responses expose a cross-stage sum that double counts handoffs.
  const sources: SourceOption[] = descriptors
    .filter(({ source }) => source.id !== 'physical')
    .map(({ source }) => {
      const { id, role } = source;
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
  const incomplete = !p || !d || counts.prefill !== p || counts.decode !== d;
  const coverage = `${t.coverage}: ${SOURCE_ROLE_LABEL[locale].prefill} ${counts.prefill}/${p ?? '?'} · ${SOURCE_ROLE_LABEL[locale].decode} ${counts.decode}/${d ?? '?'}`;
  const status = meta && counterStatus(meta);
  const reason =
    status && status !== 'verified'
      ? t[status]
      : scope === 'pooled'
        ? status === 'verified'
          ? t.pooledNote
          : t.unverified
        : null;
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
    partial: meta?.server_partial_capture === 1,
    label,
    sources,
    coverage,
    countNote: !p || !d ? t.unknown : incomplete ? t.different : null,
    reason,
    choice: reason ? t.unavailableChoice : scope === 'service' ? t.serviceChoice : label,
    incomplete,
    prefillComplete,
    family,
    withheld,
  };
}

export function MetricScopeNote({
  scope,
  diagnostic,
}: {
  scope: ReturnType<typeof metricScope>;
  diagnostic: boolean;
}) {
  const locale = useLocale();
  const t = TOOLBAR_STRINGS[locale];
  const help = METRIC_HELP[locale];
  const aggregate = scope.scope === 'aggregate';
  if (scope.responseOnly || (aggregate && !diagnostic && !scope.partial)) return null;
  const note =
    diagnostic && !aggregate
      ? t.diagnosticNote
      : scope.reason || scope.scope === 'aggregate'
        ? null
        : scope.scope === 'service' && scope.family === 'atom'
          ? t.atomNote
          : scope.scope === 'service' && scope.family === 'tokenspeed'
            ? t.tokenSpeedNote
            : t[`${scope.scope}Note`];
  return (
    <div
      className="space-y-1 text-xs leading-relaxed text-muted-foreground"
      data-testid="metric-scope-note"
    >
      {!aggregate && (
        <div className="flex items-start gap-1">
          <span className="font-medium text-foreground">{scope.coverage}</span>
          <InfoHelp
            label={t.coverage}
            value="worker-coverage"
            align="start"
            analyticsEvent="selector_help_opened"
          >
            {help.coverage}
          </InfoHelp>
        </div>
      )}
      {!aggregate && scope.countNote && <p>{scope.countNote}</p>}
      {scope.partial && (
        <div className="flex items-start gap-1">
          <p>
            {locale === 'zh'
              ? '仅显示上报数据的端点。采样未覆盖完整的服务吞吐量。'
              : 'Only reporting endpoints are shown. Their samples do not cover the full service throughput.'}
          </p>
          <InfoHelp
            label={locale === 'zh' ? '上报数据的端点' : 'Reported endpoints'}
            value="partial-endpoints"
            align="start"
            analyticsEvent="selector_help_opened"
          >
            {help.partial}
          </InfoHelp>
        </div>
      )}
      {scope.reason && (
        <div className="flex items-start gap-1">
          <p>{scope.reason}</p>
          <InfoHelp
            label={t.unavailableChoice}
            value="service-rates"
            align="start"
            analyticsEvent="selector_help_opened"
          >
            {help.verification}
          </InfoHelp>
        </div>
      )}
      {note && (
        <div className="flex items-start gap-1">
          <p>{note}</p>
          <InfoHelp
            label={diagnostic ? t.worker : scope.label}
            value="metric-scope"
            align="start"
            analyticsEvent="selector_help_opened"
          >
            {diagnostic ? help.worker : help.source}
          </InfoHelp>
        </div>
      )}
      <p>{t.queue}</p>
    </div>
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
          <div className="flex items-center gap-1 text-xs text-muted-foreground">
            {t.stage}
            <InfoHelp
              label={t.stage}
              value="agentic-stage"
              align="start"
              analyticsEvent="selector_help_opened"
            >
              {METRIC_HELP[locale].stage}
            </InfoHelp>
          </div>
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
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
          <div className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
            {t.metrics}
            <InfoHelp
              label={t.metrics}
              value="metric-source"
              align="start"
              analyticsEvent="selector_help_opened"
            >
              {METRIC_HELP[locale].source}
            </InfoHelp>
          </div>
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
