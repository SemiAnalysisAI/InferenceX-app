'use client';

import { ChevronDown, ChevronRight, GitCompare } from 'lucide-react';
import { hidesParallelism, hidesServingImage } from '@/lib/catalog/serving-image';
import { memo, useCallback, useMemo, useRef, useState } from 'react';

import {
  DB_MODEL_TO_DISPLAY,
  resolveFrameworkPartLabel,
} from '@semianalysisai/inferencex-constants';

import { track } from '@/lib/analytics/analytics';
import { MODEL_PREFIX_MAPPING, getModelLabel } from '@/lib/catalog/data-mappings';
import type { SubmissionSummaryRow } from '@/lib/submissions/submissions-types';
import { getFrameworkLabel } from '@/lib/shared/utils';
import { formatDisplayDate } from '@/lib/shared/display-date';
import { Button } from '@/components/ui/button';
import {
  TABLE_ACTION_STYLE,
  TABLE_HEAD_CELL_STYLE,
  TABLE_HEAD_ROW_STYLE,
} from '@/components/ui/control-styles';
import { SortIndicator } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { InfoHelp } from '@/components/ui/option-info';
import { SearchInput } from '@/components/ui/search-input';
import { VendorDot } from '@/components/ui/vendor-dot';
import {
  TooltipProvider,
  TooltipRoot,
  TooltipTrigger,
  TooltipContent,
} from '@/components/ui/tooltip';

import { useLocale } from '@/lib/i18n/use-locale';
import type { Locale } from '@/lib/i18n/i18n';

import {
  buildInferenceCompareUrl,
  computePreviousImages,
  computePreviousRuns,
  getVendor,
  submissionRowKey,
} from './submissions-utils';

