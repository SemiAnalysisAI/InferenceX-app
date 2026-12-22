/**
 * The dock under a scatter chart. Its room is kept by the theme's CSS,
 * so nothing on the page moves when it fills, and the titles, the subtitled lines and the
 * feed can be seated in it without covering any chart text.
 *
 * - Downtown Cab Co.: the visitor sets the meter to an interactivity; each series on the chart
 *   quotes its nearest measured run within the shown tolerance (x, y and, by the stock goals, rank),
 *   or "no fare". The fare line is drawn under the chart's points. Dispatch squelch.
 * - Los Customs dyno: a second pinned run of the same model, precision and scenario goes on
 *   the rollers beside the first: both runs' readings and the percentage differences, or why
 *   the two are not comparable. Two engine revs.
 * - Snapmatic: the last two pinned runs as cards (model, date, precision, concurrency);
 *   picking one pins that run again. Shutter.
 *
 * Every number is the datum the chart drew the point from, the same the chart's tooltip
 * reads; all of it is re-read when the chart redraws (legend, zoom, model or metric).
 */
import { readStockGoals } from '@/components/effects/chart-goals';
import { formatHoverValue as fmt } from '@/components/inference/utils/tooltipUtils';
import { plotBounds } from '@/lib/d3-chart/plot-bounds';

import { playGtaSfx } from './gta-audio';
import {
  precisionName,
  runName,
  seriesName,
  visiblePoints,
  type FrontierPoint,
} from './gta-frontier';
import { pct, rankRows } from './gta-goals';
import type { GtaStrings } from './gta-strings';

type Datum = Record<string, unknown>;

interface Run {
  key: string;
  color: string;
  datum: Datum;
  /** The axis titles the run was pinned under: its x and y are values on these axes. */
  axes: { x: string; y: string };
}

const BUSY_MS = 6000;

