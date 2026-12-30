'use client';

import { createPortal } from 'react-dom';

import { AlertTriangle, ArrowLeftRight, X } from 'lucide-react';

import {
  getBottomRightToastClearance,
  stackedToastBottom,
  subscribeBottomRightToastClearance,
} from '@/lib/ui/bottom-right-toast-stack';
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from 'react';

import { FRAMEWORK_LABELS } from '@semianalysisai/inferencex-constants';

import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';
import type { Locale } from '@/lib/i18n/i18n';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/shared/utils';

/** The selection around a pick that replaced the other engine on its chip. */
export interface EngineSwap {
  source: 'legend' | 'picker';
  before: Set<string>;
  after: Set<string>;
}

export type EngineComparisonConflictDetail =
  | { kind: 'swapped'; chip: string; shown: string; hidden: string; swap: EngineSwap }
  | { kind: 'resolved'; kept: string[]; dropped: string[]; partial: string[] };

function familyLabel(family: string): string {
  return FRAMEWORK_LABELS[family] ?? family;
}

function joinList(parts: string[]): string {
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0];
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`;
  return `${parts.slice(0, -1).join(', ')}, and ${parts.at(-1)}`;
}

function joinListZh(parts: string[]): string {
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0];
  if (parts.length === 2) return `${parts[0]} 和 ${parts[1]}`;
  return `${parts.slice(0, -1).join('、')}和 ${parts.at(-1)}`;
}

function isVllmSglangSwap(detail: EngineComparisonConflictDetail): boolean {
  return (
    detail.kind === 'swapped' &&
    ((detail.shown === 'vllm' && detail.hidden === 'sglang') ||
      (detail.shown === 'sglang' && detail.hidden === 'vllm'))
  );
}

export function describeEngineComparisonConflict(
  detail: EngineComparisonConflictDetail,
  locale: Locale,
): string {
  if (isVllmSglangSwap(detail)) {
    return locale === 'zh'
      ? '同一 SKU 上的 vLLM 和 SGLang 无法在同一图表中显示。两者采用不同的推理方式，因此数据无法直接比较。\n\n我们曾在 2026 年 11 月尝试将 vLLM 和 SGLang 放在同一 SKU 上，但结果引发了争执，也让大家产生了负面情绪。另外，我们也不想挑起或卷入 vLLM 与 SGLang 之间的“第三次世界大战”式争论。'
      : 'vLLM & SGLang on the same SKU can’t share a graph. They take different approaches to inference, so their numbers aren’t directly comparable.\n\nWe tried having vLLM & SGLang on the same SKU in November 2026, but that resulted in flare-ups and folks having negative emotions. Also, we don’t want to start or be involved in vLLM vs SGLang WW3 drama.';
  }
  if (locale === 'zh') return describeZh(detail);
  if (detail.kind === 'swapped') {
    return `${familyLabel(detail.shown)} and ${familyLabel(detail.hidden)} use engine-specific benchmark implementations, so their numbers aren't directly comparable in this view.`;
  }
  const kept = [...detail.kept].toSorted().map(familyLabel);
  const dropped = [...detail.dropped].toSorted().map(familyLabel);
  const partial = [...detail.partial].toSorted().map(familyLabel);
  if (partial.length > 0) {
    const removed = dropped.length > 0 ? ` Removed ${joinList(dropped)} configs.` : '';
    return `Only compatible engine configurations can be shown together in this view.${removed} Disabled conflicting ${joinList(partial)} configs while compatible ${joinList(partial)} configs remain shown.`;
  }
  if (kept.length > 0) {
    return `Only compatible engine families can be shown together in this view. Kept ${joinList(kept)} and removed ${joinList(dropped)} configs.`;
  }
  if (dropped.length === 0) {
    return `Configs from different engine families can't be shown on the same graph in this view.`;
  }
  return `${joinList(dropped)} use engine-specific benchmark implementations and can't be shown on the same graph in this view. Conflicting configs were disabled; enable one engine family from the legend.`;
}

function describeZh(detail: EngineComparisonConflictDetail): string {
  if (detail.kind === 'swapped') {
    return `${familyLabel(detail.shown)} 和 ${familyLabel(detail.hidden)} 使用各自引擎的基准测试实现，因此在此视图中无法直接比较。`;
  }
  const kept = [...detail.kept].toSorted().map(familyLabel);
  const dropped = [...detail.dropped].toSorted().map(familyLabel);
  const partial = [...detail.partial].toSorted().map(familyLabel);
  if (partial.length > 0) {
    const removed = dropped.length > 0 ? ` 已移除 ${joinListZh(dropped)} 配置。` : '';
    return `此视图只能同时显示相互兼容的引擎配置。${removed}已禁用冲突的 ${joinListZh(partial)} 配置，同时保留兼容的 ${joinListZh(partial)} 配置。`;
  }
  if (kept.length > 0) {
    return `此视图只能同时显示相互兼容的引擎系列。已保留 ${joinListZh(kept)}，并移除 ${joinListZh(dropped)} 配置。`;
  }
  if (dropped.length === 0) {
    return '此视图无法在同一图表上显示不同引擎系列的配置。';
  }
  return `${joinListZh(dropped)} 使用各自引擎的基准测试实现，无法在此视图的同一图表上显示。冲突配置已禁用；请从图例中启用一个引擎系列。`;
}

