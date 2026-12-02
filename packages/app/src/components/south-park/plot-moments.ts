import type { CanvasPointLayerElement } from '@/lib/d3-chart/layers/canvas-points';
import type { ChartPaper, XY } from './cast-seats';
import { formatHoverValue } from '@/components/inference/utils/tooltipUtils';

/**
 * Plot-native moments read the same run records the stock tooltip and details panel read
 * (the canvas point layer's snapshot), so every number a caption states can be found there.
 */
export interface PlotRun {
  series: string;
  hw: string;
  tput?: number;
  conc?: number;
  ttft?: number;
  p90?: number;
  /** The value on the plotted y axis (the stock chart's own y datum). */
  val?: number;
  x: number;
  y: number;
}
interface Datum {
  hw?: string;
  hwKey?: string;
  tput_per_gpu?: number;
  conc?: number;
  median_ttft?: number;
  p90_ttft?: number;
  y?: number;
}
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

/**
 * Runs on the plot, read from the data and the legend's on/off state only: runs a legend hover has merely dimmed
 * count, runs switched off or faded never do. (`dimmed` is kept for the callers that already pass it.)
 */
export function plotRuns(svg: SVGSVGElement, paper: ChartPaper, _dimmed = true): PlotRun[] {
  const layer = svg.querySelector<CanvasPointLayerElement>('.canvas-point-layer');
  const list: PlotRun[] = [];
  for (const r of layer?.scatterPoints?.() ?? []) {
    if (!r.interactive || r.faded || r.opacity <= 0) continue;
    const d = r.datum as Datum;
    const series = d.hwKey ?? r.attrs['hw-key'] ?? r.key.split('|')[0] ?? '';
    list.push({
      series,
      hw: (d.hw ?? series.split('_')[0] ?? '').toUpperCase(),
      tput: finite(d.tput_per_gpu) ? d.tput_per_gpu : undefined,
      conc: finite(d.conc) ? d.conc : undefined,
      ttft: finite(d.median_ttft) ? d.median_ttft : undefined,
      p90: finite(d.p90_ttft) ? d.p90_ttft : undefined,
      val: finite(d.y) ? d.y : undefined,
      x: r.clientX - paper.origin.x,
      y: r.clientY - paper.origin.y,
    });
  }
  return list;
}

/** How many runs the plot holds now: every live (not switched off, not faded) run, whatever the hover highlight does to their opacity. */
export function liveRuns(svg: SVGSVGElement) {
  const layer = svg.querySelector<CanvasPointLayerElement>('.canvas-point-layer');
  return (layer?.scatterPoints?.() ?? []).filter((r) => r.interactive && !r.faded).length;
}

/** What the plot holds right now: the live runs inside the plot area (not switched off, not faded), whatever the hover highlight does to their opacity. */
export function plotLive(svg: SVGSVGElement) {
  const layer = svg.querySelector<CanvasPointLayerElement>('.canvas-point-layer');
  const box = svg.getBoundingClientRect();
  let sig = '',
    n = 0;
  for (const r of layer?.scatterPoints?.() ?? []) {
    if (!r.interactive || r.faded) continue;
    if (
      r.clientX < box.left + 40 ||
      r.clientX > box.right - 10 ||
      r.clientY < box.top + 10 ||
      r.clientY > box.bottom - 30
    )
      continue;
    sig += `${r.key};`;
    n++;
  }
  return { sig, n };
}

export function runAt(runs: PlotRun[], p: XY, reach = 6) {
  let best: PlotRun | undefined,
    gap = reach * reach;
  for (const r of runs) {
    const d = (r.x - p.x) ** 2 + (r.y - p.y) ** 2;
    if (d <= gap) {
      best = r;
      gap = d;
    }
  }
  return best;
}

