import { formatHoverValue } from '@/components/inference/utils/tooltipUtils';

import { stockUnit } from './orange-chicken-units';
import { peiPeiPlainSvg, wokSvg } from './orange-chicken-cast-art';
import { dishName } from './orange-chicken-plot-kitchen';
import { calmEnabled } from './orange-chicken-store';

export interface KitchenRun {
  x?: number;
  y?: number;
  date?: string;
  actualDate?: string;
  p99_ttft?: number;
  joules_per_output_token?: number;
  costh?: { y: number };
  costr?: { y: number };
  hw?: string;
  hwKey?: string;
  framework?: string;
  precision?: string;
  tput_per_gpu?: number;
  median_ttft?: number;
  p90_ttft?: number;
  physicalChips?: number;
  model?: string;
  isl?: number;
  osl?: number;
  prefill_tp?: number;
  decode_tp?: number;
  spec_decoding?: string;
  prefill_ep?: number;
  prefill_dp_attention?: boolean;
  prefill_num_workers?: number;
  num_prefill_gpu?: number;
  decode_ep?: number;
  decode_dp_attention?: boolean;
  decode_num_workers?: number;
  num_decode_gpu?: number;
  image?: string;
  run_url?: string;
  is_multinode?: boolean;
  median_intvty?: number;
  tokensPerDollarH?: { y: number };
  tokensPerDollarR?: { y: number };
  conc?: number;
  tp?: number;
  ep?: number;
  disagg?: boolean;
  input_tput_per_gpu?: number;
  output_tput_per_gpu?: number;
}
const copy = {
  en: [
    'Order speaker',
    'Wok hei sweet spot',
    'Pei Pei’s scoop slip',
    'Chow mein / fried rice',
    'Order heard',
    stockUnit('user'),
    'conc',
    'input',
    'output',
    stockUnit('throughput'),
    'Prefill',
    'Decode',
    'chips',
    'Owning',
    'Rental',
    'Select a dish',
  ],
  zh: [
    '得来速点餐机',
    '镬气最佳火候',
    '佩佩的分餐签',
    '炒面 / 炒饭',
    '收到订单',
    stockUnit('user', true),
    '并发',
    '输入',
    '输出',
    stockUnit('throughput', true),
    '预填充',
    '解码',
    '芯片',
    '自购',
    '租用',
    '请选择一道菜',
  ],
} as const;
const make = (tag: string, cls: string) => {
  const el = document.createElement(tag);
  el.className = cls;
  return el;
};
const speaker =
  '<svg viewBox="0 0 38 46" aria-hidden="true"><path fill="#713423" d="M16 25h7v18H16z"/><rect x="5" y="2" width="29" height="30" rx="5" fill="#a42a17"/><rect x="9" y="6" width="21" height="14" rx="3" fill="#fff0d3"/><path d="M12 10h15m-15 4h15" stroke="#562616" stroke-width="2"/><circle cx="19" cy="25" r="2.5" fill="#ffc944"/></svg>';
const sides =
  '<svg viewBox="0 0 48 40" aria-hidden="true"><rect x="2" y="6" width="44" height="29" rx="7" fill="#f8dfaf" stroke="#804429" stroke-width="2"/><path d="M24 8v25M6 15q5-6 13 0m-13 6q5-6 13 0m-13 6q5-6 13 0" fill="none" stroke="#ac591f" stroke-width="3"/><path d="m28 15 3-2m5 2 3 1m-8 4 2 2m5 4 3-2m-12 3 3 1" stroke="#a94a16" stroke-width="3"/></svg>';

