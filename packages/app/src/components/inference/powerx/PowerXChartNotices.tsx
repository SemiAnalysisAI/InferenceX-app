import { X } from 'lucide-react';

import { chartNoticeKey } from '@/components/inference/hooks/use-dismissed-chart-notices';
import type { KnownIssueLayerOptions } from '@/components/inference/utils/knownIssueAnnotations';
import { useIsMobileViewport } from '@/hooks/useMediaQuery';

export const POWERX_LEGEND_NOTICE_QUERY = '(max-width: 1279px)';

type Props = Required<
  Pick<KnownIssueLayerOptions, 'annotations' | 'onLinkClick' | 'onDismiss' | 'dismissLabel'>
>;

/** Narrow plots keep the full text with the legend and leave the curves visible. */
export function PowerXChartNotices({ annotations, onLinkClick, onDismiss, dismissLabel }: Props) {
  return annotations.map((annotation) => {
    const { issue, preview, label, color } = annotation;
    return (
      <div
        key={chartNoticeKey(annotation)}
        role="note"
        data-testid={preview ? `${preview.id}-notice` : 'known-issue-annotation'}
        className="mb-3 flex shrink-0 items-start border-l-2 pl-3 text-xs leading-relaxed lg:[contain:inline-size]"
        style={{ borderColor: color }}
      >
        <div className="min-w-0 flex-1 wrap-anywhere">
          <span className="font-semibold">{label}</span>
          {issue ? (
            <a
              href={issue.url}
              target="_blank"
              rel="noopener noreferrer"
              className="block min-h-11"
              onClick={() => onLinkClick(annotation)}
            >
              {issue.summary} · {issue.filed} · <span className="underline">{issue.issueRef}</span>
            </a>
          ) : (
            <p>
              {preview.summary} · <span className="text-muted-foreground">{preview.detail}</span>
            </p>
          )}
        </div>
        <button
          type="button"
          className="no-export flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
          data-testid="chart-notice-dismiss"
          aria-label={`${dismissLabel} · ${label}`}
          onClick={() => onDismiss(annotation)}
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>
    );
  });
}

/** A phone chart's notices, listed above the plot on screen and in the exported image. */
export function PhoneChartNotices(props: Props) {
  if (!useIsMobileViewport() || props.annotations.length === 0) return null;
  return (
    <div className="mt-3">
      <PowerXChartNotices {...props} />
    </div>
  );
}

/** What the rings on a phone's SSD offload points mean, above the plot on screen and in exports. */
export function SsdOffloadKey({ label }: { label: string | undefined }) {
  if (!useIsMobileViewport() || !label) return null;
  return (
    <p
      data-testid="ssd-offload-key"
      className="mt-2 flex items-center gap-2 text-xs text-muted-foreground"
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5 shrink-0">
        <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeWidth="1.25" />
        <circle cx="10" cy="10" r="3" fill="currentColor" />
      </svg>
      {label}
    </p>
  );
}
