import { bestByY, readStockGoals } from '@/components/effects/chart-goals';
import { chartMetric, kitchenPrice } from './orange-chicken-units';
import { formatHoverValue } from '@/components/inference/utils/tooltipUtils';

import { seriesLesson } from './orange-chicken-fortune';
import type { KitchenRun } from './orange-chicken-order-board';
import { dishName, type PlotKitchen } from './orange-chicken-plot-kitchen';
import { serviceArt } from './orange-chicken-service-art';
import { ServiceWindow } from './orange-chicken-window';

const dishes = [
  ['chow', 'Chow Mein', '炒面'],
  ['rice', 'Fried Rice', '炒饭'],
  ['shrimp', 'Honey Walnut Shrimp', '蜜汁核桃虾'],
  ['kung-pao', 'Kung Pao Chicken', '宫保鸡丁'],
  ['broccoli', 'Broccoli Beef', '西兰花牛肉'],
  ['rangoon', 'Cream Cheese Rangoon', '奶油芝士蟹角'],
  ['egg-roll', 'Chicken Egg Roll', '鸡肉春卷'],
  ['sweetfire', 'SweetFire Chicken Breast', '甜辣鸡胸肉'],
  ['teriyaki', 'Grilled Teriyaki Chicken', '照烧烤鸡'],
] as const;
const menuPhoto = (id: string) => `/decorative/orange-chicken/oc-menu-${id}.webp`;
const specials = [
  ['premium', 'Honey Walnut premium', '核桃虾加价', menuPhoto('shrimp')],
  ['batch', 'Fresh batch: newest kitchen date', '新鲜出锅：最新实测日期', menuPhoto('kung-pao')],
  ['lucky', 'Fortune cookie lucky numbers', '幸运饼：幸运号码', serviceArt.cookie],
  ['queue', 'Your P99 queue ticket', 'P99 取餐票', serviceArt.receipt],
  ['roundup', 'Panda Cares round-up', '熊猫爱心凑整', '/decorative/orange-chicken/oc-cares.webp'],
  [
    'airport',
    'Best airport food? Catch your flight',
    '机场最佳餐点？赶飞机套餐',
    menuPhoto('teriyaki'),
  ],
  [
    'sample',
    'Is Orange Chicken authentic? Try a free sample',
    '陈皮鸡正宗吗？免费试吃',
    serviceArt.sample,
  ],
  [
    'smart',
    'Wok Smart: energy per output token',
    '智选炒锅：每个输出词元能耗',
    '/decorative/orange-chicken/oc-wok-smart.webp',
  ],
  ['skimp', 'Skimp-o-meter: last two pins', '分量计：最近两次选点', serviceArt.family],
] as const;
type Special = (typeof specials)[number][0];
const fmt = formatHoverValue;
const count = (n: number) => n.toLocaleString('en-US');
const day = (r: KitchenRun) => (r.actualDate ?? r.date ?? '').slice(0, 10);
const rowFor = (id: string, r: KitchenRun) =>
  Boolean(r.hwKey) && (id === r.hwKey || id === `${r.date}_${r.hwKey}`);
interface Serving {
  run: KitchenRun;
  text: string;
}

/** Reads the chart's checked legend rows in their rendered order. The theme's
 * own keyboard/pointer menu never changes a stock filter or consumes plot input. */
