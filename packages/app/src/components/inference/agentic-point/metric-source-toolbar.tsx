'use client';

import { SegmentedToggle, type SegmentedToggleOption } from '@/components/ui/segmented-toggle';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';
import type { Locale } from '@/lib/i18n/i18n';

import type { StagePhase } from './phase-slice';
import { InfoHelp } from '@/components/ui/option-info';
import { METRIC_HELP } from './metric-help';
import {
  metricScopeNote,
  TOOLBAR_STRINGS,
  type MetricScope,
  type SourceOption,
} from './metric-scope';

export { metricScope } from './metric-scope';

export function MetricScopeNote({
  scope,
  diagnostic,
}: {
  scope: MetricScope;
  diagnostic: boolean;
}) {
  const locale = useLocale();
  const t = TOOLBAR_STRINGS[locale];
  const help = METRIC_HELP[locale];
  const aggregate = scope.scope === 'aggregate';
  if (scope.responseOnly || (aggregate && !diagnostic && !scope.partial)) return null;
  const note = metricScopeNote(scope, diagnostic, locale);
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
