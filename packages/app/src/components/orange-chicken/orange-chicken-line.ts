import { formatHoverValue } from '@/components/inference/utils/tooltipUtils';
import { pointVendor } from '@/components/inference/utils/quickFilters';
import { getSequenceLabel, Sequence } from '@/lib/catalog/data-mappings';

import type { KitchenRun } from './orange-chicken-order-board';
import type { PlotKitchen, PlotOrder } from './orange-chicken-plot-kitchen';
import { stockUnit } from './orange-chicken-units';

const actions = {
  'scatter-log-scale': 'sesame',
  'scatter-hide-non-optimal': 'teriyaki',
  'x-axis-mode-ttft': 'word',
  '1k/1k': 'pail',
  'fixed-sequence-statistic-mean': 'mushroom',
  'quick-filter-spec-mtp': 'roll',
  'quick-filter-best-per-sku': 'nachos',
  'quick-filter-deployment-disagg': 'tray',
  'quick-filter-deployment-single-node': 'pepper',
  'quick-filter-vendor-AMD': 'vegetables',
  'x-axis-mode-e2e': 'drive',
  'fixed-sequence-statistic-median': 'fortune',
  '8k/1k': 'portion',
  'quick-filter-power-legacy': 'day',
  'quick-filter-spec-stp': 'packet',
} as const;
type Course = (typeof actions)[keyof typeof actions];
type Datum = KitchenRun & { x: number; y: number };
const available = (r: KitchenRun): r is Datum => Number.isFinite(r.x) && Number.isFinite(r.y);
const largest = (runs: Datum[], field: (r: Datum) => number | undefined) =>
  runs.reduce<Datum | undefined>((best, r) => {
    const n = field(r);
    return n !== undefined && Number.isFinite(n) && (!best || n > field(best)!) ? r : best;
  }, undefined);

/** Service runs once after a stock control commits. Read the native plot again
 * if a filter or dialog transition has not finished; never seize focus or scroll. */
