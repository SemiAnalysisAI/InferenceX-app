/**
 * The inference scatter's hover card, shared by the inference scatter and the /vgx results chart.
 * It lives apart from tooltip-shell.ts so routes that only draw the compact card don't load it.
 */
import { escapeHtml } from '@/lib/shared/utils';

import { chartTooltipShellStyle, hoverMedia } from './tooltip-shell';

/** One reading on a scatter hover card: the value, then its escaped label. */
const hoverReading = ({ value, label }: { value: string; label: string }) =>
  `<span style="white-space: nowrap;"><span style="color: var(--foreground); font-weight: 600;">${value}</span> <span style="color: var(--muted-foreground);">${escapeHtml(label)}</span></span>`;

/** The hint that closes a scatter hover card whose click pins the point's details. */
export const SCATTER_HOVER_HINT = {
  en: 'Click for full details',
  zh: '点击查看完整信息',
} as const;

/** The closing hint while Perf Ruler measuring owns point clicks. */
export const SCATTER_MEASURE_HINT = {
  en: 'Click to place a ruler',
  zh: '点击放置标尺',
} as const;

/** A series dot inline with text. */
export const hoverSwatch = (color: string, size: number, opacity = 1) =>
  `<span style="display: inline-block; flex: none; width: ${size}px; height: ${size}px; border-radius: 50%; background: ${color}; opacity: ${opacity}; margin-right: 5px;"></span>`;

export interface ScatterHoverCardContent {
  /** A red line above everything, such as an unofficial run's branch. */
  notice?: string;
  /** Image URL above the heading, such as a clip's first frame; `imagePending` reserves its box. */
  image?: string;
  imagePending?: boolean;
  /** The series, after its dot, and what qualifies it on the right (precision, concurrency). */
  title: string;
  color: string;
  aside: string;
  /** A muted line under the heading, such as the date compared. */
  context?: string;
  /** The Y then X readings; values are inserted raw, labels escaped. */
  values: readonly { value: string; label: string }[];
  /** The deployment, as one muted line. */
  setup: string;
  /** Rows of the chart's own after the setup line; inserted raw. */
  body?: string;
  /** The closing hint, `SCATTER_HOVER_HINT` unless the click does something else too. */
  hint: string;
}

/**
 * The inference scatter's hover card: series and qualifiers, the two readings, the setup line and
 * a hint. Every string field but `values[].value` and `body` is escaped here.
 */
export function scatterHoverCard({
  notice,
  image,
  imagePending,
  title,
  color,
  aside,
  context,
  values,
  setup,
  body,
  hint,
}: ScatterHoverCardContent): string {
  const shell = chartTooltipShellStyle({
    pinned: false,
    minWidth: 240,
    maxWidth: 320,
  });

  return `
    <div data-hover-tooltip style="${shell}; font-variant-numeric: tabular-nums; line-height: 1.35;">
      ${notice ? `<div data-hover-notice style="color: #dc2626; font-size: 11px; font-weight: 600; margin-bottom: 4px;">${escapeHtml(notice)}</div>` : ''}${hoverMedia(image, imagePending)}
      <div style="display: flex; justify-content: space-between; align-items: baseline; gap: 12px; margin-bottom: 6px;">
        <span style="display: inline-flex; align-items: center; min-width: 0; color: var(--foreground); font-size: 12px; font-weight: 600;">${hoverSwatch(color, 8)}<span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(title)}</span></span>
        <span style="flex: none; color: var(--muted-foreground); font-size: 11px;">${escapeHtml(aside)}</span>
      </div>
      ${context ? `<div data-hover-context style="color: var(--muted-foreground); font-size: 11px; margin-bottom: 6px;">${escapeHtml(context)}</div>` : ''}
      <div style="display: flex; justify-content: space-between; flex-wrap: wrap; gap: 2px 16px; font-size: 12px;">
        ${values.map(hoverReading).join('\n        ')}
      </div>
      <div style="margin-top: 2px; color: var(--muted-foreground); font-size: 11px;">${escapeHtml(setup)}</div>
      ${body ?? ''}
      <div data-hover-hint style="margin-top: 8px; color: var(--muted-foreground); font-size: 10px; opacity: 0.75;">${escapeHtml(hint)}</div>
    </div>
  `;
}