const STRINGS = {
  en: {
    searchPlaceholder: 'Search configs',
    clearSearch: 'Clear search',
    colGpu: 'Chip',
    colModel: 'Model',
    colPrecision: 'Precision',
    colSpecMethod: 'Spec Method',
    colFramework: 'Framework',
    colDate: 'Date',
    colDatapoints: 'Datapoints',
    colCompare: 'Compare',
    noMatch: 'No matching submissions found',
    noData: 'No submission data available',
    vsPrev: 'vs prev',
    vendorLabel: 'Vendor:',
    vendorTip: 'Chip manufacturer',
    specMethodLabel: 'Spec Method:',
    specMethodTip: 'Speculative decoding method (e.g. MTP, Eagle)',
    disaggLabel: 'Disaggregated:',
    disaggTip: 'Prefill and decode run on separate chip pools',
    multinodeLabel: 'Multinode:',
    multinodeTip: 'Config spans multiple physical nodes',
    totalGpusLabel: 'Total Chips:',
    totalGpusTip: 'Total physical Chips. When disaggregated, prefill and decode are separate pools',
    prefillGpusLabel: 'Prefill Chips:',
    prefillGpusTip: 'Chips for the prefill (prompt processing) phase',
    decodeGpusLabel: 'Decode Chips:',
    decodeGpusTip: 'Chips for the decode (token generation) phase',
    prefillTpEpLabel: 'Prefill TP/EP:',
    prefillTpEpTip: 'Tensor parallelism / Expert parallelism for prefill',
    decodeTpEpLabel: 'Decode TP/EP:',
    decodeTpEpTip: 'Tensor parallelism / Expert parallelism for decode',
    aggregateGpusLabel: 'Aggregate Chips:',
    aggregateGpusTip: 'Chips in the single aggregate inference engine',
    aggregateTpEpLabel: 'Aggregate TP/EP:',
    aggregateTpEpTip: 'Tensor parallelism / Expert parallelism for the aggregate inference engine',
    sequencesLabel: 'Sequences:',
    sequencesTip: 'Distinct ISL/OSL sequence length combinations tested',
    concurrenciesLabel: 'Concurrencies:',
    concurrenciesTip: 'Distinct concurrency levels tested',
    imageLabel: 'Image:',
    imageTipChanged:
      'Container image used for this benchmark configuration. The previous run of this config used a different image, shown on the left.',
    imageTipDefault: 'Container image used for this benchmark configuration',
    showMorePre: 'Show ',
    showMorePost: ' more',
    hiddenPre: '(',
    hiddenPost: ' hidden)',
    showingPrefix: 'Showing ',
    showingOf: ' of ',
    configSingular: ' config',
    configPlural: ' configs',
    totalDatapointsSuffix: ' total datapoints',
    compareTipPre: 'Compare ',
    compareTipPost: ' on chart',
    maxPrefix: 'max ',
    yes: 'Yes',
    no: 'No',
    expandRow: 'Expand configuration details',
    collapseRow: 'Collapse configuration details',
    changedTo: 'changed to',
    scrollHint: 'On smaller screens, swipe horizontally to see all columns',
  },
  zh: {
    searchPlaceholder: '搜索配置',
    clearSearch: '清除搜索',
    colGpu: '芯片',
    colModel: '模型',
    colPrecision: '精度',
    colSpecMethod: '投机解码',
    colFramework: '框架',
    colDate: '日期',
    colDatapoints: '数据点',
    colCompare: '对比',
    noMatch: '未找到匹配的提交记录',
    noData: '暂无提交数据',
    vsPrev: '与上次对比',
    vendorLabel: '厂商：',
    vendorTip: '芯片制造商',
    specMethodLabel: '投机解码方法：',
    specMethodTip: '投机解码方法（如 MTP、EAGLE）',
    disaggLabel: '分离式部署：',
    disaggTip: '预填充和解码在不同芯片池上运行',
    multinodeLabel: '多节点：',
    multinodeTip: '配置跨多个物理节点',
    totalGpusLabel: '总芯片数：',
    totalGpusTip: '物理芯片总数。分离式部署时，预填充和解码使用不同的芯片池',
    prefillGpusLabel: '预填充芯片数：',
    prefillGpusTip: '用于预填充（提示处理）阶段的芯片',
    decodeGpusLabel: '解码芯片数：',
    decodeGpusTip: '用于解码（token 生成）阶段的芯片',
    prefillTpEpLabel: '预填充 TP/EP：',
    prefillTpEpTip: '预填充阶段的张量并行 / 专家并行',
    decodeTpEpLabel: '解码 TP/EP：',
    decodeTpEpTip: '解码阶段的张量并行 / 专家并行',
    aggregateGpusLabel: '聚合推理芯片数：',
    aggregateGpusTip: '单个聚合推理引擎使用的芯片数',
    aggregateTpEpLabel: '聚合推理 TP/EP：',
    aggregateTpEpTip: '聚合推理引擎的张量并行 / 专家并行',
    sequencesLabel: '序列组合：',
    sequencesTip: '测试的不同 ISL/OSL 序列长度组合数',
    concurrenciesLabel: '并发数：',
    concurrenciesTip: '测试的不同并发级别数',
    imageLabel: '镜像：',
    imageTipChanged: '此基准测试配置使用的容器镜像。上一次运行使用了不同的镜像，显示在左侧。',
    imageTipDefault: '此基准测试配置使用的容器镜像',
    showMorePre: '再显示 ',
    showMorePost: ' 条',
    hiddenPre: '（还有 ',
    hiddenPost: ' 条隐藏）',
    showingPrefix: '显示 ',
    showingOf: ' / ',
    configSingular: ' 条配置',
    configPlural: ' 条配置',
    totalDatapointsSuffix: ' 个数据点',
    compareTipPre: '对比 ',
    compareTipPost: '（在图表中查看）',
    maxPrefix: '最大 ',
    yes: '是',
    no: '否',
    expandRow: '展开配置详情',
    collapseRow: '收起配置详情',
    changedTo: '更新为',
    scrollHint: '在较小屏幕上可横向滑动查看全部列',
  },
} as const;

const ROW_PAGE_SIZE = 100;

function DetailItem({
  label,
  tip,
  children,
}: {
  label: string;
  tip: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-1">
      <span className="text-muted-foreground">{label}</span>
      <InfoHelp label={label} value={`submission-${label}`} triggerClassName="-my-1">
        {tip}
      </InfoHelp>
      <span className="font-medium">{children}</span>
    </div>
  );
}

type SortKey =
  | 'hardware'
  | 'model'
  | 'precision'
  | 'spec_method'
  | 'framework'
  | 'date'
  | 'total_datapoints';