/** Numbers read the way the stock hover tooltip and details panel print them. */
export const figure = (n: number) => formatHoverValue(n);
/** Concurrency, printed as the stock tooltip prints it (`conc 128`, no digit grouping). */
export const concText = String;
/** Concurrency as the stock details panel prints it (`conc 4,096`, digits grouped). */
export const panelConc = (n: number) => n.toLocaleString('en-US');
/** Median first-token times, printed the way the stock latency rows print them: three significant digits. */
export const seconds = (v: number) =>
  v >= 999.5 ? `${(v / 1000).toPrecision(3)}K` : v.toPrecision(v < 1 ? 2 : 3);

type Say = (en: string, zh: string) => string;

export function skiCaption(say: Say, hw: string, runs: PlotRun[]) {
  const best = Math.max(0, ...runs.map((r) => r.tput ?? 0));
  const n = runs.length;
  return best > 0
    ? say(
        `Dude, ${hw}: ${n} ${n === 1 ? 'run' : 'runs'}, up to ${figure(best)} tok/s/GPU. I’m skiing the frontier.`,
        `老兄，${hw}：${n} 次运行，最高 ${figure(best)} tok/s/GPU。我在滑前沿线。`,
      )
    : say(
        `Dude, ${hw}: ${n} ${n === 1 ? 'run' : 'runs'} on this frontier. I’m skiing it.`,
        `老兄，${hw}：这条前沿线上有 ${n} 次运行。我在滑它。`,
      );
}

export function precisionCaption(say: Say, labels: string, runs: number) {
  return say(
    `Precision check, bro. ${labels}: ${runs} ${runs === 1 ? 'run' : 'runs'} on the plot.`,
    `精度检查，兄弟。${labels}：图上有 ${runs} 次运行。`,
  );
}

export function pinCaption(say: Say, r: PlotRun) {
  const parts = [
    r.tput ? `${figure(r.tput)} tok/s/GPU` : '',
    r.conc ? `conc ${panelConc(r.conc)}` : '',
  ]
    .filter(Boolean)
    .join(', ');
  return say(
    `Dude, ${r.hw}${parts ? `: ${parts}` : ''}. This is pretty messed up right here.`,
    `老兄，${r.hw}${parts ? `：${parts.replaceAll(/\bconc\b/g, '并发')}` : ''}。这儿真是乱七八糟。`,
  );
}

export function comparePinCaption(say: Say, a: PlotRun, b: PlotRun) {
  if (a.tput && b.tput) {
    const hi = a.tput >= b.tput ? a : b,
      lo = hi === a ? b : a,
      ratio = Math.round((hi.tput! / lo.tput!) * 100) / 100;
    return say(
      `Oh hamburgers! ${hi.hw} ${figure(hi.tput!)} against ${lo.hw} ${figure(lo.tput!)} tok/s/GPU: ${ratio}x.`,
      `哎呀，汉堡！${hi.hw} ${figure(hi.tput!)} 对 ${lo.hw} ${figure(lo.tput!)} tok/s/GPU：${ratio} 倍。`,
    );
  }
  return say(
    `Oh hamburgers! ${a.hw} and ${b.hw}: two pins on one chart.`,
    `哎呀，汉堡！${a.hw} 和 ${b.hw}：一张图上两枚图钉。`,
  );
}

export function bonedCaption(say: Say, r: PlotRun) {
  return say(
    `${r.hw} ran ${concText(r.conc!)} requests at once. I’m not fat, I’m big-boned!`,
    `${r.hw} 同时跑了 ${concText(r.conc!)} 个请求。我不是胖，我是骨架大！`,
  );
}

export function slowCaption(say: Say, r: PlotRun, runs: number) {
  const t = seconds(r.ttft ?? 0);
  return say(
    `${r.hw}’s median first token took ${t} s, the slowest of ${runs} runs here. Slow starts are bad, m’kay.`,
    `${r.hw} 的首词元延迟中位数是 ${t} s，是这里 ${runs} 次运行里最慢的。启动慢不好，好咩？`,
  );
}

