'use client';

import * as d3 from 'd3';
import { ChartButtons } from '@/components/ui/lazy-chart-buttons';
import { type CSSProperties, Fragment, useEffect, useId, useState } from 'react';

import { WidgetFrame, type WidgetProps } from '@/components/tutorial/widget-chrome';
import { Stat } from '@/components/ui/stat';
import { useIsCoarsePointer } from '@/hooks/useMediaQuery';
import { track } from '@/lib/analytics/analytics';
import { generateVendorColors } from '@/lib/charts/dynamic-colors';
import { FloatingTooltip } from '@/lib/d3-chart/floating-tooltip';
import { CHART_TYPE } from '@/lib/d3-chart/typography';
import { cn } from '@/lib/shared/utils';
import type { ReferencePsnrEvidence } from '@/lib/video/reference-psnr-evidence';
import {
  EXAMPLE_BAND,
  referencePsnrRange,
  referencePsnrRow,
  referencePsnrSpread,
} from '@/lib/video/reference-psnr-summary';

import { hardwareLabel } from '../hardware';
import type { ReferencePsnrScore } from '../quality-method';

const STRINGS = {
  en: {
    title: (from: number, to: number) =>
      `Lossless clips alone score ${from} to ${to} dB against the Diffusers reference`,
    titleWithoutScores: 'PSNR against the official Diffusers reference, lossless clips only',
    measured: 'Measured',
    band: (cutoff: number) => `A ${cutoff} dB cut-off would fail these lossless clips`,
    median: (value: string) => `median ${value} dB`,
    axis: 'PSNR against the official Diffusers reference (dB) · right is closer to the reference',
    failing: (count: number, total: number) => `${count} of ${total}`,
    wouldFail: (hardware: string, cutoff: number) =>
      `${hardware} lossless clips a ${cutoff} dB cut-off would fail`,
    spread: 'From the lowest to the highest lossless clip',
    source: 'Lossless SGLang, four GPUs, no lossy optimization. Every decoded frame is scored.',
    run: (runId: string) => `Run ${runId}`,
    unavailable: 'Published scores are unavailable right now. Reload the page to try again.',
    table: (count: number) => `All ${count} scores`,
    prompt: 'Prompt',
  },
  zh: {
    title: (from: number, to: number) =>
      `单是无损视频，与 Diffusers 参考视频比较的 PSNR 就横跨 ${from}–${to} dB`,
    titleWithoutScores: '与官方 Diffusers 参考视频比较的 PSNR，仅含无损视频',
    measured: '实测',
    band: (cutoff: number) => `以 ${cutoff} dB 为分档线，这些无损视频都会被判不合格`,
    median: (value: string) => `中位数 ${value} dB`,
    axis: '与官方 Diffusers 参考视频比较的 PSNR（dB）· 越靠右越接近参考视频',
    failing: (count: number, total: number) => `${count} 条（共 ${total} 条）`,
    wouldFail: (hardware: string, cutoff: number) =>
      `若以 ${cutoff} dB 为分档线，${hardware} 上会被判不合格的无损视频`,
    spread: '无损视频中最低分与最高分的差距',
    source: 'SGLang 无损配置，4 张 GPU，未开启任何有损优化，逐帧比较全部解码画面。',
    run: (runId: string) => `运行 ${runId}`,
    unavailable: '暂时无法读取已发布的分数，请刷新页面重试。',
    table: (count: number) => `全部 ${count} 个分数`,
    prompt: 'Prompt',
  },
} as const;

const DOT = 'video-quality-guide-psnr-dot';
const CHART_ID = 'video-quality-reference-psnr';
const ROW_HEIGHT = 76;
const BAND_LABEL_HEIGHT = 22;
const AXIS_HEIGHT = 28;
/** Unused x at each end, in percent, so the end tick labels are not clipped. */
const PAD = 2;
/** Beeswarm lanes above and below a row's centre line, in lane steps. */
const LANES = [0, -1, 1, -2, 2, -3, 3] as const;
const LANE_PX = 10;

interface Dot extends ReferencePsnrScore {
  lane: number;
}

