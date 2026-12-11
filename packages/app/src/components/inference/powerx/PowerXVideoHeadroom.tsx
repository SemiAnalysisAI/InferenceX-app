'use client';

import { useMemo } from 'react';

import type { InferenceData } from '@/components/inference/types';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { useLocale } from '@/lib/i18n/use-locale';
import {
  videoDeploymentLabel,
  videoHeadroomRows,
  type VideoHeadroomRow,
} from '@/lib/power/video-powerx';

import { PowerBasisPill } from './PowerBasisPill';

const STRINGS = {
  en: {
    title: 'Headroom and Sizing per Deployment',
    deployment: 'Deployment',
    avg: 'Avg W',
    avgPct: 'Avg % TDP',
    peak: 'Peak W',
    peakPct: 'Peak % TDP',
    headroom: 'Headroom',
    limit: 'Enforced limit W',
    sizing: 'GPUs per GW vs rating',
    note: 'GPU board power only, per GPU. Peak is the highest aggregate GPU draw the run observed ÷ its GPUs; VideoGenX runs publish the average and this peak, not the P90 token runs use, so headroom = 1 − peak / TDP. Sizing compares GPUs per GW of GPU power sized at the observed peak with sizing at the TDP rating; CPU, servers, network and cooling are not measured and not included. Not a recommendation to oversubscribe without power capping.',
    empty: 'No deployment in this view has valid measured GPU power and a TDP rating.',
  },
  zh: {
    title: '各部署的功耗余量与容量规划',
    deployment: '部署',
    avg: '平均 W',
    avgPct: '平均 TDP 占比',
    peak: '峰值 W',
    peakPct: '峰值 TDP 占比',
    headroom: '余量',
    limit: '强制功耗上限 W',
    sizing: '每 GW GPU 数（相对额定值）',
    note: '仅含 GPU 板卡功耗，按每 GPU 计。峰值为运行中观测到的最高 GPU 总功耗 ÷ GPU 数；VideoGenX 运行只公布平均功耗与该峰值，没有 token 运行使用的 P90，因此余量 = 1 − 峰值 / TDP。容量规划比较按观测峰值与按 TDP 额定值规划时每 GW GPU 功耗可容纳的 GPU 数；CPU、服务器、网络与散热未测量，也未计入。这并不建议在没有功耗封顶的情况下超额配置。',
    empty: '当前视图中没有部署同时具备有效的 GPU 实测功耗与 TDP 额定值。',
  },
} as const;

type Strings = (typeof STRINGS)[keyof typeof STRINGS];

const int = (value: number) => Math.round(value).toLocaleString('en-US');
const pct = (value: number) => `${Math.round(value)}%`;
/** A signed whole percent; one that rounds to zero reads 0%, never +0% or −0%. */
export const signed = (value: number) => {
  const whole = Math.round(Math.abs(value));
  return whole === 0 ? '0%' : `${value > 0 ? '+' : '−'}${whole}%`;
};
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
    numberColumn(t.avgPct, (row) => row.avgPercentTdp, pct),
    numberColumn(t.peak, (row) => row.peakWatts, int, true),
    numberColumn(t.peakPct, (row) => row.peakPercentTdp, pct),
    numberColumn(t.headroom, (row) => row.headroomPercent, pct),
    numberColumn(t.limit, (row) => row.enforcedLimitWatts, int),
    numberColumn(t.sizing, (row) => row.sizingGainPercent, signed),
  ] satisfies DataTableColumn<VideoHeadroomRow>[];
}

/**
 * The video scenario's Headroom under Power draw as % of TDP: per deployment, its average and
 * observed peak GPU draw against the TDP rating, the headroom left and what sizing at the peak
 * would fit per GW. GPU-only, read from History; the token table's P90-by-interactivity grid
 * has no counterpart here.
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
          tableClassName="min-w-[48rem] text-xs"
        />
      )}
      <p className="text-xs text-muted-foreground">{t.note}</p>
    </section>
  );
}
