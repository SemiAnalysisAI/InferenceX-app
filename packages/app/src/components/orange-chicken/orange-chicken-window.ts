import { chartMetric, kitchenPrice, stockUnit } from './orange-chicken-units';
import { formatHoverValue as fmt } from '@/components/inference/utils/tooltipUtils';
import { readStockGoals, stockGlobalFrontier } from '@/components/effects/chart-goals';

import type { KitchenRun } from './orange-chicken-order-board';
import { dishName, type PlotKitchen, type PlotOrder } from './orange-chicken-plot-kitchen';
import { callOcOrder, playWindowCue } from './orange-chicken-audio';

const menu = [
  ['sizing', 'Size my pin order', '按选点数配餐'],
  ['split', 'Half Chow Mein, half Fried Rice', '炒面炒饭双拼'],
  ['door', 'Is the line out the door?', '队伍排到门外了吗？'],
  ['lto', 'Limited-time Hot Orange Chicken', '限时辣味陈皮鸡'],
  ['petition', 'Bring back Eggplant Tofu', '请让茄子豆腐回归'],
  ['third', 'The one-third club', '三分之一俱乐部'],
  ['numbers', 'Open the lucky-number cookie', '拆开幸运数字签语饼'],
  ['catering', 'Count the catering trays', '清点聚餐餐盘'],
  ['pails', 'Stack the red takeout cartons', '叠放红色外带盒'],
  ['swap', 'Swap the two entrées', '交换双拼主菜'],
  ['upcharge', 'Price the premium shrimp', '计算高级虾仁加价'],
  ['greens', 'Serve Wok Smart broccoli', '盛一份轻盈西兰花'],
] as const;
type Id = (typeof menu)[number][0];
const base = '/decorative/orange-chicken/';
const photo = (id: string, name = id) => ({ id, src: `${base}oc-${name}.webp` });
const pinKey = (r: KitchenRun) =>
  [r.date, r.hwKey, r.model, r.precision, r.conc, r.tput_per_gpu, r.run_url].join('|');
const series = (r: KitchenRun) => r.hwKey || r.hw || '';
const numeric = (v: number | undefined): v is number => typeof v === 'number' && Number.isFinite(v);
const day = (r: KitchenRun) => (r.actualDate || r.date || '').slice(0, 10);
const sizes = [
  ['bowl', 'Bowl', '单人碗'],
  ['plate', 'Plate', '双拼餐盘'],
  ['bigger', 'Bigger Plate', '加大餐盘'],
  ['feast', 'Family Feast', '家庭套餐'],
] as const;
type WindowCourse = NonNullable<PlotOrder['window']>;

/**
 * The per-GPU throughput range across pinned runs. Each run was measured on its own hardware and
 * GPU count, so the values are compared, never added together.
 */
export function pinnedThroughput(runs: readonly KitchenRun[]) {
  let low = Infinity;
  let high = -Infinity;
  for (const r of runs) {
    if (!numeric(r.tput_per_gpu)) return undefined;
    low = Math.min(low, r.tput_per_gpu);
    high = Math.max(high, r.tput_per_gpu);
  }
  return runs.length > 0 ? { low, high } : undefined;
}