export function fastCaption(say: Say, r: PlotRun, runs: number) {
  const t = seconds(r.ttft ?? 0);
  return say(
    `${r.hw}’s median first token took ${t} s, the fastest of ${runs} runs here. I’m super cereal.`,
    `${r.hw} 的首词元延迟中位数只有 ${t} s，是这里 ${runs} 次运行里最快的。我是认真的。`,
  );
}

export function idleCaption(say: Say, runs: number, lines: number) {
  return say(
    `${runs} ${runs === 1 ? 'run' : 'runs'} on ${lines} ${lines === 1 ? 'series' : 'series'}, and nobody is looking. Don’t forget to bring a towel.`,
    `${lines} 条线上有 ${runs} 次运行，没人在看。别忘了带毛巾。`,
  );
}

/** Randy’s line about the filter, followed by what the plot now holds. */
export function filterNote(say: Say, hw: string, gone: number, left: number) {
  return say(
    `${hw}: ${gone} ${gone === 1 ? 'run' : 'runs'} switched off, ${left} left on the plot.`,
    `${hw}：关掉了 ${gone} 次运行，图上还剩 ${left} 次。`,
  );
}

export function tegridyCaption(say: Say, r: PlotRun, runs: number) {
  return say(
    `I have tegridy! ${r.hw} gets ${figure(r.val!)} tok/$, the most of ${runs} runs here.`,
    `我有正直！${r.hw} 每美元 ${figure(r.val!)} tok/$，是这里 ${runs} 次运行里最多的。`,
  );
}

export function tailNote(say: Say, r: PlotRun, runs: number) {
  const t = seconds(r.p90 ?? 0);
  return say(
    `${r.hw}’s P90 first token took ${t} s, the worst of ${runs} runs here.`,
    `${r.hw} 的首词元延迟 P90 是 ${t} s，是这里 ${runs} 次运行里最差的。`,
  );
}

/** The series on the plot, highest first: each is ranked by the best (highest plotted) value among its live runs. */
export function seriesRanks(runs: PlotRun[]) {
  const top = new Map<string, PlotRun>();
  for (const r of runs) {
    const v = r.val ?? 0;
    if (v <= 0) continue;
    const t = top.get(r.series);
    if (!t || v > (t.val ?? 0)) top.set(r.series, r);
  }
  return [...top.values()].toSorted(
    (a, b) => (b.val ?? 0) - (a.val ?? 0) || a.series.localeCompare(b.series),
  );
}

/** The series that slipped furthest from the top: the highest-placed one whose rank number grew between two readings. */
export function rankDrop(before: PlotRun[], after: PlotRun[]) {
  let pick: { run: PlotRun; from: number; to: number; total: number } | undefined;
  after.forEach((run, i) => {
    const from = before.findIndex((r) => r.series === run.series) + 1,
      to = i + 1;
    if (from > 0 && to > from && (!pick || from < pick.from))
      pick = { run, from, to, total: after.length };
  });
  return pick;
}

export function rankDropCaption(
  say: Say,
  d: { run: PlotRun; from: number; to: number; total: number },
) {
  return say(
    `Oh hamburgers! ${d.run.hw} slipped from rank ${d.from} to ${d.to} of ${d.total} series.`,
    `哎呀，汉堡！${d.run.hw} 的排名从第 ${d.from} 滑到第 ${d.to}（共 ${d.total} 条线）。`,
  );
}

export function lastPlaceCaption(say: Say, last: PlotRun, lead: PlotRun, series: number) {
  return say(
    `Mr. Slave comes last of ${series} series: ${last.hw} tops out at ${figure(last.val!)}, ${lead.hw} reaches ${figure(lead.val!)}.`,
    `奴隶先生排在 ${series} 条线的最后：${last.hw} 最高只到 ${figure(last.val!)}，${lead.hw} 能到 ${figure(lead.val!)}。`,
  );
}
