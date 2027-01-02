'use client';

import { ChevronDown, ChevronRight } from 'lucide-react';
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import type { ConversationStructure } from '@/hooks/api/use-datasets';
import { track } from '@/lib/analytics/analytics';
import { FloatingTooltip } from '@/lib/d3-chart/floating-tooltip';
import { localeTag } from '@/lib/i18n/i18n';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/shared/utils';
import { compact, formatShare } from './format';
import { SEG } from './trace-palette';
import styles from './trace.module.css';
import {
  buildRowOverlaps,
  buildVisibleRows,
  computeBraceLayout,
  formatElapsedTime,
  MAX_LANES,
  OVERLAP_COLORS,
  resolveDeepLinkTarget,
  type VisibleRow,
} from './trace-flamegraph-model';

export {
  findRequestOverlapGroups,
  formatElapsedTime,
  resolveDeepLinkTarget,
} from './trace-flamegraph-model';
export type {
  DeepLinkHighlight,
  DeepLinkTarget,
  RequestOverlapGroup,
  TimedRequest,
} from './trace-flamegraph-model';

const STRINGS = {
  en: {
    cachedPrefix: 'Cached prefix',
    uncachedInput: 'Uncached input',
    output: 'Output',
    parallelBracket: 'Bracketed rows ran in parallel',
    expandAll: 'Expand all',
    collapseAll: 'Collapse all',
    denseParallel: (max: number, overflow: number) =>
      `Dense parallel region — bracket lanes capped at ${max}; ${overflow} further overlapping ${overflow === 1 ? 'group is' : 'groups are'} folded into the last lane.`,
    cachedPct: 'Cached %',
    fromStart: 'From start',
    parallelWith: (n: number) => `Ran in parallel with ${n} other request${n === 1 ? '' : 's'}`,
  },
  zh: {
    cachedPrefix: '缓存前缀',
    uncachedInput: '未缓存输入',
    output: '输出',
    parallelBracket: '括号内行并行运行',
    expandAll: '全部展开',
    collapseAll: '全部折叠',
    denseParallel: (max: number, overflow: number) =>
      `密集并行区域——括号通道上限 ${max}；另有 ${overflow} 个重叠组折叠到最后通道。`,
    cachedPct: '缓存 %',
    fromStart: '距开始',
    parallelWith: (n: number) => `与另外 ${n} 个请求并行运行`,
  },
} as const;

const LANE_W = 10;

interface TooltipState {
  x: number;
  y: number;
  row: VisibleRow;
}

