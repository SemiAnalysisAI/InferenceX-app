import { group as groupBy } from 'd3';
import type { StockGoals } from '@/components/effects/chart-goals';
import { frontierRuns } from './ghibli-goals';

export const itineraries = {
  lookout: ['Sophie looks over the city', '苏菲俯瞰城镇', 'sophie-lookout', 'sophie-lookout'],
  catch: [
    'Mahito and Kiriko prepare the catch',
    '真人和雾子一起处理大鱼',
    'mahito-catch',
    'mahito-catch',
  ],
  sky: ['Ponyo leaps to Sosuke', '波妞跃向宗介', 'sky-kiss', 'sky-kiss'],
  riverstep: ['Chihiro runs for the river', '千寻奔向河岸', 'river-step', 'river-step'],
  nursery: ['Boh wants the biggest room', '坊要住最大的房间', 'boh', 'boh'],
  palace: ['Suliman weighs the spell', '莎莉曼衡量魔法', 'suliman', 'suliman'],
  kitchen: ['The Heron knows a shortcut', '苍鹭知道一条捷径', 'heron-guide', 'heron-guide'],
  boat: ['Sosuke and Ponyo go to sea', '宗介与波妞出海', 'little-boat', 'little-boat'],
  antlers: ['The Forest Spirit walks at dawn', '山兽神在黎明漫步', 'forest-face', 'forest-face'],
  invitation: [
    'The Heron · your presence is requested',
    '苍鹭 · 敬请赴约',
    'heron-invites',
    'heron-head',
  ],
  scarecrow: ['Turnip Head · a hop to your pin', '菜头 · 跳向所选实测点', 'turnip-hill', 'turnip'],
  railway: [
    'The sixth station · the flooded railway',
    '第六站 · 海上铁路',
    'flooded-rail',
    'water-train',
  ],
  ham: ['Ponyo loves ham!', '波妞喜欢火腿！', 'ham-supper', 'ponyo-wave'],
  contract: [
    'Yubaba · the missing name',
    '汤婆婆 · 被取走的名字',
    'bath-contract',
    'contract-keeper',
  ],
  banquet: [
    'No-Face · the most expensive seat',
    '无脸男 · 最贵的座位',
    'gold-banquet',
    'noface-offer',
  ],
  caravan: [
    'Howl · a castle full of passengers',
    '哈尔 · 移动城堡的乘客',
    'castle-valley',
    'castle-walk',
  ],
  arrow: ['Ashitaka · the straight arrow', '阿席达卡 · 利箭所指', 'forest-arrow', 'forest-archer'],
  lift: ['Warawara rise above the mean', '哇啦哇啦飞过平均线', 'banner-heron', 'warawara-1'],
  march: ['The parakeets take roll', '鹦鹉列队点名', 'banner-heron', 'parakeets'],
  stride: [
    'San and Moro cross the widest gap',
    '小桑与莫娜跨过最宽间隔',
    'forest-spirit',
    'san-wolf',
  ],
  ascent: ['Turnip Head climbs the steepest steps', '菜头攀上最陡台阶', 'turnip-hill', 'turnip'],
  current: ['Haku finds the middle current', '白龙寻找中间水流', 'haku-station', 'haku'],
  shells: [
    'Calcifer counts the discarded shells',
    '卡西法清点被筛掉的蛋壳',
    'still-howl016',
    'calcifer-flame',
  ],
} as const;
export type Itinerary = keyof typeof itineraries;
export const motif: Record<Itinerary, readonly [number, number]> = {
  lookout: [330, 392],
  catch: [294, 349],
  sky: [440, 659],
  riverstep: [330, 494],
  nursery: [196, 262],
  palace: [440, 392],
  kitchen: [349, 294],
  boat: [392, 523],
  antlers: [262, 523],
  invitation: [392, 587],
  scarecrow: [330, 440],
  railway: [294, 220],
  ham: [494, 660],
  contract: [349, 262],
  banquet: [247, 196],
  caravan: [262, 392],
  arrow: [440, 659],
  lift: [392, 784],
  march: [330, 494],
  stride: [262, 392],
  ascent: [349, 698],
  current: [294, 440],
  shells: [392, 330],
};
export interface ItineraryPoint {
  clientX: number;
  clientY: number;
  datum: { x: number; y: number; hwKey: string; precision: string; conc: number };
}
export function filmItinerary<P extends ItineraryPoint>(
  k: Itinerary,
  a: P[],
  pin: P | undefined,
  hidden: string,
  lost: number,
  zh: boolean,
  axis: string,
  unit: string,
  run: (p: P) => string,
  xUnit: string,
  removed: number,
  fmt: (value: number, field?: 'x' | 'y' | 'conc' | 'plain' | 'count') => string,
  /** The stock chart's directions. Null skips the frontier caption. */
  goals: StockGoals | null,
  /** The y metric's config key. */
  yKey: string | undefined,
): { stops: P[]; caption: string; tag: string } | null {
  const count = (value: number) => fmt(value, 'count');
  if (
    k === 'riverstep' ||
    k === 'nursery' ||
    k === 'palace' ||
    k === 'kitchen' ||
    k === 'boat' ||
    k === 'antlers' ||
    k === 'lookout' ||
    k === 'catch' ||
    k === 'sky'
  ) {
    const readings = {
      lookout: [
        'y',
        'Highest plotted value after changing the SKU grouping',
        '切换显卡分组后的最高纵轴读数',
      ],
      catch: ['y', 'Middle plotted run for the selected date', '所选日期按纵轴排序的中间实测点'],
      sky: ['x', 'Largest horizontal reading in this scenario', '当前场景的最大横轴读数'],
      riverstep: [
        'x',
        'Lowest horizontal reading for the selected vendor',
        '所选厂商的最小横轴读数',
      ],
      nursery: [
        'conc',
        'Largest concurrency under this decoding filter',
        '当前解码筛选的最大并发数',
      ],
      palace: ['y', 'Framework run nearest the mean', '最接近平均值的框架实测点'],
      kitchen: ['y', 'Lowest reading for the selected topology', '所选拓扑的最低读数'],
      boat: ['x', 'Furthest horizontal reading in this deployment', '当前部署方式的最大横轴读数'],
      antlers: ['y', 'Highest reading under this power filter', '当前功耗筛选的最高读数'],
    } as const;
    const [field, en, cn] = readings[k];
    const mean = a.reduce((n, p) => n + p.datum.y, 0) / a.length;
    const rank = (p: P) =>
      k === 'palace'
        ? -Math.abs(p.datum.y - mean)
        : (k === 'riverstep' || k === 'kitchen' ? -1 : 1) * p.datum[field];
    const p =
      k === 'catch'
        ? a.toSorted((left, right) => left.datum.y - right.datum.y)[Math.floor((a.length - 1) / 2)]
        : a.reduce((best, next) => (rank(next) > rank(best) ? next : best));
    const tag = `${fmt(p.datum[field], field)}${field === 'conc' ? '' : ` ${field === 'x' ? xUnit : unit}`}`;
    const decoded =
      k !== 'nursery' || document.querySelector('[data-testid^="remove-filter-spec-"]');
    const label = decoded
      ? zh
        ? cn
        : en
      : zh
        ? '取消解码筛选后，当前图中所选实测点的最大并发数'
        : 'Largest concurrency among selected runs after clearing the decoding filter';
    return { stops: [p], tag, caption: `${label}: ${tag} · ${run(p)}` };
  }
  if (k === 'lift') {
    const mean = a.reduce((sum, p) => sum + p.datum.y, 0) / a.length,
      stops = a.filter((p) => p.datum.y > mean).sort((p, q) => p.datum.x - q.datum.x);
    if (stops.length === 0) return null;
    const tag = zh ? `${count(stops.length)} 个点起飞` : `${count(stops.length)} rising`;
    return {
      stops,
      tag,
      caption: zh
        ? `${axis}平均值 ${fmt(mean)} ${unit}；${count(stops.length)} / ${count(a.length)} 个点在均值上方。`
        : `Mean ${axis}: ${fmt(mean)} ${unit}. ${count(stops.length)} of ${count(a.length)} runs rise above it.`,
    };
  }
  if (k === 'march' || k === 'stride' || k === 'ascent') {
    const lines = [...groupBy(a, (p) => `${p.datum.hwKey}/${p.datum.precision}`).entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([, g]) => g.toSorted((p, q) => p.datum.x - q.datum.x));
    if (k === 'march') {
      const stops = lines.toSorted((left, right) => right.length - left.length)[0],
        tag = zh ? `${count(stops.length)} 个实测点` : `${count(stops.length)} measured runs`;
      return {
        stops,
        tag,
        caption: zh
          ? `${run(stops[0]).split(' · ').slice(0, 2).join(' · ')} 是点数最多的系列：${tag}。`
          : `Largest hardware/precision series: ${run(stops[0]).split(' · ').slice(0, 2).join(' · ')}. ${tag}.`,
      };
    }
    const segments = lines
      .flatMap((g) =>
        g.slice(1).map((p, i) => ({
          p: g[i],
          q: p,
          dx: p.datum.x - g[i].datum.x,
          dy: p.datum.y - g[i].datum.y,
        })),
      )
      .filter((s) => s.dx > 0 && (k === 'stride' || s.dy > 0));
    const best = segments.toSorted((left, right) =>
      k === 'stride' ? right.dx - left.dx : right.dy / right.dx - left.dy / left.dx,
    )[0];
    if (!best) return null;
    const { p, q, dx, dy } = best,
      tag = k === 'stride' ? `ΔX ${fmt(dx, 'x')} ${xUnit}` : `ΔY +${fmt(dy)} ${unit}`;
    return {
      stops: [p, q],
      tag,
      caption: `${run(p)} → ${run(q)} · ${tag} · ${k === 'stride' ? `${fmt(p.datum.x, 'x')} → ${fmt(q.datum.x, 'x')} ${xUnit}` : `${fmt(p.datum.y)} → ${fmt(q.datum.y)} ${unit}`}`,
    };
  }
  if (k === 'current') {
    const sorted = a.toSorted((p, q) => p.datum.y - q.datum.y),
      mid =
        (sorted[Math.floor((sorted.length - 1) / 2)].datum.y +
          sorted[Math.floor(sorted.length / 2)].datum.y) /
        2;
    const p = sorted.reduce((best, q) =>
      Math.abs(q.datum.y - mid) < Math.abs(best.datum.y - mid) ? q : best,
    );
    const tag = `${fmt(p.datum.y)} ${unit}`;
    return {
      stops: [p],
      tag,
      caption: `${zh ? '可见中位数' : 'Visible median'} ${fmt(mid)} ${unit} · ${zh ? '最接近的实测点' : 'nearest measured run'}: ${run(p)} · ${tag}`,
    };
  }
  if (k === 'shells') {
    const p = a.reduce((best, q) => (best.datum.y >= q.datum.y ? best : q)),
      tag = zh ? `${count(removed)} 个蛋壳` : `${count(removed)} shells`;
    return {
      stops: [p],
      tag,
      caption: zh
        ? `精度筛选移除 ${count(removed)} 个实测点，还剩 ${count(a.length)} 个；最高 ${fmt(p.datum.y)} ${unit}。`
        : `Precision selection removed ${count(removed)} measured runs; ${count(a.length)} remain. Highest ${fmt(p.datum.y)} ${unit}.`,
    };
  }
  if (k === 'invitation' || k === 'scarecrow') {
    if (!pin) return null;
    const tag = `${fmt(pin.datum.y)} ${unit}`;
    return { stops: [pin], tag, caption: `${run(pin)} · ${axis}: ${tag}` };
  }
  if (k === 'contract') {
    if (!hidden || !lost) return null;
    const q = a.reduce((p, v) => (p.datum.y > v.datum.y ? p : v)),
      tag = `−${count(lost)}`;
    return {
      stops: [q],
      tag,
      caption: zh
        ? `汤婆婆收走「${hidden}」的名字：隐藏 ${count(lost)} 个实测点，图中还剩 ${count(a.length)} 个。`
        : `Yubaba took “${hidden}”: ${count(lost)} runs hidden, ${count(a.length)} still on the chart.`,
    };
  }
  if (k === 'railway') {
    const lines = [...groupBy(a, (p) => `${p.datum.hwKey}/${p.datum.precision}`).values()].filter(
      (g) => g.length > 1,
    );
    const avg = (g: P[]) => g.reduce((n, p) => n + p.datum.y, 0) / g.length;
    const track = lines.sort((p, q) => avg(p) - avg(q))[0]?.sort((p, q) => p.datum.x - q.datum.x);
    if (!track) return null;
    const first = track[0],
      last = track.at(-1) ?? first,
      up = track.every((p, i) => !i || p.datum.y >= track[i - 1].datum.y),
      down = track.every((p, i) => !i || p.datum.y <= track[i - 1].datum.y);
    const tag = `${count(track.length)} ${zh ? '站' : 'stops'}`;
    return {
      stops: track,
      tag,
      caption: `${up || down ? (zh ? '列车只往一个方向开' : 'The train only goes one way') : zh ? '水上的铁路' : 'The flooded track'} · ${run(first)} · ${zh ? '最低系列均值' : 'lowest series mean'} ${fmt(avg(track))} ${unit} · ${fmt(first.datum.y)} → ${fmt(last.datum.y)} ${unit}`,
    };
  }
  if (k === 'caravan') {
    if (!goals) return null;
    const front = frontierRuns(a, goals);
    if (front.length === 0) return null;
    return {
      stops: front,
      tag: `${count(a.length)} ${zh ? '位乘客' : 'aboard'}`,
      caption: `${zh ? '城堡载着' : 'The castle carries'} ${count(a.length)} ${zh ? '个实测点' : 'measured runs'} · ${count(front.length)} ${zh ? '个帕累托前沿站' : 'Pareto frontier stops'} · ${axis}: ${fmt((front.at(-1) ?? front[0]).datum.y)} ${unit}`,
    };
  }
  const tokensPerDollar = /^y_(?:input|output)?tokensPer(?:Dollar|Rmb)/i.test(yKey ?? '');
  if ((k === 'ham' || k === 'banquet') && !tokensPerDollar) return null;
  const q = a.reduce((p, v) =>
      (k === 'banquet' ? p.datum.y < v.datum.y : p.datum.y > v.datum.y) ? p : v,
    ),
    tag = `${fmt(q.datum.y)} ${unit}`;
  return {
    stops: [q],
    tag,
    caption: `${run(q)} · ${k === 'banquet' ? (zh ? '单位费用买到的词元最少' : 'fewest tokens per dollar') : k === 'ham' ? (zh ? '每美元词元数最高' : 'most tokens per dollar') : zh ? '所选硬件的最高值' : 'highest of the selected hardware'} · ${axis}: ${tag}`,
  };
}
