import { getHardwareConfig } from '@/lib/catalog/constants';
import { getDisplayLabel } from '@/lib/shared/utils';
import { formatHoverValue } from '@/components/inference/utils/tooltipUtils';
import { type Dot, type Plot, dist } from './chart-rail';
import { countReading, unitInTitle } from './stock-readings';
import { readStockGoals } from '@/components/effects/chart-goals';
import { bestRun, measured as real, type Measured as Mark } from './run-goals';

export type Edition =
  | 'air-kick'
  | 'stonecutters'
  | 'troy'
  | 'moleman'
  | 'disco'
  | 'flanders'
  | 'rigel'
  | 'apu';
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const name = (p: Mark) => getDisplayLabel(getHardwareConfig(p.hw, p.row.model));
const key = (p: Dot) => `${p.hw}/${p.row?.x}/${p.row?.y}`;
export const visitKey = key;
const print = (n: number, unit: string) => [formatHoverValue(n), unit].filter(Boolean).join(' ');
export function visitorReading(
  id: Edition,
  plot: Plot,
  svg: SVGSVGElement,
  zh: boolean,
  input: { pin?: Dot; series?: string; date?: string; before?: Dot[] },
) {
  const rows = plot.points.filter(real).filter((p) => Boolean(p.hw));
  if (rows.length === 0) return;
  const unit = (a: 'x' | 'y') =>
    unitInTitle(svg.querySelector(`.${a}-axis-label`)?.textContent || '');
  const groups = new Map<string, Mark[]>();
  for (const p of rows) {
    const group = groups.get(p.hw);
    if (group) group.push(p);
    else groups.set(p.hw, [p]);
  }
  const rightmost = rows.reduce((a, b) => (a.row.x > b.row.x ? a : b));
  let a = rows[0],
    b: Mark | undefined,
    raw = a.row.y,
    units = unit('y'),
    guest: string,
    partner = '',
    title: string,
    detail: string;
  if (id === 'air-kick') {
    const home = groups
      .get(input.series || '')
      ?.filter((p) => plot.lines.some((l) => l.hardware === p.hw));
    if (!home?.length) return;
    const candidates = rows.filter(
      (p) => p.hw !== input.series && plot.lines.some((l) => l.hardware === p.hw),
    );
    let best = -Infinity;
    for (const from of home)
      for (const to of candidates) {
        const gap = dist(from, to);
        if (gap < 36) continue;
        const score = -Math.abs(gap - Math.min(plot.bounds.w * 0.48, 200));
        if (score > best) {
          a = from;
          b = to;
          best = score;
        }
      }
    if (!b) return;
    raw = b.row.y - a.row.y;
    guest = 'bart-windmill';
    partner = 'lisa-air-kick';
    title = zh ? '巴特挥拳，莉萨踢空！' : 'Windmill vs. air kick!';
    detail = zh ? `${name(b)} 减 ${name(a)}` : `${name(b)} minus ${name(a)}`;
  } else if (id === 'stonecutters') {
    const clubs = new Map<number, Mark[]>();
    for (const p of rows) {
      const n = p.row.conc;
      if (!finite(n)) continue;
      const club = clubs.get(n);
      if (club) club.push(p);
      else clubs.set(n, [p]);
    }
    const club = [...clubs].sort(([n, p], [m, q]) => q.length - p.length || n - m)[0];
    if (!club) return;
    // The club's leader depends on which way the metric is better.
    const goals = readStockGoals();
    const lead = goals && bestRun(club[1], goals);
    if (!lead) return;
    a = lead;
    raw = club[1].length;
    units = '';
    guest = 'stonecutter-one';
    title = zh ? '石匠会点名' : 'Stonecutters’ roll call';
    detail = zh
      ? `并发 ${club[0].toLocaleString('en-US')} 的数据点数 · ${name(a)} 领先`
      : `Points at conc ${club[0].toLocaleString('en-US')} · ${name(a)} leads`;
  } else if (id === 'moleman') {
    // Compare each visible system's BEST measured speed, not its slowest
    // individual sample: one deliberately slow point does not lose the race.
    const peaks = [...groups.values()].flatMap((group) => {
      const speeds = group.filter((p) => finite(p.row.median_intvty));
      return speeds.length > 0
        ? [speeds.reduce((p, q) => (p.row.median_intvty! > q.row.median_intvty! ? p : q))]
        : [];
    });
    if (peaks.length === 0) return;
    a = peaks.reduce((p, q) => (p.row.median_intvty! < q.row.median_intvty! ? p : q));
    raw = a.row.median_intvty!;
    units = 'tok/s/user';
    guest = 'moleman-football';
    title = zh ? '球打中汉斯了！' : 'Football hits Moleman!';
    detail = zh ? `${name(a)}：各系列最高交互速度中最慢` : `${name(a)}: slowest series peak`;
  } else if (id === 'disco') {
    let best = -Infinity;
    for (const group of groups.values()) {
      if (!plot.lines.some((l) => l.hardware === group[0].hw)) continue;
      const ordered = [...group].sort((p, q) => p.row.x - q.row.x);
      for (let i = 1; i < ordered.length; i++) {
        const p = ordered[i - 1],
          q = ordered[i],
          gap = Math.abs(q.row.y - p.row.y);
        if (q.row.x > p.row.x && dist(p, q) > 30 && gap > best) {
          best = gap;
          a = p;
          b = q;
        }
      }
    }
    if (!b) return;
    raw = b.row.y - a.row.y;
    guest = 'disco-point';
    title = zh ? '迪斯科斯图踩拍' : 'Disco Stu keeps time';
    detail = zh ? `${name(a)}：相邻点的变化` : `${name(a)}: adjacent-point change`;
  } else if (id === 'flanders') {
    let tied = false;
    let metric = '';
    for (const axis of ['y', 'x', 'median_ttft'] as const) {
      for (let i = 0; i < rows.length && !tied; i++)
        for (const p of rows.slice(i + 1)) {
          const q = rows[i],
            u = q.row[axis],
            v = p.row[axis];
          if (
            p.hw === q.hw ||
            !finite(u) ||
            !finite(v) ||
            formatHoverValue(u) !== formatHoverValue(v)
          )
            continue;
          if (u === v || dist(p, q) < 1) continue;
          a = q;
          b = p;
          raw = u;
          units = axis === 'median_ttft' ? 's' : unit(axis);
          metric = axis === 'median_ttft' ? (zh ? '中位 TTFT' : 'median TTFT') : axis.toUpperCase();
          tied = true;
          break;
        }
      if (tied) break;
    }
    if (!tied || !b) return;
    guest = 'ned-ski';
    title = zh ? '弗兰德斯：好哒好哒！' : 'Okily dokily!';
    detail = zh
      ? `${name(a)} 与 ${name(b)} 的${metric}四舍五入后相同`
      : `${name(a)} and ${name(b)}: ${metric} rounds to the same value`;
  } else if (id === 'rigel') {
    const project = (axis: 'x' | 'y') => {
      const el = svg.querySelector<SVGGElement & { __axis?: (v: number) => number }>(
        `.${axis}-axis`,
      );
      const scale = el?.__axis,
        m = el?.getScreenCTM();
      if (!scale || !m) return;
      return (v: number) => {
        const n = scale(v);
        const pt = (axis === 'x' ? new DOMPoint(n, 0) : new DOMPoint(0, n)).matrixTransform(m);
        return pt[axis] - plot.origin[axis];
      };
    };
    const X = project('x'),
      Y = project('y'),
      g = plot.bounds;
    if (!X || !Y) return;
    const out = (input.before || []).filter(real).filter((q) => {
      const x = X(q.row.x),
        y = Y(q.row.y);
      return x < g.x - 1 || x > g.x + g.w + 1 || y < g.y - 1 || y > g.y + g.h + 1;
    });
    if (out.length === 0) return;
    a = rows.reduce((p, q) => (p.x < q.x ? p : q));
    b = rightmost;
    raw = out.length;
    units = '';
    guest = 'kang-podium';
    partner = 'kodos-podium';
    title = zh ? '康与科多斯：越界了！' : 'Kang & Kodos: off-world!';
    detail = zh
      ? `原可见样本中，移出当前视图的点数`
      : `Previously visible samples outside this zoom`;
  } else if (id === 'troy') {
    if (!input.date) return;
    a = rightmost;
    raw = a.row.x;
    units = unit('x');
    guest = 'troy-host';
    title = zh ? '还记得我吗？' : 'You may remember me…';
    detail = zh
      ? `${input.date}，${name(a)}：最右侧读数`
      : `${input.date}, ${name(a)}: rightmost reading`;
  } else {
    const p = rows.find((q) => input.pin && key(q) === key(input.pin!));
    if (!p) return;
    a = p;
    raw = p.row.y;
    guest = 'apu-goodbye';
    title = zh ? '谢谢惠顾，欢迎再来！' : 'Thank you, come again!';
    detail = zh ? `${name(p)}：刚关闭的固定点` : `${name(p)}: departing pin`;
  }
  const value = id === 'rigel' || id === 'stonecutters' ? countReading(raw, zh) : print(raw, units);
  return { a, b, raw, units, guest, partner, title, detail, value };
}
