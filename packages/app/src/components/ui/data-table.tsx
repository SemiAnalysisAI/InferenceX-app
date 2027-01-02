'use client';

import { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  MoveHorizontal,
} from 'lucide-react';

import { useUnofficialDomain } from '@/hooks/useUnofficialDomain';
import { track } from '@/lib/analytics/analytics';
import { useSearchTracking } from '@/lib/analytics/use-search-tracking';
import { SegmentedToggle, type SegmentedToggleOption } from '@/components/ui/segmented-toggle';
import { TABLE_HEAD_CELL_STYLE, TABLE_HEAD_ROW_STYLE } from '@/components/ui/control-styles';
import { SearchInput } from '@/components/ui/search-input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useIsMobileViewport } from '@/hooks/useMediaQuery';
import { useLocale } from '@/lib/i18n/use-locale';
import { matchesSearch } from '@/lib/shared/search-match';
import { cn } from '@/lib/shared/utils';

export interface DataTableColumn<T> {
  /** Keeps the sort on this column when others come and go. Defaults to the column's position. */
  id?: string;
  /** Plain label, also used for analytics. */
  header: string;
  /** Rendered in place of `header` when set, e.g. a label with a pill. */
  headerContent?: React.ReactNode;
  align?: 'left' | 'right' | 'center';
  cell: (row: T, index: number) => React.ReactNode;
  /** A null or empty value sorts after every other row in both directions. */
  sortValue?: (row: T) => number | string | null;
  /** Text that search finds without showing it, e.g. the vendor of a chip. */
  keywords?: (row: T) => string;
  colSpan?: (row: T) => number;
  className?: string;
  importance?: 'key' | 'secondary';
  pinned?: boolean;
  /** Follows the pinned column on phones, which fit little more than two columns. */
  phoneFirst?: boolean;
  /** With `rowGroupKey`, render once per group with a rowSpan over the group's rows. */
  spanGroup?: boolean;
}

export interface DataTableHeaderGroup {
  header: React.ReactNode;
  colSpan: number;
  className?: string;
}

type RowAttributes = Record<`data-${string}`, string | number | undefined>;

type SortDir = 'asc' | 'desc' | null;

interface SortState {
  column: string | number | null;
  dir: SortDir;
}

const isBlank = (value: number | string | null | undefined): boolean => (value ?? '') === '';

const phoneRank = <T,>({ pinned, phoneFirst }: DataTableColumn<T>) =>
  pinned ? 0 : phoneFirst ? 1 : 2;

interface DataTableProps<T> {
  data: T[];
  columns: DataTableColumn<T>[];
  testId?: string;
  analyticsPrefix?: string;
  watermark?: boolean;
  searchable?: boolean;
  /** Offers the key-metrics / all-data column toggle when columns carry an importance. */
  columnPresets?: boolean;
  /** Set false to show every row without the pager. */
  paginated?: boolean;
  /** data-* attributes per row, e.g. a row testid. */
  rowAttributes?: (row: T, index: number) => RowAttributes;
  /** A header row above the column headers; the colSpans should cover the visible columns. */
  headerGroups?: DataTableHeaderGroup[];
  /** Puts consecutive rows with the same key in one tbody, for `spanGroup` columns. */
  rowGroupKey?: (row: T) => string;
  /** data-* attributes per row group tbody, from the group's first row. */
  rowGroupAttributes?: (row: T) => RowAttributes;
  /** Extra classes for the scroll box, e.g. a max height. */
  scrollClassName?: string;
  /** Name a wide table's keyboard-scrollable region and show its column count on phones. */
  scrollLabel?: string;
  /** Extra classes for the table, e.g. a min width. */
  tableClassName?: string;
}

type TablePreset = 'key' | 'all';

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100, 250, 500] as const;

const ALIGN_CLASSES = {
  left: 'text-left',
  right: 'text-right',
  center: 'text-center',
} as const;

