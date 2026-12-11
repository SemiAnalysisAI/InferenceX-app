import { escapeHtml } from '@/lib/shared/utils';

export interface ChartTooltipShellOptions {
  /** Pinned tooltips allow text selection. Omit for tooltips that never pin. */
  pinned?: boolean;
  minWidth?: number;
  /** Caps the width, and never wider than the viewport minus a gutter. */
  maxWidth?: number;
  /** Lets links and buttons inside the tooltip take the pointer. */
  interactive?: boolean;
  /** Caps the height and scrolls long content inside the card. */
  scrollable?: boolean;
}

/**
 * Inline style for the opaque card around D3 chart tooltip HTML. The chart tooltip element itself
 * is transparent, so content without this surface shows the chart through it. The mobile sheet
 * strips it.
 */
export function chartTooltipShellStyle(options: ChartTooltipShellOptions = {}): string {
  const { pinned, minWidth, maxWidth, interactive, scrollable } = options;
  const styles = [
    'background: var(--popover)',
    'color: var(--popover-foreground)',
    'border: 1px solid var(--border)',
    'border-radius: 8px',
    'padding: 12px',
    'box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1)',
    'box-sizing: border-box',
  ];
  if (minWidth !== undefined) styles.push(`min-width: ${minWidth}px`);
  if (maxWidth !== undefined) styles.push(`max-width: min(${maxWidth}px, calc(100vw - 16px))`);
  if (scrollable) {
    styles.push(
      'max-height: min(70vh, calc(100dvh - 16px))',
      'overflow-x: hidden',
      'overflow-y: auto',
      'overscroll-behavior: contain',
    );
  }
  if (interactive) styles.push('pointer-events: auto');
  if (pinned !== undefined) styles.push(`user-select: ${pinned ? 'text' : 'none'}`);
  return styles.join('; ');
}

/** Wraps D3 chart tooltip HTML in the shared card. */
export function chartTooltipShell(body: string, options?: ChartTooltipShellOptions): string {
  return `<div style="${chartTooltipShellStyle(options)}">${body}</div>`;
}

/**
 * Tooltip heading in the foreground color, with an optional series dot. `label` must already be
 * escaped by the caller.
 */
export function chartTooltipTitle(label: string, color?: string): string {
  const dot = color
    ? `<span style="width: 8px; height: 8px; border-radius: 9999px; background: ${color}; flex-shrink: 0;"></span>`
    : '';
  return `<div style="display: flex; align-items: center; gap: 6px; color: var(--foreground); font-size: 12px; font-weight: 600; margin-bottom: 8px;">${dot}${label}</div>`;
}

/** The muted hint at the top of a pinned tooltip, such as "Click elsewhere to dismiss". */
export function chartTooltipDismiss(text: string): string {
  return `<div style="color: var(--muted-foreground); font-size: 10px; margin-bottom: 6px;">${text}</div>`;
}

export interface ChartHoverCardMetric {
  value: string;
  label: string;
  /** Series swatch drawn before the label. */
  color?: string;
}

const HOVER_IMAGE_STYLE =
  'display: block; width: 100%; aspect-ratio: 1344 / 768; object-fit: cover; border-radius: 6px; background: var(--muted);';

/** A hover card's image; `chartHoverCard` reserves its box when the image is still loading. */
export function chartHoverCardImage(url: string): string {
  return `<img data-hover-image src="${escapeHtml(url)}" alt="" style="${HOVER_IMAGE_STYLE}">`;
}

export interface ChartHoverCardContent {
  /** Image URL shown above the title, such as a clip's first frame. */
  image?: string;
  /**
   * Reserves the image's box, pulsing like `Skeleton`, until its URL is known; the caller swaps in
   * `chartHoverCardImage`.
   */
  imagePending?: boolean;
  title: string;
  subtitle?: string;
  color?: string;
  metrics: ChartHoverCardMetric[];
  summary?: string;
  warning?: string;
  body?: string;
}

/** One reading on a scatter hover card: the value, then its escaped label. */
const hoverReading = ({ value, label }: { value: string; label: string }) =>
  `<span style="white-space: nowrap;"><span style="color: var(--foreground); font-weight: 600;">${value}</span> <span style="color: var(--muted-foreground);">${escapeHtml(label)}</span></span>`;

/** A hover card's image box, or '' without one. */
function hoverMedia(image: string | undefined, imagePending: boolean | undefined): string {
  if (!image && !imagePending) return '';
  // Inline-size containment keeps the image from widening the card; it fills the card's width.
  return `<div data-hover-media style="contain: inline-size; margin-bottom: 8px;">${image ? chartHoverCardImage(image) : `<div data-hover-image-pending class="animate-pulse" style="${HOVER_IMAGE_STYLE} background: var(--accent);"></div>`}</div>`;
}

/** The hint that closes a scatter hover card whose click pins the point's details. */
export const SCATTER_HOVER_HINT = {
  en: 'Click for full details',
  zh: '点击查看完整信息',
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

/** Compact hover card. Title, subtitle, labels, summary, warning and the image URL are escaped here. Metric values and body are inserted raw. */
export function chartHoverCard(
  {
    image,
    imagePending,
    title,
    subtitle,
    color,
    metrics,
    summary,
    warning,
    body,
  }: ChartHoverCardContent,
  options: ChartTooltipShellOptions = {},
): string {
  const values = metrics
    .map(
      (m) =>
        `<div style="min-width: 0;"><div style="font-size: 16px; font-weight: 600; line-height: 1.2; font-variant-numeric: tabular-nums; white-space: nowrap; color: var(--foreground);">${m.value}</div><div style="${m.color ? 'display: flex; align-items: center; gap: 4px; ' : ''}font-size: 11px; line-height: 14px; color: var(--muted-foreground);">${m.color ? `<span style="width: 8px; height: 8px; border-radius: 9999px; background: ${m.color}; flex-shrink: 0;"></span>` : ''}${escapeHtml(m.label)}</div></div>`,
    )
    .join('');
  const heading = subtitle
    ? `<span style="min-width: 0;">${escapeHtml(title)} <span style="font-weight: 400; color: var(--muted-foreground);">${escapeHtml(subtitle)}</span></span>`
    : escapeHtml(title);
  const framed = image || imagePending;
  const media = hoverMedia(image, imagePending);
  return chartTooltipShell(
    `${warning ? `<div data-hover-notice style="color: #dc2626; font-size: 11px; font-weight: 600; margin-bottom: 4px;">${escapeHtml(warning)}</div>` : ''}${media}${chartTooltipTitle(heading, color)}${values ? `<div style="display: flex; flex-wrap: wrap; gap: 4px 20px;">${values}</div>` : ''}${body ? `<div style="margin-top: 6px;">${body}</div>` : ''}${summary ? `<div style="margin-top: 6px; font-size: 11px; line-height: 14px; color: var(--muted-foreground); font-variant-numeric: tabular-nums;">${escapeHtml(summary)}</div>` : ''}`,
    { maxWidth: 280, ...(framed ? { minWidth: 212 } : {}), ...options },
  );
}

export const axisLabelUnit = (label: string): string => {
  const unit = /[(（](?<unit>[^()（）]+)[)）]\s*$/u.exec(label)?.groups?.unit;
  if (!unit) return label;
  const qualifier = /^\s*(?<q>[Pp]\d{1,3}(?:\.\d+)?|Median|Mean|中位数|平均)(?![A-Za-z0-9.])/u.exec(
    label,
  )?.groups?.q;
  return qualifier ? `${qualifier} ${unit}` : unit;
};
