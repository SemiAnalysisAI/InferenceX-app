'use client';

import type { CaseChange } from '@semianalysisai/inferencex-db/collectivex/changelog';

import { Card } from '@/components/ui/card';
import { Heading } from '@/components/ui/heading';
import { useCollectiveXChangelog } from '@/hooks/api/use-collectivex';
import type { Locale } from '@/lib/i18n/i18n';
import { formatDisplayDate } from '@/lib/shared/display-date';
import { useLocale } from '@/lib/i18n/use-locale';

import {
  collectiveXChangelogForWorkload,
  collectiveXPoolLabels,
  collectiveXWorkloadLabel,
} from './data';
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
      ' T is the token count per rank. Each comparison shows pair period p50 at the smallest and largest T before and after the upload.',
    stale: 'Refresh failed. Showing the last loaded changes.',
    noPeriod: 'No pair period p50 available',
    statuses: {
      success: 'Success',
      invalid: 'Invalid',
      failed: 'Failed',
      unsupported: 'Unsupported',
      diagnostic: 'Diagnostic',
      pending: 'Pending',
      unknown: 'Status unrecorded',
    },
    new: 'new',
    more: (count: number) =>
      `and ${count.toLocaleString('en-US')} more change${count === 1 ? '' : 's'}`,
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
    comparison:
      'T 表示每个 rank 的 token 数。每项对比均列出最小和最大 T 对应的成对周期 p50，便于比较上传前后的变化。',
    stale: '刷新失败，仍显示上次加载的变更记录。',
    noPeriod: '暂无成对周期 p50 数据',
    statuses: {
      success: '成功',
      invalid: '无效',
      failed: '失败',
      unsupported: '不支持',
      diagnostic: '诊断',
      pending: '待测',
      unknown: '状态未记录',
    },
    new: '新增',
    more: (count: number) => `另有 ${count.toLocaleString('zh-CN')} 项变更`,
  },
};

const SHOWN = 6;

function comparisons(change: CaseChange, locale: Locale) {
  const t = STRINGS[locale];
  const number = new Intl.NumberFormat(locale === 'zh' ? 'zh-CN' : 'en-US');
  const status = (key: string | null) =>
    key && Object.hasOwn(t.statuses, key)
      ? t.statuses[key as keyof typeof t.statuses]
      : t.statuses.unknown;
  const previous = change.before;
  const current = change.after;
  const transition =
    previous && previous.status !== current.status
      ? [`${status(previous.status)} → ${status(current.status)}`]
      : [];
  if (current.status !== 'success') {
    return transition.length > 0
      ? transition
      : [current.status ? status(current.status) : t.noPeriod];
  }
  const values = current.pair_period_p50_us.toSorted(([a], [b]) => a - b);
  if (values.length === 0) return [...transition, t.noPeriod];
  const endpoints = values.length > 1 ? [values[0], values.at(-1)!] : values;
  return [
    ...transition,
    ...endpoints.map(([tokens, after]) => {
      const before =
        previous?.status === 'success'
          ? previous.pair_period_p50_us.find(([n]) => n === tokens)?.[1]
          : undefined;
      const delta = before && before > 0 ? Math.round(((after - before) / before) * 100) : null;
      const label =
        delta === null
          ? before === undefined && (!previous || previous.status === 'success')
            ? t.new
            : ''
          : `${delta > 0 ? '+' : ''}${number.format(delta || 0)}%`;
      const value =
        before === undefined
          ? number.format(after)
          : `${number.format(before)} → ${number.format(after)}`;
      const suffix = label ? (locale === 'zh' ? `（${label}）` : ` (${label})`) : '';
      return `T=${number.format(tokens)}${locale === 'zh' ? '：' : ': '}${value} µs${suffix}`;
    }),
  ];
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
      <Heading level="card">
        {t.title}
        {workload && ` · ${collectiveXWorkloadLabel(workload, locale)}`}
      </Heading>
      <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
        {workload === null ? t.unscoped : t.description}
        {t.comparison}
      </p>
      <div className="mt-4 h-72 overflow-y-auto" tabIndex={0} role="region" aria-label={t.title}>
        {query.error && (
          <p role="alert" className="text-sm text-destructive">
            {query.data ? t.stale : t.error}
          </p>
        )}
        {!query.error && entries.length === 0 && (
          <p role="status" className="text-sm text-muted-foreground">
            {query.isLoading ? t.loading : t.empty}
          </p>
        )}
        <ol className="grid grid-cols-1 gap-4">
          {entries.map((entry) => {
            const pools = [...new Set(entry.changes.map((c) => c.sku))];
            const system = collectiveXPoolLabels(pools, locale);
            return (
              <li
                key={`${entry.run_id}-${entry.entry_index}`}
                className="min-w-0 text-sm [overflow-wrap:anywhere]"
              >
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <time dateTime={entry.date} className="text-xs text-muted-foreground">
                    {formatDisplayDate(entry.date, locale)}
                  </time>
                  <a
                    className="font-medium tabular-nums underline underline-offset-2"
                    href={entry.pr_link}
                    target="_blank"
                    rel="noreferrer"
                  >
                    #{entry.pr_number}
                  </a>
                  <span className="text-xs text-muted-foreground">
                    {pools.map(system).join(locale === 'zh' ? '、' : ', ')}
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