export function SortIndicator({ dir }: { dir: 'asc' | 'desc' | null }) {
  if (dir === 'asc') return <ArrowUp aria-hidden="true" className="inline size-3" />;
  if (dir === 'desc') return <ArrowDown aria-hidden="true" className="inline size-3" />;
  return (
    <ArrowUpDown
      aria-hidden="true"
      className="inline size-3 opacity-0 transition-opacity group-hover/sort:opacity-50 group-focus-visible/sort:opacity-50"
    />
  );
}

const STRINGS = {
  en: {
    noData: 'No data available for the current filters',
    search: 'Search...',
    searchAria: 'Search table',
    clearSearch: 'Clear search',
    noResults: 'No results match',
    of: 'of',
    filteredFrom: 'filtered from',
    rowUnit: 'rows',
    rowsPerPage: 'Rows per page',
    perPage: 'per page',
    previousPage: 'Previous page',
    nextPage: 'Next page',
    preset: 'Columns',
    keyPreset: 'Key metrics',
    allPreset: 'All data',
    columnCount: (n: number) => `${n} ${n === 1 ? 'column' : 'columns'}`,
  },
  zh: {
    noData: '当前筛选条件下没有可用数据',
    search: '搜索…',
    searchAria: '搜索表格',
    clearSearch: '清除搜索',
    noResults: '没有结果匹配',
    of: '共',
    filteredFrom: '筛选自',
    rowUnit: '行',
    rowsPerPage: '每页行数',
    perPage: '每页',
    previousPage: '上一页',
    nextPage: '下一页',
    preset: '列显示',
    keyPreset: '关键指标',
    allPreset: '全部数据',
    columnCount: (n: number) => `${n} 列`,
  },
} as const;

