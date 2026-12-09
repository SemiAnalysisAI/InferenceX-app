import type { CanvasPointLayerElement } from '@/lib/d3-chart/layers/canvas-points';
import { plotBounds } from '@/lib/d3-chart/plot-bounds';
import { asset } from './ghibli-prefs';
import { selectedRun } from './ghibli-selected-runs';
import { formatHoverValue } from '@/components/inference/utils/tooltipUtils';
import { filmRunLabel, yMetricKey } from './ghibli-reading-labels';
import { bestRun, chartGoals, frontierRuns } from './ghibli-goals';

export const screenings = [
  'kamaji',
  'doorway',
  'sanmask',
  'herontower',
  'wavecrest',
  'goldoffer',
  'forestwalk',
  'cookfire',
] as const;
export type Screening = (typeof screenings)[number];
interface Run {
  x: number;
  y: number;
  hwKey: string;
  precision: string;
  conc: number;
  p99_ttft: number;
}
const portraits = {
  kamaji: 'stills/portrait-kamaji',
  doorway: 'stills/portrait-howl',
  sanmask: 'stills/portrait-san',
  herontower: 'stills/portrait-heron',
  wavecrest: 'sprites/ponyo-wave',
  goldoffer: 'stills/noface-gold',
  forestwalk: 'stills/forest-spirit',
  cookfire: 'stills/still-howl016',
};
const unit = (label: string | null | undefined, fallback: string) =>
  /[(（](?<unit>[^()（）]*)[)）]\s*$/u.exec(label ?? '')?.groups?.unit ?? fallback;
const overlap = (x: number, y: number, w: number, h: number, r: DOMRect) =>
  Math.max(0, Math.min(x + w, r.right + 3) - Math.max(x, r.left - 3)) *
  Math.max(0, Math.min(y + h, r.bottom + 3) - Math.max(y, r.top - 3));
const names = {
  kamaji: ['Kamaji’s boiler crew', '锅炉爷爷的煤炭班'],
  doorway: ['Howl’s precision doors', '哈尔的精度门'],
  sanmask: ['San’s warning mask', '小桑的警示面具'],
  herontower: ['Grey Heron’s block tower', '苍鹭的积木塔'],
  wavecrest: ['Ponyo’s steepest wave', '波妞最陡的浪头'],
  goldoffer: ['No-Face offers gold', '无脸男献金'],
  forestwalk: ['The Forest Spirit’s footsteps', '山兽神的足迹'],
  cookfire: ['Calcifer: “I don’t cook!”', '卡西法：“我才不做饭！”'],
};

