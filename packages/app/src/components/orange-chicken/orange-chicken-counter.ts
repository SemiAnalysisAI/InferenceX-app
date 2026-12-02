import { stockUnit } from './orange-chicken-units';
import { foodDataUri } from './orange-chicken-art';
import { peiPeiSvg } from './orange-chicken-cast-art';

type Locale = 'en' | 'zh';
export interface OrderPoint {
  name: string;
  hw: string;
  key: string;
  rate?: number;
  color: string;
}

const text = {
  en: {
    pickup: 'Drive-thru pickup',
    ticket: 'Queue ticket',
    orders: 'orders',
    box: 'Two-entrée plate',
    single: 'First entrée',
    stamp: 'Pei Pei’s frontier stamp',
    rate: stockUnit('throughput'),
    prices: 'Counter prices',
    pin: 'Pinned order',
    delta: 'Throughput change',
  },
  zh: {
    pickup: '得来速取餐',
    ticket: '排队号码',
    orders: '单',
    box: '双拼餐盘',
    single: '第一道主菜',
    stamp: '佩佩的前沿印章',
    rate: stockUnit('throughput', true),
    prices: '柜台价目表',
    pin: '已选订单',
    delta: '吞吐量变化',
  },
};
const part = (cls: string) => {
  const e = document.createElement('div');
  e.className = cls;
  return e;
};
const format = (v: number, lang: Locale) =>
  new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(v);
const pct = (a: number | undefined, b: number | undefined, lang: Locale) =>
  a !== undefined && b !== undefined && a > 0
    ? `${b >= a ? '+' : ''}${format((b / a - 1) * 100, lang)}%`
    : '';

/** In-flow space below the chart and its instructions, never over labels or hit targets. */
export class KitchenCounter {
  readonly el = part('ocx-counter no-export');
  readonly road = part('ocx-pickup-road');
  readonly roadHost = part('ocx-road-host no-export');
  readonly pinRail = part('oc-chart-ticket-rail oc-pin-ticket-rail no-export');
  readonly shelf = part('ocx-apron');
  readonly wokSlip = part('ocx-wok-slip');
  readonly ticket = part('ocx-queue-ticket');
  readonly stamp = part('ocx-frontier-stamp');
  readonly box = part('ocx-two-entre');
  readonly fortune = part('ocx-counter-fortune');
  private first?: OrderPoint;
  private leader?: OrderPoint;
  readonly locale: () => Locale;
  /** The chart marked as having its counter beside the plot; the owner clears it. */
  marked?: HTMLElement;
  constructor(svg: SVGSVGElement, locale: () => Locale) {
    this.el.setAttribute('aria-hidden', 'true');
    this.locale = locale;
    this.el.append(
      this.road,
      this.ticket,
      this.box,
      this.stamp,
      this.fortune,
      this.shelf,
      this.wokSlip,
    );
    const rail = part('oc-chart-ticket-rail');
    rail.dataset.ocChartRail = '';
    this.el.append(rail);
    const graphic = svg.parentElement;
    if (graphic && window.matchMedia('(max-width: 640px)').matches) {
      // Keep the stock mobile details beside the plot. Otherwise its native
      // scroll-into-view must jump over the entire hot-food counter.
      this.roadHost.setAttribute('aria-hidden', 'true');
      this.roadHost.append(this.road);
      this.pinRail.dataset.ocPinRail = '';
      const row = graphic.parentElement?.parentElement;
      (row ?? graphic).after(this.pinRail, this.roadHost, this.el);
    } else {
      graphic?.after(this.el);
      // Same test as the old `:not(:has(> div > div > .ocx-counter))`, as an
      // attribute, so the stylesheet needs no :has() on the chart.
      const row = this.el.parentElement?.parentElement;
      const chart = row?.parentElement;
      if (
        chart?.matches('[data-testid="scatter-graph"]') &&
        row?.localName === 'div' &&
        this.el.parentElement?.localName === 'div'
      ) {
        chart.dataset.ocCounter = '';
        this.marked = chart;
      }
    }
  }
  queue(n: number, total: number, bin: number) {
    const lang = this.locale(),
      t = text[lang];
    this.ticket.textContent = `${t.pickup} · ${t.ticket} #${String(bin + 1).padStart(2, '0')} · ${n}/${total} ${t.orders}`;
  }
  clearPins() {
    this.first = undefined;
  }
  leadership(lead: OrderPoint) {
    const before = this.leader;
    this.leader = lead;
    if (!before || before.name === lead.name || !before.name || !lead.name) return false;
    const lang = this.locale(),
      t = text[lang],
      change = pct(before.rate, lead.rate, lang);
    this.stamp.textContent = `${t.stamp}  •  ${before.name} → ${lead.name}${change ? ` · ${t.delta} ${change}` : ''}`;
    const seal = document.createElement('span');
    seal.innerHTML = peiPeiSvg;
    this.stamp.prepend(seal);
    this.stamp.dataset.stamped = String(Number(this.stamp.dataset.stamped || 0) + 1);
    return true;
  }
  pin(hit: OrderPoint) {
    const prev = this.first;
    if (prev && prev.key === hit.key) return false;
    this.first = hit;
    const lang = this.locale(),
      t = text[lang],
      label = document.createElement('strong');
    label.textContent = prev ? t.box : t.single;
    this.box.replaceChildren(label);
    for (const dish of prev ? [prev, hit] : [hit]) {
      const entry = document.createElement('span'),
        icon = document.createElement('img');
      icon.src = foodDataUri('chicken');
      icon.alt = '';
      entry.style.borderColor = dish.color;
      entry.append(
        icon,
        `${dish.name}${dish.rate === undefined ? '' : ` · ${format(dish.rate, lang)} ${t.rate}`}`,
      );
      this.box.append(entry);
    }
    const delta = prev && pct(prev.rate, hit.rate, lang);
    if (delta) {
      const b = document.createElement('b');
      b.textContent = `${t.delta} ${delta}`;
      this.box.append(b);
    }
    return Boolean(prev);
  }
}

