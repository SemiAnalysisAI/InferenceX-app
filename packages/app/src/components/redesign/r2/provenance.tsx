'use client';

import { useEffect, useState } from 'react';

import { useInferenceData, useInferenceFilters } from '@/components/inference/InferenceContext';
import type { Locale } from '@/lib/i18n/i18n';
import { getDisplayLabel } from '@/lib/shared/utils';
import { getHardwareConfig } from '@/lib/catalog/constants';

import { CuratedSwitch } from './curator';
import { useCuratedSeries } from './curated-store';

const STRINGS = {
  en: {
    data: 'Data',
    run: 'Run log',
    export: 'Export',
    cite: 'Cite',
    copy: 'Copy link',
    copied: 'Copied',
    preview: 'Preview',
    previewNote: 'Preview series may change as validation continues.',
    series: (drawn: number, total: number) => `${drawn} of ${total} series`,
  },
  zh: {
    data: '数据日期',
    run: '运行日志',
    export: '导出',
    cite: '引用',
    copy: '复制链接',
    copied: '已复制',
    preview: '预览',
    previewNote: '预览数据可能随验证推进而调整。',
    series: (drawn: number, total: number) => `${drawn} / ${total} 条曲线`,
  },
} as const;

function findExportButton(): HTMLElement | null {
  const button = document.querySelector<HTMLElement>('[data-testid="export-button"]');
  return button && button.offsetParent !== null ? button : null;
}

/** Date, run link, export, cite and copy-link under the chart. Every value is the one on screen. */
export function ProvenanceRow({ locale }: { locale: Locale }) {
  const t = STRINGS[locale];
  const filters = useInferenceFilters();
  const { availableRuns, selectionPoints } = useInferenceData();
  const { drawn, total } = useCuratedSeries();
  const [copied, setCopied] = useState<'link' | 'cite' | null>(null);
  const [preview, setPreview] = useState(false);

  const run = availableRuns?.[filters.selectedRunId];
  const date = run?.runDate ?? filters.selectedRunDate ?? selectionPoints[0]?.date ?? '';
  const model = getDisplayLabel(getHardwareConfig(filters.selectedModel));

  useEffect(() => {
    // The plot's own preview notes collapse into the marker in this row.
    const notes = [...document.querySelectorAll<HTMLElement>('[role="note"][aria-label]')];
    setPreview(notes.some((note) => /preview|预览/i.test(note.getAttribute('aria-label') ?? '')));
  }, [selectionPoints.length]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(null), 1800);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async (kind: 'link' | 'cite') => {
    const url = window.location.href;
    const text =
      kind === 'link' ? url : `${model} — InferenceX (SemiAnalysis), run ${date}. ${url}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
    } catch {
      setCopied(null);
    }
  };

  return (
    <div data-r2="provenance">
      <span data-r2="provenance-date">
        {t.data} <time dateTime={date}>{date}</time>
      </span>
      {run?.runUrl ? (
        <a href={run.runUrl} target="_blank" rel="noreferrer" data-r2="provenance-link">
          {t.run} ↗
        </a>
      ) : null}
      <button
        type="button"
        onClick={() => findExportButton()?.click()}
        data-r2="provenance-action"
        title={locale === 'zh' ? '图表的导出菜单' : 'The chart export menu'}
      >
        {t.export}
      </button>
      <button type="button" onClick={() => copy('cite')} data-r2="provenance-action">
        {copied === 'cite' ? t.copied : t.cite}
      </button>
      <button type="button" onClick={() => copy('link')} data-r2="provenance-action">
        {copied === 'link' ? t.copied : t.copy}
      </button>
      {total > 0 ? (
        <>
          <span data-r2="provenance-count">{t.series(drawn, total)}</span>
          <CuratedSwitch total={total} />
        </>
      ) : null}
      {preview ? (
        <span data-r2="provenance-preview" title={t.previewNote}>
          <b>{t.preview}</b> · {t.previewNote}
        </span>
      ) : null}
    </div>
  );
}