// Read the stock renderer, not fixture IDs or the unfiltered API payload.
// Data coordinates give the printed math; client coordinates anchor the film art.
export class FilmReadings {
  private until = 0;
  private key: Screening | null = null;
  private signature = '';
  private card: HTMLElement | null = null;
  private marks: HTMLElement | null = null;
  private pins: string[] = [];
  private pointer = { x: 0, y: 0 };
  private measuredPage = '';
  private measuredAt = 0;
  private skyInk: DOMRect[] = [];
  rememberPin(d: Partial<Run>) {
    const id = JSON.stringify([d.hwKey, d.precision, d.conc, d.x, d.y]);
    if (this.pins.at(-1) !== id) this.pins = [...this.pins.slice(-1), id];
  }
  hover(x: number, y: number) {
    this.pointer = { x, y };
  }
  private readonly layer: HTMLElement;
  private readonly horizon: HTMLElement;
  constructor(layer: HTMLElement, horizon: HTMLElement) {
    this.layer = layer;
    this.horizon = horizon;
  }
  open(key: Screening) {
    this.key = key;
    this.until = Infinity;
    this.signature = '';
  }
  clear() {
    this.card?.remove();
    this.marks?.remove();
    this.card = null;
    this.marks = null;
    this.key = null;
    this.signature = '';
  }
  private seat(plot: { left: number; right: number; top: number; bottom: number }) {
    const card = this.card;
    if (!card) return;
    const avoid = [
      ...document.querySelectorAll<HTMLElement>(
        '.ghibli-toast.is-visible,.ghibli-ponyo-ham,.ghibli-carrier-ticket,.ghibli-zoom-reading,[data-testid="point-details-panel"],[data-testid$="-nudge"]',
      ),
    ]
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.height && r.width);
    const sky = this.horizon.getBoundingClientRect();
    if (innerWidth >= 640) {
      const id = `${innerWidth}/${innerHeight}/${scrollY}/${sky.top}/${sky.bottom}`;
      if (id !== this.measuredPage || performance.now() - this.measuredAt > 750) {
        this.measuredPage = id;
        this.measuredAt = performance.now();
        const ink: DOMRect[] = [];
        const add = (r: DOMRect) => {
          if (r.width && r.height && r.bottom > sky.top && r.top < sky.bottom) ink.push(r);
        };
        const themed = '[class*="ghibli-"],[data-testid^="ghibli-"],script,style,defs,[hidden]';
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        const range = new Range();
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const e = n.parentElement;
          if (!e || !n.textContent?.trim() || e.closest(themed)) continue;
          const box = e.getBoundingClientRect();
          if (box.bottom < sky.top || box.top > sky.bottom || !box.width) continue;
          range.selectNodeContents(n);
          for (const r of range.getClientRects()) add(r);
        }
        for (const e of document.querySelectorAll(
          'button,a[href],input,select,textarea,summary,[role=tab],[role=button],[role=checkbox],[role=switch],[tabindex="0"]',
        )) {
          if (!e.closest(themed)) add(e.getBoundingClientRect());
        }
        this.skyInk = ink;
      }
    }
    const put = (x: number, y: number, dock: string) => {
      const parent = dock === 'sky' ? this.horizon : this.layer;
      if (card.parentElement !== parent) parent.append(card);
      card.dataset.dock = dock;
      card.style.left = `${x - (dock === 'sky' ? sky.left : 0)}px`;
      card.style.top = `${y - (dock === 'sky' ? sky.top : 0)}px`;
    };
    // Only use the theme's own reserved sky or the actual plot. Never float over
    // the selector, price table, legend or other unrelated page content.
    if (innerWidth < 640) {
      const svg = document.querySelector<SVGSVGElement>('[data-testid="d3-chart-svg"]');
      const rect = svg?.getBoundingClientRect();
      if (rect) {
        card.style.maxWidth = `${rect.width - 6}px`;
        put(rect.left + 3, rect.bottom + 7, 'intertitle');
        return;
      }
    }
    if (innerWidth >= 640) {
      card.style.maxWidth = `${Math.min(605, innerWidth - 20)}px`;
      const { width: w, height: h } = card.getBoundingClientRect();
      for (let j = 0; j <= 5; j++)
        for (let i = 0; i <= 10; i++) {
          const x = sky.right - w - 8 - (Math.max(0, sky.width - w - 16) * i) / 10;
          const y = sky.top + 4 + (Math.max(0, sky.height - h - 10) * j) / 5;
          if (
            y >= 0 &&
            y + h < sky.bottom &&
            ![...avoid, ...this.skyInk].some((r) => overlap(x, y, w, h, r))
          ) {
            put(x, y, 'sky');
            return;
          }
        }
    }
    card.dataset.dock = 'plot';
    card.style.maxWidth = `${Math.min(605, Math.max(142, (plot.right - plot.left) * (innerWidth < 640 ? 0.57 : 0.74)))}px`;
    const { width: w, height: h } = card.getBoundingClientRect();
    const top = Math.max(plot.top + 4, sky.bottom + 4, 4);
    const bot = Math.min(plot.bottom, innerHeight) - h - 4;
    const labels = [...document.querySelectorAll<SVGElement>('[data-testid="d3-chart-svg"] text')]
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.width && r.height && r.top < plot.bottom && r.bottom > plot.top);
    const art = [
      ...(this.marks?.querySelectorAll('img,.ghibli-ember-delta,.ghibli-walk-blossom') ?? []),
    ].map((e) => e.getBoundingClientRect());
    let best = Infinity;
    for (let j = 0; j <= 6; j++) {
      const y = top + (Math.max(0, bot - top) * j) / 6;
      for (const x of [plot.right - w - 5, plot.left + 5]) {
        const score = [avoid, art, labels].reduce(
          (s, rs, i) => s + rs.reduce((n, r) => n + overlap(x, y, w, h, r), 0) * [10000, 30, 1][i],
          0,
        );
        if (score < best) {
          best = score;
          put(x, y, 'plot');
        }
      }
    }
  }
  place(svg: SVGSVGElement | null) {
    const k = this.key;
    if (!k) return;
    if (performance.now() > this.until) {
      this.clear();
      return;
    }
    const b = svg && plotBounds(svg);
    if (!svg || !b || b.bottom < 0 || b.top > innerHeight) {
      this.card?.remove();
      this.marks?.remove();
      this.signature = '';
      return;
    }
    const points = (
      svg.querySelector<CanvasPointLayerElement>('.canvas-point-layer')?.scatterPoints?.() ?? []
    )
      .filter((p) => selectedRun(p, b))
      .map((p) => {
        const d = p.datum as Run;
        return { ...p, datum: d, d };
      })
      .filter((p) => Number.isFinite(p.d.x) && Number.isFinite(p.d.y));
    if (points.length === 0) {
      this.card?.remove();
      this.marks?.remove();
      this.signature = '';
      return;
    }
    if (this.until === Infinity) this.until = performance.now() + 20000;
    const zh = document.documentElement.lang.startsWith('zh');
    // Y readings print as the pinned panel prints the metric. Seconds, slopes and x runs use
    // the same printer without the metric.
    const yKey = yMetricKey();
    const fmt = (n: number) => formatHoverValue(n, yKey);
    const goals = chartGoals(svg);
    const run = (p: (typeof points)[number]) =>
      filmRunLabel(p.d.hwKey, p.d.precision, p.d.conc, zh);
    const axis = svg.querySelector('.y-axis-label')?.textContent?.trim() ?? 'Y';
    const groups = new Map<string, typeof points>();
    for (const p of points) {
      const id = `${p.d.hwKey} / ${p.d.precision}`;
      const g = groups.get(id) ?? [];
      g.push(p);
      groups.set(id, g);
    }
    let chosen: typeof points, line: string, tokens: string[];
    if (k === 'kamaji') {
      chosen = [...points].sort((a, c) => a.d.y - c.d.y || a.d.x - c.d.x).slice(0, 6);
      line = zh
        ? `最低的 ${chosen.length} 个实测点 · ${axis}`
        : `Lowest ${chosen.length} measured points · ${axis}`;
      tokens = chosen.map((p) => fmt(p.d.y));
    } else if (k === 'doorway') {
      const counts = new Map<string, number>();
      for (const p of points) counts.set(p.d.precision, (counts.get(p.d.precision) ?? 0) + 1);
      const modes = [...counts].sort(([a], [c]) => a.localeCompare(c));
      chosen = modes.map(([m]) => points.find((p) => p.d.precision === m)!);
      line = zh
        ? `视野内 ${modes.length} 种精度 · ${points.length} 个实测点`
        : `${modes.length} precision${modes.length === 1 ? '' : 's'} in view · ${points.length} measured points`;
      tokens = modes.map(([m, n]) => `${m.toUpperCase()} × ${n}`);
    } else if (k === 'sanmask') {
      const sorted = points
        .filter((p) => Number.isFinite(p.d.p99_ttft) && p.d.p99_ttft > 0)
        .sort((a, c) => c.d.p99_ttft - a.d.p99_ttft);
      if (sorted.length === 0) {
        this.clear();
        return;
      }
      chosen = sorted.slice(0, 1);
      line = `${zh ? '最高 P99 首词延迟' : 'Highest P99 TTFT'}: ${formatHoverValue(chosen[0].d.p99_ttft)} s`;
      tokens = [run(chosen[0])];
    } else if (k === 'herontower') {
      chosen = [...groups.values()].map((g) => g[0]);
      line = zh
        ? `每个可见硬件／精度系列一块：${chosen.length} 块`
        : `One block per visible hardware/precision series: ${chosen.length}`;
      tokens = [...groups.keys()].map((_, i) => String(i + 1));
    } else if (k === 'goldoffer') {
      const winner = goals && bestRun(points, goals);
      if (!goals || !winner) {
        this.clear();
        return;
      }
      const legend =
        svg.closest('[data-slot="card"]')?.querySelector('[data-testid="chart-legend"]') ??
        document.querySelector('[data-testid="chart-legend"]');
      const hidden = legend?.querySelectorAll('input[type=checkbox]:not(:checked)').length ?? 0;
      chosen = [winner];
      line = `${zh ? (goals.maximizeY ? '黄金献给最高点' : '黄金献给最低点') : goals.maximizeY ? 'Gold for the highest point' : 'Gold for the lowest point'} · ${axis}: ${fmt(winner.d.y)}`;
      tokens = [run(winner), zh ? `隐藏系列 ${hidden}` : `Hidden series: ${hidden}`];
    } else if (k === 'forestwalk') {
      const front = goals ? frontierRuns(points, goals) : [];
      if (front.length === 0) {
        this.clear();
        return;
      }
      const closest = front.reduce(
        (best, p) =>
          Math.hypot(p.clientX - this.pointer.x, p.clientY - this.pointer.y) <
          Math.hypot(best.clientX - this.pointer.x, best.clientY - this.pointer.y)
            ? p
            : best,
        front[0],
      );
      const i = front.indexOf(closest);
      chosen = front.slice(Math.max(0, i - 3), i + 1);
      line = zh
        ? `帕累托前沿上的非支配点 · 第 ${i + 1} / ${front.length} 步`
        : `Nondominated on the Pareto frontier · step ${i + 1} of ${front.length}`;
      tokens = [run(closest), `${axis}: ${fmt(closest.d.y)}`];
    } else if (k === 'cookfire') {
      chosen = this.pins
        .map((id) =>
          points.find(
            (p) => JSON.stringify([p.d.hwKey, p.d.precision, p.d.conc, p.d.x, p.d.y]) === id,
          ),
        )
        .filter((p) => p !== undefined);
      if (chosen.length < 2) {
        line = zh
          ? '在当前视野内依次固定两个不同的实测点。'
          : 'Pin two different runs in this view to feed the hearth.';
        tokens = [];
      } else {
        const [a, c] = chosen;
        line = `${zh ? '后一次减去前一次' : 'Second pin minus first'} · ${axis}: ${fmt(c.d.y - a.d.y)}`;
        tokens = [`${run(a)}: ${fmt(a.d.y)}`, `${run(c)}: ${fmt(c.d.y)}`];
      }
    } else {
      let steep = -Infinity;
      chosen = [];
      for (const g of groups.values()) {
        const s = [...g].sort((a, c) => a.d.x - c.d.x);
        for (let i = 1; i < s.length; i++) {
          const a = s[i - 1],
            c = s[i],
            dx = c.d.x - a.d.x,
            dy = c.d.y - a.d.y;
          if (dx > 0 && dy !== 0 && Math.abs(dy / dx) > steep) {
            steep = Math.abs(dy / dx);
            // Ponyo runs uphill even when that means moving toward smaller X.
            chosen = dy > 0 ? [a, c] : [c, a];
          }
        }
      }
      if (chosen.length === 0) {
        this.clear();
        return;
      }
      const slope = (chosen[1].d.y - chosen[0].d.y) / (chosen[1].d.x - chosen[0].d.x);
      const yu = unit(axis, 'Δy'),
        xu = unit(svg.querySelector('.x-axis-label')?.textContent, 'Δx');
      line = `${zh ? '同系列最陡波段（有符号斜率）' : 'Steepest same-series wave (signed slope)'}: ${formatHoverValue(slope)} (${yu})/(${xu})`;
      tokens = [
        `${run(chosen[0])} → ${chosen[1].d.conc}`,
        `${zh ? '上升量' : 'Rise'} ${fmt(chosen[1].d.y - chosen[0].d.y)} ${yu} · ${zh ? '横向位移' : 'Run'} ${formatHoverValue(chosen[1].d.x - chosen[0].d.x)} ${xu}`,
      ];
    }
    const sig = JSON.stringify([
      k,
      line,
      tokens,
      chosen.map((p) => [Math.round(p.clientX), Math.round(p.clientY)]),
      k === 'cookfire' && chosen.length === 0 ? [Math.round(b.left), Math.round(b.bottom)] : null,
    ]);
    if (sig === this.signature) {
      this.seat(b);
      return;
    }
    this.signature = sig;
    this.card?.remove();
    this.marks?.remove();
    const card = document.createElement('aside');
    card.className = 'ghibli-screening no-export';
    card.dataset.screening = k;
    const img = document.createElement('img');
    img.src = asset(`${portraits[k]}.webp`);
    img.alt = '';
    card.append(img);
    const body = document.createElement('div'),
      name = document.createElement('strong'),
      text = document.createElement('span'),
      chips = document.createElement('span');
    name.textContent = names[k][zh ? 1 : 0];
    text.textContent = line;
    chips.className = 'ghibli-screening-chips';
    tokens.forEach((t) => {
      const chip = document.createElement('i');
      chip.textContent = t;
      if (k === 'doorway') {
        const swatches: Record<string, string> = {
          fp8: '#9d4339',
          fp4: '#477ca1',
          bf16: '#437559',
          int8: '#a07831',
        };
        chip.style.borderLeft = `8px solid ${swatches[t.split(' ')[0].toLowerCase()] ?? '#665188'}`;
      }
      chips.append(chip);
    });
    body.append(name, text, chips);
    card.append(body);
    this.layer.append(card);
    this.card = card;
    this.seat(b);
    const marks = document.createElement('div');
    marks.className = 'ghibli-screening-marks no-export';
    marks.dataset.filmMoment = k;
    if (k === 'cookfire' && chosen.length === 0) {
      // Wait beside the plot floor, not on an invented pin.
      const flame = document.createElement('img');
      flame.alt = '';
      flame.src = asset('sprites/calcifer.webp');
      flame.style.left = `${b.left + 46}px`;
      flame.style.top = `${Math.max(b.top + 40, Math.min(b.bottom, innerHeight) - 42)}px`;
      marks.append(flame);
    }
    chosen.forEach((p, i) => {
      const stamp = document.createElement('img');
      stamp.alt = '';
      stamp.src = k === 'kamaji' ? asset('sprites/soot-konpeito.webp') : img.src;
      stamp.dataset.station = String(i + 1);
      stamp.title = run(p);
      stamp.style.left = `${p.clientX}px`;
      stamp.style.top = `${p.clientY}px`;
      if (k === 'goldoffer') {
        const hidden = Number(tokens[1].match(/\d+/u)?.[0] ?? 0);
        stamp.style.width = `${48 + 48 * (1 - Math.exp(-hidden / 42))}px`;
        stamp.style.height = stamp.style.width;
      }
      if (k === 'forestwalk') {
        stamp.classList.add(
          i === chosen.length - 1 ? 'ghibli-forest-spirit' : 'ghibli-forest-print',
        );
      }
      if (k === 'cookfire') stamp.src = asset('sprites/calcifer.webp');
      const size =
        (k === 'forestwalk' && i === chosen.length - 1) || k === 'cookfire'
          ? 66
          : parseFloat(stamp.style.width) || 46;
      const center = (x: number, y: number) => ({
        x: Math.min(b.right - size / 2 - 2, Math.max(b.left + size / 2 + 2, x)),
        y: Math.min(b.bottom - 2, Math.max(b.top + size + 2, y)),
      });
      const pos = center(p.clientX, p.clientY);
      stamp.style.left = `${pos.x}px`;
      stamp.style.top = `${pos.y}px`;
      if (k === 'forestwalk' && i === chosen.length - 1) {
        for (let j = 0; j < 4; j++) {
          const sprout = document.createElement('i');
          sprout.className = 'ghibli-walk-blossom';
          const dx = pos.x < (b.left + b.right) / 2 ? 1 : -1,
            dy = pos.y + 36 < b.bottom ? 1 : -1;
          sprout.style.left = `${Math.min(b.right - 14, Math.max(b.left + 14, pos.x + dx * (14 + j * 12)))}px`;
          sprout.style.top = `${Math.min(b.bottom - 14, Math.max(b.top + 14, pos.y + dy * (4 + j * 6)))}px`;
          sprout.style.animationDelay = `${j * 65}ms`;
          marks.append(sprout);
        }
      }
      if (k === 'kamaji' && i === 0) {
        const speaker = stamp.cloneNode() as HTMLImageElement;
        speaker.src = img.src;
        speaker.style.left = `${Math.min(b.right - 26, pos.x + 43)}px`;
        speaker.style.top = `${Math.max(b.top + 49, pos.y - 52)}px`;
        speaker.style.zIndex = '24';
        marks.append(speaker);
      }
      if (k === 'cookfire' && i === 1) {
        const from = center(chosen[0].clientX, chosen[0].clientY);
        const dx = from.x - pos.x,
          dy = from.y - pos.y;
        const trail = document.createElement('i');
        trail.className = 'ghibli-ember-route';
        trail.style.left = `${from.x}px`;
        trail.style.top = `${from.y - 20}px`;
        trail.style.width = `${Math.hypot(dx, dy)}px`;
        trail.style.rotate = `${Math.atan2(-dy, -dx)}rad`;
        marks.append(trail);
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
          stamp.animate(
            [
              { translate: `${dx}px ${dy}px`, offset: 0 },
              { translate: `${dx}px ${dy}px`, offset: 0.2 },
              { translate: `${dx * 0.5}px ${dy * 0.5 - 18}px`, offset: 0.55 },
              { translate: '0px 0px', offset: 1 },
            ],
            { duration: 1300, easing: 'ease-in-out' },
          );
        const change = p.d.y - chosen[0].d.y,
          tag = document.createElement('span');
        tag.className = 'ghibli-ember-delta';
        tag.textContent = `Δ ${change > 0 ? '+' : ''}${fmt(change)} ${unit(axis, axis)}`;
        tag.style.left = `${Math.max(b.left + 3, Math.min(b.right - 126, pos.x + (innerWidth < 640 ? -42 : 20)))}px`;
        tag.style.top = `${Math.max(b.top + 2, pos.y - 15)}px`;
        marks.append(tag);
      }
      marks.append(stamp);
      if (k === 'wavecrest' && i === 0 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const dx = chosen[1].clientX - p.clientX,
          dy = chosen[1].clientY - p.clientY;
        stamp.animate(
          [
            { translate: '0 0' },
            { translate: `${dx / 2}px ${dy / 2 - 12}px` },
            { translate: `${dx}px ${dy}px` },
          ],
          { duration: 1800, iterations: 3, direction: 'alternate', easing: 'ease-in-out' },
        );
      }
    });
    this.layer.append(marks);
    this.marks = marks;
  }
}