interface Row {
  hardwareKey: string;
  label: string;
  median: number;
  dots: Dot[];
}

/** Each score's lane: the first in which no earlier dot sits within `gap` dB. */
function swarm(scores: readonly ReferencePsnrScore[], gap: number): Dot[] {
  const placed: Dot[] = [];
  for (const score of scores.toSorted((a, b) => a.psnrDb - b.psnrDb)) {
    const lane =
      LANES.find(
        (candidate) =>
          !placed.some((dot) => dot.lane === candidate && score.psnrDb - dot.psnrDb < gap),
      ) ?? 0;
    placed.push({ ...score, lane });
  }
  return placed;
}

type Hardware = NonNullable<ReferencePsnrEvidence['hardware']>;

/** A GPU's site-palette colour for both themes, resolved in CSS so the server render matches either. */
function hueStyle(hardware: Hardware, hardwareKey: string): CSSProperties {
  const keys = hardware.map((lead) => lead.hardwareKey);
  return {
    '--hw-light': generateVendorColors(keys, 'light')[hardwareKey],
    '--hw-dark': generateVendorColors(keys, 'dark')[hardwareKey],
  } as CSSProperties;
}
const HUE_CLASS = '[--hw:var(--hw-light)] dark:[--hw:var(--hw-dark)]';

const scoreLabel = (value: number) => value.toFixed(1);
/** Per-clip scores keep two decimals, so 16.96 and 17.02 read apart around the cut-off. */
const clipScoreLabel = (value: number) => value.toFixed(2);

interface Active {
  prompt: string;
  x: number;
  y: number;
}

/** The hovered or tapped clip, anchored at its dot's centre in viewport coordinates. */
function activeAt(dot: Element, prompt: string): Active {
  const box = dot.getBoundingClientRect();
  return { prompt, x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

/**
 * The guide's opening chart: every lossless clip of the pinned run, one strip per GPU, against
 * an example 10–17 dB cut-off. Hovering a clip rings the same prompt on the other GPU.
 */
export function ReferencePsnrWidget({
  locale,
  alt,
  evidence,
}: WidgetProps & { evidence: ReferencePsnrEvidence }) {
  const t = STRINGS[locale];
  const [active, setActive] = useState<Active | null>(null);
  const touch = useIsCoarsePointer();
  const shown = active !== null;
  // A tapped clip's tooltip has no pointer to leave it: a tap elsewhere, a scroll or Escape closes it.
  useEffect(() => {
    if (!touch || !shown) return undefined;
    const close = () => setActive(null);
    const onPointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Element && event.target.closest(`[data-testid="${DOT}"]`)))
        close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', close, { passive: true, capture: true });
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', close, { capture: true });
    };
  }, [touch, shown]);
  const hardware = evidence.hardware;
  // The finding, read off the plotted scores.
  const range = hardware && referencePsnrRange(hardware);
  const title = range ? t.title(range.from, range.to) : t.titleWithoutScores;
  const runUrl = `https://github.com/SemiAnalysisAI/InferenceX/actions/runs/${evidence.runId}`;
  const filename = `${CHART_ID}-${evidence.runId}`;
  const chartId = `${CHART_ID}-${useId().replaceAll(/[^a-zA-Z0-9_-]/gu, '')}`;

  return (
    <WidgetFrame scope="video" name="reference-psnr" alt={alt}>
      <figure id={chartId} data-export-width="live" className="m-0">
        <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="font-medium">{title}</span>
          <span className="pill pill-px-2 pill-py-0.5 border border-border/60 text-xs text-muted-foreground">
            {t.measured}
          </span>
          {hardware && (
            <ChartButtons
              chartId={chartId}
              analyticsChart={CHART_ID}
              analyticsPrefix="video_quality_guide"
              exportFileName={filename}
              className="ml-auto mb-0"
              hideZoomReset
              mobileVisible
              onExportCsv={async () => {
                const { exportToCsv } = await import('@/lib/export/csv-export');
                exportToCsv(
                  filename,
                  ['run_id', 'hardware', 'case_id', 'prompt', 'psnr_db'],
                  hardware.flatMap(({ hardwareKey, scores }) =>
                    scores.map(({ caseId, prompt, psnrDb }) => [
                      evidence.runId,
                      hardwareKey,
                      caseId,
                      prompt,
                      psnrDb,
                    ]),
                  ),
                );
              }}
            />
          )}
        </div>
        {hardware ? (
          <Strip locale={locale} hardware={hardware} active={active} onActive={setActive} />
        ) : (
          <p
            role="status"
            data-testid="video-quality-guide-psnr-unavailable"
            style={{ height: BAND_LABEL_HEIGHT + 2 * ROW_HEIGHT + AXIS_HEIGHT + 20 }}
            className="flex items-center rounded-lg bg-muted/30 px-4 text-sm text-muted-foreground"
          >
            {t.unavailable}
          </p>
        )}
        <figcaption className="mt-3 text-xs text-muted-foreground">
          <a
            href={runUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-mono underline underline-offset-2 hover:text-foreground"
            onClick={() => track('video_quality_guide_run_opened')}
          >
            {t.run(evidence.runId)}
          </a>
          {' · '}
          {t.source}
        </figcaption>
      </figure>
      <div className="max-h-0 overflow-hidden" aria-hidden="true">
        <div id={`${chartId}-export`} className="p-4" />
      </div>
      {hardware && <Scores locale={locale} hardware={hardware} />}
    </WidgetFrame>
  );
}