/** The date the run itself was made, as the stock details panel shows it. */
function runDate(datum: Datum): unknown {
  return (datum as { actualDate?: unknown }).actualDate ?? datum.date;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function fill(template: string, values: Record<string, string | number>): string {
  return template.replaceAll(/\{(?<name>\w+)\}/gu, (_, name: string) => String(values[name] ?? ''));
}

const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

/** The chart's axis titles: the stock axis-title elements' own text, never a guess by position. */
export function axisTitles(svg: SVGSVGElement): { x: string; y: string } {
  const own = (name: string) =>
    [...svg.querySelectorAll<SVGTextElement>(`text.${name}`)]
      .find((text) => !text.closest('.no-export'))
      ?.textContent?.trim() ?? '';
  return { x: own('x-axis-label'), y: own('y-axis-label') };
}

function same(a: Datum, b: Datum): boolean {
  return a === b || (a.x === b.x && a.y === b.y && a.hwKey === b.hwKey && a.conc === b.conc);
}

export class GtaDock {
  readonly node = el('section', 'gta-dock no-export');
  private readonly cab = el('div', 'gta-dock-card gta-dock-cab');
  private readonly dyno = el('div', 'gta-dock-card gta-dock-dyno');
  private readonly snap = el('div', 'gta-dock-card gta-dock-snap');
  private readonly meter = el('input', 'gta-dock-range');
  private readonly readout = el('output', 'gta-dock-readout');
  private readonly tolerance = el('span', 'gta-dock-tol');
  private readonly fares = el('ol', 'gta-dock-fares');
  private readonly call = el('p', 'gta-dock-call');
  private readonly fareLine = el('div', 'gta-dock-fareline');
  private points: FrontierPoint[] = [];
  private titles = { x: '', y: '' };
  private target: number | null = null;
  private span = { min: 0, max: 1 };
  private pins: Run[] = [];
  private busyTimer: number | undefined;
  private shutterTimer: number | undefined;
  /** The re-pin a contact-sheet card asked for, waiting for the scroll to settle. */
  private revisitTimer: number | undefined;
  private lang = '';
  private signature = '';

  private readonly svg: SVGSVGElement;
  private readonly back: HTMLElement;
  private readonly strings: () => GtaStrings;
  private readonly hostBox: () => DOMRect;
  private readonly host: HTMLElement;
  /** The chart's row stacks its columns (chart above the stock point panel) below this. */
  private readonly stacked = window.matchMedia('(max-width: 1023.98px)');

  /** Where the dock stands. Beside a wide legend it is right under the chart. Where the row
   * stacks, it is under the whole row, after the stock point panel, so a tapped point's panel
   * opens where it opens without the theme and the page does not scroll away from the point.
   * Its room is kept by the layout rules in gta-theme.css either way. */
  private readonly home = () => {
    const row = this.host.closest("[data-testid='scatter-graph'] > div");
    const at = this.stacked.matches && row instanceof HTMLElement ? row : this.host;
    this.node.dataset.home = at === this.host ? 'chart' : 'row';
    if (this.node.parentElement !== at) at.append(this.node);
  };

  constructor(
    svg: SVGSVGElement,
    host: HTMLElement,
    back: HTMLElement,
    strings: () => GtaStrings,
    hostBox: () => DOMRect,
  ) {
    this.svg = svg;
    this.back = back;
    this.strings = strings;
    this.hostBox = hostBox;
    this.node.dataset.testid = 'gta-dock';
    this.meter.type = 'range';
    this.meter.min = '0';
    this.meter.max = '1000';
    this.meter.step = '1';
    this.meter.addEventListener('input', this.onInput);
    this.meter.addEventListener('change', this.onCommit);
    this.node.addEventListener('pointerdown', this.onBusy, { passive: true });
    this.node.addEventListener('focusin', this.onBusy);
    this.node.addEventListener('focusout', this.onIdle);
    this.fareLine.setAttribute('aria-hidden', 'true');
    this.node.append(this.cab, this.dyno, this.snap);
    this.host = host;
    this.home();
    this.stacked.addEventListener('change', this.home);
    this.back.append(this.fareLine);
    this.build();
  }

  /** The visitor is using the dock: the titles and lines leave it alone for a while. */
  private readonly onBusy = () => {
    this.node.dataset.busy = 'true';
    window.clearTimeout(this.busyTimer);
    this.busyTimer = window.setTimeout(() => {
      if (!this.node.contains(document.activeElement)) delete this.node.dataset.busy;
    }, BUSY_MS);
  };

  private readonly onIdle = () => {
    window.clearTimeout(this.busyTimer);
    this.busyTimer = window.setTimeout(() => delete this.node.dataset.busy, BUSY_MS);
  };

  private build() {
    const t = this.strings().dock;
    this.lang = document.documentElement.lang;
    // Downtown Cab Co.: the roof sign, the meter and the fares.
    const head = el('header', 'gta-dock-head');
    const sign = el('span', 'gta-dock-taxi');
    sign.setAttribute('aria-hidden', 'true');
    sign.innerHTML =
      '<svg viewBox="0 0 48 24" width="40" height="20"><rect x="14" y="1" width="20" height="6" rx="1.5" fill="#ffd400" stroke="#000" stroke-width="1.5"/><path d="M6 12l5-5h26l5 5h3c1.5 0 2 1 2 2v5H1v-5c0-1 .5-2 2-2z" fill="#ffd400" stroke="#000" stroke-width="1.5"/><path d="M13 8h9v4h-12zM26 8h9l3 4h-12z" fill="#1c2430"/><circle cx="12" cy="19.5" r="3.5" fill="#111" stroke="#000"/><circle cx="36" cy="19.5" r="3.5" fill="#111" stroke="#000"/><path d="M2 15h44" stroke="#000" stroke-width="1" stroke-dasharray="2 2"/></svg>';
    head.append(sign, el('b', 'gta-dock-name', t.cabTitle));
    const meterRow = el('label', 'gta-dock-meter');
    meterRow.append(el('span', 'gta-dock-label', t.cabTarget), this.meter, this.readout);
    this.meter.setAttribute('aria-label', `${t.cabTitle}: ${t.cabTarget}`);
    this.cab.setAttribute('role', 'group');
    this.cab.setAttribute('aria-label', t.cabTitle);
    this.call.setAttribute('aria-live', 'polite');
    const hint = el('p', 'gta-dock-hint', t.cabHint);
    this.cab.replaceChildren(head, meterRow, this.tolerance, this.fares, this.call, hint);
    this.renderPins();
  }

  /** Re-reads the chart: called whenever the cast has re-read it. */
  refresh() {
    if (document.documentElement.lang !== this.lang) this.build();
    this.points = visiblePoints(this.svg).filter(
      (point) => num((point.datum as Datum)?.x) !== null,
    );
    this.titles = axisTitles(this.svg);
    const xs = this.points.map((point) => (point.datum as Datum).x as number);
    if (xs.length === 0) {
      this.fares.replaceChildren(el('li', 'gta-dock-none', this.strings().dock.cabNone));
      this.readout.value = '';
      this.tolerance.textContent = '';
      this.fareLine.dataset.on = 'false';
      return;
    }
    const min = Math.min(...xs);
    const max = Math.max(...xs);
    this.span = { min, max: max > min ? max : min + 1 };
    if (this.target === null || this.target < min || this.target > max) {
      // The meter starts on the middle of what is on screen.
      this.target = xs.toSorted((a, b) => a - b)[Math.floor(xs.length / 2)];
    }
    this.meter.value = String(
      Math.round(((this.target - this.span.min) / (this.span.max - this.span.min)) * 1000),
    );
    this.quote(false);
  }

  private readonly onInput = () => {
    this.target =
      this.span.min + (Number(this.meter.value) / 1000) * (this.span.max - this.span.min);
    this.quote(false);
  };

  private readonly onCommit = () => {
    this.onInput();
    this.quote(true);
  };

  /** Each series' nearest measured run to the meter, within the shown tolerance. */
  private quote(say: boolean) {
    const t = this.strings().dock;
    const target = this.target ?? this.span.min;
    const tol = Math.max((this.span.max - this.span.min) * 0.06, 1e-9);
    const unit = this.titles.x;
    this.readout.value = `${fmt(target)}${unit ? ` ${unit}` : ''}`;
    this.tolerance.textContent = fill(t.cabTolerance, { n: fmt(tol) });
    const bySeries = new Map<string, FrontierPoint[]>();
    for (const point of this.points)
      bySeries.set(point.key, [...(bySeries.get(point.key) ?? []), point]);
    const rows: {
      key: string;
      color: string;
      datum: Datum;
      run: { x: number; y: number } | null;
    }[] = [];
    for (const [key, group] of bySeries) {
      let best: { x: number; y: number; datum: Datum } | null = null;
      for (const point of group) {
        const datum = point.datum as Datum;
        const x = num(datum.x);
        const y = num(datum.y);
        if (x === null || y === null || Math.abs(x - target) > tol) continue;
        if (!best || Math.abs(x - target) < Math.abs(best.x - target)) best = { x, y, datum };
      }
      rows.push({
        key,
        color: group[0].color,
        datum: best?.datum ?? (group[0].datum as Datum),
        run: best,
      });
    }
    // Best first by the stock chart's goals (the cheapest run first on a cost chart); a series
    // without a run that near comes last. Without goals the fares are listed unranked.
    const goals = readStockGoals();
    const ranked = goals ? rankRows(rows, goals) : rows;
    let quoted = 0;
    const items = ranked.map((row) => {
      const item = el('li', 'gta-dock-fare');
      const swatch = el('i', 'gta-dock-swatch');
      swatch.style.background = row.color;
      item.append(swatch, el('span', 'gta-dock-series', seriesName(row.key, row.datum)));
      if (row.run) {
        quoted += 1;
        item.append(
          el('span', 'gta-dock-x', fmt(row.run.x)),
          el('span', 'gta-dock-y', fmt(row.run.y)),
          el('b', 'gta-dock-rank', goals ? fill(t.cabRank, { n: quoted }) : ''),
        );
      } else {
        item.dataset.none = 'true';
        item.append(el('span', 'gta-dock-nofare', t.cabNoFare));
      }
      return item;
    });
    const head = el('li', 'gta-dock-fare gta-dock-fare-head');
    head.setAttribute('aria-hidden', 'true');
    head.append(
      el('i', 'gta-dock-swatch'),
      el('span', 'gta-dock-series', ''),
      el('span', 'gta-dock-x', this.titles.x),
      el('span', 'gta-dock-y', this.titles.y),
      el('b', 'gta-dock-rank', ''),
    );
    this.fares.replaceChildren(head, ...items);
    const first = ranked.find((row) => row.run);
    this.call.textContent =
      goals && first
        ? fill(t.cabCall, { x: fmt(target), n: quoted, series: seriesName(first.key, first.datum) })
        : fill(t.cabCallUnranked, { x: fmt(target), n: quoted });
    this.drawFareLine(target, tol);
    if (say) playGtaSfx('squelch');
  }

  /** The fare line and its tolerance band, under the chart's points. */
  private drawFareLine(target: number, tol: number) {
    const sorted = this.points
      .map((point) => ({ v: (point.datum as Datum).x as number, x: point.x }))
      .toSorted((a, b) => a.v - b.v);
    const at = (value: number): number | null => {
      if (sorted.length === 0) return null;
      if (sorted.length === 1 || value <= sorted[0].v) return sorted[0].x;
      for (let index = 1; index < sorted.length; index++) {
        const a = sorted[index - 1];
        const b = sorted[index];
        if (value <= b.v)
          return b.v === a.v ? a.x : a.x + ((value - a.v) / (b.v - a.v)) * (b.x - a.x);
      }
      return sorted.at(-1)?.x ?? null;
    };
    const center = at(target);
    const left = at(Math.max(this.span.min, target - tol));
    const right = at(Math.min(this.span.max, target + tol));
    const plot = plotBounds(this.svg);
    const box = this.hostBox();
    if (center === null || left === null || right === null) {
      this.fareLine.dataset.on = 'false';
      return;
    }
    const frame = plot
      ? { top: plot.top, height: plot.bottom - plot.top }
      : this.svg.getBoundingClientRect();
    this.fareLine.dataset.on = 'true';
    this.fareLine.style.transform = `translate(${(left - box.left).toFixed(1)}px, ${(frame.top - box.top).toFixed(1)}px)`;
    this.fareLine.style.width = `${Math.max(2, right - left).toFixed(1)}px`;
    this.fareLine.style.height = `${frame.height.toFixed(1)}px`;
    this.fareLine.style.setProperty('--fare-at', `${(center - left).toFixed(1)}px`);
  }

  /** A run the visitor pinned (not a re-pin after a redraw). */
  pinned(key: string, color: string, datum: unknown) {
    if (!datum || typeof datum !== 'object') return;
    const run = { key, color, datum: datum as Datum, axes: axisTitles(this.svg) };
    this.pins = [...this.pins.filter((pin) => !same(pin.datum, run.datum)).slice(-1), run];
    // A pin is the visitor using the dock: the titles and lines stand elsewhere for a while.
    this.onBusy();
    this.onIdle();
    if (this.pins.length === 2) {
      // Comparable runs go on the rollers (the dyno), then the photo is taken; runs that are not
      // comparable only get the photo, once.
      if (this.comparable() === '') {
        playGtaSfx('dyno');
        window.clearTimeout(this.shutterTimer);
        this.shutterTimer = window.setTimeout(() => playGtaSfx('shutter'), 700);
      } else playGtaSfx('shutter');
    }
    this.renderPins();
  }

  /** Why the two pinned runs cannot be compared, or '' when they can. */
  private comparable(): string {
    const [a, b] = this.pins;
    if (!a || !b) return '-';
    const why: string[] = [];
    const t = this.strings().dock;
    const vs = ` ${t.versus} `;
    // Runs pinned under different metrics carry x and y values that cannot be set side by side.
    if (a.axes.x !== b.axes.x) why.push(`${a.axes.x}${vs}${b.axes.x}`);
    if (a.axes.y !== b.axes.y) why.push(`${a.axes.y}${vs}${b.axes.y}`);
    if (a.datum.model !== b.datum.model)
      why.push(`${t.snapModel} ${String(a.datum.model)}${vs}${String(b.datum.model)}`);
    if (a.datum.precision !== b.datum.precision)
      why.push(
        `${t.snapPrecision} ${String(a.datum.precision).toUpperCase()}${vs}${String(b.datum.precision).toUpperCase()}`,
      );
    if (a.datum.isl !== b.datum.isl || a.datum.osl !== b.datum.osl)
      why.push(
        `ISL/OSL ${String(a.datum.isl)}/${String(a.datum.osl)}${vs}${String(b.datum.isl)}/${String(b.datum.osl)}`,
      );
    return why.join('; ');
  }

  private renderPins() {
    const t = this.strings().dock;
    // Los Customs dyno.
    const dynoHead = el('header', 'gta-dock-head');
    dynoHead.append(el('span', 'gta-dock-wrench'), el('b', 'gta-dock-name', t.dynoTitle));
    this.dyno.setAttribute('role', 'group');
    this.dyno.setAttribute('aria-label', t.dynoTitle);
    const slip = el('div', 'gta-dock-slip');
    slip.setAttribute('aria-live', 'polite');
    const [a, b] = this.pins;
    if (!a || !b) {
      slip.append(el('p', 'gta-dock-hint', t.dynoHint));
      if (a) slip.append(this.runLine(a, 1));
    } else if (same(a.datum, b.datum)) {
      slip.append(el('p', 'gta-dock-hint', t.dynoSame));
    } else {
      const why = this.comparable();
      if (why) {
        slip.dataset.verdict = 'not';
        slip.append(
          this.runLine(a, 1),
          this.runLine(b, 2),
          el('p', 'gta-dock-verdict', fill(t.dynoNot, { why })),
        );
      } else {
        slip.dataset.verdict = 'ok';
        const table = el('table', 'gta-dock-table');
        const row = (cells: string[], head = false) => {
          const tr = el('tr');
          for (const [index, cell] of cells.entries())
            tr.append(el(head || index === 0 ? 'th' : 'td', '', cell));
          return tr;
        };
        const ax = a.axes.x || 'x';
        const ay = a.axes.y || 'y';
        const median = (run: Run) => num(run.datum.median_intvty);
        const ma = median(a);
        const mb = median(b);
        table.append(
          row(['', fill(t.dynoRun, { n: 1 }), fill(t.dynoRun, { n: 2 }), t.dynoDiff], true),
          row([
            ax,
            fmt(a.datum.x as number),
            fmt(b.datum.x as number),
            pct(a.datum.x as number, b.datum.x as number),
          ]),
          row([
            ay,
            fmt(a.datum.y as number),
            fmt(b.datum.y as number),
            pct(a.datum.y as number, b.datum.y as number),
          ]),
        );
        if (ma !== null && mb !== null && Math.abs(ma - (a.datum.x as number)) > 1e-6)
          table.append(row([t.medianRow, fmt(ma), fmt(mb), pct(ma, mb)]));
        slip.append(this.runLine(a, 1), this.runLine(b, 2), table);
      }
    }
    this.dyno.replaceChildren(dynoHead, slip);
    // Snapmatic: the two run cards.
    const snapHead = el('header', 'gta-dock-head');
    snapHead.append(el('span', 'gta-dock-lens'), el('b', 'gta-dock-name', t.snapTitle));
    this.snap.setAttribute('role', 'group');
    this.snap.setAttribute('aria-label', t.snapTitle);
    const sheet = el('div', 'gta-dock-sheet');
    if (this.pins.length < 2) sheet.append(el('p', 'gta-dock-hint', t.snapHint));
    for (const run of this.pins) sheet.append(this.photo(run));
    this.snap.replaceChildren(snapHead, sheet);
    this.node.dataset.pins = String(this.pins.length);
    if (this.pins.length === 2 && this.node.scrollWidth > this.node.clientWidth + 4) {
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.node.scrollTo({ left: this.dyno.offsetLeft - 8, behavior: still ? 'auto' : 'smooth' });
    }
  }

  private runLine(run: Run, n: number): HTMLElement {
    const line = el('p', 'gta-dock-run');
    const swatch = el('i', 'gta-dock-swatch');
    swatch.style.background = run.color;
    line.append(
      el('b', '', `${fill(this.strings().dock.dynoRun, { n })}`),
      swatch,
      el('span', '', runName(run.key, run.datum, this.strings().dock.runConc)),
    );
    return line;
  }

  private photo(run: Run): HTMLElement {
    const t = this.strings().dock;
    const card = el('button', 'gta-dock-photo');
    card.type = 'button';
    const frame = el('span', 'gta-dock-frame');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.setProperty('--run-color', run.color);
    const facts = el('span', 'gta-dock-facts');
    const fact = (label: string, value: unknown) => {
      const line = el('span', 'gta-dock-fact');
      line.append(el('small', '', label), el('span', '', String(value ?? '–')));
      return line;
    };
    facts.append(
      el('b', 'gta-dock-photo-name', seriesName(run.key, run.datum)),
      fact(t.snapModel, run.datum.model),
      fact(t.snapDate, runDate(run.datum)),
      fact(t.snapPrecision, precisionName(run.datum)),
      fact(t.snapConc, run.datum.conc),
    );
    card.append(frame, facts);
    card.setAttribute(
      'aria-label',
      `${t.snapBack}: ${seriesName(run.key, run.datum)}, ${String(runDate(run.datum) ?? '')}`,
    );
    card.title = t.snapBack;
    card.addEventListener('click', () => this.revisit(run));
    return card;
  }

  /** Pins a run from the contact sheet again: the chart's own click on the point. */
  private revisit(run: Run) {
    const point = visiblePoints(this.svg).find((candidate) =>
      same(candidate.datum as Datum, run.datum),
    );
    playGtaSfx('shutter');
    if (!point) {
      this.call.textContent = this.strings().dock.snapGone;
      return;
    }
    this.svg.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    window.clearTimeout(this.revisitTimer);
    this.revisitTimer = window.setTimeout(() => {
      const fresh = visiblePoints(this.svg).find((candidate) =>
        same(candidate.datum as Datum, run.datum),
      );
      if (!fresh) return;
      const target = document.elementFromPoint(fresh.x, fresh.y);
      if (!target || !this.svg.contains(target)) return;
      for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'] as const) {
        const init = {
          bubbles: true,
          cancelable: true,
          clientX: fresh.x,
          clientY: fresh.y,
          view: window,
        };
        target.dispatchEvent(
          type.startsWith('pointer') ? new PointerEvent(type, init) : new MouseEvent(type, init),
        );
      }
    }, 420);
  }

  dispose() {
    window.clearTimeout(this.busyTimer);
    window.clearTimeout(this.shutterTimer);
    window.clearTimeout(this.revisitTimer);
    this.stacked.removeEventListener('change', this.home);
    this.meter.removeEventListener('input', this.onInput);
    this.meter.removeEventListener('change', this.onCommit);
    this.node.remove();
    this.fareLine.remove();
  }
}
