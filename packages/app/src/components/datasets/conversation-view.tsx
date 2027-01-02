'use client';

import { ChevronDown } from 'lucide-react';
import { useSearchParams } from 'next/navigation';

import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';
import { Heading } from '@/components/ui/heading';
import { Stat } from '@/components/ui/stat';
import { TraceFlamegraph } from '@/components/datasets/trace-flamegraph';
import { useDatasetConversation } from '@/hooks/api/use-datasets';
import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';
import { CacheMeter } from './cache-meter';
import { formatShare, localeNumber } from './format';
import { AGENTX_ROUTE } from '@/lib/routing/dashboard-routes';

const STRINGS = {
  en: {
    loading: 'Loading conversation…',
    loadError: 'Failed to load conversation',
    notFound: 'Conversation not found',
    retry: 'Retry',
    backToDataset: 'Back to AgentX Dataset',
    breadcrumbDatasets: 'AgentX',
    breadcrumbConversation: 'Conversation trace',
    mainTurns: 'Main turns',
    subagentGroups: 'Subagent groups',
    input: 'Input',
    output: 'Output',
    cached: 'Cached',
    cachedPct: 'Cached %',
    flamegraph: 'Flamegraph',
    reading: 'How to read the bars',
    flamegraphDesc:
      'One bar per turn, scaled to the largest turn. Subagent groups are collapsed by default — click a group to expand it. The thinner bar of a group adds up all its turns and is scaled to the largest group. Each bar splits input into cached prefix and uncached suffix, plus generated output. Timestamps are elapsed from conversation start; subagent headers show their full active range. A colored bracket on the left groups requests in the same main-agent or subagent scope whose original execution intervals overlapped (ran in parallel).',
  },
  zh: {
    loading: '正在加载对话…',
    loadError: '对话加载失败',
    notFound: '未找到对话',
    retry: '重试',
    backToDataset: '返回 AgentX 数据集',
    breadcrumbDatasets: 'AgentX',
    breadcrumbConversation: '对话轨迹',
    mainTurns: '主轮次',
    subagentGroups: 'Subagent 组',
    input: '输入',
    output: '输出',
    cached: '缓存',
    cachedPct: '缓存 %',
    flamegraph: '火焰图',
    reading: '如何解读柱条',
    flamegraphDesc:
      '每个轮次对应一个柱条，按最大轮次缩放。Subagent 组默认折叠——点击组标题可展开；组的柱条较细，汇总组内所有轮次，并按最大的组缩放。每个柱条将输入拆分为缓存前缀和未缓存后缀，加上生成的输出。时间戳为从对话开始的经过时间；subagent 标题显示其完整活动范围。左侧彩色括号将同一主 agent 或 subagent 作用域内原始执行区间重叠（并行运行）的请求分组。',
  },
} as const;

