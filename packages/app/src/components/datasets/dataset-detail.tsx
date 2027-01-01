'use client';

import { ArrowDown, ArrowLeft, ArrowRight, ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';

import { Button } from '@/components/ui/button';
import { ExternalLinkIcon } from '@/components/ui/external-link-icon';
import { Heading } from '@/components/ui/heading';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Stat } from '@/components/ui/stat';
import { DistributionCard } from '@/components/datasets/distribution-card';
import {
  useDataset,
  useDatasetConversations,
  type ConversationSort,
  type DatasetDetail as DatasetDetailRecord,
} from '@/hooks/api/use-datasets';
import { track } from '@/lib/analytics/analytics';
import { useSearchTracking } from '@/lib/analytics/use-search-tracking';
import { useLocale } from '@/lib/i18n/use-locale';
import { CacheMeter } from './cache-meter';
import { getDatasetDescription } from './dataset-description';
import { compact, formatPct, formatShare, localeNumber, perConversation } from './format';
import { AGENTX_ROUTE } from '@/lib/routing/dashboard-routes';

const PAGE = 50;
const SEARCH_DEBOUNCE_MS = 250;

const STRINGS = {
  en: {
    loading: 'Loading dataset…',
    loadError: 'Failed to load dataset',
    notFound: 'Dataset not found',
    retry: 'Retry',
    backToDatasets: 'Back to AgentX',
    breadcrumbDatasets: 'AgentX',
    viewOnHf: 'View on HuggingFace',
    conversations: 'Conversations',
    medianReqConvo: 'Median requests / convo',
    meanReqConvo: 'Mean requests / convo',
    mainTurns: 'Main turns',
    medianSubagents: 'Median subagents / trace',
    meanSubagents: 'Mean subagents / trace',
    cachedInput: 'Cached input',
    totalTokens: 'Total tokens',
    overviewGroup: 'Conversation Overview',
    agentMixGroup: 'Agent and Token Mix',
    modelMix: 'Model mix (turns)',
    distributions: 'Distributions',
    inputTokensPerTurn: 'Input Tokens per Turn',
    outputTokensPerTurn: 'Output Tokens per Turn',
    uncachedInputPerReq: 'Uncached Input Tokens per Request',
    turnsPerConvo: 'Turns per Conversation',
    subagentIsl: 'Subagent Request ISL',
    subagentIslSub: 'Inner subagent requests only',
    subagentOsl: 'Subagent Request OSL',
    subagentOslSub: 'Inner subagent requests only',
    cachedFraction: 'Cached Fraction per Turn',
    searchPlaceholder: 'Search by ID…',
    searchAria: 'Search conversations',
    sortAria: 'Sort conversations',
    sortTokens: 'Total input ↓',
    sortTurns: 'Turns ↓',
    sortSubagents: 'Subagent groups ↓',
    sortId: 'Conversation ID',
    thConversation: 'Conversation',
    thTurns: 'Turns',
    thSubagents: 'Subagents',
    thInput: 'Input',
    thOutput: 'Output',
    thCached: 'Cached',
    modelSuffix: (n: number) => `${n} model${n === 1 ? '' : 's'}`,
    noMatch: 'No conversations match',
    loadingConversations: 'Loading conversations…',
    conversationsError: 'Failed to load conversations',
    prev: 'Prev',
    next: 'Next',
    pageOf: (p: number, total: number) => `Page ${p} of ${total}`,
  },
  zh: {
    loading: '正在加载数据集…',
    loadError: '数据集加载失败',
    notFound: '未找到数据集',
    retry: '重试',
    backToDatasets: '返回 AgentX',
    breadcrumbDatasets: 'AgentX',
    viewOnHf: '在 HuggingFace 查看',
    conversations: '对话数',
    medianReqConvo: '每对话中位请求数',
    meanReqConvo: '每对话平均请求数',
    mainTurns: '主轮次',
    medianSubagents: '每 trace 中位 subagent 数',
    meanSubagents: '每 trace 平均 subagent 数',
    cachedInput: '缓存输入',
    totalTokens: '总 token 数',
    overviewGroup: '对话概览',
    agentMixGroup: 'Agent 与 token 组成',
    modelMix: '模型组合（按轮次）',
    distributions: '分布',
    inputTokensPerTurn: '每轮输入 token 数',
    outputTokensPerTurn: '每轮输出 token 数',
    uncachedInputPerReq: '每请求未缓存输入 token 数',
    turnsPerConvo: '每对话轮次数',
    subagentIsl: 'Subagent 请求 ISL',
    subagentIslSub: '仅内部 subagent 请求',
    subagentOsl: 'Subagent 请求 OSL',
    subagentOslSub: '仅内部 subagent 请求',
    cachedFraction: '每轮缓存比例',
    searchPlaceholder: '按 ID 搜索…',
    searchAria: '搜索对话',
    sortAria: '对话排序',
    sortTokens: '总输入 ↓',
    sortTurns: '轮次 ↓',
    sortSubagents: 'Subagent 组 ↓',
    sortId: '对话 ID',
    thConversation: '对话',
    thTurns: '轮次',
    thSubagents: 'Subagent 数',
    thInput: '输入',
    thOutput: '输出',
    thCached: '缓存',
    modelSuffix: (n: number) => `${n} 个模型`,
    noMatch: '没有匹配的对话',
    loadingConversations: '正在加载对话…',
    conversationsError: '对话加载失败',
    prev: '上一页',
    next: '下一页',
    pageOf: (p: number, total: number) => `第 ${p} 页，共 ${total} 页`,
  },
} as const;

