'use client';

import { useMemo } from 'react';

import type { InferenceData } from '@/components/inference/types';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { useLocale } from '@/lib/i18n/use-locale';
import { formatGain, SIZING_DEFAULT_HEADROOM } from '@/lib/power/gw-sizing';
import {
  videoDeploymentLabel,
  videoHeadroomRows,
  type VideoHeadroomRow,
} from '@/lib/power/video-powerx';

import { PowerBasisPill } from './PowerBasisPill';

const STRINGS = {
  en: {
    title: 'Headroom by Deployment',
    deployment: 'Deployment',
    avg: 'Avg W',
    peak: 'Peak W',
    pct: '% TDP (peak)',
    headroom: 'Headroom',
    sizing: 'GPUs per GW vs TDP',
    note: `Video runs publish an average and a peak, not a P90, so headroom = 1 − peak / TDP and GPUs per GW size each GPU at its peak plus ${SIZING_DEFAULT_HEADROOM}%.`,
    empty: 'No deployment in this view has valid measured GPU power and a TDP rating.',
  },
  zh: {
    title: '各部署的功耗余量',
    deployment: '部署',
    avg: '平均 W',
    peak: '峰值 W',
    pct: 'TDP 占比（峰值）',
    headroom: '余量',
    sizing: '每 GW GPU 数（相对 TDP）',
    note: `视频运行只公布平均功耗与峰值，没有 P90，因此余量 = 1 − 峰值 / TDP，每 GW GPU 数按每块 GPU 的峰值加 ${SIZING_DEFAULT_HEADROOM}% 规划。`,
    empty: '当前视图中没有部署同时具备有效的 GPU 实测功耗与 TDP 额定值。',
  },
} as const;

type Strings = (typeof STRINGS)[keyof typeof STRINGS];

const int = (value: number) => Math.round(value).toLocaleString('en-US');
const pct = (value: number) => `${Math.round(value)}%`;
const dash = <span className="text-muted-foreground/60">—</span>;

function numberColumn(
  header: string,
  value: (row: VideoHeadroomRow) => number | null,
  format: (value: number) => string,
  pill = false,
): DataTableColumn<VideoHeadroomRow> {
  return {
    header,
    headerContent: pill ? (
      <>
        {header}
        <PowerBasisPill tag="gpu" />
      </>
    ) : undefined,
    align: 'right',
    className: 'whitespace-nowrap',
    sortValue: (row) => value(row) ?? Number.NEGATIVE_INFINITY,
    cell: (row) => {
      const v = value(row);
      return v === null ? dash : format(v);
    },
  };
}

function columns(t: Strings, label: (row: VideoHeadroomRow) => string) {
  return [
    {
      header: t.deployment,
      pinned: true,
      className: 'whitespace-nowrap',
      sortValue: label,
      cell: label,
    },
    numberColumn(t.avg, (row) => row.avgWatts, int, true),
    numberColumn(t.peak, (row) => row.peakWatts, int, true),
    numberColumn(t.pct, (row) => row.peakPercentTdp, pct),
    numberColumn(t.headroom, (row) => row.headroomPercent, pct),
    numberColumn(t.sizing, (row) => row.sizingGainPercent, formatGain),
  ] satisfies DataTableColumn<VideoHeadroomRow>[];
}

/**
 * The video Headroom under Power Draw as % of TDP: one row per deployment, because a video
 * deployment is one point on its GPU's line with no interactivity to read the token grid at.
 */
export function PowerXVideoHeadroom({ points }: { points: readonly InferenceData[] }) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const rows = useMemo(() => videoHeadroomRows(points), [points]);
  const labels = useMemo(
    () =>
      new Map(
        points.flatMap((p) => (p.video ? [[p.video.key, videoDeploymentLabel(p, locale)]] : [])),
      ),
    [points, locale],
  );
  const label = (row: VideoHeadroomRow) => labels.get(row.key) ?? row.hwKey;
  return (
    <section className="mt-4 min-w-0 space-y-2 px-1" data-testid="powerx-video-headroom">
      <h3 className="text-sm font-medium">{t.title}</h3>
      {rows.length === 0 ? (
        <EmptyState bare className="py-4 text-xs" data-testid="powerx-video-headroom-empty">
          {t.empty}
        </EmptyState>
      ) : (
        // One row per deployment, several per GPU, so unlike the per-chip token table it is
        // not height-capped: every deployment the chart draws stays in view.
        <DataTable
          data={rows}
          columns={columns(t, label)}
          testId="powerx-video-headroom-table"
          analyticsPrefix="powerx_video_headroom"
          searchable={false}
          columnPresets={false}
          paginated={false}
          rowAttributes={(row) => ({
            'data-testid': 'powerx-video-headroom-row',
            'data-key': row.key,
          })}
          tableClassName="min-w-[36rem] text-xs"
        />
      )}
      <p className="text-xs text-muted-foreground">{t.note}</p>
    </section>
  );
}