type SortDir = 'asc' | 'desc';

interface SubmissionsTableProps {
  data: SubmissionSummaryRow[];
}

/**
 * Submission rows carry no worker counts, so each pool is taken to hold as many whole engines of
 * its TP width as fit; a pool whose chips are not a multiple of that width hides its layout.
 */
const wholeEngines = (chips: number, tp: number) => (tp > 0 ? Math.floor(chips / tp) : 0);

function hidesSubmissionParallelism(row: SubmissionSummaryRow): boolean {
  return hidesParallelism(
    {
      ...row,
      prefill_num_workers: wholeEngines(row.num_prefill_gpu, row.prefill_tp),
      decode_num_workers: wholeEngines(row.num_decode_gpu, row.decode_tp),
    },
    row.disagg ? row.num_prefill_gpu + row.num_decode_gpu : row.num_prefill_gpu,
  );
}

function getModelDisplayName(dbModel: string): string {
  const displayModel = MODEL_PREFIX_MAPPING[dbModel];
  if (displayModel) return getModelLabel(displayModel);
  return dbModel;
}

function SortHeader({
  label,
  field,
  sortKey,
  sortDir,
  onSort,
  align = 'left',
}: {
  label: string;
  field: SortKey;
  sortKey: SortKey;
  sortDir: SortDir;
  onSort: (field: SortKey) => void;
  align?: 'left' | 'right';
}) {
  return (
    <th
      className={`${TABLE_HEAD_CELL_STYLE} px-3 py-2 select-none ${align === 'right' ? 'text-right' : 'text-left'}`}
      aria-sort={sortKey === field ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      <button
        type="button"
        className={`group/sort inline-flex items-center gap-1 hover:text-foreground ${align === 'right' ? 'flex-row-reverse' : ''}`}
        onClick={() => onSort(field)}
      >
        {label}
        <span className={sortKey === field ? 'text-foreground' : undefined}>
          <SortIndicator dir={sortKey === field ? sortDir : null} />
        </span>
      </button>
    </th>
  );
}

export default function SubmissionsTable({ data }: SubmissionsTableProps) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const numberLocale = locale === 'zh' ? 'zh-CN' : undefined;
  const [sortKey, setSortKey] = useState<SortKey>('date');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [search, setSearch] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());
  const [visibleCount, setVisibleCount] = useState(ROW_PAGE_SIZE);

  const previousImages = useMemo(() => computePreviousImages(data), [data]);
  const previousRuns = useMemo(() => computePreviousRuns(data), [data]);

  const handleSort = useCallback(
    (key: SortKey) => {
      setVisibleCount(ROW_PAGE_SIZE);
      if (sortKey === key) {
        setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
      } else {
        setSortKey(key);
        setSortDir('desc');
      }
      track('submissions_table_sorted', { sort_key: key });
    },
    [sortKey],
  );

  const filtered = useMemo(() => {
    if (!search.trim()) return data;
    const q = search.toLowerCase();
    return data.filter(
      (row) =>
        row.hardware.includes(q) ||
        row.model.includes(q) ||
        row.framework.includes(q) ||
        row.precision.includes(q) ||
        row.spec_method.includes(q) ||
        getVendor(row.hardware).toLowerCase().includes(q) ||
        getModelDisplayName(row.model).toLowerCase().includes(q),
    );
  }, [data, search]);

  const sorted = useMemo(() => {
    const mult = sortDir === 'asc' ? 1 : -1;
    return [...filtered].toSorted((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * mult;
      return String(av).localeCompare(String(bv)) * mult;
    });
  }, [filtered, sortKey, sortDir]);

  const handleSearchChange = (nextSearch: string) => {
    setSearch(nextSearch);
    setVisibleCount(ROW_PAGE_SIZE);
  };

  const clearSearch = () => {
    handleSearchChange('');
    track('submissions_table_search_cleared');
    searchRef.current?.focus();
  };

  const visibleRows = useMemo(() => sorted.slice(0, visibleCount), [sorted, visibleCount]);
  const hiddenCount = Math.max(0, sorted.length - visibleRows.length);

  const loadMore = useCallback(() => {
    setVisibleCount((c) => c + ROW_PAGE_SIZE);
    track('submissions_table_load_more', { previous_count: visibleCount });
  }, [visibleCount]);

  const toggleRow = useCallback((key: string) => {
    setExpandedRows((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
        track('submissions_row_collapsed', { config: key });
      } else {
        next.add(key);
        track('submissions_row_expanded', { config: key });
      }
      return next;
    });
  }, []);

  return (
    <div className="flex flex-col gap-3">
      <SearchInput
        ref={searchRef}
        value={search}
        onChange={(e) => handleSearchChange(e.target.value)}
        onBlur={() => {
          if (search.trim()) {
            track('submissions_table_searched', {
              query_length: search.trim().length,
              results: filtered.length,
            });
          }
        }}
        placeholder={t.searchPlaceholder}
        aria-label={t.searchPlaceholder}
        onClear={clearSearch}
        clearLabel={t.clearSearch}
      />
      <p className="text-xs text-muted-foreground md:hidden">{t.scrollHint}</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[980px] text-sm">
          <thead>
            <tr className={TABLE_HEAD_ROW_STYLE}>
              <th className="w-8 px-2" />
              {(
                [
                  [t.colGpu, 'hardware'],
                  [t.colModel, 'model'],
                  [t.colPrecision, 'precision'],
                  [t.colSpecMethod, 'spec_method'],
                  [t.colFramework, 'framework'],
                  [t.colDate, 'date'],
                  [t.colDatapoints, 'total_datapoints'],
                ] as [string, SortKey][]
              ).map(([label, field]) => (
                <SortHeader
                  key={field}
                  label={label}
                  field={field}
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={handleSort}
                  align={field === 'total_datapoints' ? 'right' : 'left'}
                />
              ))}
              <th
                className={`${TABLE_HEAD_CELL_STYLE} px-3 py-2 text-left select-none`}
                scope="col"
              >
                {t.colCompare}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50">
            {visibleRows.map((row) => {
              const key = submissionRowKey(row);
              const isExpanded = expandedRows.has(key);
              return (
                <SubmissionRow
                  key={key}
                  rowKey={key}
                  row={row}
                  isExpanded={isExpanded}
                  previousImage={previousImages.get(key) ?? null}
                  previousRun={previousRuns.get(key) ?? null}
                  onToggle={toggleRow}
                  locale={locale}
                />
              );
            })}
          </tbody>
        </table>
      </div>
      {sorted.length === 0 && (
        <EmptyState
          bare
          className="py-5"
          action={
            search.trim() ? (
              <Button type="button" variant="outline" size="sm" onClick={clearSearch}>
                {t.clearSearch}
              </Button>
            ) : undefined
          }
        >
          <span role="status">{search.trim() ? t.noMatch : t.noData}</span>
        </EmptyState>
      )}
      {hiddenCount > 0 && (
        <div className="flex justify-center">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={loadMore}
            data-testid="submissions-load-more"
          >
            {t.showMorePre}
            {Math.min(ROW_PAGE_SIZE, hiddenCount)}
            {t.showMorePost}
            <span className="text-muted-foreground">
              {t.hiddenPre}
              {hiddenCount}
              {t.hiddenPost}
            </span>
          </Button>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        {t.showingPrefix}
        {visibleRows.length}
        {t.showingOf}
        {filtered.length}
        {filtered.length === 1 ? t.configSingular : t.configPlural} ·{' '}
        {filtered.reduce((sum, r) => sum + r.total_datapoints, 0).toLocaleString(numberLocale)}
        {t.totalDatapointsSuffix}
      </p>
    </div>
  );
}

function SubmissionRowContent({
  rowKey,
  row,
  isExpanded,
  previousImage,
  previousRun,
  onToggle,
  locale,
}: {
  rowKey: string;
  row: SubmissionSummaryRow;
  isExpanded: boolean;
  previousImage: string | null;
  previousRun: SubmissionSummaryRow | null;
  onToggle: (key: string) => void;
  locale: Locale;
}) {
  const t = STRINGS[locale];
  const numberLocale = locale === 'zh' ? 'zh-CN' : undefined;
  const vendor = getVendor(row.hardware);
  const hideParallelism = hidesSubmissionParallelism(row);
  const compareUrl = previousRun ? buildInferenceCompareUrl(row, previousRun) : null;

  return (
    <>
      <tr
        className="h-11 hover:bg-muted/30 cursor-pointer transition-colors"
        onClick={() => onToggle(rowKey)}
      >
        <td className="px-2 py-1 text-muted-foreground">
          <button
            type="button"
            className="flex size-7 items-center justify-center rounded-md hover:bg-muted hover:text-foreground"
            aria-expanded={isExpanded}
            aria-label={isExpanded ? t.collapseRow : t.expandRow}
            onClick={(event) => {
              event.stopPropagation();
              onToggle(rowKey);
            }}
          >
            {isExpanded ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
          </button>
        </td>
        <td className="px-3 py-2 font-medium">
          <span className="flex items-center gap-1.5">
            <VendorDot vendor={vendor} />
            {row.hardware.toUpperCase()}
          </span>
        </td>
        <td className="px-3 py-2">{getModelDisplayName(row.model)}</td>
        <td className="px-3 py-2 uppercase">{row.precision}</td>
        <td className="min-w-32 px-3 py-2">
          {row.spec_method && row.spec_method !== 'none' ? (
            resolveFrameworkPartLabel(DB_MODEL_TO_DISPLAY[row.model], row.spec_method)
          ) : (
            <span className="text-muted-foreground">—</span>
          )}
        </td>
        <td className="px-3 py-2">{getFrameworkLabel(row.framework)}</td>
        <td className="px-3 py-2 tabular-nums">{formatDisplayDate(row.date, locale)}</td>
        <td className="px-3 py-2 text-right tabular-nums">
          {row.total_datapoints.toLocaleString(numberLocale)}
        </td>
        <td className="px-3 py-1">
          {compareUrl && previousRun ? (
            <TooltipProvider>
              <TooltipRoot>
                <TooltipTrigger asChild>
                  <Button
                    asChild
                    variant="ghost"
                    size="2xs"
                    className={`-ml-2.5 ${TABLE_ACTION_STYLE}`}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <a
                      href={compareUrl}
                      data-testid="submissions-compare-runs-link-inline"
                      onClick={() => {
                        track('submissions_compare_runs_clicked', {
                          source: 'inline',
                          config: rowKey,
                          model: row.model,
                          gpu: row.hardware,
                          framework: row.framework,
                          previous_date: previousRun.date,
                          new_date: row.date,
                          image_changed: previousImage !== null,
                        });
                      }}
                    >
                      <GitCompare className="size-3.5" />
                      <span className="hidden lg:inline">{t.vsPrev}</span>
                    </a>
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="left" collisionPadding={10}>
                  <span>
                    {t.compareTipPre}
                    {formatDisplayDate(previousRun.date, locale)} →{' '}
                    {formatDisplayDate(row.date, locale)}
                    {t.compareTipPost}
                  </span>
                </TooltipContent>
              </TooltipRoot>
            </TooltipProvider>
          ) : (
            <span className="text-muted-foreground text-xs">—</span>
          )}
        </td>
      </tr>
      {isExpanded && (
        <tr className="bg-muted/20">
          <td />
          <td colSpan={8} className="px-3 py-3">
            <TooltipProvider>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-x-8 gap-y-2 text-sm">
                <DetailItem label={t.vendorLabel} tip={t.vendorTip}>
                  {vendor}
                </DetailItem>
                <DetailItem label={t.specMethodLabel} tip={t.specMethodTip}>
                  {row.spec_method && row.spec_method !== 'none'
                    ? resolveFrameworkPartLabel(DB_MODEL_TO_DISPLAY[row.model], row.spec_method)
                    : '—'}
                </DetailItem>
                {!hideParallelism && (
                  <DetailItem label={t.disaggLabel} tip={t.disaggTip}>
                    {row.disagg ? t.yes : t.no}
                  </DetailItem>
                )}
                <DetailItem label={t.multinodeLabel} tip={t.multinodeTip}>
                  {row.is_multinode ? t.yes : t.no}
                </DetailItem>
                <DetailItem label={t.totalGpusLabel} tip={t.totalGpusTip}>
                  <span className="tabular-nums">
                    {row.disagg ? row.num_prefill_gpu + row.num_decode_gpu : row.num_prefill_gpu}
                  </span>
                </DetailItem>
                {hideParallelism ? null : row.disagg ? (
                  <>
                    <DetailItem label={t.prefillGpusLabel} tip={t.prefillGpusTip}>
                      <span className="tabular-nums">{row.num_prefill_gpu}</span>
                    </DetailItem>
                    <DetailItem label={t.decodeGpusLabel} tip={t.decodeGpusTip}>
                      <span className="tabular-nums">{row.num_decode_gpu}</span>
                    </DetailItem>
                    <DetailItem label={t.prefillTpEpLabel} tip={t.prefillTpEpTip}>
                      <span className="tabular-nums">
                        {row.prefill_tp ?? '—'}/{row.prefill_ep ?? '—'}
                      </span>
                    </DetailItem>
                    <DetailItem label={t.decodeTpEpLabel} tip={t.decodeTpEpTip}>
                      <span className="tabular-nums">
                        {row.decode_tp ?? '—'}/{row.decode_ep ?? '—'}
                      </span>
                    </DetailItem>
                  </>
                ) : (
                  <>
                    <DetailItem label={t.aggregateGpusLabel} tip={t.aggregateGpusTip}>
                      <span className="tabular-nums">{row.num_prefill_gpu}</span>
                    </DetailItem>
                    <DetailItem label={t.aggregateTpEpLabel} tip={t.aggregateTpEpTip}>
                      <span className="tabular-nums">
                        {row.decode_tp > 0 ? row.decode_tp : (row.prefill_tp ?? '—')}/
                        {row.decode_ep > 0 ? row.decode_ep : (row.prefill_ep ?? '—')}
                      </span>
                    </DetailItem>
                  </>
                )}
                <DetailItem label={t.sequencesLabel} tip={t.sequencesTip}>
                  <span className="tabular-nums">{row.distinct_sequences ?? '—'}</span>
                </DetailItem>
                <DetailItem label={t.concurrenciesLabel} tip={t.concurrenciesTip}>
                  <span className="tabular-nums">
                    {row.distinct_concurrencies ?? '—'}
                    {row.max_concurrency ? ` (${t.maxPrefix}${row.max_concurrency})` : ''}
                  </span>
                </DetailItem>
                {!hidesServingImage(row.framework) && (
                  <div className="col-span-2 md:col-span-4">
                    <DetailItem
                      label={t.imageLabel}
                      tip={previousImage ? t.imageTipChanged : t.imageTipDefault}
                    >
                      {previousImage ? (
                        <span
                          data-testid="submissions-image-diff"
                          className="font-mono text-xs break-all"
                        >
                          <span className="text-muted-foreground">{previousImage}</span>
                          <span className="mx-2 text-muted-foreground" aria-label={t.changedTo}>
                            →
                          </span>
                          <span>{row.image}</span>
                        </span>
                      ) : (
                        <span className="font-mono text-xs break-all">{row.image ?? '—'}</span>
                      )}
                    </DetailItem>
                  </div>
                )}
                {compareUrl && previousRun && (
                  <div className="col-span-2 md:col-span-4 flex justify-end">
                    <Button asChild variant="outline" size="sm">
                      <a
                        href={compareUrl}
                        data-testid="submissions-compare-runs-link"
                        onClick={() => {
                          track('submissions_compare_runs_clicked', {
                            source: 'expanded',
                            config: rowKey,
                            model: row.model,
                            gpu: row.hardware,
                            framework: row.framework,
                            previous_date: previousRun.date,
                            new_date: row.date,
                            image_changed: previousImage !== null,
                          });
                        }}
                      >
                        <GitCompare className="size-3.5" />
                        {t.compareTipPre}
                        {formatDisplayDate(previousRun.date, locale)} →{' '}
                        {formatDisplayDate(row.date, locale)}
                        {t.compareTipPost}
                      </a>
                    </Button>
                  </div>
                )}
              </div>
            </TooltipProvider>
          </td>
        </tr>
      )}
    </>
  );
}

const SubmissionRow = memo(SubmissionRowContent);