export function TraceFlamegraph({
  structure,
  highlightTurn,
  highlightRawIndex,
  highlightInnerIndex,
  highlightAgentId,
}: {
  structure: ConversationStructure;
  highlightTurn?: number | null;
  highlightRawIndex?: number | null;
  highlightInnerIndex?: number | null;
  highlightAgentId?: string | null;
}) {
  const nodes = structure.nodes;
  const locale = useLocale();
  const t = STRINGS[locale];

  const LEGEND = [
    { key: 'cached', label: t.cachedPrefix, color: SEG.cached },
    { key: 'uncached', label: t.uncachedInput, color: SEG.uncached },
    { key: 'output', label: t.output, color: SEG.output },
  ] as const;

  const target = useMemo(
    () =>
      resolveDeepLinkTarget(nodes, {
        turn: highlightTurn,
        raw: highlightRawIndex,
        inner: highlightInnerIndex,
        agent: highlightAgentId,
      }),
    [nodes, highlightTurn, highlightRawIndex, highlightInnerIndex, highlightAgentId],
  );

  const [expanded, setExpanded] = useState<Set<number>>(() =>
    typeof target?.expandGroup === 'number' ? new Set([target.expandGroup]) : new Set(),
  );
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const [highlightKey, setHighlightKey] = useState<string | null>(target?.rowKey ?? null);

  useEffect(() => {
    if (!target) return;
    if (typeof target.expandGroup === 'number') {
      const gi = target.expandGroup;
      setExpanded((prev) => (prev.has(gi) ? prev : new Set(prev).add(gi)));
    }
    setHighlightKey(target.rowKey);
    const raf = requestAnimationFrame(() => {
      scrollRef.current
        ?.querySelector<HTMLElement>(`[data-rowkey="${target.rowKey}"]`)
        ?.scrollIntoView({
          block: 'center',
          behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
            ? 'instant'
            : 'smooth',
        });
    });
    const tm = setTimeout(() => setHighlightKey(null), 2200);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(tm);
    };
  }, [target]);

  const groupIndexes = useMemo(() => {
    const out: number[] = [];
    nodes.forEach((node, i) => {
      if (node.kind === 'subagent') out.push(i);
    });
    return out;
  }, [nodes]);

  const toggle = useCallback((i: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  }, []);

  const expandAll = useCallback(() => setExpanded(new Set(groupIndexes)), [groupIndexes]);
  const collapseAll = useCallback(() => setExpanded(new Set()), []);

  const overlapsByRow = useMemo(() => buildRowOverlaps(nodes), [nodes]);

  const rows = useMemo(
    () => buildVisibleRows(nodes, expanded, overlapsByRow, locale),
    [nodes, expanded, overlapsByRow, locale],
  );

  const maxTotal = useMemo(
    () => Math.max(1, ...rows.filter((r) => !r.isGroup).map((r) => r.total)),
    [rows],
  );
  const maxGroupTotal = useMemo(
    () => Math.max(1, ...rows.filter((r) => r.isGroup).map((r) => r.total)),
    [rows],
  );

  const braces = useMemo(() => computeBraceLayout(rows), [rows]);
  // A single trace can have thousands of turns. Keep locale formatting off the pointer path.
  const exact = useMemo(() => new Intl.NumberFormat(localeTag(locale)).format, [locale]);
  const meterValues = useMemo(
    () =>
      rows.map((row) =>
        locale === 'zh'
          ? `${t.cachedPrefix}：${exact(row.cached)}；${t.uncachedInput}：${exact(row.uncached)}；${t.output}：${exact(row.output)}`
          : `${t.cachedPrefix}: ${exact(row.cached)}; ${t.uncachedInput}: ${exact(row.uncached)}; ${t.output}: ${exact(row.output)}`,
      ),
    [rows, t, locale, exact],
  );

  const onMove = (e: React.MouseEvent, row: VisibleRow) => {
    // The values describe the whole request. Keep the readout fixed while crossing its segments.
    if (tooltip?.row === row) return;
    setTooltip({ x: e.clientX, y: e.clientY, row });
  };

  const inspect = (meter: HTMLDivElement, row: VisibleRow) => {
    const rect = meter.getBoundingClientRect();
    setTooltip({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, row });
  };

  const onMeterKeyDown = (
    event: React.KeyboardEvent<HTMLDivElement>,
    index: number,
    row: VisibleRow,
  ) => {
    if (event.key === 'Escape') {
      setTooltip(null);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      inspect(event.currentTarget, row);
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const next = rows[index + (event.key === 'ArrowDown' ? 1 : -1)];
    if (!next) return;
    event.preventDefault();
    const meter = scrollRef.current?.querySelector<HTMLElement>(
      `[data-rowkey="${next.key}"] [role="meter"]`,
    );
    meter?.scrollIntoView({ block: 'nearest' });
    meter?.focus({ preventScroll: true });
  };

  useEffect(() => {
    // Keep a keyboard readout with its focused row. Dismiss pointer readouts on scroll.
    const onScroll = () => {
      const focused = document.activeElement;
      const rect =
        focused?.matches('[role="meter"][aria-describedby]:focus-visible') &&
        scrollRef.current?.contains(focused)
          ? focused.getBoundingClientRect()
          : null;
      if (!rect || rect.bottom <= 0 || rect.top >= window.innerHeight) {
        setTooltip(null);
        return;
      }
      setTooltip(
        (current) =>
          current && {
            ...current,
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2,
          },
      );
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div className="relative">
      <div className="sticky top-14 z-10 flex flex-wrap items-center justify-between gap-3 bg-background py-2 short:static md:top-16">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          {LEGEND.map((l) => (
            <span key={l.key} className="inline-flex items-center gap-1.5">
              <span
                className={cn(
                  'inline-block size-2.5',
                  l.key === 'cached' && styles.cache,
                  l.key === 'uncached' && styles.prefill,
                  l.key === 'output' && [styles.output, 'rounded-full'],
                )}
                style={{ backgroundColor: l.color }}
              />
              <span className="text-muted-foreground">{l.label}</span>
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-4 w-2 rounded-l-sm border-y-2 border-l-2"
              style={{ borderColor: OVERLAP_COLORS[0] }}
            />
            <span className="text-muted-foreground">{t.parallelBracket}</span>
          </span>
        </div>
        {groupIndexes.length > 0 && (
          <div className="flex items-center gap-2 md:ml-auto">
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={expanded.size === groupIndexes.length}
              onClick={() => {
                track('datasets_flamegraph_expand_all');
                expandAll();
              }}
            >
              {t.expandAll}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={expanded.size === 0}
              onClick={() => {
                track('datasets_flamegraph_collapse_all');
                collapseAll();
              }}
            >
              {t.collapseAll}
            </Button>
          </div>
        )}
      </div>

      {braces.overflowLanes > 0 && (
        <p className="mb-2 text-2xs text-muted-foreground">
          {t.denseParallel(MAX_LANES, braces.overflowLanes)}
        </p>
      )}

      <div ref={scrollRef} className="border-y border-border py-1" data-testid="flamegraph-scroll">
        <div className="flex flex-col">
          {rows.map((row, idx) => {
            const denom = row.isGroup ? maxGroupTotal : maxTotal;
            const widthPct = Math.min(100, Math.max(0.5, (row.total / denom) * 100));
            const cw = row.total > 0 ? (row.cached / row.total) * 100 : 0;
            const uw = row.total > 0 ? (row.uncached / row.total) * 100 : 0;
            const ow = row.total > 0 ? (row.output / row.total) * 100 : 0;
            const isHighlighted = row.key === highlightKey;
            const segs = braces.rowSegs[idx]!;
            return (
              <div
                key={row.key}
                data-rowkey={row.key}
                className={`flex scroll-mt-24 items-stretch rounded-sm focus-within:bg-accent hover:bg-muted motion-safe:transition-colors ${
                  isHighlighted ? 'bg-accent ring-2 ring-primary' : 'ring-0'
                }`}
              >
                {braces.laneCount > 0 && (
                  <div
                    className="relative shrink-0 self-stretch"
                    style={{ width: braces.laneCount * LANE_W }}
                  >
                    {segs.map(({ lane, seg }) => {
                      const top = seg.role === 'first' ? '50%' : '0';
                      const bottom = seg.role === 'last' ? '50%' : '0';
                      return (
                        <div
                          key={`${lane}-${seg.groupId}`}
                          className="absolute top-0 bottom-0"
                          style={{ left: lane * LANE_W, width: LANE_W }}
                          {...(seg.isMember
                            ? {
                                'data-testid': `flamegraph-overlap-${row.key}`,
                                'data-overlap-group': seg.groupId,
                              }
                            : {})}
                          title={
                            seg.isMember
                              ? `${t.parallelWith(seg.peerCount)} (+${formatElapsedTime(seg.startS)}–${formatElapsedTime(seg.endS)})`
                              : undefined
                          }
                        >
                          <div
                            className="absolute"
                            style={{
                              left: 2,
                              width: 2,
                              top,
                              bottom,
                              backgroundColor: seg.color,
                              opacity: seg.isMember ? 0.95 : 0.3,
                              borderTopLeftRadius: seg.role === 'first' ? 3 : 0,
                              borderBottomLeftRadius: seg.role === 'last' ? 3 : 0,
                            }}
                          />
                          {seg.isMember && (
                            <div
                              className="absolute"
                              style={{
                                left: 2,
                                top: '50%',
                                height: 2,
                                width: LANE_W - 4,
                                transform: 'translateY(-1px)',
                                backgroundColor: seg.color,
                              }}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div
                  className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 pt-1 md:flex-nowrap md:pt-0 md:pl-(--row-indent)"
                  style={{ '--row-indent': `${row.indent * 20}px` } as CSSProperties}
                >
                  {/* Indent just the label on phones so every meter uses the same width. */}
                  <div className="flex min-w-0 items-center wrap-anywhere max-md:flex-[1_1_5rem] max-md:pl-(--row-indent) md:w-44 md:shrink-0">
                    {row.isGroup ? (
                      <button
                        type="button"
                        aria-expanded={row.isExpanded}
                        onClick={() => {
                          track('datasets_flamegraph_group_toggled', {
                            enabled: !row.isExpanded,
                          });
                          if (row.groupIndex !== undefined) toggle(row.groupIndex);
                        }}
                        className="flex min-h-11 items-center gap-1 text-left text-xs font-medium text-brand hover:underline md:min-h-8"
                      >
                        {row.isExpanded ? (
                          <ChevronDown
                            aria-hidden="true"
                            className="size-3 shrink-0 text-muted-foreground"
                          />
                        ) : (
                          <ChevronRight
                            aria-hidden="true"
                            className="size-3 shrink-0 text-muted-foreground"
                          />
                        )}
                        <span>{row.label}</span>
                      </button>
                    ) : (
                      <span className="text-xs text-foreground md:pl-4">{row.label}</span>
                    )}
                  </div>

                  <div
                    className="text-xs tabular-nums text-muted-foreground max-md:wrap-anywhere md:min-w-36 md:shrink-0 md:whitespace-nowrap"
                    data-testid={`flamegraph-time-${row.key}`}
                  >
                    {row.timeLabel ?? '—'}
                  </div>

                  <div
                    data-testid={`flamegraph-bar-${row.key}`}
                    className="relative flex h-11 scroll-mt-48 cursor-crosshair items-center focus-visible:outline-2 focus-visible:outline-ring max-md:order-last max-md:basis-full md:h-7 md:flex-1"
                    role="meter"
                    tabIndex={0}
                    aria-label={row.label}
                    aria-valuemin={0}
                    aria-valuemax={denom}
                    aria-valuenow={row.total}
                    aria-valuetext={meterValues[idx]}
                    aria-describedby={
                      tooltip?.row.key === row.key ? 'flamegraph-tooltip' : undefined
                    }
                    onMouseMove={(e) => onMove(e, row)}
                    onMouseLeave={(e) => {
                      if (e.currentTarget.ownerDocument.activeElement !== e.currentTarget) {
                        setTooltip(null);
                      }
                    }}
                    onPointerUp={(e) => {
                      if (e.pointerType === 'mouse') return;
                      e.currentTarget.focus({ preventScroll: true });
                      inspect(e.currentTarget, row);
                    }}
                    onKeyDown={(e) => onMeterKeyDown(e, idx, row)}
                    onFocus={(e) => inspect(e.currentTarget, row)}
                    onBlur={() => setTooltip(null)}
                  >
                    <div
                      className={`flex overflow-hidden rounded-xs ${
                        row.isGroup ? 'h-2 opacity-80' : 'h-4'
                      }`}
                      style={{ width: `${widthPct}%` }}
                    >
                      <div
                        className={styles.cache}
                        style={{ width: `${cw}%`, backgroundColor: SEG.cached }}
                      />
                      <div
                        className={styles.prefill}
                        style={{ width: `${uw}%`, backgroundColor: SEG.uncached }}
                      />
                      <div
                        className={styles.output}
                        style={{ width: `${ow}%`, backgroundColor: SEG.output }}
                      />
                    </div>
                  </div>

                  <div className="shrink-0 text-right text-xs whitespace-nowrap text-muted-foreground tabular-nums max-md:ml-auto md:min-w-16">
                    {compact(row.total)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {tooltip && (
        <FloatingTooltip
          x={tooltip.x}
          y={tooltip.y}
          id="flamegraph-tooltip"
          role="tooltip"
          data-testid="flamegraph-tooltip"
          className="max-w-[calc(100vw-2rem)] text-xs wrap-anywhere shadow-none"
        >
          <div className="mb-1 font-medium text-foreground">
            {tooltip.row.label}
            {tooltip.row.sublabel ? (
              <span className="ml-1 font-normal text-muted-foreground">{tooltip.row.sublabel}</span>
            ) : null}
          </div>
          <div className="grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5 text-muted-foreground">
            <span style={{ color: SEG.cached }}>{t.cachedPrefix}</span>
            <span className="text-right tabular-nums text-foreground">
              {exact(tooltip.row.cached)}
            </span>
            <span style={{ color: SEG.uncached }}>{t.uncachedInput}</span>
            <span className="text-right tabular-nums text-foreground">
              {exact(tooltip.row.uncached)}
            </span>
            <span style={{ color: SEG.output }}>{t.output}</span>
            <span className="text-right tabular-nums text-foreground">
              {exact(tooltip.row.output)}
            </span>
            <span>{t.cachedPct}</span>
            <span className="text-right tabular-nums text-foreground">
              {formatShare(tooltip.row.cached, tooltip.row.cached + tooltip.row.uncached)}
            </span>
            <span>{t.fromStart}</span>
            <span className="text-right tabular-nums text-foreground">
              {tooltip.row.timeLabel ?? '—'}
            </span>
          </div>
          {tooltip.row.overlaps.map((overlap) => (
            <p key={overlap.id} className="mt-1 text-muted-foreground">
              {t.parallelWith(overlap.peerCount)} (+{formatElapsedTime(overlap.startS)}–
              {formatElapsedTime(overlap.endS)})
            </p>
          ))}
        </FloatingTooltip>
      )}
    </div>
  );
}
