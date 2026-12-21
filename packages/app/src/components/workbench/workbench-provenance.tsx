'use client';

import { Check, Download, ExternalLink, Link2, Quote, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { useInferenceFilters } from '@/components/inference/InferenceContext';
import type { RenderableGraph } from '@/components/inference/types';
import { track } from '@/lib/analytics/analytics';
import {
  getModelLabel,
  getScenarioLabel,
  type Model,
  type Scenario,
} from '@/lib/catalog/data-mappings';
import { metricLabel } from '@/lib/charts/chart-utils';
import { localePath } from '@/lib/i18n/i18n';
import { useLocale } from '@/lib/i18n/use-locale';
import { AGENTX_ROUTE } from '@/lib/routing/dashboard-routes';
import { updateRepoUrl } from '@/lib/shared/utils';
import { hardwareKeyMatchesAnyBase } from '@/lib/catalog/constants';
import { OFFICIAL_PREVIEW_SERIES, isPreviewResult } from '@/components/ui/official-preview-notice';

import { latestRun, rankSeries } from './series-ranking';

const STRINGS = {
  en: {
    data: 'Data',
    run: 'Run log',
    noRun: 'Run log unavailable',
    points: (n: number, systems: number) => `${n} points · ${systems} systems`,
    preview: 'Preview',
    csv: 'CSV',
    cite: 'Cite',
    copyLink: 'Copy link',
    copied: 'Copied',
    details: 'Run details',
    detailsTitle: 'Where this chart comes from',
    close: 'Close run details',
    method: 'Methodology',
    chart: 'Chart',
    citeTitle: 'Citation',
    systems: 'Systems on this chart',
  },
  zh: {
    data: '数据',
    run: '运行日志',
    noRun: '暂无运行日志',
    points: (n: number, systems: number) => `${n} 个数据点 · ${systems} 个系统`,
    preview: '预览',
    csv: 'CSV',
    cite: '引用',
    copyLink: '复制链接',
    copied: '已复制',
    details: '运行详情',
    detailsTitle: '本图表的数据来源',
    close: '关闭运行详情',
    method: '测试方法',
    chart: '图表',
    citeTitle: '引用格式',
    systems: '本图表中的系统',
  },
} as const;

const csvCell = (value: unknown) => {
  const text = value === undefined || value === null ? '' : String(value);
  return /[",\n]/u.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

function citation(
  graph: RenderableGraph,
  metric: string,
  date: string | null,
  locale: 'en' | 'zh',
) {
  const model = getModelLabel(graph.model as Model);
  const scenario = getScenarioLabel(graph.sequence as Scenario, locale);
  const label = metricLabel(graph.chartDefinition, metric, locale);
  const url = typeof window === 'undefined' ? '' : window.location.href;
  if (locale === 'zh') {
    return `SemiAnalysis InferenceX，“${model}，${scenario}：${label}”${date ? `，数据截至 ${date}` : ''}。${url}`;
  }
  return `SemiAnalysis InferenceX, "${model}, ${scenario}: ${label}"${date ? `, data as of ${date}` : ''}. ${url}`;
}

/** Provenance row under a chart: data date, run log, and export, cite and copy-link actions. */
export function WorkbenchProvenance({ graph, metric }: { graph: RenderableGraph; metric: string }) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const [copied, setCopied] = useState<'cite' | 'link' | null>(null);
  const [open, setOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const { activeHwTypes } = useInferenceFilters();
  const drawn = graph.data.filter((point) => !point.hidden);
  const active = drawn.filter((point) => activeHwTypes.has(String(point.hwKey)));
  // Date comparisons key their curves differently; fall back to every drawn point.
  const visible = active.length > 0 ? active : drawn;
  const { date, runUrl } = latestRun(visible);
  const run = runUrl ? updateRepoUrl(runUrl) : null;
  const systems = rankSeries(visible, graph.model);
  // Preview series carry a "Preview" mark on their line label; one footnote line says what it means.
  const previewGroups = new Map<string, string[]>();
  for (const config of OFFICIAL_PREVIEW_SERIES) {
    const keys = new Set(
      visible
        .filter(
          (point) =>
            isPreviewResult(point) &&
            hardwareKeyMatchesAnyBase(String(point.hwKey), config.baseGpuKeys),
        )
        .map((point) => String(point.hwKey)),
    );
    if (keys.size === 0) continue;
    const copy = config.strings[locale];
    const note =
      locale === 'zh' ? `${copy.title}：${copy.chartDetail}` : `${copy.title}. ${copy.chartDetail}`;
    const labels = systems.filter((s) => keys.has(s.hwKey)).map((s) => s.label);
    previewGroups.set(note, [...(previewGroups.get(note) ?? []), ...labels]);
  }
  const previewNote = [...previewGroups]
    .map(([note, labels]) =>
      locale === 'zh' ? `${labels.join('、')}：${note}` : `${labels.join(', ')}: ${note}`,
    )
    .join(' ');

  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(null), 1600);
    return () => clearTimeout(id);
  }, [copied]);
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const copy = async (kind: 'cite' | 'link') => {
    const text = kind === 'cite' ? citation(graph, metric, date, locale) : window.location.href;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
    } catch {
      setCopied(null);
    }
    track('redesign_provenance_action', { action: kind });
  };

  const exportCsv = () => {
    const header = ['system', 'hw_key', 'precision', 'concurrency', 'x', 'y', 'date', 'run_url'];
    const rows = visible.map((point) =>
      [
        systems.find((s) => s.hwKey === String(point.hwKey))?.label ?? point.hwKey,
        point.hwKey,
        point.precision,
        point.conc,
        point.x,
        point.y,
        point.date,
        point.run_url ? updateRepoUrl(point.run_url) : '',
      ]
        .map(csvCell)
        .join(','),
    );
    const blob = new Blob([[header.join(','), ...rows].join('\n')], { type: 'text/csv' });
    const href = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.download =
      `inferencex-${graph.model}-${graph.sequence}-${metric}${date ? `-${date}` : ''}.csv`
        .toLowerCase()
        .replaceAll(/[^\w.-]+/gu, '-');
    anchor.click();
    URL.revokeObjectURL(href);
    track('redesign_provenance_action', { action: 'csv' });
  };

  const buttonClass =
    'wb-prov-action inline-flex min-h-8 items-center gap-1 rounded-md px-2 text-xs font-medium';
  return (
    <div
      data-wb="provenance"
      data-testid="wb-provenance"
      className="wb-provenance mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t pt-2 text-xs"
    >
      <span className="font-mono tabular-nums">
        <span className="wb-muted">{t.data} </span>
        {date ?? '…'}
      </span>
      {run ? (
        <a
          href={run}
          target="_blank"
          rel="noreferrer"
          className="wb-link inline-flex items-center gap-1"
        >
          {t.run} <ExternalLink className="size-3" aria-hidden />
        </a>
      ) : (
        <span className="wb-muted">{t.noRun}</span>
      )}
      <span className="wb-muted max-sm:hidden">{t.points(visible.length, systems.length)}</span>
      <span className="ml-auto flex flex-wrap items-center gap-1">
        <button type="button" className={buttonClass} onClick={exportCsv}>
          <Download className="size-3.5" aria-hidden />
          {t.csv}
        </button>
        <button type="button" className={buttonClass} onClick={() => copy('cite')}>
          {copied === 'cite' ? (
            <Check className="size-3.5" aria-hidden />
          ) : (
            <Quote className="size-3.5" aria-hidden />
          )}
          {copied === 'cite' ? t.copied : t.cite}
        </button>
        <button type="button" className={buttonClass} onClick={() => copy('link')}>
          {copied === 'link' ? (
            <Check className="size-3.5" aria-hidden />
          ) : (
            <Link2 className="size-3.5" aria-hidden />
          )}
          {copied === 'link' ? t.copied : t.copyLink}
        </button>
        <button
          type="button"
          data-testid="wb-run-details-toggle"
          className={buttonClass}
          aria-expanded={open}
          onClick={() => {
            setOpen(true);
            track('redesign_provenance_action', { action: 'details' });
          }}
        >
          {t.details}
        </button>
      </span>
      {previewNote && (
        <p data-testid="wb-preview-note" className="wb-muted w-full text-2xs">
          <span className="wb-preview-mark mr-1.5 rounded px-1 py-px font-semibold">
            {t.preview}
          </span>
          {previewNote}
        </p>
      )}
      {open && (
        <div className="fixed inset-0 z-[72]" data-testid="wb-run-details">
          <button
            type="button"
            tabIndex={-1}
            aria-hidden
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-black/40"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t.detailsTitle}
            className="wb-slideover absolute inset-y-0 right-0 flex w-full max-w-md flex-col gap-4 overflow-y-auto border-l p-5 text-sm"
          >
            <div className="flex items-center justify-between">
              <p className="text-base font-semibold">{t.detailsTitle}</p>
              <button
                ref={closeRef}
                type="button"
                onClick={() => setOpen(false)}
                aria-label={t.close}
                className="wb-icon-button flex size-9 items-center justify-center rounded-full"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>
            <dl className="grid grid-cols-[6rem_minmax(0,1fr)] gap-x-3 gap-y-2">
              <dt className="wb-muted">{t.chart}</dt>
              <dd>
                {getModelLabel(graph.model as Model)} ·{' '}
                {getScenarioLabel(graph.sequence as Scenario, locale)} ·{' '}
                {metricLabel(graph.chartDefinition, metric, locale)}
              </dd>
              <dt className="wb-muted">{t.data}</dt>
              <dd className="font-mono">{date ?? '…'}</dd>
              <dt className="wb-muted">{t.run}</dt>
              <dd className="min-w-0 break-all">
                {run ? (
                  <a href={run} target="_blank" rel="noreferrer" className="wb-link">
                    {run.replace(/^https:\/\/github\.com\//u, '')}
                  </a>
                ) : (
                  t.noRun
                )}
              </dd>
            </dl>
            <div>
              <p className="mb-1 font-semibold">{t.systems}</p>
              <ol className="font-mono text-xs">
                {systems.map((entry) => (
                  <li
                    key={entry.hwKey}
                    className="flex justify-between gap-3 border-b py-1 wb-line"
                  >
                    <span className="truncate font-sans">{entry.label}</span>
                    <span className="wb-muted shrink-0">{entry.points}</span>
                  </li>
                ))}
              </ol>
            </div>
            <div>
              <p className="mb-1 font-semibold">{t.citeTitle}</p>
              <p className="wb-code rounded-md p-2 font-mono text-xs break-words">
                {citation(graph, metric, date, locale)}
              </p>
            </div>
            <Link
              href={localePath(`${AGENTX_ROUTE.path}/methodology`, locale)}
              prefetch={false}
              className="wb-link font-medium"
            >
              {t.method} →
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
