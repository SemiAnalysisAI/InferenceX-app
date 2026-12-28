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

/** A phone chart's notices, listed above the plot. The exported image draws them in the plot. */
export function PhoneChartNotices(props: Props) {
  if (!useIsMobileViewport() || props.annotations.length === 0) return null;
  return (
    <div className="no-export mt-3">
      <PowerXChartNotices {...props} />
    </div>
  );
}