function Strip({
  locale,
  hardware,
  active,
  onActive,
}: {
  locale: WidgetProps['locale'];
  hardware: Hardware;
  active: Active | null;
  onActive: (next: Active | null) => void;
}) {
  const t = STRINGS[locale];
  const all = hardware.flatMap((lead) => lead.scores.map((score) => score.psnrDb));
  const lo = Math.min(EXAMPLE_BAND.from, 2 * Math.floor(Math.min(...all) / 2));
  const hi = Math.max(30, 2 * Math.ceil(Math.max(...all) / 2));
  const x = (value: number) => PAD + ((value - lo) / (hi - lo)) * (100 - 2 * PAD);
  const pct = (value: number) => `${x(value)}%`;
  const ticks = d3.range(lo, hi + 1, 2);
  const rows: Row[] = hardware.map((lead) => ({
    hardwareKey: lead.hardwareKey,
    label: hardwareLabel(lead.hardwareKey),
    median: referencePsnrRow(lead).medianDb ?? 0,
    // Dots closer than 3.5 % of the axis share no lane; about 0.7 dB on a 20 dB axis.
    dots: swarm(lead.scores, (hi - lo) * 0.035),
  }));
  const band = (
    <>
      <rect
        x={pct(lo)}
        width={`${x(EXAMPLE_BAND.to) - x(lo)}%`}
        y={0}
        height="100%"
        fill="var(--warning)"
        fillOpacity={0.12}
      />
      <line
        x1={pct(EXAMPLE_BAND.to)}
        x2={pct(EXAMPLE_BAND.to)}
        y1={0}
        y2="100%"
        stroke="var(--warning)"
        strokeWidth={1.2}
        strokeDasharray="4 3"
      />
    </>
  );
  const grid = ticks.map((tick) => (
    <line
      key={tick}
      x1={pct(tick)}
      x2={pct(tick)}
      y1={0}
      y2="100%"
      stroke="var(--border)"
      strokeOpacity={0.5}
    />
  ));

  return (
    <div
      className="grid grid-cols-[4.5rem_minmax(0,1fr)] sm:grid-cols-[6.5rem_minmax(0,1fr)]"
      // A touch pointer leaves on lift; its tooltip stays until the reader taps or scrolls elsewhere.
      onPointerLeave={(event) => {
        if (event.pointerType !== 'touch') onActive(null);
      }}
    >
      <span />
      {/* HTML text, so the band label wraps inside the strip on narrow screens. */}
      <div aria-hidden="true" className="relative" style={{ minHeight: BAND_LABEL_HEIGHT }}>
        <svg width="100%" height="100%" className="absolute inset-0 block">
          {band}
        </svg>
        <p
          style={{ paddingLeft: `${x(lo) + 0.8}%` }}
          className="relative py-1 text-2xs leading-3.5 font-semibold text-warning"
          data-testid="video-quality-guide-psnr-band-label"
        >
          {t.band(EXAMPLE_BAND.to)}
        </p>
      </div>
      {rows.map((row) => (
        <Fragment key={row.hardwareKey}>
          <div
            style={hueStyle(hardware, row.hardwareKey)}
            className={cn(HUE_CLASS, 'flex flex-col justify-center pr-3 text-right')}
          >
            <span className="text-sm font-semibold text-(--hw)">{row.label}</span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {t.median(scoreLabel(row.median))}
            </span>
          </div>
          <svg
            aria-hidden="true"
            width="100%"
            height={ROW_HEIGHT}
            style={hueStyle(hardware, row.hardwareKey)}
            className={cn(HUE_CLASS, 'block')}
            data-testid="video-quality-guide-psnr-row"
          >
            {band}
            {grid}
            <line
              x1={pct(row.median)}
              x2={pct(row.median)}
              y1={6}
              y2={ROW_HEIGHT - 6}
              stroke="var(--foreground)"
              strokeOpacity={0.7}
              strokeWidth={1.4}
              strokeDasharray="3 2"
            />
            {row.dots.map((dot) => {
              const on = active?.prompt === dot.prompt;
              return (
                <g
                  key={dot.prompt}
                  data-testid={DOT}
                  opacity={active && !on ? 0.35 : 1}
                  className="cursor-pointer"
                  onPointerEnter={(event) => onActive(activeAt(event.currentTarget, dot.prompt))}
                  onClick={(event) => {
                    onActive(activeAt(event.currentTarget, dot.prompt));
                    track('video_quality_guide_psnr_point', {
                      gpu: row.hardwareKey,
                      value: dot.caseId ?? dot.prompt,
                    });
                  }}
                >
                  <circle
                    cx={pct(dot.psnrDb)}
                    cy={ROW_HEIGHT / 2 + dot.lane * LANE_PX}
                    r={9}
                    fill="transparent"
                  />
                  <circle
                    cx={pct(dot.psnrDb)}
                    cy={ROW_HEIGHT / 2 + dot.lane * LANE_PX}
                    r={on ? 6.5 : 5}
                    fill="var(--hw)"
                    fillOpacity={0.85}
                    stroke={on ? 'var(--foreground)' : 'var(--background)'}
                    strokeWidth={on ? 2 : 1.2}
                  />
                </g>
              );
            })}
          </svg>
        </Fragment>
      ))}
      <span />
      {/* On a phone the end labels are wider than the axis padding, so they may overhang it. */}
      <svg aria-hidden="true" width="100%" height={AXIS_HEIGHT} className="block overflow-visible">
        <line x1={pct(lo)} x2={pct(hi)} y1={0.5} y2={0.5} stroke="var(--border)" />
        {ticks.map((tick) => (
          <text
            key={tick}
            x={pct(tick)}
            y={18}
            textAnchor="middle"
            fontSize={CHART_TYPE.axisLabel}
            fill="var(--muted-foreground)"
            // Every other label below 640 px, so phone-width labels never touch.
            className={(tick - lo) % 4 === 0 ? undefined : 'max-sm:hidden'}
          >
            {tick}
          </text>
        ))}
      </svg>
      <span />
      <p className="min-h-5 text-center text-xs break-keep text-muted-foreground">{t.axis}</p>
      {/* A fresh tooltip per clip is placed before its first paint, so it never shifts. */}
      {active && <PsnrTooltip key={active.prompt} active={active} hardware={hardware} />}
    </div>
  );
}

