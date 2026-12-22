import { stockUnit } from './orange-chicken-units';
import { formatHoverValue as fmt } from '@/components/inference/utils/tooltipUtils';

import { foodDataUri } from './orange-chicken-art';
import { playOcSfx } from './orange-chicken-audio';
import { peiPeiPlainSvg } from './orange-chicken-cast-art';
import { seriesLesson } from './orange-chicken-fortune';
import type { KitchenRun } from './orange-chicken-order-board';
import { dishName, type PlotKitchen, type PlotOrder } from './orange-chicken-plot-kitchen';

type Lang = 'en' | 'zh';
const tokens = (label: string): string[] =>
  (label.toLowerCase().match(/(?:fp|bf|int)\d+/g) ?? []).sort();
const seconds = fmt;
const measured = (n: number | undefined): n is number => n !== undefined && Number.isFinite(n);
const latency = (n: number | undefined): n is number => measured(n) && n > 0;
const same = (a: KitchenRun, b: KitchenRun) =>
  a.hw === b.hw && a.model === b.model && a.isl === b.isl && a.osl === b.osl;
const complete = (r: KitchenRun) => measured(r.tput_per_gpu) && measured(r.median_ttft);
// Do not compare independent medians of two different serving configurations.
const deployment = (r: KitchenRun) =>
  JSON.stringify([
    r.hwKey,
    r.framework,
    r.physicalChips,
    r.disagg,
    r.tp,
    r.ep,
    r.spec_decoding,
    r.prefill_tp,
    r.prefill_ep,
    r.prefill_dp_attention,
    r.prefill_num_workers,
    r.num_prefill_gpu,
    r.decode_tp,
    r.decode_ep,
    r.decode_dp_attention,
    r.decode_num_workers,
    r.num_decode_gpu,
    r.image,
    r.is_multinode,
  ]);
const el = (tag: string, cls: string, text?: string) => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text) e.textContent = text;
  return e;
};
const food = (id: 'cookie' | 'chicken') => {
  const img = document.createElement('img');
  img.src = foodDataUri(id);
  img.alt = '';
  return img;
};