export function ConversationView({ slug, convId }: { slug: string; convId: string }) {
  const { data, isLoading, isError, refetch } = useDatasetConversation(slug, convId);
  const locale = useLocale();
  const t = STRINGS[locale];
  const prefix = locale === 'zh' ? '/zh' : '';

  const params = useSearchParams();
  const turnRaw = params.get('turn');
  const sourceRaw = params.get('raw');
  const sourceInner = params.get('inner');
  const highlight = {
    turn: turnRaw !== null && /^\d+$/u.test(turnRaw) ? Number(turnRaw) : null,
    raw: sourceRaw !== null && /^\d+$/u.test(sourceRaw) ? Number(sourceRaw) : null,
    inner: sourceInner !== null && /^\d+$/u.test(sourceInner) ? Number(sourceInner) : null,
    agent: params.get('sa'),
  };

  if (isLoading) {
    return <div className="py-12 text-center text-sm text-muted-foreground">{t.loading}</div>;
  }
  if (isError) {
    return (
      <div
        className="flex flex-wrap items-center justify-center gap-2 py-12 text-center text-sm text-destructive"
        role="alert"
        data-testid="conversation-view-error"
        data-locale={locale}
      >
        <span>{t.loadError}</span>
        <button
          type="button"
          className="text-brand underline"
          onClick={() => {
            track('datasets_conversation_retry_clicked', { slug });
            void refetch();
          }}
        >
          {t.retry}
        </button>
        <IntentPrefetchLink
          href={`${prefix}${AGENTX_ROUTE.path}/${slug}`}
          className="text-brand underline"
        >
          {t.backToDataset}
        </IntentPrefetchLink>
      </div>
    );
  }
  if (!data) {
    return (
      <div
        className="py-12 text-center text-sm text-destructive"
        data-testid="conversation-view-not-found"
        data-locale={locale}
      >
        {t.notFound}{' '}
        <IntentPrefetchLink
          href={`${prefix}${AGENTX_ROUTE.path}/${slug}`}
          className="text-brand underline"
        >
          {t.backToDataset}
        </IntentPrefetchLink>
      </div>
    );
  }

  const cachedPct = formatShare(data.total_cached, data.total_in);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4 pt-2 pb-10">
      <div>
        <nav
          aria-label={t.breadcrumbConversation}
          className="mb-2 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground"
        >
          <IntentPrefetchLink
            href={`${prefix}${AGENTX_ROUTE.path}`}
            className="inline-flex min-h-11 items-center hover:text-foreground"
          >
            {t.breadcrumbDatasets}
          </IntentPrefetchLink>
          <span>/</span>
          <IntentPrefetchLink
            href={`${prefix}${AGENTX_ROUTE.path}/${slug}`}
            className="inline-flex min-h-11 items-center wrap-anywhere hover:text-foreground"
          >
            {slug}
          </IntentPrefetchLink>
        </nav>
        <Heading as="h1" level="page" className="text-title">
          {t.breadcrumbConversation}
        </Heading>
        <code className="mt-1.5 block select-all break-all text-xs tabular-nums text-muted-foreground sm:text-sm">
          {data.conv_id}
        </code>
        {data.models.length > 0 && (
          <p className="mt-2 text-sm wrap-anywhere text-muted-foreground">
            {data.models.join(' · ')}
          </p>
        )}
      </div>

      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 border-y border-border py-3 sm:grid-cols-3 lg:grid-cols-6 lg:py-4">
        <Stat label={t.mainTurns} value={String(data.num_turns)} />
        <Stat label={t.subagentGroups} value={String(data.num_subagent_groups)} />
        <Stat
          label={t.input}
          value={`${localeNumber(data.total_in, locale)} tok`}
          valueClassName="text-base whitespace-normal"
        />
        <Stat
          label={t.output}
          value={`${localeNumber(data.total_out, locale)} tok`}
          valueClassName="text-base whitespace-normal"
        />
        <Stat
          label={t.cached}
          value={`${localeNumber(data.total_cached, locale)} tok`}
          valueClassName="text-base whitespace-normal"
        />
        <Stat
          label={t.cachedPct}
          value={cachedPct}
          valueClassName="font-semibold text-(--ix-series-a)"
          detail={
            <CacheMeter
              fraction={data.total_in > 0 ? data.total_cached / data.total_in : undefined}
            />
          }
        />
      </dl>

      <section aria-labelledby="flamegraph">
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <h2 id="flamegraph" className="scroll-mt-24 text-lg font-semibold text-foreground">
            {t.flamegraph}
          </h2>
          <details
            className="group open:w-full"
            onToggle={(event) =>
              track('datasets_flamegraph_guide_toggled', { enabled: event.currentTarget.open })
            }
          >
            <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1 text-sm font-medium text-brand hover:underline [&::-webkit-details-marker]:hidden">
              {t.reading}
              <ChevronDown aria-hidden="true" className="size-4 group-open:rotate-180" />
            </summary>
            <p className="mb-3 max-w-measure text-sm leading-6 text-muted-foreground">
              {t.flamegraphDesc}
            </p>
          </details>
        </div>
        <TraceFlamegraph
          structure={data.structure}
          highlightTurn={highlight.turn}
          highlightRawIndex={highlight.raw}
          highlightInnerIndex={highlight.inner}
          highlightAgentId={highlight.agent}
        />
      </section>
    </div>
  );
}