function PsnrTooltip({ active, hardware }: { active: Active; hardware: Hardware }) {
  const matches = hardware.flatMap((lead) => {
    const score = lead.scores.find((item) => item.prompt === active.prompt);
    return score ? [{ hardwareKey: lead.hardwareKey, score }] : [];
  });
  const caseId = matches[0]?.score.caseId;
  return (
    <FloatingTooltip
      role="status"
      x={active.x}
      y={active.y}
      className="w-64 text-xs"
      data-testid="video-quality-guide-psnr-tooltip"
    >
      {caseId && <p className="font-mono font-semibold text-foreground">{caseId}</p>}
      <p className="mt-0.5 line-clamp-3 text-muted-foreground">{active.prompt}</p>
      <dl className="mt-2 grid grid-cols-[auto_auto] justify-start gap-x-4 gap-y-0.5">
        {matches.map(({ hardwareKey, score }) => (
          <Fragment key={hardwareKey}>
            <dt
              style={hueStyle(hardware, hardwareKey)}
              className={cn(HUE_CLASS, 'font-semibold text-(--hw)')}
            >
              {hardwareLabel(hardwareKey)}
            </dt>
            <dd className="m-0 font-mono text-foreground tabular-nums">
              {clipScoreLabel(score.psnrDb)} dB
            </dd>
          </Fragment>
        ))}
      </dl>
    </FloatingTooltip>
  );
}