/** Read only the selected measured run and the editable stock price row. */
export class TastingCounter {
  private static readonly openSelections = new WeakMap<
    Element,
    { selection: string; runs: KitchenRun[]; committed?: string }
  >();
  readonly ticket = el('div', 'oc-tasting oc-price-slip no-export');
  readonly samples = el('div', 'oc-tasting oc-sample-slip no-export');
  private run?: KitchenRun;
  private selection = '';
  private previous: KitchenRun[] = [];
  private baseline: KitchenRun[] = [];
  private baselineLabel = '';
  private measuredModel = '';
  private batches = new Map<string, KitchenRun[]>();
  private sampleBatch = '';
  private rate?: number;
  private tier = '';
  private card?: HTMLElement;
  private family = '';
  private edit?: { input: HTMLInputElement; from: number };
  private readonly lang: Lang;
  private readonly plot: PlotKitchen;
  constructor(lang: Lang, plot: PlotKitchen) {
    this.lang = lang;
    this.plot = plot;
    document.addEventListener('focusin', this.begin);
    document.addEventListener('input', this.preview, true);
    document.addEventListener('change', this.commit, true);
  }
  private begin = (e: Event) => {
    const input = e.target;
    if (
      input instanceof HTMLInputElement &&
      this.run?.hw &&
      input.dataset.testid === `cost-input-${this.run.hw.toLowerCase()}`
    )
      this.edit = { input, from: Number(input.value) };
  };
  private commit = (e: Event) => {
    const edit = this.edit;
    if (!edit || e.target !== edit.input) return;
    const to = Number(edit.input.value);
    this.edit = undefined;
    if (to > 0 && edit.from > 0 && edit.from !== to) this.receipt(edit.from, to);
  };
  private preview = (e: Event) => {
    const edit = this.edit;
    if (!edit || e.target !== edit.input) return;
    const to = Number(edit.input.value);
    if (to > 0 && edit.from > 0 && to !== edit.from) this.receipt(edit.from, to, false);
  };
  private priceRoot?: HTMLElement;
  dispose() {
    document.removeEventListener('focusin', this.begin);
    document.removeEventListener('input', this.preview, true);
    document.removeEventListener('change', this.commit, true);
    this.card?.remove();
    for (const input of this.priceRoot?.querySelectorAll<HTMLElement>('[data-oc-price-order]') ??
      [])
      delete input.dataset.ocPriceOrder;
  }
  markInput(root: HTMLElement, hw: string) {
    this.priceRoot = root;
    for (const input of root.querySelectorAll<HTMLInputElement>(
      '[data-export-table] input[data-testid^="cost-input-"]',
    ))
      input.toggleAttribute(
        'data-oc-price-order',
        input.dataset.testid?.toLowerCase() === `cost-input-${hw.toLowerCase()}`,
      );
  }
  pin(r: KitchenRun, panel: HTMLElement, courses: PlotOrder[]) {
    this.card?.remove();
    this.run = r;
    this.rate = undefined;
    const zh = this.lang === 'zh',
      hw = dishName(r),
      wrap = el('div', 'oc-tasting oc-pin-tasting no-export');
    const glaze = el('div', 'oc-glaze-pour'),
      chef = el('i', 'oc-tasting-panda');
    chef.innerHTML = peiPeiPlainSvg;
    glaze.append(
      chef,
      el(
        'strong',
        '',
        zh
          ? '尝一口？陈师傅的双层橙釉'
          : 'Would you like to try a sample? Chef Andy’s orange glaze',
      ),
    );
    const p50 = r.median_ttft,
      p90 = r.p90_ttft;
    const pair = latency(p50) && latency(p90);
    const missing = zh ? '未测量' : 'not measured';
    const partial = `P50 ${latency(p50) ? `${seconds(p50)} s` : missing} / P90 ${latency(p90) ? `${seconds(p90)} s` : missing}`;
    if (pair) {
      glaze.append(el('span', '', `TTFT · P50 ${seconds(p50)} s / P90 ${seconds(p90)} s`));
      const ladle = el('i', 'oc-glaze-scale');
      ladle.style.setProperty('--oc-p50', `${(100 * p50) / Math.max(0.001, p90, p50)}%`);
      glaze.append(ladle);
      glaze.dataset.measured = 'true';
    } else
      glaze.append(
        el(
          'span',
          '',
          latency(p50) || latency(p90)
            ? `TTFT · ${partial}`
            : zh
              ? '此炉次没有两项 TTFT 测量。'
              : 'Both TTFT percentiles were not measured for this batch.',
        ),
      );
    const tray = el('div', 'oc-family-tray'),
      chips = r.physicalChips,
      tp = r.tp,
      config = [hw, chips, tp, r.ep, r.prefill_tp, r.decode_tp].join('/');
    tray.append(
      el('strong', '', zh ? '家庭套餐 · 分锅上菜' : 'Family Meal · share the wok'),
      el(
        'span',
        '',
        `${hw} · ${chips ?? '–'} ${zh ? '芯片' : 'chips'}${r.disagg ? '' : ` · TP ${tp ?? '–'} / EP ${r.ep ?? '–'}`}`,
      ),
    );
    const groups =
        !r.disagg && measured(chips) && measured(tp) && tp > 0 && Number.isInteger(chips / tp)
          ? chips / tp
          : 0,
      bowls = el('div', 'oc-family-bowls');
    if (groups > 0) {
      for (let i = 0; i < Math.min(12, groups); i++) bowls.append(el('i', 'oc-family-bowl'));
      bowls.append(
        el('small', '', `${groups} × TP ${tp}${groups > 12 ? ` · +${groups - 12}` : ''}`),
      );
    } else if (r.disagg)
      bowls.append(
        el(
          'small',
          '',
          `${zh ? '预填充' : 'Prefill'} TP ${r.prefill_tp ?? r.tp ?? '–'} / EP ${r.prefill_ep ?? r.ep ?? '–'} · ${zh ? '解码' : 'Decode'} TP ${r.decode_tp ?? r.tp ?? '–'} / EP ${r.decode_ep ?? r.ep ?? '–'}`,
        ),
      );
    else bowls.append(el('small', '', zh ? '未测量分组' : 'Worker groups not measured'));
    tray.append(bowls);
    const fortune = el('div', 'oc-run-fortune');
    fortune.append(
      food('cookie'),
      el('strong', '', zh ? '签语饼 · 本单运势' : 'Fortune cookie · your measured fortune'),
    );
    if (measured(r.conc) && measured(r.median_intvty))
      fortune.append(
        el(
          'span',
          '',
          zh
            ? `幸运数字 ${r.conc}：${hw} 这一单每位用户可得 ${fmt(r.median_intvty)} ${stockUnit('user', zh)}。`
            : `Your lucky number is ${r.conc}. At that concurrency, ${hw} serves ${fmt(r.median_intvty)} ${stockUnit('user', zh)}.`,
        ),
      );
    else fortune.append(el('span', '', `${hw} · ${String(r.precision ?? '').toUpperCase()}`));
    fortune.append(el('small', '', seriesLesson(r, zh)));
    wrap.append(glaze, tray, fortune);
    panel.append(wrap);
    this.card = wrap;
    this.plot.serve(
      [
        {
          beat: 'glaze',
          run: r,
          caption: pair
            ? `${zh ? '陈师傅浇橙釉' : 'Chef Andy pours two glazes'}: P50 ${seconds(p50)} s · P90 ${seconds(p90)} s`
            : latency(p50) || latency(p90)
              ? `TTFT · ${partial}`
              : zh
                ? '此炉次未测量两项 TTFT。'
                : 'This batch lacks both TTFT measurements.',
        },
        {
          beat: 'family',
          run: r,
          caption: `${zh ? '佩佩分家庭套餐' : 'Pei Pei portions a Family Meal'} · ${tray.querySelector('span')?.textContent || config}`,
        },
        {
          beat: 'fortune',
          run: r,
          caption:
            measured(r.conc) && measured(r.median_intvty)
              ? `${zh ? '掰开签语饼：幸运数字' : 'Crack the cookie: lucky number'} ${r.conc} · ${fmt(r.median_intvty)} ${stockUnit('user', zh)}`
              : zh
                ? '签语饼：此炉次未记录速度。'
                : 'Fortune cookie: this batch has no recorded per-user rate.',
        },
      ],
      panel,
      courses,
    );
    playOcSfx(this.family && this.family !== config ? 'serve' : 'tap');
    this.family = config;
  }
  pricing(prices: Map<string, number>, tier: string) {
    const r = this.run;
    if (!r?.hw || !measured(r.tput_per_gpu) || r.tput_per_gpu <= 0) return;
    const price = prices.get(r.hw.toLowerCase());
    if (price === undefined) return;
    const from = this.rate,
      sameTier = tier === this.tier;
    this.rate = price;
    this.tier = tier;
    if (from === undefined || from === price || !sameTier || this.edit) return;
    this.receipt(from, price);
  }
  private receipt(from: number, price: number, ring = true) {
    const r = this.run;
    if (!r?.hw || !measured(r.tput_per_gpu) || r.tput_per_gpu <= 0) return;
    const before = (from * 1e6) / (3600 * r.tput_per_gpu),
      after = (price * 1e6) / (3600 * r.tput_per_gpu),
      zh = this.lang === 'zh';
    const priceUnit = zh ? '芯片小时' : 'chip-hour';
    this.ticket.replaceChildren(
      el('strong', '', zh ? '熊猫关爱 · 柜台找零票' : 'Panda Cares · round-up ticket'),
      el('span', '', `${dishName(r)} · $${fmt(from)} → $${fmt(price)} / ${priceUnit}`),
      el(
        'b',
        '',
        `${this.plot.metricTitle('costh')}: $${fmt(before)} → $${fmt(after)} · Δ ${after >= before ? '+' : '−'}$${fmt(Math.abs(after - before))}`,
      ),
    );
    this.ticket.dataset.measured = 'true';
    this.plot.serve([
      {
        beat: 'price',
        run: r,
        caption: `${zh ? '佩佩撕下熊猫关爱找零票' : 'Pei Pei tears a Panda Cares till slip'} · ${this.plot.metricTitle('costh')}: $${fmt(before)} → $${fmt(after)}`,
      },
    ]);
    if (ring) playOcSfx('coin');
  }
  rememberPrecision(root: Element, selection: string, runs: KitchenRun[]) {
    const active = tokens(selection);
    if (
      active.length > 0 &&
      runs.length > 0 &&
      runs.every((r) => r.model && active.includes(r.precision?.toLowerCase() ?? ''))
    ) {
      // A redraw may replace a plot after the selector has opened. Keep only
      // rows actually present before the edit, with the lifetime of the page.
      TastingCounter.openSelections.set(root, {
        selection,
        runs: runs.map((r) => ({ ...r })),
      });
    } else TastingCounter.openSelections.delete(root);
    this.precision(selection, runs, root);
  }
  precision(selection: string, runs: KitchenRun[], root?: Element | null) {
    const expected = tokens(selection);
    const model = runs[0]?.model;
    if (model && model !== this.measuredModel) {
      this.measuredModel = model;
      this.batches.clear();
      this.previous = [];
      this.baseline = [];
      this.baselineLabel = '';
      this.selection = '';
      delete this.samples.dataset.sampled;
    }
    const actual = [...new Set(runs.map((r) => r.precision?.toLowerCase() ?? ''))].sort();
    if (actual.length > 0 && actual.every(Boolean) && runs.every((r) => r.model === model)) {
      this.batches.set(actual.join('/'), runs);
      if (this.batches.size > 24) this.batches.delete(this.batches.keys().next().value!);
    }
    if (expected.length === 0) return;
    const belongs = (wanted: string[]) =>
      runs.length > 0 && runs.every((r) => wanted.includes(r.precision?.toLowerCase() ?? ''));
    const changed = selection !== this.selection;
    if (changed) {
      this.baseline =
        this.previous.length > 0
          ? this.previous
          : (this.batches.get(tokens(this.selection).join('/')) ?? []);
      this.baselineLabel = this.selection;
      this.selection = selection;
      this.previous = [];
      this.sampleBatch = '';
    }
    const opened = root && TastingCounter.openSelections.get(root);
    const before = opened?.runs[0];
    if (
      opened &&
      before &&
      selection !== opened.selection &&
      (!opened.committed || opened.committed === selection) &&
      runs.some((r) => r.model === before.model && r.isl === before.isl && r.osl === before.osl)
    ) {
      opened.committed = selection;
      this.baselineLabel = opened.selection;
      this.baseline = opened.runs;
    }
    // An actual old batch can land after the control has switched. Retain it
    // only when every measured precision belongs to the saved selection.
    if (this.baselineLabel && this.baseline.length === 0 && belongs(tokens(this.baselineLabel)))
      this.baseline = runs;
    if (!belongs(expected)) return;
    const addedTokens = expected.filter((token) => !tokens(this.baselineLabel).includes(token));
    if (!addedTokens.every((token) => actual.includes(token))) return;
    this.previous = runs;
    const old = this.baseline,
      prior = this.baselineLabel;
    if (!prior || old.length === 0) return;
    // The control commits before the fixture response and the D3 join.
    // An old FP8-only snapshot under the new FP8+FP4 selection is not a
    // single-run result. Wait for the requested run precision to arrive.
    // The control updates before the stock chart's new measurements arrive.
    // Keep the previous selection's comparison rows until the next edit.
    const batch = runs
      .map((r) => `${r.hw}:${r.precision}:${r.tput_per_gpu}:${r.median_ttft}`)
      .join('|');
    if (batch === this.sampleBatch) return;
    this.sampleBatch = batch;
    let pair: [KitchenRun, KitchenRun] | undefined;
    let bestRank = Infinity;
    const added = runs.filter((r) => complete(r) && !old.some((o) => o.precision === r.precision));
    for (const b of added.length > 0 ? added : runs.filter(complete)) {
      for (const a of old) {
        if (!complete(a) || !same(a, b) || a.precision === b.precision) continue;
        const sameConc = measured(b.conc) && a.conc === b.conc;
        const sameSetup = deployment(a) === deployment(b);
        const difference =
          measured(a.conc) && measured(b.conc)
            ? Math.abs(Math.log1p(a.conc) - Math.log1p(b.conc))
            : 100;
        const rank = (sameConc ? 0 : 1000) + (sameSetup ? 0 : 100) + difference;
        if (rank < bestRank) {
          bestRank = rank;
          pair = [a, b];
        }
      }
    }
    const zh = this.lang === 'zh';
    const matched = bestRank === 0;
    const unit = stockUnit('throughput', zh);
    // dishName carries the stock hardware and framework labels.
    const mark = (r: KitchenRun) =>
      `${dishName(r)} · ${r.precision?.toUpperCase()} · ${zh ? '并发' : 'conc'} ${r.conc ?? '?'}: ${fmt(r.tput_per_gpu!)}`;
    const warning = zh ? '独立实测，不能归因于精度' : 'Separate runs, not a precision effect';
    this.samples.replaceChildren(
      food('chicken'),
      el(
        'strong',
        '',
        zh ? '佩佩试吃签 · 换个口味？' : 'Pei Pei’s sample toothpicks · try another flavor?',
      ),
      el('span', '', `${prior} → ${selection}`),
    );
    if (pair) {
      for (const r of pair)
        this.samples.append(
          el(
            'b',
            'oc-toothpick',
            `${mark(r)} ${unit} · TTFT ${seconds(r.median_ttft!)} s · ${r.physicalChips ?? '?'} ${zh ? '芯片' : 'chips'} · TP ${r.prefill_tp ?? '?'}/${r.decode_tp ?? '?'} · ${r.run_url?.split('/runs/')[1] ?? ''}`,
          ),
        );
    } else
      this.samples.append(
        el(
          'b',
          '',
          zh
            ? '未找到硬件、工作负载、并发数和部署方式都相同的对照实测。'
            : 'No other precision measured at the same concurrency and deployment for this hardware and workload.',
        ),
      );
    if (pair) {
      const [a, b] = pair;
      this.samples.append(
        el(
          'span',
          '',
          matched
            ? `Δ ${fmt(b.tput_per_gpu! - a.tput_per_gpu!)} ${unit} · Δ TTFT ${seconds(b.median_ttft! - a.median_ttft!)} s`
            : warning,
        ),
      );
    }
    this.samples.dataset.sampled = 'true';
    const sample = pair?.[1] ?? added[0] ?? runs.find(complete);
    if (sample)
      this.plot.serve([
        {
          beat: 'samples',
          run: sample,
          from: pair?.[0],
          caption:
            pair && !matched
              ? `${warning}. ${mark(pair[0])}; ${mark(sample)} ${unit}. ${deployment(pair[0]) === deployment(sample) ? '' : zh ? '部署不同。' : 'Deployments differ.'}`
              : pair
                ? `${zh ? '试吃一口？同部署，并发' : 'Try a sample? Same deployment, conc'} ${sample.conc}: ${pair[0].precision?.toUpperCase()} ${fmt(pair[0].tput_per_gpu!)} → ${sample.precision?.toUpperCase()} ${fmt(sample.tput_per_gpu!)} ${stockUnit('throughput', zh)}`
                : `${zh ? '单次实测（无匹配对照）' : 'Single run (no matched pair)'}: ${sample.precision?.toUpperCase()} · ${zh ? '并发' : 'conc'} ${sample.conc ?? '?'} · ${fmt(sample.tput_per_gpu!)} ${stockUnit('throughput', zh)}`,
        },
      ]);
    if (changed) playOcSfx('tap');
  }
}
