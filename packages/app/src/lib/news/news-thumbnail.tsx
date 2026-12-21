import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ImageResponse } from 'next/og';
import sharp from 'sharp';

import { MODEL_REGISTRY, SITE_URL } from '@semianalysisai/inferencex-constants';

import { orgAnchorId, QUOTES } from '@/components/quotes/quotes-data';

import { NEWS_TAGS, NEWS_THUMBNAIL_SIZE, type NewsDashboardView, type NewsEntry } from './news';
import { LOGO } from './entries/logos';
import { newsFacets } from './news-facets';

// RSS thumbnail: the title on the left 40%, the chart or quote on the right 60%.

const W = NEWS_THUMBNAIL_SIZE.width;
const H = NEWS_THUMBNAIL_SIZE.height;
const LEFT = 480;
// 37px at 1200px wide is 11.1px in a 360px wide reader card.
const MIN_TEXT = 37;
const LINE = 44;
const PEN = ['#f7b041', '#61c6ff', '#eaebec', '#ff9eba'] as const;
const INK = '#eaebec';
const MUTED = '#c1c9d4';
const MAX_SERIES = 4;

interface ViewPoint {
  x: number;
  y: number;
}

interface ViewSeries {
  hwKey: string;
  label: string;
  points: ViewPoint[];
}

interface InferenceView {
  metric: { key: string; unit: string; direction?: string };
  xAxis: { mode: string; statistic?: string | null };
  series: ViewSeries[];
}

export interface ThumbnailCurve {
  label: string;
  color: string;
  dashed: boolean;
  points: ViewPoint[];
}

export interface ThumbnailChart {
  /** Hardware and framework named in the left panel. */
  meta: string;
  curves: ThumbnailCurve[];
  yUnit: string;
  xLabel: string;
  better: 'upper_left' | 'upper_right';
  /** Shown under the big number when the chart leaves systems out. */
  note?: string;
}

const assets = new Map<string, Promise<Buffer>>();
function load(path: string): Promise<Buffer> {
  let data = assets.get(path);
  if (!data) {
    data = readFile(path).catch((error: unknown) => {
      assets.delete(path);
      throw error;
    });
    assets.set(path, data);
  }
  return data;
}

/**
 * Logos as PNG data URLs, since the renderer reads neither WebP nor every SVG feature. They come
 * from the public site so the function bundle does not trace the whole `public` directory.
 */
async function logoSrc(publicPath: string): Promise<string | null> {
  try {
    const response = await fetch(new URL(publicPath, SITE_URL), {
      next: { revalidate: 86_400 },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const png = await sharp(Buffer.from(await response.arrayBuffer()), { density: 300 })
      .resize(96, 96, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 } })
      .png()
      .toBuffer();
    return `data:image/png;base64,${png.toString('base64')}`;
  } catch {
    return null;
  }
}

/** Splits `Vera Rubin NVL72 (SMG TokenSpeed)` into hardware and framework. */
export function splitSystemLabel(label: string): { hardware: string; framework: string | null } {
  const match = /^(?<hardware>.*?) \((?<framework>.*)\)$/u.exec(label);
  return match?.groups
    ? { hardware: match.groups.hardware, framework: match.groups.framework }
    : { hardware: label, framework: null };
}

/** Leaves out the hardware name when the left panel already shows it. */
export function legendLabel(label: string, panelHardware: string): string {
  const { hardware, framework } = splitSystemLabel(label);
  return hardware === panelHardware && framework ? framework : label;
}

/**
 * Legend names for systems drawn together: just the SKU (`MI355X`, `GB300 NVL72`), unless two
 * systems share a SKU, in which case those keep their framework.
 */
export function skuLegendLabels(labels: readonly string[], panelHardware: string): string[] {
  const hardware = labels.map((label) => splitSystemLabel(label).hardware);
  return labels.map((label, index) =>
    hardware.filter((name) => name === hardware[index]).length > 1
      ? legendLabel(label, panelHardware)
      : hardware[index],
  );
}

