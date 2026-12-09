/** Valve radio table phrases, plus fan calls remixed onto inference terms. */

import { readStockGoals } from '@/components/effects/chart-goals';
import { formatHoverValue } from '@/components/inference/utils/tooltipUtils';

import { chartSettled, type Dot, dotsOf, num, pointsOf } from './csgo-geo';
import { splitFront, worstByY } from './csgo-rank';

export const CSGO_LINE_EVENT = 'csgo-line';

export const CSGO_LINES = [
  { id: 'spotted', en: 'Enemy spotted.', zh: '发现敌人。' },
  { id: 'go', en: 'Go go go!', zh: '冲冲冲！' },
  { id: 'backup', en: 'Need backup.', zh: '需要支援。' },
  { id: 'fallback', en: 'Team, fall back!', zh: '全体，撤退！' },
  { id: 'hold', en: 'Hold This Position.', zh: '守住这个位置。' },
  { id: 'follow', en: 'Follow Me.', zh: '跟我来。' },
  { id: 'roger', en: 'Roger that.', zh: '收到。' },
  { id: 'clear', en: 'Sector clear.', zh: '区域安全。' },
  { id: 'position', en: "I'm in position.", zh: '我已就位。' },
  { id: 'nice', en: 'Nice!', zh: '漂亮！' },
  {
    id: 'coldzera',
    en: 'Coldzera. Jumping the frontier, not the axis.',
    zh: '冷神。跳的是前沿，不是坐标轴。',
  },
  { id: 'planted', en: 'Bomb has been planted.', zh: '炸弹已安放。' },
  { id: 'defusing', en: 'Defusing the bomb.', zh: '正在拆弹。' },
  { id: 'terwin', en: 'Terrorists win.', zh: '恐怖分子胜利。' },
  { id: 'ctwin', en: 'Counter-Terrorists win.', zh: '反恐精英胜利。' },
  { id: 'chicken', en: 'The chicken is loose.', zh: '鸡跑了。' },
  { id: 'smoke', en: 'Smoke out.', zh: '烟幕散开。' },
  { id: 'knife', en: 'Knife round.', zh: '刀战回合。' },
  { id: 'rush', en: "Rush B, don't stop.", zh: '冲 B，别停。' },
  { id: 'wallbang', en: 'Wallbang.', zh: '穿墙。' },
  { id: 'noscope', en: 'No scope.', zh: '无镜。' },
  { id: 'ace', en: 'Ace.', zh: '五杀。' },
] as const;

export type CsgoLineId = (typeof CSGO_LINES)[number]['id'];

export const CSGO_MEMES = [
  {
    id: 'rushb',
    label: 'Rush B',
    en: 'Rush B. Batch site. Do not stop.',
    zh: 'Rush B。批处理点。别停。',
  },
  {
    id: 'shots',
    label: 'Shots 1-5',
    en: 'Shots 1-5: clearly missed. The batch never landed.',
    zh: '第 1–5 枪：明显打空。这一批没有落地。',
  },
  {
    id: 'door',
    label: 'DOOR STUCK',
    en: 'DOOR STUCK. Mid doors. KV will not open.',
    zh: 'DOOR STUCK。中路门。KV 开不了。',
  },
  {
    id: 'sideways',
    label: 'Sideways',
    en: 'Admin, he is doing it sideways. The batch is the strafe.',
    zh: '管理员，他在横着走。批处理就是这下平移。',
  },
  {
    id: 'ez',
    label: 'EZ4ENCE',
    en: 'EZ4ENCE. The chant, not the scoreboard.',
    zh: 'EZ4ENCE。是口号，不是计分板。',
  },
  {
    id: 'iwnl',
    label: 'IWNL',
    en: 'IWNL. Hold the p99. Do not drop the round.',
    zh: 'IWNL。守住 p99。这一回合别丢。',
  },
  {
    id: 'fnatic',
    label: 'Fnatic',
    en: 'Fnatic manager here. Please delete this outlier.',
    zh: 'Fnatic 经理来了。请删掉这个离群点。',
  },
  {
    id: 'redraw',
    label: 'Dust redraw',
    en: 'Dust II redraw. B tunnels, fan geometry.',
    zh: '沙城重画。B 通道，粉丝几何。',
  },
] as const;

export const CSGO_MAPS = [
  {
    id: 'Dust II',
    en: 'Dust II. Long, mid doors, B tunnels.',
    zh: '炙热沙城 II。长廊、中路门、B 通道。',
  },
  { id: 'Mirage', en: 'Mirage. Connector, window, palace.', zh: '荒漠迷城。连接、窗户、包点楼。' },
  { id: 'Inferno', en: 'Inferno. Banana, apartments, pit.', zh: '炼狱小镇。香蕉道、公寓、坑。' },
  { id: 'Nuke', en: 'Nuke. Outside, ramp, heaven.', zh: '核子危机。外场、斜坡、天堂。' },
  {
    id: 'Overpass',
    en: 'Overpass. Monster, connector, long.',
    zh: '死亡游乐园。水管、连接、长廊。',
  },
] as const;

