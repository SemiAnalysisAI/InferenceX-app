'use client';

import type { CaseChange } from '@semianalysisai/inferencex-db/collectivex/changelog';

import { Card } from '@/components/ui/card';
import { Heading } from '@/components/ui/heading';
import { useCollectiveXChangelog } from '@/hooks/api/use-collectivex';
import type { Locale } from '@/lib/i18n/i18n';
import { useLocale } from '@/lib/i18n/use-locale';

import { collectiveXChangelogForWorkload, collectiveXPoolLabels } from './data';
import type { CollectiveXVersion } from './types';

const STRINGS = {
  en: {
    title: 'Changelog',
    loading: 'Loading changes…',
    error: 'Could not load changes. Try Refresh.',
    empty: 'No changes match this selection.',
    description:
      'Changes from collectivex/perf-changelog.yaml for this model, including cases with no recorded model.',
    unscoped:
      'Changes from collectivex/perf-changelog.yaml for all models in this version, including cases with no recorded model.',
    comparison:
      ' Each comparison shows pair period p50 before and after the upload at the smallest and largest token counts per rank (T).',
    new: 'new',
    more: (count: number) => `and ${count} more`,
  },
  zh: {
    title: '变更记录',
    loading: '正在加载变更记录……',
    error: '变更记录加载失败，请点击“刷新”重试。',
    empty: '没有符合当前筛选条件的变更记录。',
    description:
      '以下变更记录来自 collectivex/perf-changelog.yaml，涵盖当前模型的用例和未记录模型的用例。',
    unscoped:
      '以下变更记录来自 collectivex/perf-changelog.yaml，涵盖本版本中所有模型的用例和未记录模型的用例。',
    comparison: 'T 为每个 rank 的 token 数。每项对比列出 T 最小和最大时上传前后的成对周期 p50。',
    new: '新增',
    more: (count: number) => `另有 ${count} 个`,
  },
};

const SHOWN = 6;

function comparisons(change: CaseChange, locale: Locale) {
  const values = change.after.pair_period_p50_us.toSorted(([a], [b]) => a - b);
  const endpoints = values.length > 1 ? [values[0], values.at(-1)!] : values;
  return endpoints.map(([tokens, after]) => {
    const before = change.before?.pair_period_p50_us.find(([t]) => t === tokens)?.[1];
    const delta = before === undefined ? null : Math.round(((after - before) / before) * 100);
    const label = delta === null ? STRINGS[locale].new : `${delta > 0 ? '+' : ''}${delta}%`;
    const value = before === undefined ? after : `${before} → ${after}`;
    return locale === 'zh'
      ? `T=${tokens}：${value} µs（${label}）`
      : `T=${tokens}: ${value} µs (${label})`;
  });
}

export function CollectiveXChangelog({
  version,
  workload,
}: {
  version: CollectiveXVersion;
  workload: string | null;
}) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const query = useCollectiveXChangelog(version);
  const entries = collectiveXChangelogForWorkload(query.data?.entries ?? [], workload);

  return (
    <Card data-testid="collectivex-changelog" className="min-w-0 [overflow-wrap:anywhere]">
      <Heading level="card">{t.title}</Heading>
      <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
        {workload === null ? t.unscoped : t.description}
        {t.comparison}
      </p>
      <div className="mt-4 h-72 overflow-y-auto" tabIndex={0} role="region" aria-label={t.title}>
        {query.error && (
          <p role="alert" className="text-sm text-destructive">
            {t.error}
          </p>
        )}
        {!query.error && entries.length === 0 && (
          <p role="status" className="text-sm text-muted-foreground">
            {query.isLoading ? t.loading : t.empty}
          </p>
        )}
        <ol className="grid grid-cols-1 gap-4">
          {entries.map((entry) => {
            const system = collectiveXPoolLabels(
              [...entry.pools, ...entry.changes.map((c) => c.sku)],
              locale,
            );
            return (
              <li
                key={`${entry.run_id}-${entry.entry_index}`}
                className="min-w-0 text-sm [overflow-wrap:anywhere]"
              >
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-mono text-xs text-muted-foreground">{entry.date}</span>
                  <a
                    className="font-medium tabular-nums underline underline-offset-2"
                    href={entry.pr_link}
                    target="_blank"
                    rel="noreferrer"
                  >
                    #{entry.pr_number}
                  </a>
                  <span className="text-xs text-muted-foreground">
                    {entry.pools.map(system).join(locale === 'zh' ? '、' : ', ')}
                  </span>
                </div>
                <p className="mt-1 whitespace-pre-line">{entry.description}</p>
                <ul className="mt-1 font-mono text-xs text-muted-foreground">
                  {entry.changes.slice(0, SHOWN).map((change) => (
                    <li key={`${change.sku}/${change.case_id}`}>
                      {system(change.sku)} ·{' '}
                      <code className="[overflow-wrap:anywhere]">{change.case_id}</code>
                      {comparisons(change, locale).map((text) => ` · ${text}`)}
                    </li>
                  ))}
                  {entry.changes.length > SHOWN ? (
                    <li>{t.more(entry.changes.length - SHOWN)}</li>
                  ) : null}
                </ul>
              </li>
            );
          })}
        </ol>
      </div>
    </Card>
  );
}