const RESOLVED_TITLES = {
  en: "Configs from different engines can't share a graph",
  zh: '不同引擎的配置无法共享同一图表',
} as const;

function conflictTitle(detail: EngineComparisonConflictDetail, locale: Locale): string {
  if (detail.kind === 'resolved') return RESOLVED_TITLES[locale];
  const shown = familyLabel(detail.shown);
  const hidden = familyLabel(detail.hidden);
  return locale === 'zh'
    ? `${detail.chip} 已从 ${hidden} 切换为 ${shown}`
    : `Showing ${shown} instead of ${hidden} on ${detail.chip}`;
}

interface ConflictState {
  detail: EngineComparisonConflictDetail | null;
  onDismiss: () => void;
  onCompare?: () => void;
  /** Brings back the selection from before the engine swap. */
  onUndoSwap?: () => void;
}

const ConflictContext = createContext<ConflictState | null>(null);

export function EngineComparisonConflictProvider({
  children,
  ...state
}: ConflictState & { children: ReactNode }) {
  const { detail } = state;
  useEffect(() => {
    if (!detail) return;
    track('inference_engine_comparison_conflict_blocked', {
      kind: detail.kind,
      attempted: detail.kind === 'swapped' ? detail.shown : null,
      existing: detail.kind === 'swapped' ? detail.hidden : null,
      kept: detail.kind === 'resolved' ? detail.kept : null,
      dropped: detail.kind === 'resolved' ? detail.dropped : null,
      partial: detail.kind === 'resolved' ? detail.partial : null,
    });
  }, [detail]);
  return <ConflictContext.Provider value={state}>{children}</ConflictContext.Provider>;
}

let owners: symbol[] = [];
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function useIsFirstNotice(): boolean {
  const [owner] = useState(() => Symbol('engine-conflict-notice'));
  useEffect(() => {
    owners = [...owners, owner];
    for (const listener of listeners) listener();
    return () => {
      owners = owners.filter((entry) => entry !== owner);
      for (const listener of listeners) listener();
    };
  }, [owner]);
  return useSyncExternalStore(
    subscribe,
    () => owners[0] === owner,
    () => false,
  );
}

/**
 * The notice floats at the bottom-right of the viewport, above the page, so it never shifts the
 * chart. `className` styles the notice itself, not its position.
 */
export function EngineComparisonConflictNotice({ className }: { className?: string }) {
  const locale = useLocale();
  const state = useContext(ConflictContext);
  const isFirst = useIsFirstNotice();
  const nudgeHeight = useSyncExternalStore(
    subscribeBottomRightToastClearance,
    getBottomRightToastClearance,
    () => 0,
  );
  if (!state?.detail || !isFirst || typeof document === 'undefined') return null;
  const { detail, onDismiss, onCompare, onUndoSwap } = state;

  const title = onCompare
    ? locale === 'zh'
      ? '同时显示前需确认'
      : 'Confirm before showing both engines'
    : conflictTitle(detail, locale);
  const action = onCompare
    ? {
        label: locale === 'zh' ? '查看对比提示' : 'Review comparison warning',
        onClick: onCompare,
      }
    : detail.kind === 'swapped' &&
      onUndoSwap && {
        label: `${locale === 'zh' ? '换回' : 'Switch back to'} ${familyLabel(detail.hidden)}`,
        onClick: onUndoSwap,
      };
  const Icon = detail.kind === 'swapped' ? ArrowLeftRight : AlertTriangle;

  // Same card as the other bottom-right page toasts (BottomToast): opaque, always expanded.
  return createPortal(
    <div
      className="fixed right-4 bottom-4 z-50 w-[min(24rem,calc(100vw-2rem))] sm:right-6 sm:bottom-6"
      style={{ bottom: stackedToastBottom(nudgeHeight) }}
      data-testid="engine-comparison-conflict-toast"
      data-chart-floating-notice=""
    >
      <div
        data-testid="engine-comparison-conflict-notice"
        role="status"
        aria-live="polite"
        className={cn(
          'no-export relative flex items-start gap-2 rounded-xl border border-border/30 bg-card p-3 shadow-md',
          className,
        )}
      >
        <Icon
          aria-hidden="true"
          className={cn(
            'mt-0.5 size-4 shrink-0',
            detail.kind === 'swapped' ? 'text-muted-foreground' : 'text-warning',
          )}
        />
        <div className="flex min-w-0 flex-1 flex-col gap-1 pr-6">
          <p className="text-sm font-medium text-foreground">{title}</p>
          <div className="flex flex-col gap-2 text-xs text-muted-foreground">
            {describeEngineComparisonConflict(detail, locale)
              .split('\n\n')
              .map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
          </div>
          {action && (
            <Button
              type="button"
              variant="outline"
              size="xs"
              className="mt-1 self-end"
              onClick={() => {
                track('toast_action_clicked', { title, action_label: action.label });
                action.onClick();
              }}
            >
              {action.label}
            </Button>
          )}
        </div>
        <button
          type="button"
          aria-label={locale === 'zh' ? '关闭' : 'Dismiss'}
          onClick={() => {
            track('toast_dismissed', { title });
            onDismiss();
          }}
          className="absolute top-1.5 right-1.5 inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground"
        >
          <X aria-hidden="true" className="size-3.5" />
        </button>
      </div>
    </div>,
    document.body,
  );
}
