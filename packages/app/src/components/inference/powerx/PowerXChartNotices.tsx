import { ChevronDown, X } from 'lucide-react';

import { chartNoticeKey } from '@/components/inference/hooks/use-dismissed-chart-notices';
import type { KnownIssueLayerOptions } from '@/components/inference/utils/knownIssueAnnotations';
import { useIsMobileViewport } from '@/hooks/useMediaQuery';
import { track } from '@/lib/analytics/analytics';
import { VERA_RUBIN_PREVIEW_STRINGS } from '@/lib/benchmarks/official-preview';
import { useLocale } from '@/lib/i18n/use-locale';
import { POWERX_VOCAB } from './powerx-strings';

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

function WorkspaceNotices(props: Props) {
  const locale = useLocale();
  // Group only the standard pending-validation copy. Keep non-standard accuracy warnings
  // (e.g. SN50), unfamiliar wording and links to known issues visible in full.
  const standard = VERA_RUBIN_PREVIEW_STRINGS[locale];
  const previews = props.annotations
    .filter((item) => item.preview !== undefined)
    .filter(
      ({ preview }) =>
        preview.summary === standard.title && preview.detail === standard.chartDetail,
    );
  if (previews.length === 0) return <PowerXChartNotices {...props} />;

  // The hardware label precedes the engine suffix added by getDisplayLabel. Retain the
  // suffix when two notices would otherwise have identical names.
  const hardware = previews.map(({ label }) => label.replace(/ \([^()]+\)$/u, ''));
  const other = props.annotations.filter((item) => !previews.some((entry) => entry === item));
  const { summary, detail } = previews[0].preview;
  return (
    <>
      <PowerXChartNotices {...props} annotations={other} />
      <div role="note" className="text-xs leading-relaxed">
        <details
          className="group no-export"
          onToggle={(event) => {
            if (event.currentTarget.open) track('inference_preview_options_opened');
          }}
        >
          <summary className="flex min-h-11 w-fit max-w-full cursor-pointer list-none items-center gap-2 rounded-md py-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
            <span className="shrink-0 rounded-sm bg-muted px-1.5 font-medium text-muted-foreground">
              {POWERX_VOCAB[locale].preview}
            </span>
            <span className="flex min-w-0 flex-wrap gap-x-3 gap-y-1">
              {previews.map(({ label, preview, color }, index) => {
                const sku = hardware[index];
                const unique = hardware.indexOf(sku) === hardware.lastIndexOf(sku);
                return (
                  <span
                    key={preview.id}
                    data-testid={`${preview.id}-notice`}
                    className="inline-flex min-w-0 items-center gap-1.5 font-medium"
                  >
                    <span
                      aria-hidden
                      className="size-2 shrink-0 rounded-full"
                      style={{ backgroundColor: color }}
                    />
                    <span className="wrap-anywhere">
                      {sku}
                      <span className={unique ? 'sr-only' : undefined}>
                        {label.slice(sku.length)}
                      </span>
                    </span>
                  </span>
                );
              })}
            </span>
            <ChevronDown
              aria-hidden
              className="size-4 shrink-0 text-muted-foreground group-open:rotate-180"
            />
          </summary>
          <p className="mb-2">
            <span className="font-medium">{summary}</span> ·{' '}
            <span className="text-muted-foreground">{detail}</span>
          </p>
          {previews.map((annotation) => (
            <button
              type="button"
              key={annotation.preview.id}
              className="flex min-h-11 w-full items-center justify-between gap-2 border-t text-left"
              data-testid="chart-notice-dismiss"
              aria-label={`${props.dismissLabel} · ${annotation.label}`}
              onClick={() => props.onDismiss(annotation)}
            >
              <span className="wrap-anywhere">{annotation.label}</span>
              <span className="flex shrink-0 items-center gap-1 text-muted-foreground">
                {props.dismissLabel} <X aria-hidden className="size-4" />
              </span>
            </button>
          ))}
        </details>
        {/* An exported chart cannot open a disclosure. Always print the full scope and caveat. */}
        <span className="export-only hidden">
          <span className="font-medium">{previews.map(({ label }) => label).join(' · ')}</span>
          {' · '}
          {summary} · {detail}
        </span>
      </div>
    </>
  );
}

/** Above the plot on phones and in Full controls. Keep notices in the exported image too. */
export function PhoneChartNotices({
  inlineOnDesktop,
  ...props
}: Props & { inlineOnDesktop?: boolean }) {
  const mobile = useIsMobileViewport();
  if ((!mobile && !inlineOnDesktop) || props.annotations.length === 0) return null;
  if (inlineOnDesktop) return <WorkspaceNotices {...props} />;
  const previews = props.annotations.filter((item) => item.preview !== undefined);
  const shared = previews[0]?.preview;
  // Share the caveat only when the wording matches. Known issues, sources
  // and per-series dismissal stay independent. Exports include every label.
  if (
    shared &&
    previews.length > 1 &&
    previews.every(
      ({ preview }) => preview.summary === shared.summary && preview.detail === shared.detail,
    )
  ) {
    return (
      <div className="mt-2">
        <PowerXChartNotices
          {...props}
          annotations={props.annotations.filter((item) => item.issue)}
        />
        <details
          className="group mb-2 text-xs leading-relaxed"
          onToggle={(event) => {
            if (event.currentTarget.open) track('inference_preview_options_opened');
          }}
        >
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 py-1 [&::-webkit-details-marker]:hidden">
            <span role="note" className="min-w-0 wrap-anywhere lg:flex lg:flex-wrap lg:gap-x-3">
              <span className="block font-medium">
                {previews.map(({ label, preview, color }, index) => (
                  <span key={preview.id} data-testid={`${preview.id}-notice`}>
                    {index > 0 && ' · '}
                    <span
                      className="mr-1 inline-block size-2 rounded-full"
                      style={{ backgroundColor: color }}
                    />
                    {label}
                  </span>
                ))}
              </span>
              <span className="text-muted-foreground">
                {shared.summary} · {shared.detail}
              </span>
            </span>
            <ChevronDown
              aria-hidden
              className="no-export size-4 shrink-0 text-muted-foreground group-open:rotate-180"
            />
          </summary>
          <div className="no-export">
            {previews.map((annotation) => (
              <button
                type="button"
                key={annotation.preview.id}
                className="flex w-full min-h-11 items-center justify-between gap-2 border-t text-left"
                data-testid="chart-notice-dismiss"
                onClick={() => props.onDismiss(annotation)}
              >
                <span>
                  {props.dismissLabel} · {annotation.label}
                </span>
                <X aria-hidden className="size-4 shrink-0" />
              </button>
            ))}
          </div>
        </details>
      </div>
    );
  }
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