export class ServingLine {
  private pending?: Course;
  private timer = 0;
  private serial = 0;
  private readonly zh: boolean;
  private readonly plot: () => PlotKitchen | undefined;
  private readonly runs: (wholeSelection: boolean) => KitchenRun[];
  private readonly axis: () => string;
  private readonly retire: () => void;
  constructor(
    zh: boolean,
    plot: () => PlotKitchen | undefined,
    runs: (wholeSelection: boolean) => KitchenRun[],
    axis: () => string,
    retire: () => void,
  ) {
    this.zh = zh;
    this.plot = plot;
    this.runs = runs;
    this.axis = axis;
    this.retire = retire;
    document.addEventListener('click', this.action, { passive: true, capture: true });
    window.addEventListener('popstate', this.invalidate);
  }
  dispose() {
    this.serial++;
    clearTimeout(this.timer);
    document.removeEventListener('click', this.action, true);
    window.removeEventListener('popstate', this.invalidate);
  }
  private invalidate = () => {
    this.pending = undefined;
    this.serial++;
    window.clearTimeout(this.timer);
    this.retire();
  };
  private action = (e: MouseEvent) => {
    if (!(e.target instanceof Element)) return;
    if (
      e.target instanceof SVGElement &&
      e.target.ownerSVGElement?.dataset.testid === 'd3-chart-svg'
    )
      return;
    const priorId =
      e.target.closest('[data-testid="quick-filter-best-per-sku"]') && this.plot()?.photoId;
    let reprint = priorId
      ? Object.values(actions).find((id) => `line-${id}` === priorId && id !== 'nachos')
      : undefined;
    if (
      e.target.closest(
        '[data-select-option],[role=option],[role=menuitemcheckbox],[data-testid^="quick-filter-"] button,[data-testid="quick-filter-best-per-sku"],[data-testid="chart-legend"] li,[data-testid="scatter-log-scale"],[data-testid="scatter-hide-non-optimal"],[data-testid="scatter-reset-filter"],[data-testid="zoom-reset-button"],[data-slot=date-field] button:not([aria-haspopup]),[data-day]',
      )
    )
      this.invalidate();
    const el = e.target.closest<HTMLElement>('[data-select-option],[data-testid]');
    const key = [el?.dataset.testid, el?.dataset.value].find(
      (id) => id && Object.hasOwn(actions, id),
    );
    if (!key || !Object.hasOwn(actions, key) || el?.matches(':disabled,[aria-disabled=true]'))
      return;
    this.pending = actions[key as keyof typeof actions];
    window.clearTimeout(this.timer);
    const serial = ++this.serial;
    const settle = (attempt: number) => {
      if (serial !== this.serial || !this.pending) return;
      const dialog = document.querySelector('[data-testid="quick-filters-dialog"]');
      if (!dialog && reprint) {
        const course = reprint;
        reprint = undefined;
        if (this.serve(course)) {
          this.timer = window.setTimeout(() => settle(attempt + 1), 2600);
          return;
        }
      }
      if (!dialog && this.serve(this.pending)) {
        this.pending = undefined;
        return;
      }
      if (attempt < 100) this.timer = window.setTimeout(() => settle(attempt + 1), 200);
    };
    this.timer = window.setTimeout(() => settle(0), 520);
  };
  refresh() {
    const plot = this.plot(),
      id = plot?.photoId;
    if (!id?.startsWith('line-')) return;
    const course = Object.values(actions).find((c) => id === `line-${c}`);
    if (course && !this.serve(course, true)) plot?.retire();
  }
  private serve(course: Course, refresh = false) {
    const plot = this.plot();
    if (!plot) return false;
    const rows = this.runs(course === 'roll').filter(available);
    if (rows.length === 0) return false;
    const top = largest(rows, (r) => r.y)!;
    const say = (en: string, zh: string) => (this.zh ? zh : en);
    let run: Datum | undefined = top,
      caption = '';
    switch (course) {
      case 'pepper': {
        if (!rows.every((r) => !r.disagg && !r.is_multinode)) return false;
        run = largest(rows, (r) => (r.p99_ttft && r.p99_ttft > 0 ? -r.p99_ttft : undefined));
        if (!run) return false;
        const n = formatHoverValue(run.p99_ttft!);
        caption = say(
          `Black Pepper Chicken · single-node orders: shortest P99 TTFT ${n} s`,
          `黑椒鸡 · 单节点订单中最短的首词延迟 P99 为 ${n} 秒`,
        );
        break;
      }
      case 'vegetables': {
        if (!rows.every((r) => pointVendor(r.hwKey ?? r.hw ?? '') === 'AMD')) return false;
        run = largest(rows, (r) => r.conc);
        if (!run?.conc) return false;
        const n = String(run.conc);
        caption = say(
          `Mixed Vegetables · busiest AMD order: ${n} concurrent requests`,
          `什锦蔬菜 · AMD 订单的最高并发请求数为 ${n}`,
        );
        break;
      }
      case 'packet': {
        if (
          !rows.every(
            (r) => (!r.spec_decoding || r.spec_decoding === 'none') && !r.hwKey?.endsWith('_mtp'),
          )
        )
          return false;
        run = largest(rows, (r) => r.output_tput_per_gpu);
        if (!run) return false;
        const n = formatHoverValue(run.output_tput_per_gpu!);
        caption = say(
          `Add a chili packet · fastest standard decoding: ${n} ${stockUnit('throughput')}`,
          `加一包辣酱 · 标准解码最快 ${n} ${stockUnit('throughput', true)}`,
        );
        break;
      }
      case 'nachos': {
        const count = new Set(rows.map((r) => r.hw).filter(Boolean)).size;
        if (!count) return false;
        const n = formatHoverValue(count);
        caption = say(
          `Build the Rangoon nachos · ${n} chip types on this plate`,
          `叠起蟹角玉米片 · 这盘有 ${n} 种芯片`,
        );
        break;
      }
      case 'tray': {
        if (!rows.every((r) => r.disagg)) return false;
        run = largest(rows, (r) =>
          r.num_prefill_gpu && r.num_decode_gpu ? r.num_prefill_gpu + r.num_decode_gpu : undefined,
        );
        if (!run) return false;
        const a = run.num_prefill_gpu!,
          b = run.num_decode_gpu!;
        caption = say(
          `Split the catering trays · ${a} prefill chips, ${b} decode chips`,
          `分装餐盘 · 预填充 ${a} 颗芯片，解码 ${b} 颗`,
        );
        break;
      }
      case 'drive': {
        if (
          document.querySelector<HTMLElement>('[data-testid="x-axis-mode-selector"]')?.dataset
            .value !== 'e2e'
        )
          return false;
        run = largest(rows, (r) => -r.x)!;
        const n = formatHoverValue(run.x);
        caption = say(
          `Drive-thru · fastest order from speaker to window: ${n} s`,
          `得来速 · 从点餐到取餐最快 ${n} 秒`,
        );
        break;
      }
      case 'fortune': {
        if (
          document.querySelector<HTMLElement>('[data-testid="fixed-sequence-statistic-selector"]')
            ?.dataset.value !== 'median'
        )
          return false;
        run = largest(rows, (r) =>
          r.median_ttft && r.p90_ttft ? r.p90_ttft - r.median_ttft : undefined,
        );
        if (!run) return false;
        const a = formatHoverValue(run.median_ttft!),
          b = formatHoverValue(run.p90_ttft!);
        caption = say(
          `Two fortunes in one cookie · TTFT median ${a} s, P90 ${b} s`,
          `一饼双签 · 首词延迟中位数 ${a} 秒，P90 ${b} 秒`,
        );
        break;
      }
      case 'portion': {
        if (!rows.every((r) => r.isl && r.osl && r.isl === 8 * r.osl)) return false;
        run = largest(rows, (r) => r.input_tput_per_gpu);
        if (!run) return false;
        const n = formatHoverValue(run.input_tput_per_gpu!);
        caption = say(
          `Bigger Plate portion check · largest input scoop: ${n} ${stockUnit('throughput', false)}`,
          `大盘分量实测 · 最大输入一勺 ${n} ${stockUnit('throughput', true)}`,
        );
        break;
      }
      case 'day': {
        run = largest(rows, (r) => r.joules_per_output_token);
        if (!run) return false;
        const n = formatHoverValue(run.joules_per_output_token!);
        caption = say(
          `Orange Chicken Day heat · most energy per output token: ${n} J`,
          `陈皮鸡日加辣 · 每个输出词元最高耗能 ${n} 焦耳`,
        );
        break;
      }
      case 'sesame': {
        const positive = rows.filter((r) => r.y > 0);
        if (positive.length === 0) return false;
        const ratio = formatHoverValue(top.y / Math.min(...positive.map((r) => r.y)));
        caption = say(
          `Honey Sesame glaze · top to bottom on this axis: ${ratio}×`,
          `蜜汁芝麻鸡 · 当前纵轴最高与最低之比：${ratio}×`,
        );
        break;
      }
      case 'teriyaki': {
        const count = rows.length;
        caption = say(
          `Pass the Mandarin Teriyaki sauce · ${count} measured runs on the serving line`,
          `递上照烧酱 · 这一排有 ${count} 个实测点`,
        );
        break;
      }
      case 'word': {
        if (
          document.querySelector<HTMLElement>('[data-testid="x-axis-mode-selector"]')?.dataset
            .value !== 'ttft'
        )
          return false;
        run = largest(rows, (r) => -r.x);
        if (!run) return false;
        const value = formatHoverValue(run.x);
        caption = say(
          `Cookie word: 快 (fast) · first token in ${value} s`,
          `签语词：快 · 首个词元用时 ${value} 秒`,
        );
        break;
      }
      case 'pail': {
        if (!rows.every((r) => (r.isl === 1024 || r.isl === 1000) && r.isl === r.osl)) return false;
        run = largest(rows, (r) => r.tput_per_gpu);
        if (!run) return false;
        caption = say(
          `Pack the red pail · input / output: ${getSequenceLabel(Sequence.OneK_OneK)}`,
          `装满红提盒 · 输入 / 输出：${getSequenceLabel(Sequence.OneK_OneK, 'zh')}`,
        );
        break;
      }
      case 'mushroom': {
        if (
          document.querySelector<HTMLElement>('[data-testid="fixed-sequence-statistic-selector"]')
            ?.dataset.value !== 'mean'
        )
          return false;
        const axis = this.axis();
        const mode = document.querySelector<HTMLElement>('[data-testid="x-axis-mode-selector"]')
          ?.dataset.value;
        if (!mode) return false;
        const latency = mode === 'e2e' || mode === 'ttft';
        run = largest(rows, (r) => (latency ? -r.x : r.x));
        if (!run) return false;
        const value = formatHoverValue(run.x),
          unit =
            axis.match(/[（(](?<unit>[^()（）]+)[)）]$/)?.groups?.unit ??
            stockUnit('user', this.zh);
        caption = say(
          `Mushroom Chicken · fastest mean service: ${value} ${unit}`,
          `蘑菇鸡 · 最快平均服务速度 ${value} ${unit}`,
        );
        break;
      }
      case 'roll': {
        if (!rows.every((r) => r.spec_decoding?.toLowerCase() === 'mtp')) return false;
        run = largest(rows, (r) => r.tput_per_gpu);
        if (!run) return false;
        const n = formatHoverValue(run.tput_per_gpu!),
          unit = stockUnit('throughput', this.zh);
        caption = say(
          `Veggie Spring Roll · fastest measured serving: ${n} ${unit}`,
          `蔬菜春卷 · 最快一份实测 ${n} ${unit}`,
        );
        break;
      }
    }
    const order: PlotOrder = {
      beat: 'glaze',
      run,
      caption,
      photo: { id: `line-${course}`, src: `/decorative/orange-chicken/oc-line-${course}.webp` },
    };
    if (refresh) plot.updateReceipt(order);
    else plot.serve([order]);
    return true;
  }
}