export class OrderBoard {
  readonly el = make('div', 'oc-order-board');
  readonly burners = make('div', 'oc-burners');
  readonly prices = new Map<string, number>();
  tier = '';
  private heatSig = '';
  private cards: { line: HTMLElement; bar: HTMLElement }[] = [];
  private last = '';
  private lang: 'en' | 'zh';
  constructor(lang: 'en' | 'zh') {
    this.lang = lang;
    [speaker, wokSvg, peiPeiPlainSvg, sides].forEach((art, i) => {
      const card = make('div', 'oc-order-card'),
        icon = make('i', ''),
        title = make('strong', ''),
        line = make('span', ''),
        bar = make('b', '');
      icon.innerHTML = art;
      title.textContent = copy[lang][i]!;
      line.textContent = copy[lang][15];
      card.append(icon, title, line, bar);
      if (i === 3) card.hidden = true;
      this.cards.push({ line, bar });
      this.el.append(card);
    });
  }
  write(i: number, s: string, fill: number) {
    const c = this.cards[i]!;
    if (c.line.textContent !== s) c.line.textContent = s;
    c.bar.style.setProperty('--oc-fill', `${Math.max(0, Math.min(100, fill))}%`);
  }
  empty() {
    if (!this.last && !this.heatSig) return;
    this.last = '';
    this.heatSig = '';
    this.prices.clear();
    this.tier = '';
    this.burners.replaceChildren();
    this.burners.title = '';
    for (let i = 0; i < this.cards.length; i++) this.write(i, copy[this.lang][15], 0);
  }
  priceSteam(card: HTMLElement, visible: KitchenRun[]) {
    const table = card.querySelector<HTMLTableElement>('[data-export-table] table');
    if (!table?.rows[1]) return;
    const row = table.rows[1],
      headers = table.rows[0]!.cells;
    this.tier =
      row.cells[0]?.querySelector('.export-only')?.textContent?.trim() ||
      row.cells[0]?.textContent?.trim() ||
      '';
    this.prices.clear();
    const leaders: [string, number][] = [];
    for (let i = 1; i < headers.length; i++) {
      const name = headers[i]?.textContent?.trim() ?? '',
        cell = row.cells[i];
      const price = Number(
        cell?.querySelector('input')?.value ||
          cell?.querySelector('.export-only')?.textContent ||
          cell?.textContent,
      );
      if (price <= 0 || !Number.isFinite(price)) continue;
      this.prices.set(name.toLowerCase(), price);
      const rates = visible.filter(
        (r) => r.hw?.toLowerCase() === name.toLowerCase() && (r.tput_per_gpu ?? 0) > 0,
      );
      if (rates.length > 0)
        leaders.push([name, Math.max(...rates.map((r) => (3600 * r.tput_per_gpu!) / price))]);
    }
    const next = JSON.stringify([this.tier, leaders]);
    if (this.heatSig === next) return;
    this.heatSig = next;
    const top = Math.max(0, ...leaders.map(([, n]) => n));
    this.burners.replaceChildren();
    for (const [name, value] of leaders) {
      const pan = make('span', 'oc-pan-flame'),
        label = make('strong', ''),
        price = make('small', ''),
        flame = make('i', '');
      label.textContent = name;
      price.textContent = `${formatHoverValue(value)} ${stockUnit('value', this.lang === 'zh')}`;
      flame.style.setProperty('--oc-heat', String(value / top));
      pan.append(flame, label, price);
      if (value === top) {
        const mark = make('b', '');
        mark.textContent = this.lang === 'zh' ? '主厨推荐' : 'Chef’s special';
        pan.append(mark);
      }
      this.burners.append(pan);
    }
    this.burners.title = this.tier;
  }
  show(hit: KitchenRun, series: KitchenRun[], rental: boolean, split?: [number, number]) {
    if (!split && hit.num_prefill_gpu && hit.num_decode_gpu)
      split = [hit.num_prefill_gpu, hit.num_decode_gpu];
    this.cards[3]!.line.parentElement!.hidden = !split;
    const t = copy[this.lang],
      fmt = (n: number, d = 1) => n.toLocaleString(this.lang, { maximumFractionDigits: d });
    const money = (r: KitchenRun) => {
      const price = this.prices.get(r.hw?.toLowerCase() ?? '');
      return price && r.tput_per_gpu !== undefined
        ? (3600 * r.tput_per_gpu) / price
        : (rental ? r.tokensPerDollarR : r.tokensPerDollarH)?.y;
    };
    const ranked = series.filter(
      (r) =>
        r.hwKey === hit.hwKey &&
        r.precision === hit.precision &&
        money(r)! > 0 &&
        r.median_intvty! > 0 &&
        r.conc! > 0,
    );
    const best = ranked.reduce<KitchenRun | undefined>(
      (a, r) => (!a || money(r)! * r.median_intvty! > money(a)! * a.median_intvty! ? r : a),
      undefined,
    );
    const sig = JSON.stringify([
      hit.hwKey,
      hit.conc,
      hit.median_ttft,
      hit.median_intvty,
      hit.input_tput_per_gpu,
      hit.output_tput_per_gpu,
      best?.conc,
      money(best ?? {}),
      ranked.length,
      rental,
      this.tier,
      split,
    ]);
    if (this.last === sig) return;
    this.last = sig;
    const tag = dishName(hit);
    this.write(
      0,
      hit.median_ttft !== undefined && hit.median_intvty !== undefined
        ? `${tag} · ${t[4]} ${hit.median_ttft.toLocaleString(this.lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} s · ${fmt(hit.median_intvty)} ${t[5]}`
        : '—',
      100,
    );
    const max = Math.max(1, ...ranked.map((r) => r.conc!));
    this.write(
      1,
      best
        ? `${tag} · ${this.tier || t[rental ? 14 : 13]} · ${t[6]} ${best.conc} · ${formatHoverValue(money(best)!)} ${stockUnit('value', this.lang === 'zh')} × ${fmt(best.median_intvty!)} ${t[5]}`
        : '—',
      best ? (100 * best.conc!) / max : 0,
    );
    const input = hit.input_tput_per_gpu,
      output = hit.output_tput_per_gpu;
    this.write(
      2,
      input !== undefined && output !== undefined
        ? `${tag} · ${t[7]} ${formatHoverValue(input)} / ${t[8]} ${formatHoverValue(output)} ${t[9]}`
        : '—',
      input !== undefined && output !== undefined && input + output > 0
        ? (100 * input) / (input + output)
        : 0,
    );
    this.write(
      3,
      split
        ? `${t[10]} ${split[0]} / ${t[11]} ${split[1]} ${t[12]} · ${fmt((100 * split[0]) / (split[0] + split[1]), 0)} : ${fmt((100 * split[1]) / (split[0] + split[1]), 0)}%`
        : '—',
      split ? (100 * split[0]) / (split[0] + split[1]) : 0,
    );
    const timer = this.cards[0]!.bar;
    // calmEnabled covers both the Calm switch and the OS reduced-motion setting.
    if (!document.hidden && !calmEnabled()) {
      timer.getAnimations().forEach((a) => a.cancel());
      timer.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
        duration: Math.max(0, (hit.median_ttft ?? 0) * 1000),
      });
    }
  }
}
