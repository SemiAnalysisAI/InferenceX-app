'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';
import { Card } from '@/components/ui/card';
import { RetryableQueryError } from '@/components/ui/retryable-query-error';
import { Skeleton } from '@/components/ui/skeleton';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SEGMENT_RADIUS_STYLE, SEGMENTED_CONTAINER_STYLE } from '@/components/ui/control-styles';
import { cn } from '@/lib/shared/utils';
import { formatDollars, formatNumber } from '@/lib/agentic-workload-explorer/format';
import { SessionProvider, type SessionData } from '@/lib/agentic-workload-explorer/session-context';
import { useInfiniteScroll } from '@/hooks/agentic-workload-explorer/use-infinite-scroll';
import { formatSnapshotTime } from '@/lib/agentic-workload-explorer/snapshot';
import { useExplorerHref } from '@/hooks/agentic-workload-explorer/use-explorer-href';
import { explorerRelativePath } from '@/lib/agentic-workload-explorer/paths';
import {
  EXPLORER_SESSION_TAB_META,
  type ExplorerSessionTab,
} from '@/lib/agentic-workload-explorer/page-meta';
import { useLocale } from '@/lib/i18n/use-locale';
import { track } from '@/lib/analytics/analytics';

const STRINGS = {
  en: {
    sessionInfo: 'Session Info',
    client: 'Client',
    started: 'Started',
    lastActive: 'Last Active',
    cliVersion: 'CLI Version',
    platform: 'Platform',
    traceVersion: 'Trace Version',
    traceMode: 'Trace Mode',
    anonymized: 'Anonymized',
    full: 'Full',
    usage: 'Usage',
    requests: 'Requests',
    inputTokens: 'Input Tokens',
    outputTokens: 'Output Tokens',
    cacheCreated: 'Cache Created',
    cacheRead: 'Cache Read',
    estCost: 'Est. Cost',
    readWriteOut: 'Read : Write : Out',
    requestsHeading: 'Requests',
    loading: (remaining: string) => `Loading... (${remaining} remaining)`,
    sessionNotFound: 'Session not found',
    failedToLoad: 'Failed to load session',
    oldest: 'Oldest',
    newest: 'Newest',
    sessionView: 'Session view',
    sessions: 'Sessions',
  },
  zh: {
    sessionInfo: '会话信息',
    client: '客户端',
    started: '开始时间',
    lastActive: '最后活跃',
    cliVersion: 'CLI 版本',
    platform: '平台',
    traceVersion: 'Trace 版本',
    traceMode: 'Trace 模式',
    anonymized: '匿名',
    full: '完整',
    usage: '用量',
    requests: '请求数',
    inputTokens: '输入 Token',
    outputTokens: '输出 Token',
    cacheCreated: '缓存写入',
    cacheRead: '缓存读取',
    estCost: '预估成本',
    readWriteOut: '读取 : 写入 : 输出',
    requestsHeading: '请求',
    loading: (remaining: string) => `加载中…（剩余 ${remaining}）`,
    sessionNotFound: '未找到会话',
    failedToLoad: '会话加载失败',
    oldest: '最早',
    newest: '最新',
    sessionView: '会话视图',
    sessions: '会话',
  },
};

interface SessionDetail {
  session: SessionData['session'];
  requests: SessionData['requests'];
  total: number;
  limit: number;
  offset: number;
}

const PAGE_SIZE = 100;
const MIN_PAGE_SIZE = 1;

const TABS_WITHOUT_HASH_IDS = new Set(['conversation', 'flow', 'timeline']);