/** The stat tiles and the full score table, both computed from the published scores. */
function Scores({ locale, hardware }: { locale: WidgetProps['locale']; hardware: Hardware }) {
  const t = STRINGS[locale];
  const all = hardware.flatMap((lead) => lead.scores);
  const spread = referencePsnrSpread(hardware);
  const prompts = [...new Set(all.map((score) => score.prompt))]
    .map((prompt) => {
      const row = hardware.map((lead) => lead.scores.find((score) => score.prompt === prompt));
      return {
        prompt,
        caseId: row.find(Boolean)?.caseId ?? null,
        row,
        mean: d3.mean(row, (score) => score?.psnrDb) ?? 0,
      };
    })
    .toSorted((a, b) => a.mean - b.mean);

  return (
    <>
      {/* Three across only from 768 px: a narrower tile cannot hold "20 条（共 20 条）" at this size. */}
      <dl className="mt-5 grid gap-3 md:grid-cols-3">
        {hardware.map(referencePsnrRow).map((row) => (
          <Stat
            key={row.hardwareKey}
            boxed
            valueFirst
            size="lg"
            style={hueStyle(hardware, row.hardwareKey)}
            className={HUE_CLASS}
            valueClassName="text-(--hw)"
            label={t.wouldFail(hardwareLabel(row.hardwareKey), EXAMPLE_BAND.to)}
            value={t.failing(row.belowExampleCutoff, row.clips)}
          />
        ))}
        <Stat
          boxed
          valueFirst
          size="lg"
          label={t.spread}
          value={spread === null ? '–' : `${scoreLabel(spread)} dB`}
        />
      </dl>
      <details
        className="group/scores mt-4 rounded-lg border border-border/40"
        onToggle={(event) => {
          if (event.currentTarget.open) track('video_quality_guide_scores_opened');
        }}
      >
        <summary className="flex min-h-11 cursor-pointer list-none items-center px-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
          {t.table(all.length)}
        </summary>
        <div className="max-h-96 overflow-auto border-t border-border/40">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-background text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2 text-left font-medium">
                  {t.prompt}
                </th>
                {hardware.map((lead) => (
                  <th
                    key={lead.hardwareKey}
                    scope="col"
                    className="px-3 py-2 text-right font-medium"
                  >
                    {hardwareLabel(lead.hardwareKey)} (dB)
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {prompts.map(({ prompt, caseId, row }) => (
                <tr key={prompt} className="border-t border-border/30">
                  <th
                    scope="row"
                    title={prompt}
                    className="max-w-48 truncate px-3 py-1.5 text-left font-mono font-normal"
                  >
                    {caseId ?? prompt}
                  </th>
                  {row.map((score, index) => (
                    <td
                      key={hardware[index].hardwareKey}
                      className={cn(
                        'px-3 py-1.5 text-right font-mono tabular-nums',
                        score && score.psnrDb < EXAMPLE_BAND.to && 'text-warning',
                      )}
                    >
                      {score ? clipScoreLabel(score.psnrDb) : '–'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}