export function DatasetDetail({
  slug,
  initialDataset,
}: {
  slug: string;
  /** The record the server page already resolved, so the heading and summary render on the server. */
  initialDataset?: DatasetDetailRecord;
}) {
  const { data: dataset, isLoading, isError, refetch } = useDataset(slug, initialDataset);
  const [searchInput, setSearchInput] = useState('');
  const conversationsRef = useRef<HTMLElement>(null);
  useSearchTracking('datasets_conversations_searched', searchInput, { slug });
  const [{ search, sort, page }, setConversationQuery] = useState({
    search: '',
    sort: 'tokens' as ConversationSort,
    page: 0,
  });
  const locale = useLocale();
  const t = STRINGS[locale];
  const prefix = locale === 'zh' ? '/zh' : '';

  const sorts: { value: ConversationSort; label: string }[] = [
    { value: 'tokens', label: t.sortTokens },
    { value: 'turns', label: t.sortTurns },
    { value: 'subagents', label: t.sortSubagents },
    { value: 'id', label: t.sortId },
  ];

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setConversationQuery((current) => {
        if (current.search === searchInput && current.page === 0) return current;
        return { ...current, search: searchInput, page: 0 };
      });
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const {
    data: convs,
    isFetching,
    isPlaceholderData,
    isError: conversationsError,
  } = useDatasetConversations({
    slug,
    search,
    sort,
    limit: PAGE,
    offset: page * PAGE,
  });
  const paginationPending = searchInput !== search || isFetching || isPlaceholderData;

  if (isLoading) {
    return (
      <div
        className="min-h-svh py-12 text-center text-sm text-muted-foreground"
        data-testid="dataset-detail-loading"
      >
        {t.loading}
      </div>
    );
  }
  if (isError) {
    return (
      <div
        className="flex min-h-svh flex-wrap items-center justify-center gap-2 py-12 text-center text-sm text-destructive"
        role="alert"
        data-testid="dataset-detail-error"
        data-locale={locale}
      >
        <span>{t.loadError}</span>
        <button
          type="button"
          className="text-brand underline"
          onClick={() => {
            track('datasets_detail_retry_clicked', { slug });
            void refetch();
          }}
        >
          {t.retry}
        </button>
        <IntentPrefetchLink href={`${prefix}${AGENTX_ROUTE.path}`} className="text-brand underline">
          {t.backToDatasets}
        </IntentPrefetchLink>
      </div>
    );
  }
  if (!dataset) {
    return (
      <div
        className="min-h-svh py-12 text-center text-sm text-destructive"
        data-testid="dataset-detail-not-found"
        data-locale={locale}
      >
        {t.notFound}{' '}
        <IntentPrefetchLink href={`${prefix}${AGENTX_ROUTE.path}`} className="text-brand underline">
          {t.backToDatasets}
        </IntentPrefetchLink>
      </div>
    );
  }

  const s = dataset.summary ?? {};
  const description = getDatasetDescription(dataset, locale);
  const variantInTitle =
    dataset.label.trim().split(/\s+/u).at(-1)?.toLowerCase() === dataset.variant?.toLowerCase();
  const cd = dataset.chart_data ?? {};
  const models = Object.entries<number>(s.modelMix ?? {}).toSorted((a, b) => b[1] - a[1]);
  const mostTurns = models[0]?.[1] ?? 0;
  const total = convs?.total ?? 0;
  const pageCount = Math.ceil(total / PAGE);
  function changePage(direction: 'prev' | 'next') {
    const next = direction === 'prev' ? Math.max(0, page - 1) : Math.min(pageCount - 1, page + 1);
    track('datasets_conversations_page_changed', { direction, page: next });
    setConversationQuery((current) => ({ ...current, page: next }));
    conversationsRef.current?.focus({ preventScroll: true });
    conversationsRef.current?.scrollIntoView?.({ block: 'start' });
  }

  return (
    <div className="mx-auto flex min-h-svh max-w-7xl flex-col gap-6 pt-2 pb-8">
      <div>
        <nav
          aria-label={dataset.label}
          className="flex flex-wrap items-center justify-between gap-x-3"
        >
          <IntentPrefetchLink
            href={`${prefix}${AGENTX_ROUTE.path}`}
            className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            {t.breadcrumbDatasets}
          </IntentPrefetchLink>
          <a
            href="#conversations"
            onClick={() => track('datasets_conversations_opened', { slug })}
            className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand hover:underline"
          >
            {t.conversations}
            <ArrowDown className="size-4" aria-hidden="true" />
          </a>
        </nav>
        <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3">
          <Heading as="h1" level="page" className="wrap-anywhere">
            {dataset.label}
          </Heading>
          <div className="flex flex-wrap items-center gap-x-3 text-sm">
            {!variantInTitle && (
              <span className="wrap-anywhere text-muted-foreground">{dataset.variant}</span>
            )}
            {dataset.hf_url && (
              <a
                href={dataset.hf_url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => track('datasets_hf_link_clicked', { slug })}
                className="group inline-flex min-h-11 items-center text-brand hover:underline"
              >
                {t.viewOnHf}
                <ExternalLinkIcon aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
        {description && (
          <p
            data-testid="dataset-description"
            className="mt-2 max-w-measure text-sm leading-6 text-muted-foreground wrap-anywhere"
          >
            {description}
          </p>
        )}
      </div>

      <div className="border-y border-border py-4">
        <div className="grid gap-5 xl:grid-cols-2 xl:gap-8">
          <section className="min-w-0" aria-labelledby="dataset-overview-group">
            <h2 id="dataset-overview-group" className="mb-3 text-sm font-semibold">
              {t.overviewGroup}
            </h2>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat
                label={t.conversations}
                value={localeNumber(dataset.conversation_count, locale)}
                valueClassName="font-semibold tracking-heading text-brand"
              />
              <Stat
                label={t.medianReqConvo}
                value={perConversation(s.medianRequestsPerConversation, locale)}
              />
              <Stat
                label={t.meanReqConvo}
                value={perConversation(s.meanRequestsPerConversation, locale)}
              />
              <Stat label={t.mainTurns} value={compact(s.mainTurns ?? 0)} />
            </dl>
          </section>
          <section className="min-w-0" aria-labelledby="dataset-agent-mix-group">
            <h2 id="dataset-agent-mix-group" className="mb-3 text-sm font-semibold">
              {t.agentMixGroup}
            </h2>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat
                label={t.medianSubagents}
                value={perConversation(s.medianSubagentsPerTrace, locale)}
              />
              <Stat
                label={t.meanSubagents}
                value={perConversation(s.meanSubagentsPerTrace, locale)}
              />
              <Stat
                label={t.cachedInput}
                value={formatPct(s.cachedPct)}
                valueClassName="font-semibold tracking-heading text-(--ix-series-a)"
                detail={<CacheMeter fraction={s.cachedPct} />}
              />
              <Stat label={t.totalTokens} value={compact((s.totalIn ?? 0) + (s.totalOut ?? 0))} />
            </dl>
          </section>
        </div>
        {models.length > 0 && (
          <details
            className="group mt-4 border-t border-border"
            onToggle={(event) =>
              track('datasets_model_mix_toggled', { slug, enabled: event.currentTarget.open })
            }
          >
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-medium text-brand [&::-webkit-details-marker]:hidden">
              {t.modelMix}
              <span className="ml-auto text-xs font-normal tabular-nums text-muted-foreground">
                {t.modelSuffix(models.length)}
              </span>
              <ChevronDown className="size-4 group-open:rotate-180" aria-hidden="true" />
            </summary>
            <dl className="grid gap-y-2 text-xs sm:text-sm">
              {models.map(([model, count]) => (
                <div
                  key={model}
                  className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-3 sm:grid-cols-[15rem_1fr]"
                >
                  <dt className="wrap-anywhere">{model}</dt>
                  <dd className="flex items-center gap-3 tabular-nums">
                    <span className="h-1.5 flex-1 bg-muted" aria-hidden="true">
                      <span
                        className="block h-full bg-brand"
                        style={{ width: mostTurns ? `${(count / mostTurns) * 100}%` : '0%' }}
                      />
                    </span>
                    <span className="min-w-12 text-right">{localeNumber(count, locale)}</span>
                  </dd>
                </div>
              ))}
            </dl>
          </details>
        )}
      </div>

      <section id="distributions" className="flex scroll-mt-24 flex-col gap-3">
        <h2 className="text-lg font-semibold text-foreground">{t.distributions}</h2>
        <div className="grid gap-x-10 gap-y-5 lg:grid-cols-2">
          <DistributionCard
            title={t.inputTokensPerTurn}
            unit="tokens"
            scale="log"
            distribution={cd.inputTokensPerTurn}
          />
          <DistributionCard
            title={t.outputTokensPerTurn}
            segment="output"
            unit="tokens"
            scale="log"
            distribution={cd.outputTokensPerTurn}
          />
          <DistributionCard
            title={t.uncachedInputPerReq}
            segment="uncached"
            unit="tokens"
            scale="log"
            distribution={cd.uncachedInputTokensPerTurn}
          />
          <DistributionCard
            title={t.turnsPerConvo}
            unit="turns"
            distribution={cd.turnsPerConversation}
          />
          <DistributionCard
            title={t.subagentIsl}
            subtitle={t.subagentIslSub}
            unit="tokens"
            scale="log"
            distribution={cd.subagentInputTokensPerRequest}
          />
          <DistributionCard
            title={t.subagentOsl}
            segment="output"
            subtitle={t.subagentOslSub}
            unit="tokens"
            scale="log"
            distribution={cd.subagentOutputTokensPerRequest}
          />
          <DistributionCard
            title={t.cachedFraction}
            segment="cached"
            unit=""
            distribution={cd.cachedFractionPerTurn}
            formatValue={formatPct}
          />
        </div>
      </section>

      <section
        id="conversations"
        ref={conversationsRef}
        tabIndex={-1}
        aria-labelledby="conversations-heading"
        className="flex min-w-0 scroll-mt-24 flex-col gap-3 border-t border-border pt-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="conversations-heading" className="text-lg font-semibold text-foreground">
            {t.conversations}{' '}
            {convs && (
              <span className="text-sm font-normal tabular-nums text-muted-foreground">
                ({localeNumber(total, locale)})
              </span>
            )}
          </h2>
          <div className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-2 sm:w-auto">
            <Input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t.searchPlaceholder}
              aria-label={t.searchAria}
              className="w-full min-w-0 px-2 sm:w-52"
            />
            <Select
              value={sort}
              onValueChange={(v) => {
                setConversationQuery((current) => ({
                  ...current,
                  sort: v as ConversationSort,
                  page: 0,
                }));
                track('datasets_conversations_sorted', { mode: v });
              }}
            >
              <SelectTrigger className="w-auto sm:w-[12rem]" aria-label={t.sortAria}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {sorts.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div data-testid="dataset-conversations-table-scroll">
          <table
            className="w-full text-sm max-md:block"
            aria-labelledby="conversations-heading"
            aria-busy={paginationPending}
          >
            <thead className="border-b border-border bg-muted text-xs text-muted-foreground max-md:sr-only">
              <tr>
                <th className="px-3 py-2 text-left font-medium">{t.thConversation}</th>
                <th className="px-3 py-2 text-right font-medium">{t.thTurns}</th>
                <th className="px-3 py-2 text-right font-medium">{t.thSubagents}</th>
                <th className="px-3 py-2 text-right font-medium">{t.thInput}</th>
                <th className="px-3 py-2 text-right font-medium">{t.thOutput}</th>
                <th className="px-3 py-2 text-right font-medium">{t.thCached}</th>
              </tr>
            </thead>
            <tbody className="max-md:block">
              {(convs?.items ?? []).map((c) => {
                const cachedPct = formatShare(c.total_cached, c.total_in);
                return (
                  <tr
                    key={c.conv_id}
                    className="relative border-b border-border hover:bg-accent/40 focus-within:bg-accent/40 max-md:grid max-md:grid-cols-[0.8fr_1.3fr_repeat(3,1fr)] max-md:gap-x-1 max-md:pb-3"
                  >
                    <td className="col-span-full min-w-0 md:px-3">
                      <IntentPrefetchLink
                        href={`${prefix}${AGENTX_ROUTE.path}/${slug}/conversations/${encodeURIComponent(c.conv_id)}`}
                        onClick={() => track('datasets_conversation_clicked', { slug })}
                        className="inline-flex min-h-11 max-w-full items-center gap-2 py-2 font-mono text-xs text-brand hover:underline max-md:after:absolute max-md:after:inset-0"
                      >
                        <span className="wrap-anywhere">{c.conv_id}</span>
                        <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                      </IntentPrefetchLink>
                      {c.models.length > 0 && (
                        <span className="ml-2 text-xs text-muted-foreground">
                          {t.modelSuffix(c.models.length)}
                        </span>
                      )}
                    </td>
                    {[
                      [t.thTurns, c.num_turns],
                      [t.thSubagents, c.num_subagent_groups],
                      [t.thInput, compact(c.total_in)],
                      [t.thOutput, compact(c.total_out)],
                      [t.thCached, cachedPct],
                    ].map(([label, value]) => (
                      <td
                        key={label}
                        className="min-w-0 tabular-nums wrap-anywhere md:px-3 md:py-2 md:text-right"
                      >
                        <span
                          aria-hidden="true"
                          className="block text-xs text-muted-foreground md:hidden"
                        >
                          {label}
                        </span>
                        {value}
                      </td>
                    ))}
                  </tr>
                );
              })}
              {isFetching && !convs && (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-xs text-muted-foreground">
                    {t.loadingConversations}
                  </td>
                </tr>
              )}
              {conversationsError && !convs && (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-xs text-destructive">
                    {t.conversationsError}
                  </td>
                </tr>
              )}
              {!isFetching && !conversationsError && (convs?.items.length ?? 0) === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-xs text-muted-foreground">
                    {t.noMatch}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {pageCount > 1 && (
          <div className="flex items-center justify-center gap-3 text-sm">
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={paginationPending || page === 0}
              onClick={() => changePage('prev')}
            >
              <ArrowLeft aria-hidden="true" />
              {t.prev}
            </Button>
            <span aria-live="polite" className="text-center text-muted-foreground tabular-nums">
              {t.pageOf(page + 1, pageCount)}
            </span>
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={paginationPending || page >= pageCount - 1}
              onClick={() => changePage('next')}
            >
              {t.next}
              <ArrowRight aria-hidden="true" />
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
