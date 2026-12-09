import { formatHoverValue as num } from '@/components/inference/utils/tooltipUtils';

import { foodDataUri } from './orange-chicken-art';
import type { KitchenRun } from './orange-chicken-order-board';
import { dishName, type PlotKitchen, type PlotOrder } from './orange-chicken-plot-kitchen';

type Special = 'gap' | 'tasteoff' | 'portion';
const menu = [
  ['gap', 'Crack the gap fortune', '掰开差距签', 'cookie'],
  ['tasteoff', 'Orange Chicken vs Beijing Beef', '陈皮鸡对北京牛', 'dumpling'],
  ['portion', 'Ask for the Panda portion', '来一勺熊猫分量', 'box'],
] as const;
const series = (v: KitchenRun) => [v.hwKey || v.hw, v.framework, v.precision].join('|');
const name = (v: KitchenRun) => `${dishName(v)} · ${(v.precision ?? '').toUpperCase()}`;

/** Each special is made to order from the points in this viewport, never
 * from a fixture name, another model, a roofline or an offscreen run. */
export class HouseSpecials {
  readonly el = document.createElement('section');
  readonly receipt = document.createElement('output');
  private runs: KitchenRun[] = [];
  private rental = false;
  private readonly buttons: HTMLButtonElement[] = [];
  private readonly zh: boolean;
  private readonly plot: PlotKitchen;
  private readonly ring: () => void;
  constructor(zh: boolean, plot: PlotKitchen, ring: () => void, readVisible: () => KitchenRun[]) {
    this.zh = zh;
    this.plot = plot;
    this.ring = ring;
    this.el.className = 'oc-house-specials no-export';
    this.el.setAttribute('aria-label', zh ? '熊猫快餐今日特餐' : 'Panda Express house specials');
    const kicker = document.createElement('strong');
    kicker.textContent = zh ? '熊猫快餐 / 今日特餐' : 'PANDA EXPRESS / HOUSE SPECIALS';
    this.el.append(kicker);
    for (const [id, en, cn, food] of menu) {
      const button = document.createElement('button'),
        art = document.createElement('img');
      button.type = 'button';
      button.dataset.ocSpecial = id;
      art.alt = '';
      art.src = foodDataUri(food);
      button.append(art, zh ? cn : en);
      button.addEventListener('click', () => {
        this.plot.reveal();
        this.runs = readVisible();
        this.serve(id);
      });
      this.buttons.push(button);
      this.el.append(button);
    }
    this.receipt.setAttribute('aria-live', 'polite');
    this.el.append(this.receipt);
  }
  update(runs: KitchenRun[], rental: boolean) {
    const changed =
      rental !== this.rental ||
      runs.length !== this.runs.length ||
      runs.some((run, i) => run !== this.runs[i]);
    this.runs = runs;
    this.rental = rental;
    const count = new Set(runs.filter((r) => Number.isFinite(r.tput_per_gpu)).map(series)).size;
    this.buttons[0]!.disabled = count < 2;
    this.buttons[1]!.disabled = count < 2;
    this.buttons[2]!.disabled = runs.filter((r) => this.value(r) > 0).length < 2;
    const active = this.plot.serving;
    if (changed && (active === 'gap' || active === 'tasteoff' || active === 'portion'))
      this.serve(active, true);
  }
  private value(r: KitchenRun) {
    return (this.rental ? r.tokensPerDollarR : r.tokensPerDollarH)?.y ?? 0;
  }
  private serve(beat: Special, refresh = false) {
    const peaks = new Map<string, KitchenRun>();
    for (const r of this.runs) {
      if (!Number.isFinite(r.tput_per_gpu)) continue;
      const prev = peaks.get(series(r));
      if (!prev || r.tput_per_gpu! > prev.tput_per_gpu!) peaks.set(series(r), r);
    }
    const sorted = [...peaks.values()].sort((a, b) => b.tput_per_gpu! - a.tput_per_gpu!);
    let a: KitchenRun | undefined = sorted[0],
      b: KitchenRun | undefined = sorted[1];
    let caption: string;
    if (beat === 'portion') {
      const costs = this.runs
        .filter((r) => this.value(r) > 0)
        .sort((x, y) => this.value(y) - this.value(x));
      a = costs[0];
      b = costs.at(-1);
      if (!a || !b) return;
      const unit = this.plot.metricTitle(this.rental ? 'tokensPerDollarR' : 'tokensPerDollarH');
      caption = this.zh
        ? `熊猫分量！${unit}。可见最高和最低：${name(a)}（并发 ${a.conc}）${num(this.value(a))}，${name(b)}（并发 ${b.conc}）${num(this.value(b))}。一勺抵 ${num(this.value(a) / this.value(b))} 勺。`
        : `The Panda portion! ${unit}. Visible high vs low: ${name(a)} (conc ${a.conc}) ${num(this.value(a))} vs ${name(b)} (conc ${b.conc}) ${num(this.value(b))}. One scoop serves ${num(this.value(a) / this.value(b))}×.`;
    } else {
      if (beat === 'tasteoff')
        for (let i = 1; i < sorted.length; i++) {
          const hi = sorted[i - 1]!,
            lo = sorted[i]!;
          if (a && b && hi.tput_per_gpu! - lo.tput_per_gpu! < a.tput_per_gpu! - b.tput_per_gpu!) {
            a = hi;
            b = lo;
          }
        }
      if (!a || !b) return;
      const gap = num(a.tput_per_gpu! - b.tput_per_gpu!);
      const lead =
        beat === 'gap'
          ? this.zh
            ? '幸运签：可见系列前两名'
            : 'Fortune cookie: top two visible series'
          : this.zh
            ? '陈皮鸡对北京牛：最接近的两个可见系列'
            : 'Orange Chicken vs Beijing Beef: closest visible series';
      const unit = this.plot.metricTitle('tpPerGpu');
      caption = this.zh
        ? `${lead}。${unit}，各系列最高：${name(a)} ${num(a.tput_per_gpu!)} 对 ${name(b)} ${num(b.tput_per_gpu!)}；相差 ${gap}。`
        : `${lead}. ${unit}, highest by series: ${name(a)} ${num(a.tput_per_gpu!)} vs ${name(b)} ${num(b.tput_per_gpu!)}; gap ${gap}.`;
    }
    const order: PlotOrder = { beat, run: a, from: b, caption };
    this.receipt.textContent = caption;
    this.receipt.dataset.served = beat;
    if (refresh) {
      this.plot.updateReceipt(order);
      return;
    }
    this.plot.serve([order]);
    this.ring();
    this.plot.reveal();
  }
}