/** Only the detached export tree is changed. Preserve every tier, accelerator, unit and value. */
export function printCounterPrices(clone: HTMLElement, locale: Locale, pinned?: string) {
  const t = text[locale];
  const model = document
    .querySelector<HTMLElement>('[data-testid="model-selector"]')
    ?.textContent.trim();
  for (const table of clone.querySelectorAll<HTMLTableElement>('[data-export-table] table')) {
    const [head, ...rows] = [...table.rows];
    if (!head || rows.length === 0 || head.cells.length < 2) continue;
    const names = Array.from(head.cells, (cell) => cell.textContent?.trim() || '');
    if (rows.some((row) => row.cells.length !== names.length)) continue;
    const receipt = part('oc-receipt-prices');
    receipt.style.cssText =
      'display:block;width:100%;box-sizing:border-box;padding:10px 12px;background:#fff6e6;color:#381907;border:2px dashed #953619;border-radius:7px;font:600 13px/1.45 system-ui,sans-serif;';
    const title = document.createElement('strong');
    title.textContent = `${t.prices}${model ? ` · ${model}` : ''}`;
    receipt.append(title);
    for (const row of rows) {
      const [tier, ...cells] = [...row.cells];
      const heading = part('');
      heading.textContent = `${tier?.querySelector('.export-only')?.textContent ?? tier?.textContent ?? ''} · ${names[0]}`;
      heading.style.cssText = 'margin:6px 0;color:#77210c;font-weight:700;';
      receipt.append(heading);
      const items = part('');
      items.style.cssText =
        'display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:3px 12px;';
      cells.forEach((cell, i) => {
        const name = names[i + 1]!,
          value = cell.querySelector('.export-only')?.textContent || cell.textContent || '';
        const line = part('');
        line.style.cssText =
          'display:flex;justify-content:space-between;gap:4px;border-bottom:1px dotted #ba9976;white-space:nowrap;color:#381907;';
        const amount = document.createElement('b');
        amount.textContent = value;
        line.append(name, amount);
        items.append(line);
        if (
          pinned &&
          (name.localeCompare(pinned, undefined, { sensitivity: 'base' }) === 0 ||
            pinned.toLowerCase().startsWith(`${name.toLowerCase()} `))
        ) {
          const pick = part('');
          pick.style.cssText = 'padding:4px 0;font-weight:800;color:#82240c;';
          pick.textContent = `${t.pin}: ${pinned} · ${value} ${names[0]}`;
          receipt.append(pick);
        }
      });
      receipt.append(items);
    }
    table.parentElement?.replaceWith(receipt);
  }
}
