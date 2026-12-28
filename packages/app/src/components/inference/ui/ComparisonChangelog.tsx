'use client';

import { ChevronDown, ChevronUp, FileText, Lock, Minus, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';

import { track } from '@/lib/analytics/analytics';
import { ExternalLinkIcon } from '@/components/ui/external-link-icon';
import { RetryableQueryError } from '@/components/ui/retryable-query-error';

import { DB_MODEL_TO_DISPLAY } from '@semianalysisai/inferencex-constants';

import type { ComparisonChangelog as ComparisonChangelogType } from '@/hooks/api/use-comparison-changelogs';
import {
  configKeyMatchesHwKey,
  formatChangelogDescription,
} from '@/components/inference/utils/changelogFormatters';
import { makeRunComparisonEntry } from '@/components/inference/utils/comparisonEntry';
import { dataRunsForDate } from '@/components/inference/utils/runEnumeration';
import { getHardwareConfig } from '@/lib/catalog/constants';
import { Scenario, type Scenario as ScenarioType } from '@/lib/catalog/data-mappings';
import { getDisplayLabel, updateRepoUrl } from '@/lib/shared/utils';
import { useLocale } from '@/lib/i18n/use-locale';
import type { Locale } from '@/lib/i18n/i18n';

const COMPARISON_CHANGELOG_STRINGS = {
  en: {
    gitCommit: 'Git Commit',
    workflowRun: 'Workflow Run',
    label: (count: number) =>
      `Config Changelog (${count} date${count === 1 ? '' : 's'} with changes)`,
    loading: 'Config Changelog (loading…)',
    deferred: 'Config Changelog',
    loadingBody: 'Loading changelog…',
    loadError: 'Failed to load the config changelog',
    emptyLabel: (count: number) =>
      `Config Changelog (${count} date${count === 1 ? '' : 's'} queried, no matching changelog data)`,
    addAll: 'Add all to chart',
    empty:
      'No config changelog data matching the selected chips and precisions for this date range. Changelog tracking began Dec 30, 2025.',
    remove: 'Remove from chart',
    add: 'Add to chart',
    onChart: 'On chart',
    noRunNotes: 'No changelog notes for this run',
    firstRun: 'First benchmark run for this configuration',
    beforeTracking: 'No changelog data (tracking began Dec 30, 2025)',
    unchanged: 'No config changes, same configuration as previous run',
    initial: 'Initial configuration, no changelog entry recorded',
  },
  zh: {
    gitCommit: 'Git Commit',
    workflowRun: '工作流运行记录',
    label: (count: number) => `配置变更日志（${count} 个日期有变更）`,
    loading: '配置变更日志（加载中……）',
    deferred: '配置变更日志',
    loadingBody: '正在加载变更日志……',
    loadError: '配置变更日志加载失败',
    emptyLabel: (count: number) => `配置变更日志（已查询 ${count} 个日期，无匹配数据）`,
    addAll: '全部添加到图表',
    empty:
      '该日期范围内没有与所选芯片和精度匹配的配置变更日志。变更日志自 2025 年 12 月 30 日起开始记录。',
    remove: '从图表移除',
    add: '添加到图表',
    onChart: '已在图表中',
    noRunNotes: '本次运行没有变更日志说明',
    firstRun: '该配置的首次基准测试运行',
    beforeTracking: '无变更日志数据（自 2025 年 12 月 30 日起开始记录）',
    unchanged: '配置未变更，与上一次运行相同',
    initial: '初始配置，未记录变更日志条目',
  },
} as const;

const formatComparisonDate = (date: string, locale: Locale) => {
  if (locale === 'en') return date;
  const [year, month, day] = date.split('-').map(Number);
  return `${year}年${month}月${day}日`;
};

function renderRunLinks(locale: Locale, headRef?: string, runUrl?: string) {
  const t = COMPARISON_CHANGELOG_STRINGS[locale];
  return (
    <>
      {headRef && (
        <a
          href={`https://github.com/SemiAnalysisAI/InferenceX/commit/${headRef}`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm hover:underline text-foreground underline"
        >
          {t.gitCommit}
          <ExternalLinkIcon />
        </a>
      )}
      {runUrl && (
        <a
          href={updateRepoUrl(runUrl)}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm hover:underline text-foreground underline"
        >
          {t.workflowRun}
          <ExternalLinkIcon />
        </a>
      )}
    </>
  );
}

function renderDescription(
  entry: { config_keys: string[]; description: string },
  key: number | string,
) {
  return (
    <div key={key} className="text-sm text-muted-foreground pl-5">
      {formatChangelogDescription(entry.description)}
    </div>
  );
}

interface ComparisonChangelogProps {
  changelogs: ComparisonChangelogType[];
  selectedGPUs: string[];
  selectedPrecisions: string[];
  modelDbKeys: string[];
  selectedScenario: ScenarioType;
  loading?: boolean;
  /** Changelog data has not been requested yet; the label shows no count. */
  deferred?: boolean;
  /** Set only after the request failed; the panel then offers it instead of a list. */
  retry?: () => void;
  /** Called with the new state whenever the reader toggles the panel. */
  onExpandedChange?: (expanded: boolean) => void;
  totalDatesQueried: number;
  selectedDates: string[];
  selectedDateRange: { startDate: string; endDate: string };
  onAddDate: (date: string) => void;
  onRemoveDate: (date: string) => void;
  onAddAllDates: (dates: string[]) => void;
  defaultExpanded?: boolean;
  firstAvailableDate?: string;
  analyticsSection?: string;
}

export default function ComparisonChangelog({
  changelogs,
  selectedGPUs,
  selectedPrecisions,
  modelDbKeys,
  selectedScenario,
  loading,
  deferred = false,
  retry,
  onExpandedChange,
  totalDatesQueried,
  selectedDates,
  selectedDateRange,
  onAddDate,
  onRemoveDate,
  onAddAllDates,
  firstAvailableDate,
  defaultExpanded = true,
  analyticsSection = 'inference',
}: ComparisonChangelogProps) {
  const locale = useLocale();
  const t = COMPARISON_CHANGELOG_STRINGS[locale];
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const benchmarkType =
    selectedScenario === Scenario.AgenticTraces ? 'agentic_traces' : 'single_turn';
  const changelogBenchmarkType =
    selectedScenario === Scenario.AgenticTraces ? 'agentic_traces' : undefined;

  const pinnedDates = useMemo(() => {
    const set = new Set<string>();
    if (selectedDateRange.startDate) set.add(selectedDateRange.startDate);
    if (selectedDateRange.endDate) set.add(selectedDateRange.endDate);
    if (firstAvailableDate) set.add(firstAvailableDate);
    return set;
  }, [selectedDateRange, firstAvailableDate]);

  const filteredChangelogs = useMemo(() => {
    // Without the data, the pinned dates below would claim that nothing changed.
    if (loading || deferred || retry) return [];
    const precSet = new Set(selectedPrecisions);

    const mapped = changelogs.map((item) => ({
      ...item,
      entries: item.entries.filter((entry) =>
        entry.config_keys.some((key) => {
          const precision = key.split('-')[1];
          return (
            modelDbKeys.some((m) => key.startsWith(`${m}-`)) &&
            precSet.has(precision) &&
            selectedGPUs.some((gpu) => configKeyMatchesHwKey(key, gpu, changelogBenchmarkType))
          );
        }),
      ),
    }));

    for (const date of pinnedDates) {
      if (!mapped.some((item) => item.date === date)) {
        mapped.push({ date, entries: [], runs: [], runConfigs: [] });
      }
    }

    return mapped
      .filter((item) => item.entries.length > 0 || pinnedDates.has(item.date))
      .toSorted((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [
    changelogs,
    modelDbKeys,
    selectedGPUs,
    selectedPrecisions,
    pinnedDates,
    changelogBenchmarkType,
    loading,
    deferred,
    retry,
  ]);

  const datesOnChart = useMemo(() => {
    const set = new Set(selectedDates);
    if (selectedDateRange.startDate) set.add(selectedDateRange.startDate);
    if (selectedDateRange.endDate) set.add(selectedDateRange.endDate);
    return set;
  }, [selectedDates, selectedDateRange]);

  const entryMatchesSelection = useMemo(() => {
    const precSet = new Set(selectedPrecisions);
    return (configKeys: string[]): boolean =>
      configKeys.some((key) => {
        const precision = key.split('-')[1];
        return (
          modelDbKeys.some((m) => key.startsWith(`${m}-`)) &&
          precSet.has(precision) &&
          selectedGPUs.some((gpu) => configKeyMatchesHwKey(key, gpu, changelogBenchmarkType))
        );
      });
  }, [modelDbKeys, selectedPrecisions, selectedGPUs, changelogBenchmarkType]);

  const runMetaFor = useMemo(
    () => (item: (typeof filteredChangelogs)[number]) => {
      const clByRun = new Map(item.runs.map((r) => [r.runId, r]));
      return dataRunsForDate(item.runConfigs, {
        modelDbKeys,
        selectedGPUs,
        selectedPrecisions,
        benchmarkType,
      }).map((run) => {
        const cl = clByRun.get(run.runId);
        return {
          runId: run.runId,
          headRef: cl?.headRef ?? run.headSha,
          runUrl: cl?.runUrl ?? run.runUrl,
          entries: (cl?.entries ?? []).filter((e) => entryMatchesSelection(e.config_keys)),
        };
      });
    },
    [modelDbKeys, selectedGPUs, selectedPrecisions, benchmarkType, entryMatchesSelection],
  );

  const addableEntries = useMemo(() => {
    const out: string[] = [];
    for (const item of filteredChangelogs) {
      const runs = runMetaFor(item);
      if (runs.length > 1) {
        for (const run of runs) {
          const entry = makeRunComparisonEntry(item.date, run.runId);
          if (!selectedDates.includes(entry)) out.push(entry);
        }
      } else if (!datesOnChart.has(item.date)) {
        out.push(item.date);
      }
    }
    return out;
  }, [filteredChangelogs, runMetaFor, selectedDates, datesOnChart]);

  const handleToggle = () => {
    const newState = !isExpanded;
    setIsExpanded(newState);
    onExpandedChange?.(newState);
    track(`${analyticsSection}_comparison_changelog_toggled`, { enabled: newState });
  };

  const displayModel = DB_MODEL_TO_DISPLAY[modelDbKeys[0]] ?? modelDbKeys[0];

  const gpuLabelsFor = (entries: { config_keys: string[] }[]): string => {
    if (selectedGPUs.length <= 1) return '';
    return selectedGPUs
      .filter((gpu) =>
        entries.some((e) =>
          e.config_keys.some((k) => configKeyMatchesHwKey(k, gpu, changelogBenchmarkType)),
        ),
      )
      .map((gpu) => getDisplayLabel(getHardwareConfig(gpu, displayModel)))
      .join(', ');
  };

  const label =
    deferred || retry
      ? t.deferred
      : filteredChangelogs.length > 0
        ? t.label(filteredChangelogs.length)
        : loading
          ? t.loading
          : t.emptyLabel(totalDatesQueried);

  return (
    <div className="border-t border-border/30 pt-2">
      <div className="flex flex-wrap items-center justify-between gap-x-2 py-1">
        <button
          type="button"
          onClick={handleToggle}
          className="flex min-w-0 flex-1 items-center justify-between gap-2 hover:bg-muted/50 transition-colors rounded sm:px-1 sm:-mx-1 max-sm:min-h-11 max-sm:basis-full"
          aria-expanded={isExpanded}
        >
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="size-4 shrink-0 text-muted-foreground" />
            <span className="text-left text-sm font-medium sm:truncate">{label}</span>
          </div>
          {isExpanded ? (
            <ChevronUp className="size-4 shrink-0 text-muted-foreground" />
          ) : (
            <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
          )}
        </button>
        {isExpanded && addableEntries.length > 0 && (
          <button
            type="button"
            onClick={() => {
              onAddAllDates(addableEntries);
              track(`${analyticsSection}_changelog_add_all_dates`, {
                count: addableEntries.length,
              });
            }}
            className="ml-auto flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-medium text-brand hover:text-brand/80 transition-colors max-sm:min-h-11"
          >
            <Plus className="size-3" />
            {t.addAll}
          </button>
        )}
      </div>

      <div
        className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
          isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="min-h-0 overflow-hidden">
          {/* Bounded and reserved while loading so the list never shoves the chart below it down. */}
          <div
            className={`flex max-h-72 flex-col gap-3 overflow-y-auto pt-2 pl-6 max-sm:wrap-anywhere ${loading ? 'h-72' : ''}`}
            data-testid="comparison-changelog-list"
          >
            {retry ? (
              <RetryableQueryError
                message={t.loadError}
                analyticsEvent={`${analyticsSection}_changelog_retry_clicked`}
                onRetry={retry}
                testId="comparison-changelog-error"
              />
            ) : filteredChangelogs.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {loading || deferred ? t.loadingBody : t.empty}
              </p>
            ) : (
              filteredChangelogs.map((item) => {
                const runs = runMetaFor(item);

                if (runs.length > 1) {
                  return runs.map((run, idx) => {
                    const entry = makeRunComparisonEntry(item.date, run.runId);
                    const onChart = selectedDates.includes(entry);
                    const gpuLabel = gpuLabelsFor(run.entries);
                    return (
                      <div key={entry} className="flex flex-col gap-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-medium tabular-nums">
                            {formatComparisonDate(item.date, locale)}
                            {gpuLabel ? ` ${gpuLabel}` : ''} #{idx + 1}
                          </span>
                          <span className="text-muted-foreground">·</span>
                          {renderRunLinks(locale, run.headRef, run.runUrl)}
                          {onChart ? (
                            <button
                              type="button"
                              onClick={() => {
                                onRemoveDate(entry);
                                track(`${analyticsSection}_changelog_remove_run`, {
                                  date: item.date,
                                  run: run.runId,
                                });
                              }}
                              className="text-xs font-medium text-muted-foreground hover:text-destructive transition-colors flex items-center gap-0.5"
                            >
                              <Minus className="size-3" />
                              {t.remove}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                onAddDate(entry);
                                track(`${analyticsSection}_changelog_add_run`, {
                                  date: item.date,
                                  run: run.runId,
                                });
                              }}
                              className="text-xs font-medium text-brand hover:text-brand/80 transition-colors flex items-center gap-0.5"
                            >
                              <Plus className="size-3" />
                              {t.add}
                            </button>
                          )}
                        </div>
                        {run.entries.length > 0 ? (
                          run.entries.map((e, i) => renderDescription(e, i))
                        ) : (
                          <span className="text-sm text-muted-foreground pl-5">{t.noRunNotes}</span>
                        )}
                      </div>
                    );
                  });
                }

                const { headRef, runUrl } = runs[0] ?? {};
                const dateGpuLabel = gpuLabelsFor(item.entries);
                return (
                  <div key={item.date} className="flex flex-col gap-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium tabular-nums">
                        {formatComparisonDate(item.date, locale)}
                        {dateGpuLabel ? ` ${dateGpuLabel}` : ''}
                      </span>
                      {item.entries.length > 0 && (headRef || runUrl) && (
                        <>
                          <span className="text-muted-foreground">·</span>
                          {renderRunLinks(locale, headRef, runUrl)}
                        </>
                      )}
                      {datesOnChart.has(item.date) ? (
                        selectedDates.includes(item.date) ? (
                          <button
                            type="button"
                            onClick={() => {
                              onRemoveDate(item.date);
                              track(`${analyticsSection}_changelog_remove_date`, {
                                date: item.date,
                              });
                            }}
                            className="text-xs font-medium text-muted-foreground hover:text-destructive transition-colors flex items-center gap-0.5"
                          >
                            <Minus className="size-3" />
                            {t.remove}
                          </button>
                        ) : (
                          <span className="text-xs text-muted-foreground flex items-center gap-0.5">
                            <Lock className="size-3" />
                            {t.onChart}
                          </span>
                        )
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            onAddDate(item.date);
                            track(`${analyticsSection}_changelog_add_date`, { date: item.date });
                          }}
                          className="text-xs font-medium text-brand hover:text-brand/80 transition-colors flex items-center gap-0.5"
                        >
                          <Plus className="size-3" />
                          {t.add}
                        </button>
                      )}
                    </div>
                    {item.entries.length > 0 ? (
                      item.entries.map((entry, entryIndex) => renderDescription(entry, entryIndex))
                    ) : (
                      <span className="text-sm text-muted-foreground pl-5">
                        {item.date === firstAvailableDate
                          ? t.firstRun
                          : item.date < '2025-12-30'
                            ? t.beforeTracking
                            : filteredChangelogs.some(
                                  (c) => c.date < item.date && c.entries.length > 0,
                                )
                              ? t.unchanged
                              : t.initial}
                      </span>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
