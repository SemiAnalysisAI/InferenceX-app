'use client';

import { Check, Copy, Download, ExternalLink, Quote } from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';

import {
  useInferenceData,
  useInferenceDisplay,
  useInferenceFilters,
} from '@/components/inference/InferenceContext';
import { isMetricKey, metricOptionTitle } from '@/components/inference/metric-registry';
import { getModelLabel } from '@/lib/catalog/data-mappings';
import { useLocale } from '@/lib/i18n/use-locale';
import {
  buildChartCitation,
  buildChartCsv,
  buildPreviewFootnote,
} from '@/lib/redesign/weeks-curve-helpers';
import { cn, updateRepoUrl } from '@/lib/shared/utils';
import { useGlobalFilterRun, useGlobalFilterWorkflow } from '@/providers/GlobalFilterContext';

export function ChartProvenanceRow({
  className,
  trailingAction,
}: {
  className?: string;
  trailingAction?: ReactNode;
}) {
  const locale = useLocale();
  const { graphs } = useInferenceData();
  const { activeHwTypes, selectedModel } = useInferenceFilters();
  const { selectedYAxisMetric } = useInferenceDisplay();
  const { effectiveRunDate, selectedRunDate, selectedRunId } = useGlobalFilterRun();
  const { availableRuns } = useGlobalFilterWorkflow();

  const [copiedLink, setCopiedLink] = useState(false);
  const [citeOpen, setCiteOpen] = useState(false);
  const [copiedCite, setCopiedCite] = useState<'plain' | 'bibtex' | null>(null);

  const points = useMemo(() => graphs[0]?.data ?? [], [graphs]);
  const modelLabel = getModelLabel(selectedModel);
  const strippedMetric = selectedYAxisMetric.replace(/^y_/, '');
  const metricLabel = isMetricKey(strippedMetric)
    ? metricOptionTitle(strippedMetric, locale)
    : selectedYAxisMetric;

  const dataDate = effectiveRunDate || selectedRunDate || points[0]?.date || '—';

  const previewFootnote = useMemo(
    () => buildPreviewFootnote(points, activeHwTypes, modelLabel, locale),
    [activeHwTypes, locale, modelLabel, points],
  );

  const runMeta = useMemo(() => {
    const matched = selectedRunId ? availableRuns?.[selectedRunId] : undefined;
    const rawUrl = matched?.runUrl ?? points[0]?.run_url ?? null;
    const url = rawUrl ? updateRepoUrl(rawUrl) : null;
    const idMatch = url?.match(/\/runs\/(?<runId>\d+)/);
    return { url, id: idMatch?.groups?.runId ?? selectedRunId ?? null };
  }, [availableRuns, points, selectedRunId]);

  const currentUrl =
    typeof window === 'undefined' ? 'https://inferencex.semianalysis.com' : window.location.href;

  const citation = useMemo(
    () =>
      buildChartCitation({
        modelLabel,
        metricLabel,
        date: dataDate,
        url: currentUrl,
        runUrl: runMeta.url,
      }),
    [currentUrl, dataDate, metricLabel, modelLabel, runMeta.url],
  );

  const handleExportCsv = () => {
    if (points.length === 0) return;
    const csv = buildChartCsv(points, selectedYAxisMetric, modelLabel);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = `inferencex-${selectedModel.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-')}-${dataDate}.csv`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(objectUrl);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
  };

  const handleCopyCitation = async (mode: 'plain' | 'bibtex') => {
    try {
      await navigator.clipboard.writeText(citation[mode]);
      setCopiedCite(mode);
      setTimeout(() => setCopiedCite(null), 1800);
    } catch {
      // Ignore clipboard rejection.
    }
  };

  return (
    <div
      data-testid="uiv-provenance-row"
      className={cn(
        'relative flex flex-col gap-1.5 border-t border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground',
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="uiv-mono font-medium text-foreground">
            {locale === 'zh' ? `数据日期 ${dataDate}` : `Data ${dataDate}`}
          </span>

          {runMeta.url ? (
            <a
              href={runMeta.url}
              target="_blank"
              rel="noopener noreferrer"
              className="uiv-mono inline-flex items-center gap-1 text-foreground underline-offset-2 hover:underline"
            >
              <span>
                {runMeta.id
                  ? locale === 'zh'
                    ? `运行 #${runMeta.id}`
                    : `Run #${runMeta.id}`
                  : locale === 'zh'
                    ? '查看 CI 运行'
                    : 'GitHub CI run'}
              </span>
              <ExternalLink className="size-3" aria-hidden />
            </a>
          ) : (
            <span className="uiv-mono">SemiAnalysis InferenceX CI</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={points.length === 0}
            className="inline-flex h-7 items-center gap-1 rounded border border-border bg-background px-2 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-45"
          >
            <Download className="size-3" aria-hidden />
            {locale === 'zh' ? '导出 CSV' : 'CSV'}
          </button>

          <button
            type="button"
            onClick={() => setCiteOpen((open) => !open)}
            aria-expanded={citeOpen}
            className="inline-flex h-7 items-center gap-1 rounded border border-border bg-background px-2 text-xs font-medium text-foreground transition-colors hover:bg-muted"
          >
            <Quote className="size-3" aria-hidden />
            {locale === 'zh' ? '引用' : 'Cite'}
          </button>

          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex h-7 items-center gap-1 rounded border border-border bg-background px-2 text-xs font-medium text-foreground transition-colors hover:bg-muted"
          >
            {copiedLink ? (
              <Check className="size-3 text-primary" aria-hidden />
            ) : (
              <Copy className="size-3" aria-hidden />
            )}
            {copiedLink
              ? locale === 'zh'
                ? '已复制'
                : 'Copied'
              : locale === 'zh'
                ? '复制链接'
                : 'Copy link'}
          </button>

          {trailingAction}
        </div>
      </div>

      {previewFootnote && (
        <p
          data-testid="uiv-preview-footnote"
          className="border-t border-border/60 pt-1.5 text-xs leading-snug text-muted-foreground"
        >
          <span className="uiv-mono mr-1.5 inline-flex items-center rounded border border-border bg-background px-1.5 py-0.5 text-2xs font-medium text-foreground">
            {locale === 'zh' ? '预览' : 'Preview'}
          </span>
          {previewFootnote.text}
        </p>
      )}

      {citeOpen && (
        <div
          role="dialog"
          aria-label={locale === 'zh' ? '引用此图表' : 'Cite this chart'}
          className="uiv-surface-card absolute bottom-full right-2 z-40 mb-2 w-88 max-w-[calc(100vw-2rem)] p-3 shadow-xl"
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-foreground">
              {locale === 'zh' ? '引用实时基准数据' : 'Cite this live benchmark'}
            </span>
            <button
              type="button"
              onClick={() => setCiteOpen(false)}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              {locale === 'zh' ? '关闭' : 'Close'}
            </button>
          </div>
          <p className="rounded bg-muted p-2 text-xs leading-relaxed text-foreground">
            {citation.plain}
          </p>
          <div className="mt-2 flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleCopyCitation('plain')}
              className="inline-flex h-7 items-center gap-1 rounded bg-primary px-2.5 text-xs font-medium text-primary-foreground"
            >
              {copiedCite === 'plain' ? (
                <Check className="size-3" aria-hidden />
              ) : (
                <Copy className="size-3" aria-hidden />
              )}
              {locale === 'zh' ? '复制文本' : 'Copy text'}
            </button>
            <button
              type="button"
              onClick={() => handleCopyCitation('bibtex')}
              className="inline-flex h-7 items-center gap-1 rounded border border-border bg-background px-2.5 text-xs font-medium text-foreground hover:bg-muted"
            >
              {copiedCite === 'bibtex' ? (
                <Check className="size-3" aria-hidden />
              ) : (
                <Copy className="size-3" aria-hidden />
              )}
              BibTeX
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