/** The title's own multiplier (`58x`, `2.3×`). `MI355X` is a chip, not a multiplier. */
export function titleMultiplier(title: string): string | null {
  const match =
    /(?:^|[\s(])(?<low>\d+(?:\.\d+)?)(?:[x×]?(?: to |-|–)(?<high>\d+(?:\.\d+)?))?[x×](?![\p{L}\d])/iu.exec(
      title,
    );
  if (!match?.groups) return null;
  const { low, high } = match.groups;
  // Keep the whole range from "5x to 6x" so the number does not overstate or understate it.
  return high ? `${low}–${high}×` : `${low}×`;
}

/** `Vera Rubin NVL72 (SMG TokenSpeed)` as `Vera Rubin NVL72 · SMG TokenSpeed`. */
function panelLabel(label: string): string {
  const { hardware, framework } = splitSystemLabel(label);
  return framework ? `${hardware} · ${framework}` : hardware;
}

function shortDate(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

async function loadView(
  view: NewsDashboardView,
  extra: Record<string, string>,
): Promise<InferenceView | null> {
  const query = new URLSearchParams({
    model: view.model,
    scenario: view.sequence ?? 'agentic-traces',
    precisions: view.precision,
    xmode: view.xmode ?? 'interactivity',
    ...extra,
  });
  if (view.engine) query.set('engine', view.engine);
  if (view.metric) query.set('metric', view.metric);
  if (view.spec) query.set('spec', view.spec);
  try {
    // The public read-only API serves the same data the dashboard link opens.
    const response = await fetch(`${SITE_URL}/api/v1/views/inference?${query}`, {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return null;
    return (await response.json()) as InferenceView;
  } catch {
    return null;
  }
}

/** Series keys can carry a spec decoding suffix (`b300_sglang_mtp`). */
function isSystem(hwKey: string, key: string): boolean {
  return hwKey === key || hwKey.startsWith(`${key}_`);
}

/**
 * The series' Pareto frontier, as the dashboard draws it: higher y is better, and higher
 * interactivity or lower end-to-end latency is better.
 */
export function frontierPoints(points: readonly ViewPoint[], e2e: boolean): ViewPoint[] {
  const valid = points
    .filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y))
    .map(({ x, y }) => ({ x, y }))
    .toSorted((a, b) => (e2e ? a.x - b.x : b.x - a.x) || b.y - a.y);
  let best = -Infinity;
  return valid
    .filter((point) => {
      if (point.y <= best) return false;
      best = point.y;
      return true;
    })
    .toSorted((a, b) => a.x - b.x);
}

function sortedPoints(series: ViewSeries, view: InferenceView): ViewPoint[] {
  return frontierPoints(series.points, view.xAxis.mode === 'e2e');
}

function axes(view: InferenceView): Pick<ThumbnailChart, 'yUnit' | 'xLabel' | 'better'> {
  const e2e = view.xAxis.mode === 'e2e';
  const raw = view.xAxis.statistic ?? 'p90';
  const stat = /^p\d+$/u.test(raw) ? raw.toUpperCase() : raw[0].toUpperCase() + raw.slice(1);
  const units: Record<string, string> = {
    tokensPerDollarH: 'tokens/$ TCO',
    tpPerGpu: 'tok/s/GPU',
    tpPerMw: 'tok/s/MW',
  };
  return {
    yUnit: units[view.metric.key] ?? view.metric.unit,
    xLabel: e2e ? `${stat} E2EL (s)` : `${stat} tok/s/user`,
    better: e2e ? 'upper_left' : 'upper_right',
  };
}

function peak(points: ViewPoint[]): number {
  return Math.max(0, ...points.map((point) => point.y));
}

/** Curves for an entry with a dashboard view, or null when it has none or the data is missing. */
export async function newsThumbnailChart(entry: NewsEntry): Promise<ThumbnailChart | null> {
  if (entry.snapshot) {
    const { snapshot } = entry;
    const gpus = snapshot.pinned ? [snapshot.system, ...snapshot.pinned] : null;
    const view = await loadView(snapshot, {
      date: snapshot.date,
      ...(gpus ? { gpus: gpus.join(',') } : {}),
      ...(snapshot.everySetup ? { best: 'false' } : {}),
    });
    const toRows = (data: InferenceView | null) =>
      (data?.series ?? [])
        .map((series) => ({ series, points: sortedPoints(series, data as InferenceView) }))
        .filter(({ points }) => points.length > 0);
    let rows = toRows(view);
    let focus = rows.find(({ series }) => isSystem(series.hwKey, snapshot.system));
    if (view && !focus && !gpus) {
      // The dashboard link pins the featured system even when another setup on its chip is the best.
      focus = toRows(await loadView(snapshot, { date: snapshot.date, gpus: snapshot.system })).find(
        ({ series }) => isSystem(series.hwKey, snapshot.system),
      );
      const chip = snapshot.system.slice(0, snapshot.system.indexOf('_') + 1);
      rows = rows.filter(({ series }) => !series.hwKey.startsWith(chip));
      if (focus) rows.unshift(focus);
    }
    if (!view || !focus) return null;
    const others = rows
      .filter((row) => row !== focus)
      .toSorted((a, b) => peak(b.points) - peak(a.points));
    const shown = [focus, ...others].slice(0, MAX_SERIES);
    const panel = splitSystemLabel(focus.series.label).hardware;
    const names = skuLegendLabels(
      shown.map(({ series }) => series.label),
      panel,
    );
    return {
      ...axes(view),
      meta: panelLabel(focus.series.label),
      curves: shown.map(({ points }, index) => ({
        label: names[index],
        color: PEN[index],
        dashed: index >= 2,
        points,
      })),
      note: rows.length > shown.length ? `${shown.length} of ${rows.length} systems` : undefined,
    };
  }
  if (entry.compare) {
    const { compare } = entry;
    const gpus = (compare.focus ?? compare.gpus).slice(0, MAX_SERIES / 2);
    const side = (date: string, run?: string) =>
      loadView(compare, { gpus: compare.gpus.join(','), ...(run ? { runId: run } : { date }) });
    const [before, after] = await Promise.all([
      side(compare.before, compare.runs?.before),
      side(compare.after, compare.runs?.after),
    ]);
    if (!before || !after) return null;
    const labels = after.series.filter((series) => gpus.some((key) => isSystem(series.hwKey, key)));
    const hardware = [...new Set(labels.map((series) => splitSystemLabel(series.label).hardware))];
    const panel = hardware.length === 1 ? hardware[0] : '';
    const curves: ThumbnailCurve[] = [];
    const named = gpus.map(
      (key) =>
        (
          after.series.find((series) => isSystem(series.hwKey, key)) ??
          before.series.find((series) => isSystem(series.hwKey, key))
        )?.label ?? '',
    );
    const names = skuLegendLabels(named, panel);
    gpus.forEach((key, index) => {
      const now = after.series.find((series) => isSystem(series.hwKey, key));
      const then = before.series.find((series) => isSystem(series.hwKey, key));
      const name = now ?? then;
      if (!name) return;
      const prefix = gpus.length > 1 ? `${names[index]} · ` : '';
      if (now) {
        curves.push({
          label: `${prefix}${shortDate(compare.after)}`,
          color: PEN[index * 2],
          dashed: false,
          points: sortedPoints(now, after),
        });
      }
      if (then) {
        curves.push({
          label: `${prefix}${shortDate(compare.before)}`,
          color: PEN[index * 2 + 1],
          dashed: true,
          points: sortedPoints(then, before),
        });
      }
    });
    const drawn = curves.filter((curve) => curve.points.length > 0);
    if (drawn.length === 0) return null;
    return {
      ...axes(after),
      meta:
        gpus.length === 1 && labels[0]
          ? panelLabel(labels[0].label)
          : panel || hardware.join(' / '),
      curves: drawn,
    };
  }
  return null;
}

function niceStep(span: number, count: number): number {
  const raw = span / Math.max(1, count);
  const power = 10 ** Math.floor(Math.log10(raw));
  const unit = raw / power;
  return (unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 5 ? 5 : 10) * power;
}

function tickStep(min: number, max: number, count: number): number {
  return niceStep(max - min || 1, count);
}

function ticks(min: number, max: number, count: number): number[] {
  const step = tickStep(min, max, count);
  const out: number[] = [];
  for (let value = Math.ceil(min / step) * step; value <= max + step * 1e-9; value += step) {
    out.push(Number(value.toPrecision(12)));
  }
  return out;
}

/** `200M`, `1.5K`; `step` keeps neighbouring ticks distinct. */
export function compactNumber(value: number, step = value): string {
  if (value === 0) return '0';
  const abs = Math.max(Math.abs(value), Math.abs(step));
  const [div, suffix] =
    abs >= 1e9 ? [1e9, 'B'] : abs >= 1e6 ? [1e6, 'M'] : abs >= 1e3 ? [1e3, 'K'] : [1, ''];
  const decimals = Math.min(
    3,
    Math.max(0, -Math.floor(Math.log10(Math.abs(step) / div || 1) + 1e-9)),
  );
  return `${Number((value / div).toFixed(decimals))}${suffix}`;
}

/** Rough DM Sans width, used only to size the legend rows before layout. */
function textWidth(text: string, size: number): number {
  return (
    [...text].reduce((sum, char) => sum + (/[\p{Script=Han}]/u.test(char) ? 1 : 0.56), 0) * size
  );
}

export function legendRows(labels: readonly string[], width: number): number {
  let rows = 1;
  let used = 0;
  for (const label of labels) {
    const item = Math.min(width, 44 + textWidth(label, MIN_TEXT));
    if (used > 0 && used + 24 + item > width) {
      rows += 1;
      used = item;
    } else {
      used += (used > 0 ? 24 : 0) + item;
    }
  }
  return rows;
}

function Chart({ chart, watermark }: { chart: ThumbnailChart; watermark: string | null }) {
  const panelWidth = W - LEFT;
  const pad = 22;
  const legendWidth = panelWidth - pad * 2;
  const rows = legendRows(
    chart.curves.map((curve) => curve.label),
    legendWidth,
  );
  const legendTop = 78;
  const plotTop = legendTop + rows * LINE + 18;
  const plotLeft = 118;
  const plotRight = panelWidth - 34;
  const plotBottom = H - 98;
  const points = chart.curves.flatMap((curve) => curve.points);
  const xs = points.map((point) => point.x);
  const yMax = Math.max(...points.map((point) => point.y)) * 1.05;
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const xPad = (xMax - xMin || 1) * 0.03;
  const x0 = Math.max(0, xMin - xPad);
  const x1 = xMax + xPad;
  const sx = (x: number) => plotLeft + ((x - x0) / (x1 - x0)) * (plotRight - plotLeft);
  const sy = (y: number) => plotBottom - (y / yMax) * (plotBottom - plotTop);
  const yCount = plotBottom - plotTop > 260 ? 4 : 3;
  const yStep = tickStep(0, yMax, yCount);
  const xStep = tickStep(x0, x1, 4);
  const yTicks = ticks(0, yMax, yCount).filter((t) => t <= yMax);
  // Skip an x label that would sit on the y axis labels.
  const xTicks = ticks(x0, x1, 4).filter((t) => t >= x0 && t <= x1 && sx(t) - plotLeft > 30);
  const arrow = chart.better === 'upper_left' ? 'M18 6H6V18M6 6L19 19' : 'M6 6H18V18M18 6L5 19';
  return (
    <div
      style={{
        display: 'flex',
        position: 'absolute',
        left: LEFT,
        top: 0,
        width: panelWidth,
        height: H,
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: pad,
          top: 16,
          fontSize: MIN_TEXT,
          fontWeight: 500,
          color: INK,
        }}
      >
        {chart.yUnit}
      </div>
      <div
        style={{
          position: 'absolute',
          right: pad,
          top: 14,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '2px 16px',
          borderRadius: 24,
          backgroundColor: '#2a2c31',
          fontSize: 28,
          fontWeight: 700,
          color: INK,
        }}
      >
        {chart.better === 'upper_left' && (
          <svg width="30" height="30" viewBox="0 0 24 24">
            <path d={arrow} fill="none" stroke={INK} strokeWidth="2.6" />
          </svg>
        )}
        Better
        {chart.better === 'upper_right' && (
          <svg width="30" height="30" viewBox="0 0 24 24">
            <path d={arrow} fill="none" stroke={INK} strokeWidth="2.6" />
          </svg>
        )}
      </div>
      <div
        style={{
          position: 'absolute',
          left: pad,
          top: legendTop,
          width: legendWidth,
          display: 'flex',
          flexWrap: 'wrap',
          columnGap: 24,
        }}
      >
        {chart.curves.map((curve) => (
          <div
            key={curve.label}
            style={{ display: 'flex', alignItems: 'center', height: LINE, maxWidth: legendWidth }}
          >
            <svg
              width="36"
              height="14"
              viewBox="0 0 36 14"
              style={{ marginRight: 8, flexShrink: 0 }}
            >
              <line
                x1="2"
                y1="7"
                x2="34"
                y2="7"
                stroke={curve.color}
                strokeWidth="4.5"
                strokeDasharray={curve.dashed ? '7 5' : undefined}
              />
            </svg>
            <div
              style={{
                display: 'block',
                fontSize: MIN_TEXT,
                fontWeight: 600,
                color: INK,
                lineClamp: 1,
                maxWidth: legendWidth - 44,
                letterSpacing: -0.5,
              }}
            >
              {curve.label}
            </div>
          </div>
        ))}
      </div>
      <svg
        width={panelWidth}
        height={H}
        viewBox={`0 0 ${panelWidth} ${H}`}
        style={{ position: 'absolute', left: 0, top: 0 }}
      >
        {yTicks.map((tick) => (
          <line
            key={`y${tick}`}
            x1={plotLeft}
            x2={plotRight}
            y1={sy(tick)}
            y2={sy(tick)}
            stroke="#37393e"
            strokeWidth="2"
          />
        ))}
        {xTicks.map((tick) => (
          <line
            key={`x${tick}`}
            x1={sx(tick)}
            x2={sx(tick)}
            y1={plotTop}
            y2={plotBottom}
            stroke="#37393e"
            strokeWidth="2"
          />
        ))}
        <line
          x1={plotLeft}
          x2={plotRight}
          y1={plotBottom}
          y2={plotBottom}
          stroke="#9da4ae"
          strokeWidth="2.5"
        />
        <line
          x1={plotLeft}
          x2={plotLeft}
          y1={plotTop}
          y2={plotBottom}
          stroke="#9da4ae"
          strokeWidth="2.5"
        />
        {chart.curves.map((curve) => (
          <path
            key={`p${curve.label}`}
            d={curve.points
              .map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)} ${sy(p.y).toFixed(1)}`)
              .join(' ')}
            fill="none"
            stroke={curve.color}
            strokeWidth={curve.dashed ? 4.5 : 6}
            strokeDasharray={curve.dashed ? '10 7' : undefined}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}
        {chart.curves.flatMap((curve) =>
          curve.points.map((p, i) => (
            <circle
              key={`c${curve.label}${i}`}
              cx={sx(p.x)}
              cy={sy(p.y)}
              r="6"
              fill={curve.color}
            />
          )),
        )}
      </svg>
      {watermark && (
        <img
          src={watermark}
          alt=""
          width={260}
          height={79}
          style={{
            position: 'absolute',
            left: (plotLeft + plotRight) / 2 - 130,
            top: (plotTop + plotBottom) / 2 - 40,
            opacity: 0.1,
          }}
        />
      )}
      {yTicks.map((tick) => (
        <div
          key={`yl${tick}`}
          style={{
            position: 'absolute',
            right: panelWidth - plotLeft + 10,
            top: sy(tick) - 23,
            fontSize: MIN_TEXT,
            fontWeight: 550,
            color: INK,
          }}
        >
          {compactNumber(tick, yStep)}
        </div>
      ))}
      {xTicks.map((tick) => (
        <div
          key={`xl${tick}`}
          style={{
            position: 'absolute',
            left: sx(tick) - 60,
            width: 120,
            top: plotBottom + 4,
            display: 'flex',
            justifyContent: 'center',
            fontSize: MIN_TEXT,
            fontWeight: 550,
            color: INK,
          }}
        >
          {compactNumber(tick, xStep)}
        </div>
      ))}
      <div
        style={{
          position: 'absolute',
          left: plotLeft,
          width: plotRight - plotLeft,
          top: plotBottom + 46,
          display: 'flex',
          justifyContent: 'center',
          fontSize: MIN_TEXT,
          fontWeight: 550,
          color: INK,
        }}
      >
        {chart.xLabel}
      </div>
    </div>
  );
}

function TextPanel({ eyebrow, body, byline }: { eyebrow: string; body: string; byline?: string }) {
  return (
    <div
      style={{
        position: 'absolute',
        left: LEFT,
        top: 0,
        width: W - LEFT,
        height: H,
        display: 'flex',
        flexDirection: 'column',
        padding: '58px 44px 44px 40px',
      }}
    >
      <div style={{ fontSize: MIN_TEXT, fontWeight: 700, color: '#f7b041', marginBottom: 22 }}>
        {eyebrow}
      </div>
      <div
        style={{
          display: 'block',
          fontSize: 44,
          lineHeight: 1.3,
          color: MUTED,
          lineClamp: byline ? 6 : 8,
        }}
      >
        {body}
      </div>
      {byline && (
        <div
          style={{
            display: 'block',
            marginTop: 'auto',
            fontSize: MIN_TEXT,
            color: INK,
            fontWeight: 700,
            lineClamp: 2,
          }}
        >
          {byline}
        </div>
      )}
    </div>
  );
}

function supporterQuote(entry: NewsEntry) {
  if (entry.tag !== 'supporter' || !entry.href?.startsWith('/quotes#')) return null;
  const anchor = entry.href.slice('/quotes#'.length);
  return QUOTES.find((quote) => orgAnchorId(quote.org) === anchor) ?? null;
}

const MODEL_LOGO: readonly [RegExp, string][] = [
  [/^qwen/iu, LOGO.qwen],
  [/^deepseek/iu, LOGO.deepseek],
  [/^kimi/iu, LOGO.kimi],
  [/^glm/iu, LOGO.zai],
  [/^minimax/iu, LOGO.minimax],
  [/^(?:llama|muse)/iu, LOGO.meta],
  [/^gpt-oss/iu, LOGO.openai],
  [/^ergo/iu, LOGO.amazon],
];

const VENDOR_LOGO: Record<string, string> = {
  NVIDIA: LOGO.nvidia,
  AMD: LOGO.amd,
  Google: LOGO.google,
  AWS: LOGO.amazon,
  OpenAI: LOGO.openai,
};

const ENGINE_LOGO: Record<string, string> = {
  tokenspeed: LOGO.tokenspeed,
  vllm: LOGO.vllm,
  sglang: LOGO.sglang,
  tilert: LOGO.tilert,
};

/** Model, entry, vendor and engine logos, without repeats. */
export function newsLogoStack(entry: NewsEntry, max = 4): string[] {
  const { engines, vendors } = newsFacets(entry);
  const model = (entry.compare ?? entry.snapshot)?.model;
  const logos = [
    model && MODEL_LOGO.find(([pattern]) => pattern.test(model))?.[1],
    entry.logo,
    ...vendors.map((vendor) => VENDOR_LOGO[vendor]),
    ...engines.map((engine) => ENGINE_LOGO[engine]),
  ].filter((logo): logo is string => Boolean(logo));
  return [...new Set(logos)].slice(0, max);
}

async function fontSet() {
  const [regular, bold] = await Promise.all([
    load(fileURLToPath(new URL('../compare-og-fonts/DMSans-Regular.ttf', import.meta.url))),
    load(fileURLToPath(new URL('../compare-og-fonts/DMSans-Bold.ttf', import.meta.url))),
  ]);
  return [
    { name: 'DM Sans', data: regular, weight: 400 as const },
    { name: 'DM Sans', data: bold, weight: 700 as const },
  ];
}

/** English thumbnail for one news item. Falls back to the title and summary when data is missing. */
export async function renderNewsThumbnail(entry: NewsEntry): Promise<Response> {
  const copy = entry.en;
  const [chart, fonts, logos, watermarkFile] = await Promise.all([
    newsThumbnailChart(entry),
    fontSet(),
    Promise.all(newsLogoStack(entry).map(logoSrc)),
    load(join(process.cwd(), 'public/brand/logo-white.png')).catch(() => null),
  ]);
  const watermark = watermarkFile
    ? `data:image/png;base64,${watermarkFile.toString('base64')}`
    : null;
  const view = entry.compare ?? entry.snapshot;
  const quote = chart ? null : supporterQuote(entry);
  const multiplier = titleMultiplier(copy.title);
  const big =
    multiplier ?? (chart && view ? view.precision.toUpperCase().replaceAll(',', '/') : '');
  const tag = NEWS_TAGS[entry.tag].en;
  const heading = chart && view ? (MODEL_REGISTRY[view.model]?.label ?? view.model) : copy.title;
  const meta = chart ? chart.meta : tag;
  const under = chart ? (chart.note ? `${tag} · ${chart.note}` : tag) : '';
  const image = new ImageResponse(
    <div
      lang="en"
      style={{
        display: 'flex',
        width: W,
        height: H,
        backgroundColor: '#18191c',
        color: INK,
        fontFamily: 'DM Sans',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          width: LEFT,
          height: H,
          backgroundColor: '#101114',
          padding: '30px 28px',
        }}
      >
        <div
          style={{
            display: 'flex',
            fontSize: 42,
            fontWeight: 700,
            color: '#93c5fd',
            letterSpacing: -1.3,
            marginBottom: 20,
          }}
        >
          InferenceX
        </div>
        <div style={{ display: 'flex', gap: 10, marginBottom: 20, height: 60 }}>
          {logos.filter(Boolean).map((src) => (
            <img
              key={src}
              src={src as string}
              alt=""
              width={60}
              height={60}
              style={{ backgroundColor: 'white', borderRadius: 12, padding: 5 }}
            />
          ))}
        </div>
        <div
          style={{
            display: 'block',
            fontSize: 44,
            fontWeight: 700,
            lineHeight: 1.05,
            letterSpacing: -1.1,
            marginBottom: 10,
            lineClamp: chart ? 3 : 5,
          }}
        >
          {heading}
        </div>
        <div
          style={{
            display: 'block',
            fontSize: MIN_TEXT,
            lineHeight: 1.15,
            color: MUTED,
            lineClamp: 2,
          }}
        >
          {meta}
        </div>
        {big && (
          <div
            style={{
              display: 'flex',
              marginTop: 'auto',
              fontSize: 92,
              fontWeight: 700,
              lineHeight: 1.04,
              letterSpacing: -3.6,
              color: '#f7b041',
            }}
          >
            {big}
          </div>
        )}
        {under && (
          <div
            style={{
              display: 'block',
              fontSize: MIN_TEXT,
              lineHeight: 1.15,
              color: '#e3e6ec',
              lineClamp: 2,
              marginTop: big ? 0 : 'auto',
            }}
          >
            {under}
          </div>
        )}
      </div>
      {chart ? (
        <Chart chart={chart} watermark={watermark} />
      ) : quote ? (
        <TextPanel
          eyebrow={entry.date}
          body={`“${quote.text}”`}
          byline={`${quote.name}, ${quote.title}`}
        />
      ) : (
        <TextPanel eyebrow={entry.date} body={copy.summary} />
      )}
    </div>,
    { ...NEWS_THUMBNAIL_SIZE, fonts },
  );
  image.headers.set('X-News-Thumbnail', chart ? 'chart' : quote ? 'quote' : 'text');
  return image;
}