export function lineText(id: string, locale: string): string {
  const row = CSGO_LINES.find((line) => line.id === id);
  if (!row) return '';
  return locale === 'zh' ? row.zh : row.en;
}

function axisText(selector: string): string {
  return document.querySelector(selector)?.textContent?.replaceAll(/\s+/g, ' ').trim() ?? '';
}

function chartDots(): Dot[] {
  if (typeof document === 'undefined') return [];
  const svg = document.querySelector('[data-testid="d3-chart-svg"]');
  if (!(svg instanceof SVGSVGElement)) return [];
  // Only what the settled chart shows: the points inside the plot, none of the hidden series' rows.
  if (!chartSettled()) return [];
  return dotsOf(pointsOf(svg));
}

function maxOf(dots: Dot[], field: 'conc' | 'p99_ttft' | 'median_ttft'): number | null {
  let max: number | null = null;
  for (const dot of dots) {
    const value = num(dot.seat.datum?.[field]);
    if (value !== null && value > 0 && (max === null || value > max)) max = value;
  }
  return max;
}

/** A live chart number for a meme payoff. Empty when the point layer has no points. */
export function chartMemeNote(id: string, locale = 'en'): string {
  const cn = locale === 'zh';
  const dots = chartDots();
  if (dots.length === 0) return '';
  // Whether lower or higher is better comes from the stock chart's goals. Without them nothing is ranked.
  const goals = readStockGoals();
  if (id === 'rushb') {
    const maxConc = maxOf(dots, 'conc');
    if (maxConc === null) return '';
    const conc = formatHoverValue(maxConc);
    return cn ? `并发 ${conc}。` : `Concurrency ${conc}.`;
  }
  if (id === 'shots' && goals) {
    const below = splitFront(dots, goals).dominated.length;
    return cn ? `前沿之下 ${below} 个点。` : `${below} points below the frontier.`;
  }
  if (id === 'sideways') {
    // Throughput per GPU is better higher on every chart, so this leader needs no chart goals.
    const data = dots.map((dot) => dot.seat.datum as Record<string, unknown> | undefined);
    const tputKey = data.some((row) => num(row?.tput_per_gpu) !== null)
      ? 'tput_per_gpu'
      : 'output_tput_per_gpu';
    let leader: Dot | null = null;
    let leaderTput: number | null = null;
    for (const [index, dot] of dots.entries()) {
      const tput = num(data[index]?.[tputKey]);
      if (tput !== null && (leaderTput === null || tput > leaderTput)) {
        leader = dot;
        leaderTput = tput;
      }
    }
    if (!leader || leaderTput === null) return '';
    const tput = formatHoverValue(leaderTput);
    const who = leader.seat.name;
    return cn ? `领先 ${who} ${tput} tok/s/GPU。` : `Leader ${who} ${tput} tok/s/GPU.`;
  }
  if (id === 'fnatic' && goals) {
    // The outlier the manager wants deleted is the plotted run that does worst on the y axis.
    const worst = worstByY(dots, goals);
    if (!worst) return '';
    const y = formatHoverValue(worst.y, goals.yKey);
    const metric = axisText('.y-axis-label') || 'y';
    return cn ? `最差点 ${worst.seat.name} ${y}。` : `Worst ${worst.seat.name} ${y} (${metric}).`;
  }
  if (id === 'iwnl') {
    const worstP99 = maxOf(dots, 'p99_ttft');
    if (worstP99 !== null) {
      const ttft = formatHoverValue(worstP99);
      return cn ? `最差 p99 TTFT ${ttft}s。` : `Worst p99 TTFT ${ttft}s.`;
    }
    const worstTtft = maxOf(dots, 'median_ttft');
    if (worstTtft === null) return '';
    const ttft = formatHoverValue(worstTtft);
    return cn ? `最差 TTFT ${ttft}s。` : `Worst TTFT ${ttft}s.`;
  }
  if (id === 'ez') {
    return cn ? `图上 ${dots.length} 个点。` : `${dots.length} points plotted.`;
  }
  return '';
}

export function pairText(id: string): { en: string; zh: string } | null {
  const row = CSGO_LINES.find((line) => line.id === id);
  if (!row) return null;
  return { en: row.en, zh: row.zh };
}

const lastCue = new Map<string, number>();

export function emitCsgoLine(id: CsgoLineId) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(CSGO_LINE_EVENT, { detail: id }));
}

/** Event captions, not the radio picker. Each line at most once per 20s. */
export function cueCsgoLine(id: CsgoLineId) {
  const now = Date.now();
  if (now - (lastCue.get(id) ?? 0) < 20000) return;
  lastCue.set(id, now);
  emitCsgoLine(id);
}