/** The window remembers only the visitor's distinct native pin selections that still exist on this chart. */
export class ServiceWindow {
  private pins: string[] = [];
  private orders = new Map<Id, PlotOrder>();
  private buttons = new Map<Id, HTMLButtonElement>();
  private call = '';
  private pinnedConcurrency?: number;
  private zh: boolean;
  private svg: SVGSVGElement;
  private reset: HTMLButtonElement;
  private plot: PlotKitchen;
  private hidden?: number;
  private axis = '';
  private grouped = 0;
  private pending = new Set<Id>();
  private delivery?: number;
  constructor(zh: boolean, svg: SVGSVGElement, host: HTMLElement, plot: PlotKitchen) {
    this.zh = zh;
    this.svg = svg;
    this.plot = plot;
    plot.currentWindow = (id) => this.orders.get(id as Id);
    const group = document.createElement('fieldset'),
      legend = document.createElement('legend');
    group.className = 'oc-window-menu';
    legend.textContent = zh ? '熊猫快餐 · 外带窗口' : 'PANDA EXPRESS / TAKEOUT WINDOW';
    group.append(legend);
    for (const [id, en, cn] of menu) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.ocWindow = id;
      b.textContent = zh ? cn : en;
      b.addEventListener('click', () => {
        const order = this.orders.get(id);
        if (!order) return;
        this.cancelDelivery();
        void playWindowCue(id === 'lto' || id === 'split');
        plot.serve([order]);
        plot.reveal();
        if (id === 'door' && this.pinnedConcurrency !== undefined)
          void callOcOrder(this.pinnedConcurrency);
      });
      this.buttons.set(id, b);
      group.append(b);
    }
    this.reset = document.createElement('button');
    this.reset.type = 'button';
    this.reset.textContent = zh ? '清空本单选点' : 'Clear this pin order';
    this.reset.addEventListener('click', () => {
      this.pins = [];
      this.update(this.last);
    });
    group.append(this.reset);
    host.append(group);
  }
  private last: KitchenRun[] = [];
  private cancelDelivery() {
    window.clearTimeout(this.delivery);
    this.pending.clear();
  }
  dispose() {
    this.cancelDelivery();
  }
  pin(r: KitchenRun) {
    this.cancelDelivery();
    const k = pinKey(r);
    const fresh = !this.pins.includes(k);
    this.pins = [...this.pins.filter((p) => p !== k), k];
    this.update(this.last);
    if (!fresh) return [];
    const ids: Id[] = [
      'sizing',
      ...(this.orders.has('swap') ? ['swap' as const] : []),
      'numbers',
      'catering',
    ];
    return ids.map((id) => this.orders.get(id)).filter((o): o is PlotOrder => Boolean(o));
  }
  update(runs: KitchenRun[]) {
    this.last = runs;
    this.orders.clear();
    const zh = this.zh,
      choice = (en: string, cn: string) => (zh ? cn : en);
    const save = (
      id: Id,
      run: KitchenRun,
      caption: string,
      items: WindowCourse['items'],
      badge: string,
      share?: number,
    ) => {
      const order: PlotOrder = { beat: 'glaze', run, caption, window: { id, items, badge, share } };
      this.orders.set(id, order);
      this.plot.updateMetricWindow(order);
    };
    const pinned = this.pins
      .map((k) => runs.find((r) => pinKey(r) === k))
      .filter((r): r is KitchenRun => Boolean(r));
    this.pins = pinned.map(pinKey);
    this.reset.disabled = pinned.length === 0;
    const last = pinned.at(-1);
    this.pinnedConcurrency = last?.conc;
    const n = pinned.length;
    if (last && numeric(last.conc) && numeric(last.isl) && numeric(last.osl))
      save(
        'numbers',
        last,
        choice(
          `Lucky numbers from this run: conc ${last.conc.toLocaleString('en-US')}, input ${last.isl}, output ${last.osl} tokens.`,
          `本单幸运数字：并发 ${last.conc.toLocaleString('en-US')}，输入 ${last.isl}、输出 ${last.osl} 个 token。`,
        ),
        [photo('fortune-cookie')],
        choice('LUCKY NUMBERS', '幸运数字'),
      );
    if (last && numeric(last.physicalChips) && last.physicalChips > 0)
      save(
        'catering',
        last,
        choice(
          `Catering for ${last.physicalChips} physical chips: ${Math.ceil(last.physicalChips / 4)} trays at four chips per tray.`,
          `按每盘四枚芯片配餐：此单 ${last.physicalChips} 枚物理芯片，需 ${Math.ceil(last.physicalChips / 4)} 盘。`,
        ),
        [photo('order-feast')],
        choice('CATERING TRAYS', '聚餐配盘'),
      );
    const prior = pinned.findLast(
      (r) => r.precision && last?.precision && r.precision !== last.precision,
    );
    if (prior && last && numeric(prior.tput_per_gpu) && numeric(last.tput_per_gpu))
      save(
        'swap',
        last,
        choice(
          `Two-entrée swap: ${prior.precision?.toUpperCase()} ${fmt(prior.tput_per_gpu)}; ${last.precision?.toUpperCase()} ${fmt(last.tput_per_gpu)} ${stockUnit('throughput')}. Separate runs.`,
          `双拼换菜：${prior.precision?.toUpperCase()} ${fmt(prior.tput_per_gpu)}；${last.precision?.toUpperCase()} ${fmt(last.tput_per_gpu)} ${stockUnit('throughput', true)}。两次独立实测。`,
        ),
        [photo('bowl-orange'), photo('bowl-beijing')],
        choice('TWO ENTRÉES', '主菜双拼'),
      );
    const range = pinnedThroughput(pinned);
    if (last && range) {
      const [id, en, cn] = sizes[Math.min(3, n - 1)]!,
        name = choice(en, cn),
        low = fmt(range.low),
        high = fmt(range.high);
      save(
        'sizing',
        last,
        n === 1
          ? choice(
              `${name} for 1 pinned run, ${dishName(last)} at ${high} ${stockUnit('throughput')}.`,
              `${name}含 1 个已选实测点：${dishName(last)}，${high} ${stockUnit('throughput', true)}。`,
            )
          : choice(
              `${name} for ${n} pinned runs, ${low} to ${high} ${stockUnit('throughput')}. Separate runs are compared, not added.`,
              `${name}含 ${n} 个已选实测点：单卡吞吐量 ${low} 至 ${high} ${stockUnit('throughput', true)}。各自独立实测，只比较，不相加。`,
            ),
        [photo(`order-${id}`)],
        name,
      );
    }
    const max = Math.max(...runs.map((r) => r.conc ?? -1)),
      queue = runs.filter((r) => r.conc === max);
    this.call =
      last?.conc === undefined
        ? ''
        : choice(`Order ${last.conc}, please pull forward.`, `请 ${last.conc} 号到窗口取餐。`);
    if (queue.length > 0)
      save(
        'door',
        last || queue[0]!,
        choice(
          `${queue.length} ${queue.length === 1 ? 'run is' : 'runs are'} in line at the highest conc ${max}.`,
          `最高并发数 ${max}，排队的实测点有 ${queue.length} 个。`,
        ) + (this.call ? ` ${this.call}` : ''),
        Array.from({ length: queue.length }, () => photo('pickup-sign')),
        choice('DRIVE-THRU', '得来速'),
      );
    const newest = runs
      .filter((r) => /^\d{4}-\d\d-\d\d$/.test(day(r)))
      .sort((a, b) => day(b).localeCompare(day(a)))[0];
    if (newest) {
      const date = day(newest),
        fresh = runs.filter((r) => day(r) === date).length;
      save(
        'lto',
        newest,
        choice(
          `Hot Orange Chicken is back: ${fresh} visible runs share the newest date, ${date}.`,
          `辣味陈皮鸡回归：可见最新日期 ${date} 有 ${fresh} 个实测点。`,
        ),
        [photo('hot-orange')],
        choice('LIMITED TIME', '限时供应'),
      );
    }
    const card = this.svg.closest('[data-slot="card"]');
    const legend = new Map(
      [...(card?.querySelectorAll<HTMLInputElement>('input[id^="checkbox-"]') ?? [])].map((e) => [
        e.id,
        e.checked,
      ]),
    );
    const serving = [...legend.values()].filter(Boolean).length;
    const hidden = legend.size - serving;
    if (hidden && runs[0])
      save(
        'pails',
        runs[0],
        choice(
          `One takeout carton per hidden series: ${hidden} cartons; ${serving} series still serving.`,
          `每个隐藏系列装一盒：${hidden} 个外带盒，仍供应 ${serving} 个系列。`,
        ),
        [photo('family-carton')],
        choice(`CARTONS × ${hidden}`, `餐盒 × ${hidden}`),
      );
    const metric = chartMetric();
    const axis = metric ?? '';
    const price = kitchenPrice(metric);
    const cost = price.value;
    const priced = runs.filter((r) => numeric(cost(r))).sort((a, b) => cost(a)! - cost(b)!);
    const expensive = priced.at(-1),
      middle = Math.floor(priced.length / 2);
    if (expensive) {
      const median =
          (cost(priced[middle]!)! + cost(priced[Math.floor((priced.length - 1) / 2)]!)!) / 2,
        top = cost(expensive)!,
        unit = this.plot.metricTitle(price.unit);
      save(
        'upcharge',
        expensive,
        choice(
          `Honey Walnut Shrimp premium: ${fmt(top)} vs median ${fmt(median)}; upcharge ${fmt(top - median)}. ${unit}.`,
          `蜜汁核桃虾加价：最高 ${fmt(top)}，中位数 ${fmt(median)}，差额 ${fmt(top - median)}。${unit}。`,
        ),
        [photo('menu-shrimp')],
        choice('PREMIUM ENTRÉE', '高级主菜'),
      );
    }
    const modeled = metric === 'jOutput';
    const measured = metric === 'measuredJPerOutputToken';
    const energyOf = (r: KitchenRun) => (modeled || measured ? r.y : r.joules_per_output_token);
    const energy = runs
      .filter((r) => numeric(energyOf(r)))
      .sort((a, b) => energyOf(a)! - energyOf(b)!);
    const lean = energy[0];
    if (lean) {
      const unit = this.plot.metricTitle(modeled ? 'jOutput' : 'measuredJPerOutputToken');
      save(
        'greens',
        lean,
        choice(
          `Broccoli Beef, Wok Smart: lowest of ${energy.length} ${modeled ? 'modeled' : 'measured'} energy values, ${fmt(energyOf(lean)!)}. ${unit}.`,
          `轻盈西兰花牛肉：${energy.length} 项${modeled ? '建模' : '实测'}能耗中的最低值 ${fmt(energyOf(lean)!)}。${unit}。`,
        ),
        [photo('menu-broccoli')],
        choice('WOK SMART', '轻盈之选'),
      );
    }
    if (hidden && runs[0])
      save(
        'petition',
        runs[0],
        choice(
          `Bring back Eggplant Tofu! Sign for ${hidden} hidden legend series.`,
          `请让茄子豆腐回归！为图例中隐藏的 ${hidden} 个系列签名。`,
        ),
        [photo('order-tofu')],
        choice('PETITION', '联名请愿'),
      );
    const goals = readStockGoals();
    const frontier = goals ? stockGlobalFrontier(runs, goals) : [];
    const groups = new Map<string, KitchenRun[]>();
    for (const r of runs) {
      const key = series(r);
      if (!groups.has(key)) groups.set(key, []);
    }
    for (const r of frontier) groups.get(series(r))?.push(r);
    const share = [...groups].sort((a, b) => b[1].length - a[1].length);
    const a = share[0],
      b = share[1],
      lead = a?.[1][0],
      total = frontier.length;
    if (a && lead && total) {
      const first = a[1].length,
        ratio = first / total,
        pct = fmt(100 * ratio);
      if (share.length === 2 && b) {
        const other = runs.find((r) => series(r) === b[0])!,
          second = b[1].length;
        save(
          'split',
          lead,
          choice(
            `Chow Mein: ${dishName(lead)} ${first}/${total} (${pct}%). Fried Rice: ${dishName(other)} ${second}/${total} (${fmt((100 * second) / total)}%) of frontier points.`,
            `炒面：${dishName(lead)} 占 ${first}/${total}（${pct}%）；炒饭：${dishName(other)} 占 ${second}/${total}（${fmt((100 * second) / total)}%）的前沿点。`,
          ),
          [photo('menu-chow'), photo('menu-rice')],
          choice('HALF & HALF', '双拼配菜'),
          ratio,
        );
      }
      if (first * 3 >= total)
        save(
          'third',
          lead,
          choice(
            `Orange Chicken is one third of Panda’s entrées sold. ${dishName(lead)} holds ${first}/${total} visible frontier points (${pct}%).`,
            `陈皮鸡占熊猫快餐主菜销量的三分之一。${dishName(lead)} 占可见前沿点的 ${first}/${total}（${pct}%）。`,
          ),
          [photo('bowl-orange')],
          choice('ONE THIRD CLUB', '三分之一俱乐部'),
          ratio,
        );
    }
    if (this.plot.windowId && !this.orders.has(this.plot.windowId as Id)) this.plot.retire();
    for (const [id, button] of this.buttons) button.disabled = !this.orders.has(id);
    const actions: Id[] = [];
    if (this.hidden !== undefined && hidden > this.hidden) actions.push('petition', 'pails');
    if (this.hidden !== undefined && share.length === 2 && this.grouped !== 2)
      actions.unshift('split');
    if (this.axis && axis !== this.axis) {
      if (price.plotted) actions.push('upcharge');
      if (modeled || measured) actions.push('greens');
    }
    this.hidden = hidden;
    this.grouped = share.length;
    this.axis = axis;
    for (const action of actions) this.pending.add(action);
    if (actions.length > 0) {
      window.clearTimeout(this.delivery);
      const deliver = () => {
        if (!this.svg.isConnected) return;
        const remaining = this.plot.remainingLineDwell;
        if (remaining > 0) {
          this.delivery = window.setTimeout(deliver, Math.ceil(remaining));
          return;
        }
        const courses = [...this.pending]
          .map((id) => this.orders.get(id))
          .filter((o): o is PlotOrder => Boolean(o));
        this.pending.clear();
        if (courses.length > 0) {
          this.plot.serve(courses);
          this.plot.reveal();
        }
      };
      this.delivery = window.setTimeout(deliver, 400);
    }
  }
}