export default function SessionLayout({ children }: { children: React.ReactNode }) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const explorerHref = useExplorerHref();
  const params = useParams();
  const pathname = usePathname();
  const router = useRouter();
  const id = params.id as string;
  const [data, setData] = useState<SessionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failures, setFailures] = useState(0);
  const [reversed, setReversed] = useState(false);
  const [loadDir, setLoadDir] = useState<'asc' | 'desc'>('asc');
  const chunkSizeRef = useRef(PAGE_SIZE);
  const generationRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const hasMore = data ? data.requests.length < data.total : false;
  const relativePath = explorerRelativePath(pathname) ?? '';
  const tab = relativePath.slice(`/sessions/${id}/`.length).split('/')[0] ?? '';
  const [withHashIds, setWithHashIds] = useState(() => !TABS_WITHOUT_HASH_IDS.has(tab));
  useEffect(() => {
    if (!TABS_WITHOUT_HASH_IDS.has(tab)) setWithHashIds(true);
  }, [tab]);

  const fetchPage = useCallback(
    async (offset: number, limit: number): Promise<SessionDetail> => {
      const res = await fetch(
        `/api/v1/agentic-workload-explorer/sessions/${id}?limit=${limit}&offset=${offset}&sort=${loadDir}${withHashIds ? '' : '&hashes=0'}`,
      );
      if (!res.ok) {
        if (res.status !== 404 && limit > MIN_PAGE_SIZE) {
          const smaller = Math.max(MIN_PAGE_SIZE, Math.floor(limit / 2));
          chunkSizeRef.current = smaller;
          return fetchPage(offset, smaller);
        }
        throw new Error(`${res.status}`);
      }
      return res.json();
    },
    [id, loadDir, withHashIds],
  );

  async function loadNextPage(limit: number) {
    if (!data || loadingMoreRef.current) return;
    const nextOffset = data.requests.length;
    if (nextOffset >= data.total) return;
    const generation = generationRef.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const more = await fetchPage(nextOffset, limit);
      if (generation !== generationRef.current) return;
      setFailures(0);
      setData(
        (prev) =>
          prev && {
            ...prev,
            requests: [...prev.requests, ...more.requests],
            total: more.total,
            offset: more.offset,
            limit: more.limit,
          },
      );
    } catch (error) {
      if (generation === generationRef.current) {
        chunkSizeRef.current = PAGE_SIZE;
        setFailures((count) => count + 1);
      }
      throw error;
    } finally {
      if (generation === generationRef.current) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }

  const sentinelRef = useInfiniteScroll({
    hasMore,
    loading: loadingMore,
    failures,
    onLoadMore: () => void loadNextPage(chunkSizeRef.current).catch(console.error),
  });

  const loadFirstPage = useCallback(() => {
    const generation = ++generationRef.current;
    loadingMoreRef.current = false;
    setLoadingMore(false);
    setFailures(0);
    setLoading(true);
    setData(null);
    chunkSizeRef.current = PAGE_SIZE;
    fetchPage(0, PAGE_SIZE)
      .then((d) => {
        if (generation === generationRef.current) setData(d);
      })
      .catch((error: Error) => {
        if (generation === generationRef.current) setNotFound(error.message === '404');
      })
      .finally(() => {
        if (generation === generationRef.current) setLoading(false);
      });
  }, [fetchPage]);
  useEffect(loadFirstPage, [loadFirstPage]);

  async function loadUntil(requestIndex: number) {
    if (!data || data.requests.length >= requestIndex) return;
    await loadNextPage(Math.min(requestIndex - data.requests.length, chunkSizeRef.current));
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-32 w-full" />
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (!data) {
    return notFound ? (
      <div className="flex items-center justify-center h-64 text-muted-foreground">
        {t.sessionNotFound}
      </div>
    ) : (
      <RetryableQueryError
        message={t.failedToLoad}
        analyticsEvent="agentic_workload_session_retry_clicked"
        onRetry={loadFirstPage}
        testId="session-query-error"
      />
    );
  }
  const { session, requests } = data;
  const { usage } = session;
  const sessionPath = `/sessions/${id}`;

  function selectReversed(next: boolean) {
    setReversed(next);
    const nextDir = next ? 'desc' : 'asc';
    if (nextDir === loadDir || (data && data.requests.length >= data.total)) return;
    setData(null);
    setLoading(true);
    chunkSizeRef.current = PAGE_SIZE;
    setLoadDir(nextDir);
  }

  const displayReversed = reversed !== (loadDir === 'desc');

  const tabKeys: ExplorerSessionTab[] = [
    'conversation',
    'raw',
    'statistics',
    'prefill-vs-decode',
    'flamegraph',
    'tokens-over-time',
    'timeline',
    'flow',
    'radix-tree',
  ];
  const navLinks = tabKeys.map((key) => ({
    href: explorerHref(`${sessionPath}/${key}`),
    label: EXPLORER_SESSION_TAB_META[key][locale],
    active:
      relativePath === `${sessionPath}/${key}` ||
      (key === 'conversation' && relativePath === sessionPath),
  }));
  const activeKey = tabKeys.find((_, i) => navLinks[i].active) ?? 'conversation';

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <div className="flex items-center gap-1.5 text-xs">
          <IntentPrefetchLink
            href={explorerHref('/sessions')}
            className="text-muted-foreground hover:text-foreground transition-colors"
          >
            {t.sessions}
          </IntentPrefetchLink>
          <span className="text-muted-foreground">/</span>
          <span className="min-w-0 truncate font-mono font-medium">{session.id}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        <Card>
          <div className="text-xs font-medium text-muted-foreground mb-2">{t.sessionInfo}</div>
          <dl className={INFO_GRID}>
            <InfoRow label={t.client} value={session.clientApiKeyHash} mono />
            <InfoRow label={t.started} value={formatSnapshotTime(session.startedAt, locale)} />
            <InfoRow
              label={t.lastActive}
              value={formatSnapshotTime(session.lastActiveAt, locale)}
            />
            {session.metadata?.cliVersion && (
              <InfoRow label={t.cliVersion} value={`v${session.metadata.cliVersion}`} />
            )}
            {session.metadata?.os && (
              <InfoRow
                label={t.platform}
                value={`${session.metadata.os} ${session.metadata.arch || ''}`}
              />
            )}
            {session.metadata?.nodeVersion && (
              <InfoRow label="Node.js" value={session.metadata.nodeVersion.replace(/^v*/u, 'v')} />
            )}
            {session.maxTraceVersion !== null && (
              <InfoRow
                label={t.traceVersion}
                value={
                  session.minTraceVersion === session.maxTraceVersion
                    ? `v${session.maxTraceVersion}`
                    : `v${session.minTraceVersion}–v${session.maxTraceVersion}`
                }
              />
            )}
            <InfoRow
              label={t.traceMode}
              value={session.privacyMode === 'anon' ? t.anonymized : t.full}
            />
          </dl>
        </Card>

        <Card>
          <div className="text-xs font-medium text-muted-foreground mb-2">{t.usage}</div>
          <dl className={INFO_GRID}>
            <InfoRow label={t.requests} value={formatNumber(Number(usage.requestCount))} />
            <InfoRow label={t.inputTokens} value={formatNumber(Number(usage.totalInputTokens))} />
            <InfoRow label={t.outputTokens} value={formatNumber(Number(usage.totalOutputTokens))} />
            {Number(usage.totalCacheCreation) > 0 && (
              <InfoRow
                label={t.cacheCreated}
                value={formatNumber(Number(usage.totalCacheCreation))}
              />
            )}
            {Number(usage.totalCacheRead) > 0 && (
              <InfoRow label={t.cacheRead} value={formatNumber(Number(usage.totalCacheRead))} />
            )}
            {Number(usage.totalCost) > 0 && (
              <InfoRow label={t.estCost} value={formatDollars(Number(usage.totalCost))} />
            )}
            {Number(usage.totalOutputTokens) > 0 && (
              <InfoRow
                label={t.readWriteOut}
                value={`${(Number(usage.totalCacheRead) / Number(usage.totalOutputTokens)).toFixed(1)} : ${(Number(usage.totalCacheCreation) / Number(usage.totalOutputTokens)).toFixed(1)} : 1`}
              />
            )}
          </dl>
        </Card>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <span className="text-xs font-medium text-muted-foreground">{t.requestsHeading}</span>
          <span className="text-3xs tabular-nums text-muted-foreground">
            {requests.length.toLocaleString(locale)} / {data.total.toLocaleString(locale)}
          </span>
        </div>
        <div className="flex w-full min-w-0 max-w-full flex-wrap items-center gap-2 sm:w-auto">
          <SegmentedToggle
            role="group"
            ariaLabel={t.requestsHeading}
            className="shrink-0"
            value={reversed ? 'newest' : 'oldest'}
            onValueChange={(next) => {
              const nextReversed = next === 'newest';
              track('agentic_workload_session_sort_changed', { reversed: nextReversed });
              selectReversed(nextReversed);
            }}
            options={[
              { value: 'oldest', label: t.oldest },
              { value: 'newest', label: t.newest },
            ]}
          />
          <Select
            value={activeKey}
            onValueChange={(next: ExplorerSessionTab) => {
              track('agentic_workload_session_view_changed', { view: next });
              router.push(explorerHref(`${sessionPath}/${next}`));
            }}
          >
            <SelectTrigger aria-label={t.sessionView} className="min-h-11 min-w-0 flex-1 sm:hidden">
              <SelectValue>{EXPLORER_SESSION_TAB_META[activeKey][locale]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {tabKeys.map((key) => (
                <SelectItem key={key} value={key}>
                  {EXPLORER_SESSION_TAB_META[key][locale]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <nav
            aria-label={t.sessionView}
            className={cn(SEGMENTED_CONTAINER_STYLE, 'flex-nowrap overflow-x-auto max-sm:hidden')}
          >
            {navLinks.map((link) => {
              const isActive = link.active;
              return (
                <IntentPrefetchLink
                  key={link.href}
                  href={link.href}
                  className={`inline-flex min-h-11 shrink-0 items-center whitespace-nowrap ${SEGMENT_RADIUS_STYLE} px-1.5 text-sm font-medium transition-colors md:min-h-6 ${
                    isActive
                      ? 'bg-muted text-foreground dark:bg-input'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {link.label}
                </IntentPrefetchLink>
              );
            })}
          </nav>
        </div>
      </div>

      {requests.length < data.total && (
        <div ref={sentinelRef} className="flex items-center justify-center py-4 gap-2">
          <span className="h-4 w-4 border-2 border-foreground/20 border-t-foreground/60 rounded-full animate-spin" />
          <span className="text-2xs tabular-nums text-muted-foreground">
            {t.loading((data.total - requests.length).toLocaleString(locale))}
          </span>
        </div>
      )}

      <SessionProvider
        value={{
          session,
          requests,
          total: data.total,
          loadUntil,
          reversed: displayReversed,
          setReversed: selectReversed,
        }}
      >
        {children}
      </SessionProvider>
    </div>
  );
}

const INFO_GRID = 'grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-3 lg:grid-cols-4';

function InfoRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd
        className={cn('truncate text-foreground', mono ? 'font-mono' : 'tabular-nums')}
        title={value}
      >
        {value}
      </dd>
    </div>
  );
}