export function DataTable<T>({
  data,
  columns,
  testId = 'data-table',
  analyticsPrefix = 'table',
  watermark = true,
  searchable = true,
  columnPresets = true,
  paginated = true,
  rowAttributes,
  headerGroups,
  rowGroupKey,
  rowGroupAttributes,
  scrollClassName,
  scrollLabel,
  tableClassName,
}: DataTableProps<T>) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const isUnofficialDomain = useUnofficialDomain();
  const [page, setPage] = useState(0);
  const [pageSizeState, setPageSize] = useState<number>(10);
  const [sort, setSort] = useState<SortState>({ column: null, dir: null });
  const [search, setSearch] = useState('');
  const hasPresets =
    columnPresets &&
    columns.some((column) => column.importance === 'secondary') &&
    columns.some((column) => column.importance === 'key');
  const [preset, setPreset] = useState<TablePreset>('key');
  const searchRef = useRef<HTMLInputElement>(null);
  const presetColumns =
    hasPresets && preset === 'key'
      ? columns.filter((column) => column.importance === 'key')
      : columns;
  const visibleColumns = useIsMobileViewport()
    ? presetColumns.toSorted((a, b) => phoneRank(a) - phoneRank(b))
    : presetColumns;

  const clearSearch = () => {
    setSearch('');
    setPage(0);
    track(`${analyticsPrefix}_search_cleared`);
    searchRef.current?.focus();
  };

  const handleSort = (colIndex: number) => {
    const col = columns[colIndex];
    if (!col.sortValue) return;
    const column = col.id ?? colIndex;
    setSort((prev) => {
      let nextDir: SortDir;
      if (prev.column !== column) {
        nextDir = 'desc';
      } else if (prev.dir === 'desc') {
        nextDir = 'asc';
      } else if (prev.dir === 'asc') {
        nextDir = null;
      } else {
        nextDir = 'desc';
      }
      track(`${analyticsPrefix}_sort_changed`, {
        sort_key: col.header,
        sort_dir: nextDir ?? 'none',
      });
      return { column, dir: nextDir };
    });
    setPage(0);
  };

  const filtered = useMemo(() => {
    if (!searchable || !search.trim()) return data;
    return data.filter((row) =>
      matchesSearch(
        columns.flatMap((col) => [col.sortValue?.(row) ?? '', col.keywords?.(row) ?? '']),
        search,
      ),
    );
  }, [data, search, columns, searchable]);
  useSearchTracking(`${analyticsPrefix}_searched`, searchable ? search : '', {
    results: filtered.length,
  });

  const sorted = useMemo(() => {
    if (sort.dir === null) return filtered;
    const col = columns.find((column, index) => (column.id ?? index) === sort.column);
    if (!col?.sortValue) return filtered;
    const extract = col.sortValue;
    const multiplier = sort.dir === 'asc' ? 1 : -1;
    return [...filtered].toSorted((a, b) => {
      const av = extract(a);
      const bv = extract(b);
      if (isBlank(av) || isBlank(bv)) return Number(isBlank(av)) - Number(isBlank(bv));
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * multiplier;
      return String(av).localeCompare(String(bv)) * multiplier;
    });
  }, [filtered, sort, columns]);

  const pageSize = paginated ? pageSizeState : Math.max(1, sorted.length);
  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const pageData = sorted.slice(safePage * pageSize, (safePage + 1) * pageSize);

  const groups = rowGroupKey
    ? pageData.reduce<{ key: string; start: number; rows: T[] }[]>((acc, row, rowIndex) => {
        const key = rowGroupKey(row);
        const last = acc.at(-1);
        if (last && last.key === key) last.rows.push(row);
        else acc.push({ key, start: rowIndex, rows: [row] });
        return acc;
      }, [])
    : null;

  // groupOffset/groupSize place the row in its row group; spanGroup cells render on the first row.
  const renderRow = (row: T, rowIndex: number, groupOffset: number, groupSize: number) => {
    let covered = 0;
    const dataIndex = safePage * pageSize + rowIndex;
    return (
      <tr
        key={rowIndex}
        className="border-b border-border/50 hover:bg-muted/30"
        {...rowAttributes?.(row, dataIndex)}
      >
        {visibleColumns.map((col) => {
          if (covered > 0) {
            covered -= 1;
            return null;
          }
          const grouped = Boolean(groups && col.spanGroup);
          if (grouped && groupOffset > 0) return null;
          const span = col.colSpan?.(row) ?? 1;
          covered = span - 1;
          return (
            <td
              key={columns.indexOf(col)}
              data-column={col.id}
              colSpan={span > 1 ? span : undefined}
              rowSpan={grouped && groupSize > 1 ? groupSize : undefined}
              className={`px-3 py-2 ${ALIGN_CLASSES[col.align ?? 'left']} ${col.align === 'right' || col.align === 'center' ? 'tabular-nums' : ''} ${col.className ?? ''} ${col.pinned ? 'sticky left-0 z-1 border-r border-border/50 bg-card md:border-r-0' : ''}`}
            >
              {col.pinned ? (
                <div className="max-sm:w-40 max-sm:whitespace-normal max-sm:[overflow-wrap:anywhere]">
                  {col.cell(row, dataIndex)}
                </div>
              ) : (
                col.cell(row, dataIndex)
              )}
            </td>
          );
        })}
      </tr>
    );
  };

  if (data.length === 0) {
    return <p className="text-sm text-muted-foreground py-8 text-center">{t.noData}</p>;
  }

  return (
    <div
      data-testid={testId}
      className={cn('mt-3 w-full min-w-0 max-w-full', scrollLabel && '@container')}
    >
      {(searchable || hasPresets) && (
        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          {searchable && (
            <SearchInput
              ref={searchRef}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              onClear={clearSearch}
              placeholder={t.search}
              aria-label={t.searchAria}
              clearLabel={t.clearSearch}
            />
          )}
          {hasPresets && (
            <div
              className={cn(
                'flex items-center gap-2',
                scrollLabel && 'max-sm:w-full max-sm:flex-wrap',
              )}
            >
              <span
                className={cn('text-xs text-muted-foreground', scrollLabel && 'max-sm:sr-only')}
              >
                {t.preset}
              </span>
              <SegmentedToggle<TablePreset>
                value={preset}
                options={
                  [
                    { value: 'key', label: t.keyPreset, testId: 'data-table-preset-key' },
                    { value: 'all', label: t.allPreset, testId: 'data-table-preset-all' },
                  ] satisfies SegmentedToggleOption<TablePreset>[]
                }
                onValueChange={(value) => {
                  setPreset(value);
                  track(`${analyticsPrefix}_preset_changed`, { preset: value });
                }}
                ariaLabel={t.preset}
                testId="data-table-preset"
                role="group"
              />
              {scrollLabel && (
                <span className="ml-auto flex items-center gap-1 text-xs text-muted-foreground sm:hidden">
                  <MoveHorizontal aria-hidden="true" className="size-4" />
                  {t.columnCount(visibleColumns.length)}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      <div
        className={cn(
          'overflow-x-auto relative',
          scrollLabel && 'focus-visible:outline-2 focus-visible:outline-ring',
          scrollClassName,
        )}
        role={scrollLabel ? 'region' : undefined}
        aria-label={scrollLabel}
        tabIndex={scrollLabel ? 0 : undefined}
      >
        {watermark && isUnofficialDomain === false && (
          <div
            className="absolute inset-0 pointer-events-none flex items-center justify-center"
            aria-hidden="true"
          >
            <img src="/brand/logo-color.webp" alt="" className="w-48 opacity-10" />
          </div>
        )}
        <table className={cn('w-full text-sm relative', tableClassName)}>
          <thead className="sticky top-0 bg-card z-1">
            {headerGroups && (
              <tr className={TABLE_HEAD_ROW_STYLE}>
                {headerGroups.map((group, i) => (
                  <th
                    key={i}
                    colSpan={group.colSpan > 1 ? group.colSpan : undefined}
                    className={`${TABLE_HEAD_CELL_STYLE} py-2 px-3 text-center ${group.className ?? ''}`}
                  >
                    {group.header}
                  </th>
                ))}
              </tr>
            )}
            <tr className={`${TABLE_HEAD_ROW_STYLE} align-bottom`}>
              {visibleColumns.map((col) => {
                const i = columns.indexOf(col);
                const sortable = Boolean(col.sortValue);
                const activeDir = sort.column === (col.id ?? i) ? sort.dir : null;
                return (
                  <th
                    key={i}
                    data-column={col.id}
                    className={`${TABLE_HEAD_CELL_STYLE} py-2 px-3 ${ALIGN_CLASSES[col.align ?? 'left']} ${col.className ?? ''} ${col.pinned ? 'sticky left-0 z-2 border-r border-border/50 bg-card md:border-r-0' : ''} ${sortable ? 'group/sort cursor-pointer select-none hover:text-foreground transition-colors' : ''}`}
                    tabIndex={sortable ? 0 : undefined}
                    onClick={sortable ? () => handleSort(i) : undefined}
                    onKeyDown={
                      sortable
                        ? (e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleSort(i);
                            }
                          }
                        : undefined
                    }
                    aria-sort={
                      activeDir === null ? 'none' : activeDir === 'asc' ? 'ascending' : 'descending'
                    }
                  >
                    {sortable && col.align === 'right' && (
                      <span className="mr-1">
                        <SortIndicator dir={activeDir} />
                      </span>
                    )}
                    {col.headerContent ?? col.header}
                    {sortable && col.align !== 'right' && (
                      <span className="ml-1">
                        <SortIndicator dir={activeDir} />
                      </span>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          {pageData.length === 0 ? (
            <tbody>
              <tr>
                <td
                  colSpan={visibleColumns.length}
                  className="py-8 text-center text-sm text-muted-foreground"
                >
                  <div
                    className={cn(
                      'flex flex-col items-center gap-2',
                      scrollLabel && 'sticky left-0 w-[100cqi] px-3',
                    )}
                  >
                    <span role="status" className="max-w-full wrap-anywhere">
                      {t.noResults} &quot;{search}&quot;
                    </span>
                    <button
                      type="button"
                      onClick={clearSearch}
                      className="min-h-11 text-sm text-foreground underline underline-offset-4 hover:text-muted-foreground md:min-h-8"
                      aria-label={t.clearSearch}
                      data-testid="data-table-empty-clear-search"
                    >
                      {t.clearSearch}
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          ) : groups ? (
            groups.map((group) => (
              <tbody key={group.start} {...rowGroupAttributes?.(group.rows[0])}>
                {group.rows.map((row, offset) =>
                  renderRow(row, group.start + offset, offset, group.rows.length),
                )}
              </tbody>
            ))
          ) : (
            <tbody>{pageData.map((row, rowIndex) => renderRow(row, rowIndex, 0, 1))}</tbody>
          )}
        </table>
      </div>

      {paginated && data.length > PAGE_SIZE_OPTIONS[0] && (
        <div className="mt-3 flex flex-col gap-2 border-t border-border/50 pt-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <span data-testid="data-table-pagination-summary">
              {locale === 'zh' ? (
                <>
                  {sorted.length === 0
                    ? `共 0 ${t.rowUnit}`
                    : `第 ${safePage * pageSize + 1}–${Math.min((safePage + 1) * pageSize, sorted.length)} ${t.rowUnit}，共 ${sorted.length} ${t.rowUnit}`}
                  {search && `（${t.filteredFrom} ${data.length} ${t.rowUnit}）`}
                </>
              ) : (
                <>
                  {sorted.length === 0
                    ? '0'
                    : `${safePage * pageSize + 1}–${Math.min((safePage + 1) * pageSize, sorted.length)}`}{' '}
                  {t.of} {sorted.length}
                  {search && ` (${t.filteredFrom} ${data.length})`}
                </>
              )}
            </span>
            <div
              data-testid="data-table-page-size"
              className="flex shrink-0 items-center gap-1 whitespace-nowrap"
            >
              {locale === 'zh' && <span>{t.perPage}</span>}
              <Select
                value={String(pageSize)}
                onValueChange={(v) => {
                  const size = Number(v);
                  setPageSize(size);
                  setPage(0);
                  track(`${analyticsPrefix}_page_size_changed`, { size });
                }}
              >
                <SelectTrigger
                  size="sm"
                  className="min-w-14 w-auto gap-1 px-2 text-xs data-[size=sm]:h-11 md:data-[size=sm]:h-8"
                  aria-label={t.rowsPerPage}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAGE_SIZE_OPTIONS.map((size) => (
                    <SelectItem key={size} value={String(size)}>
                      {size}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <span>{locale === 'zh' ? t.rowUnit : t.perPage}</span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1 self-end sm:self-auto">
            <button
              type="button"
              onClick={() => {
                setPage(Math.max(0, safePage - 1));
                track(`${analyticsPrefix}_page_changed`, { direction: 'prev' });
              }}
              disabled={safePage === 0}
              className="inline-flex size-11 items-center justify-center rounded-md hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40 transition-colors md:size-8"
              aria-label={t.previousPage}
            >
              <ChevronLeft className="size-4" />
            </button>
            <span>
              {safePage + 1} / {totalPages}
            </span>
            <button
              type="button"
              onClick={() => {
                setPage(Math.min(totalPages - 1, safePage + 1));
                track(`${analyticsPrefix}_page_changed`, { direction: 'next' });
              }}
              disabled={safePage >= totalPages - 1}
              className="inline-flex size-11 items-center justify-center rounded-md hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40 transition-colors md:size-8"
              aria-label={t.nextPage}
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