export class DishCounter {
  private readonly select = document.createElement('select');
  private readonly buttons = new Map<Special, HTMLButtonElement>();
  private runs: KitchenRun[] = [];
  private rows: string[] = [];
  private legendIds: string[] = [];
  private pinKeys: string[] = [];
  private sig = '';
  private readonly axis: () => string;
  private readonly zh: boolean;
  private readonly card: HTMLElement;
  private readonly plot: PlotKitchen;
  private readonly window: ServiceWindow;
  private fortuneVisit = 0;
  constructor(
    zh: boolean,
    svg: SVGSVGElement,
    card: HTMLElement,
    plot: PlotKitchen,
    host: HTMLElement,
    cue: (sizzle: boolean) => void,
  ) {
    this.zh = zh;
    try {
      this.fortuneVisit = Math.max(
        0,
        Number.parseInt(localStorage.getItem('orange-chicken-fortune-word') ?? '0', 10) || 0,
      );
    } catch {
      /* The counter still rotates words in memory. */
    }
    this.card = card;
    this.plot = plot;
    this.axis = () => svg.querySelector('.y-axis-label')?.textContent?.trim() ?? '';
    this.select.setAttribute('aria-label', zh ? '按图例顺序上菜' : 'Plate a visible legend series');
    this.select.className = 'oc-dish-selector';
    this.select.addEventListener('change', () => {
      const i = this.rows.indexOf(this.select.value);
      const r = this.runs.find((v) => rowFor(this.select.value, v));
      if (r && i !== -1) {
        this.plate(r);
        this.plot.reveal();
      }
      this.select.selectedIndex = 0;
    });
    host.append(this.select);
    for (const [id, en, cn, src] of specials) {
      const b = document.createElement('button'),
        im = new Image();
      b.type = 'button';
      b.dataset.ocDishSpecial = id;
      im.alt = '';
      im.src = src;
      b.append(im, zh ? cn : en);
      host.append(b);
      this.buttons.set(id, b);
      b.addEventListener('click', () => {
        const s = this.special(id);
        if (!s) return;
        if (id === 'lucky') {
          this.fortuneVisit++;
          try {
            localStorage.setItem('orange-chicken-fortune-word', String(this.fortuneVisit));
          } catch {
            /* Optional persistence. */
          }
        }
        cue(['batch', 'smart', 'sample', 'skimp'].includes(id));
        this.plot.serve([
          {
            beat: 'glaze',
            run: s.run,
            caption: `${id === 'smart' ? (zh ? '智选炒锅' : 'Wok Smart') : zh ? cn : en}: ${s.text}`,
            photo: { id, src },
          },
        ]);
        this.plot.reveal();
      });
    }
    this.window = new ServiceWindow(zh, svg, host, plot);
  }
  dispose() {
    this.window.dispose();
  }
  update(runs: KitchenRun[]) {
    this.runs = runs;
    const ids = [
      ...this.card.querySelectorAll<HTMLInputElement>('input[id^="checkbox-"]:checked'),
    ].map((e) => e.id.slice(9));
    this.legendIds = [...new Set(ids)];
    this.rows = this.legendIds.filter((id) => runs.some((r) => rowFor(id, r)));
    const sig = `${this.legendIds.join('|')}:${this.rows.join('|')}`;
    if (this.sig !== sig) {
      this.sig = sig;
      this.select.replaceChildren(
        new Option(this.zh ? '按图例点餐…' : 'Plate a legend series…', ''),
        ...this.rows.map((id) => {
          const d = dishes[this.legendIds.indexOf(id) % dishes.length]!,
            r = runs.find((v) => rowFor(id, v))!;
          return new Option(`${dishName(r)} · ${d[this.zh ? 2 : 1]}`, id);
        }),
      );
    }
    this.select.disabled = this.rows.length === 0;
    this.window.update(runs);
    this.refresh();
  }
  private refresh() {
    for (const [id, b] of this.buttons) b.disabled = !this.special(id);
  }
  legend(el: EventTarget | null) {
    if (!(el instanceof Element)) return false;
    const id = el.closest('label')?.htmlFor?.slice(9);
    if (!id || !this.rows.includes(id)) return false;
    const r = this.runs.find((v) => rowFor(id, v));
    if (r) this.plate(r);
    return Boolean(r);
  }
  plate(r: KitchenRun, panel?: HTMLElement) {
    const i = this.rows.findIndex((id) => rowFor(id, r));
    if (i === -1) return;
    const d = dishes[this.legendIds.indexOf(this.rows[i]!) % dishes.length]!,
      axis = this.axis();
    const metric = chartMetric();
    // The series' best y under the stock chart's goals, or its plain maximum without goals.
    const lower = readStockGoals()?.maximizeY === false;
    const visible = this.runs.filter(
      (v): v is KitchenRun & { y: number } =>
        rowFor(this.rows[i]!, v) && typeof v.y === 'number' && Number.isFinite(v.y),
    );
    const peak = bestByY(visible, { maximizeY: !lower });
    if (!peak) return;
    const title = this.zh ? '本系列可见' : 'Visible series';
    const way = lower ? (this.zh ? '最低' : 'minimum') : this.zh ? '最高' : 'maximum';
    this.plot.serve(
      [
        {
          beat: 'glaze',
          run: peak,
          from: r,
          photo: { id: d[0], src: menuPhoto(d[0]) },
          // formatHoverValue needs the y_ config key for watt and small-energy formatting.
          caption: `${d[this.zh ? 2 : 1]} · ${title} ${way}: ${fmt(peak.y!, metric && `y_${metric}`)} · ${axis}`,
        },
      ],
      panel,
    );
  }
  pin(r: KitchenRun, panel: HTMLElement) {
    const courses = this.window.pin(r);
    const k = this.key(r);
    if (this.pinKeys.at(-1) !== k) this.pinKeys = [...this.pinKeys.slice(-1), k];
    this.refresh();
    this.plate(r, panel);
    return courses;
  }
  private key(r: KitchenRun) {
    return [r.date, r.hwKey, r.model, r.precision, r.conc, r.tput_per_gpu].join('|');
  }
  private special(id: Special): Serving | undefined {
    const runs = this.runs,
      zh = this.zh;
    // The benchmark data stores an unmeasured latency, cost or energy as 0, so only positive
    // values are measurements.
    const rank = (v: (r: KitchenRun) => number | undefined) =>
      runs
        .filter((r) => {
          const n = v(r);
          return typeof n === 'number' && Number.isFinite(n) && n > 0;
        })
        .sort((a, b) => v(a)! - v(b)!);
    if (id === 'batch') {
      const run = runs
        .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(day(r)))
        .sort((a, b) => day(b).localeCompare(day(a)))[0];
      if (run) return { run, text: day(run) };
    } else if (id === 'lucky' || id === 'sample') {
      const ordered = rank((r) => r.conc),
        run = ordered.at(-1);
      if (run) {
        const ns = [...new Set(ordered.map((r) => r.conc!))].toReversed().slice(0, 6);
        return {
          run,
          text:
            id === 'lucky'
              ? `${zh ? '最高并发数' : 'Highest distinct concurrencies'}: ${ns.map(count).join(' · ')}. ${seriesLesson(run, zh, `concurrency ${this.axis()}`, this.fortuneVisit)}`
              : `${zh ? '最繁忙的一锅' : 'Busiest batch'}: ${count(run.conc!)} ${zh ? '个并发会话' : 'concurrent sessions'}`,
        };
      }
    } else if (id === 'queue' || id === 'airport') {
      const ordered = rank((r) => r.p99_ttft),
        run = id === 'queue' ? ordered.at(-1) : ordered[0];
      if (run)
        return {
          run,
          text: `${zh ? (id === 'queue' ? '最慢首词等待' : '最短首词等待') : id === 'queue' ? 'Your order will be ready in' : 'Shortest first-token wait'}: ${fmt(run.p99_ttft!)} s`,
        };
    } else if (id === 'premium' || id === 'roundup') {
      const price = kitchenPrice(chartMetric());
      const cost = price.value;
      const ordered = rank(cost),
        lo = ordered[0],
        hi = ordered.at(-1);
      if (lo && hi) {
        const v = cost(hi)!,
          unit = this.plot.metricTitle(price.unit);
        return {
          run: hi,
          text:
            id === 'premium'
              ? zh
                ? `${dishName(hi)}（并发 ${hi.conc}）成本 ${fmt(v)}，${dishName(lo)}（并发 ${lo.conc}）成本 ${fmt(cost(lo)!)}，相差 ${fmt(v - cost(lo)!)} ${unit}。`
                : `${dishName(hi)} (conc ${hi.conc}) costs ${fmt(v)}; ${dishName(lo)} (conc ${lo.conc}) costs ${fmt(cost(lo)!)}; the difference is ${fmt(v - cost(lo)!)} ${unit}.`
              : zh
                ? `${dishName(hi)}（并发 ${hi.conc}）成本 ${fmt(v)}，凑整至 ${fmt(Math.ceil(v))} 需加 ${fmt(Math.ceil(v) - v)} ${unit}；最低价是 ${dishName(lo)}（并发 ${lo.conc}）的 ${fmt(cost(lo)!)}。`
                : `Round ${dishName(hi)} (conc ${hi.conc}) from ${fmt(v)} to ${fmt(Math.ceil(v))} by adding ${fmt(Math.ceil(v) - v)} ${unit}; ${dishName(lo)} (conc ${lo.conc}) costs the least at ${fmt(cost(lo)!)}.`,
        };
      }
    } else if (id === 'smart') {
      const run = rank((r) => r.joules_per_output_token).find(
        (r) => r.joules_per_output_token! > 0,
      );
      if (run)
        return {
          run,
          text: `${fmt(run.joules_per_output_token!, 'y_measuredJPerOutputToken')} · ${this.plot.metricTitle('measuredJPerOutputToken')}`,
        };
    } else {
      const [a, b] = this.pinKeys.map((k) => runs.find((r) => this.key(r) === k));
      if (a?.tput_per_gpu && b?.tput_per_gpu)
        return {
          run: b,
          text: `${fmt(a.tput_per_gpu)} → ${fmt(b.tput_per_gpu)} · ${this.plot.metricTitle('tpPerGpu')} · ${fmt(100 * (b.tput_per_gpu / a.tput_per_gpu - 1))}%`,
        };
    }
  }
}
