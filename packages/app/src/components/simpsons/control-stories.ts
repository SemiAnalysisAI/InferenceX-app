import { formatHoverValue } from '@/components/inference/utils/tooltipUtils';
import { isMetricKey, METRIC_REGISTRY } from '@/components/inference/metric-registry';
import { formatPerfRatio } from '@/lib/d3-chart/layers/perf-ruler';
import { getHardwareConfig } from '@/lib/catalog/constants';
import { getDisplayLabel } from '@/lib/shared/utils';
import { air } from './caption-seats';
import { dist, readPlot, type Plot, type XY } from './chart-rail';
import { closeRails, type Measured } from './episode-routes';
import { seatSceneLabel } from './scene-labels';
import { unitInTitle } from './stock-readings';
import { ART } from './strings';

const controls = {
  aurora: 'scatter-perf-ruler',
  milhouse: 'quick-filter-best-per-sku',
  soloist: 'x-axis-mode-selector',
  checkout: 'cost-tier-selector',
  memory: 'precision-multiselect',
  nelson: 'scenario-selector',
} as const;
type Story = keyof typeof controls;
const switches = (id: Story) => id === 'milhouse' || id === 'aurora';
const ctl = (story: Story) =>
  document.querySelector<HTMLElement>(`[data-testid="${controls[story]}"],#${controls[story]}`);
const value = (s: Story) => {
  const el = ctl(s);
  return switches(s)
    ? el?.getAttribute('aria-checked')
    : el?.dataset.value || el?.textContent?.trim();
};
const surface = () =>
  document.querySelector<SVGSVGElement>('figure svg[data-testid="d3-chart-svg"]');
const rows = (p: Plot) =>
  p.points.filter(
    (q): q is Measured =>
      q.interactive !== false && Number.isFinite(q.row?.x) && Number.isFinite(q.row?.y),
  );
const metric = () =>
  document.querySelector<HTMLElement>('[data-testid="yaxis-metric-selector"]')?.dataset.value ?? '';
const ranked = (r: Measured[]) => {
  const key = metric().replace(/^y_/u, '');
  const sign = isMetricKey(key) && METRIC_REGISTRY[key].polarity === 'lower' ? 1 : -1;
  return [...r].sort((a, b) => sign * (a.row.y - b.row.y));
};
const series = (q: Measured) => getDisplayLabel(getHardwareConfig(q.hw, q.row.model));
const assets = {
  aurora: ['skinner-rail', 194 / 338],
  milhouse: ['milhouse', 1],
  soloist: ['lisa-sax', 104 / 124],
  checkout: ['maggie-crawl', 1.15],
  memory: ['ralph', 240 / 392],
  nelson: ['nelson', 136 / 221],
} as const;
const pos = (q: XY) => `translate(${q.x.toFixed(2)}px,${q.y.toFixed(2)}px)`;
interface Leader {
  name: string;
  y: number;
  key: string;
}

/** Observe committed stock choices, including keyboard choices. Read the
 * previous leader before the precision menu changes; never replay a count. */
export function controlStories() {
  let poll = 0,
    disposeScene: (() => void) | undefined;
  const stop = () => {
    disposeScene?.();
    disposeScene = undefined;
  };
  const cancel = () => {
    clearTimeout(poll);
    stop();
  };
  const play = (id: Story, svg: SVGSVGElement, plot: Plot, before?: Leader) => {
    const layer = svg.nextElementSibling;
    if (!(layer instanceof HTMLElement) || !layer.matches('.sp-family-plot')) return false;
    const order = ranked(rows(plot));
    if (order.length === 0) return false;
    const zh = document.documentElement.lang.startsWith('zh');
    const text = (en: string, cn: string) => (zh ? cn : en);
    const units = (axis: 'x' | 'y') =>
      unitInTitle(svg.querySelector(`.${axis}-axis-label`)?.textContent || '');
    const stamp = (n: number, axis: 'x' | 'y') =>
      `${formatHoverValue(n, axis === 'y' ? metric() : undefined)} ${units(axis)}`.trim();
    let target = order[0],
      runner = order.find((q) => q.hw !== target.hw);
    let raw = target.row.y,
      tag = stamp(raw, 'y'),
      sentence: string,
      previous: number | undefined;
    if (id === 'aurora') {
      const pair = closeRails(plot, svg);
      if (!pair || Math.min(pair.a.row.y, pair.b.row.y) <= 0) return false;
      [target, runner] = pair.a.row.y >= pair.b.row.y ? [pair.a, pair.b] : [pair.b, pair.a];
      raw = target.row.y / runner.row.y;
      tag = formatPerfRatio(raw);
      sentence = text(
        `Skinner: “Aurora borealis?” At x ${stamp(target.row.x, 'x')}, the ${series(target)} rail reads ${tag} the ${series(runner)} rail.`,
        `斯金纳：“北极光？”横轴 ${stamp(target.row.x, 'x')} 处，${series(target)} 的读数是 ${series(runner)} 的 ${tag}。`,
      );
    } else if (id === 'milhouse') {
      sentence = text(
        `“Everything’s coming up Milhouse!” With Best per SKU on, ${series(target)} leads at ${tag}.`,
        `“米尔豪斯时来运转了！”开启每个 SKU 的最佳配置后，${series(target)} 以 ${tag} 领先。`,
      );
    } else if (id === 'soloist') {
      const title = svg.querySelector('.x-axis-label')?.textContent ?? '';
      raw = target.row.x;
      tag = stamp(raw, 'x');
      sentence = text(
        `Lisa plays the new x axis: ${title}. At the leading ${series(target)} sample, her note lands on ${tag}.`,
        `莉萨吹奏新横轴：${title}。在领先的 ${series(target)} 数据点，她的音符落在 ${tag}。`,
      );
    } else if (id === 'checkout') {
      const tier = ctl(id)?.textContent?.trim() || '';
      sentence = text(
        `Maggie at the checkout: ${tier}. Her best plotted reading is ${series(target)}, ${tag}.`,
        `玛姬在收银台结算：${tier}。当前最佳读数是 ${series(target)}，${tag}。`,
      );
    } else if (id === 'memory') {
      if (!before || before.key !== metric()) return false;
      previous = before.y;
      raw = target.row.y - before.y;
      tag = `${raw >= 0 ? '+' : ''}${stamp(raw, 'y')}`;
      sentence = text(
        `Ralph remembers the old leader: ${before.name}, ${stamp(before.y, 'y')}. Now ${series(target)} reads ${stamp(target.row.y, 'y')}; change ${tag}.`,
        `拉尔夫记得原先领先的是 ${before.name}，${stamp(before.y, 'y')}。现在 ${series(target)} 为 ${stamp(target.row.y, 'y')}，变化 ${tag}。`,
      );
    } else {
      if (!runner) return false;
      raw = Math.abs(target.row.y - runner.row.y);
      tag = stamp(raw, 'y');
      const scenario = ctl(id)?.textContent?.trim() || '';
      sentence = text(
        `Nelson: “Ha-ha!” In ${scenario}, he hangs from ${series(target)}. The gap to ${series(runner)} is ${tag}.`,
        `纳尔逊：“哈哈！”在 ${scenario} 场景中，他挂在 ${series(target)} 的线上，领先 ${series(runner)} 的差值是 ${tag}。`,
      );
    }
    stop();
    const held: (() => void)[] = [];
    const scene = document.createElement('div');
    scene.className = 'sp-reading-scene sp-control-story no-export';
    scene.setAttribute('aria-hidden', 'true');
    Object.assign(scene.dataset, {
      story: id,
      raw: String(raw),
      value: tag,
      hw: target.hw,
      rawX: String(target.row.x),
      rawY: String(target.row.y),
      runner: runner?.hw ?? '',
      runnerY: String(runner?.row.y ?? ''),
      previousY: String(previous ?? ''),
      startedAt: String(performance.now()),
    });
    const { bounds: g, origin } = plot,
      small = plot.face.w < 560;
    const [asset, ratio] = assets[id],
      h = small ? 62 : 98,
      w = h * ratio;
    const hanging = id === 'nelson';
    const obstacles = [
      ...svg.querySelectorAll('.known-issue-annotation rect,.known-issue-dismiss'),
    ].map((e) => e.getBoundingClientRect());
    const seat = (v: XY, hang: boolean) => ({
      x: v.x - w * 0.5,
      y: v.y - h * (hang ? 0.12 : 0.95),
    });
    const clear = (v: XY, hang: boolean) => {
      const a = seat(v, hang);
      return (
        a.x >= g.x + 1 &&
        a.x + w <= g.x + g.w - 1 &&
        a.y >= g.y + 1 &&
        a.y + h <= g.y + g.h - 1 &&
        obstacles.every(
          (b) =>
            a.x + origin.x + w < b.left - 2 ||
            a.x + origin.x > b.right + 2 ||
            a.y + origin.y + h < b.top - 2 ||
            a.y + origin.y > b.bottom + 2,
        )
      );
    };
    // The entire walking segment is sampled from this series' own D3 path.
    // A squeezed plot can instead use a real marker on the same series.
    let route: XY[] = [],
      hang = hanging,
      nearest = Infinity;
    for (const l of plot.lines.filter((curve) => curve.hardware === target.hw)) {
      for (let i = 0; i < l.guide.length; i++) {
        const path = l.guide.slice(i, i + 4);
        if (path.length < 2) continue;
        for (const side of [hanging, !hanging]) {
          if (!path.every((q) => clear(q, side))) continue;
          const cost = dist(path.at(-1)!, target) + (side === hanging ? 0 : 70);
          if (cost < nearest) {
            nearest = cost;
            route = path;
            hang = side;
          }
        }
      }
    }
    if (route.length === 0) {
      const points = [target, ...order.filter((q) => q.hw === target.hw)].sort(
        (a, b) => dist(a, target) - dist(b, target),
      );
      const q = points.find((p) => clear(p, hanging) || clear(p, !hanging)) ?? target;
      hang = clear(q, hanging) ? hanging : !hanging;
      route = [q, q];
    }
    const cel = document.createElement('img');
    cel.alt = '';
    cel.draggable = false;
    cel.src = `${ART}${asset}.webp`;
    cel.dataset.picture = asset;
    Object.assign(cel.style, { width: `${w}px`, height: `${h}px` });
    scene.append(cel);
    const ribbon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    ribbon.classList.add('sp-story-ink');
    ribbon.setAttribute('width', '100%');
    ribbon.setAttribute('height', '100%');
    const ink = document.createElementNS(ribbon.namespaceURI, 'polyline');
    ink.setAttribute('points', route.map((q) => `${q.x},${q.y}`).join(' '));
    ink.setAttribute('fill', 'none');
    ribbon.append(ink);
    const marker = document.createElementNS(ribbon.namespaceURI, 'circle');
    marker.setAttribute('cx', String(target.x));
    marker.setAttribute('cy', String(target.y));
    marker.setAttribute('r', '7');
    ribbon.append(marker);
    scene.prepend(ribbon);
    layer.append(scene);
    const end = route.at(-1)!;
    const frames = route.map((q) => ({ transform: pos(seat(q, hang)) }));
    cel.style.transform = frames.at(-1)!.transform;
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const take = cel.animate([...frames, { transform: frames.at(-1)!.transform }], {
        duration: 2100,
        fill: 'forwards',
      });
      held.push(() => take.cancel());
    }
    const badge = document.createElement('b');
    badge.className = 'sp-reading-tag';
    badge.textContent = tag;
    scene.append(badge);
    seatSceneLabel(svg, layer, scene, badge, g, end, plot, held);
    scene.dataset.route = JSON.stringify(route);
    const desk = layer.parentElement?.previousElementSibling;
    const caption = document.createElement('span');
    if (desk?.matches('.sp-broadcast-runway')) {
      // A legend redraw can legitimately air another guest while this reading
      // is still walking. Both keep their own text and transcript entry.
      caption.className = 'sp-fan-caption sp-story-caption no-export';
      caption.dataset.storyCopy = id;
      caption.setAttribute('role', 'status');
      desk.append(caption);
      air(caption, sentence);
      caption.dataset.moment = id;
      const r = caption.getBoundingClientRect(),
        head = document.querySelector('header')?.getBoundingClientRect();
      if (small && (r.top < (head?.bottom ?? 0) + 4 || r.bottom > innerHeight - 4)) {
        layer.parentElement?.parentElement?.querySelector('.sp-control-broadcast')?.append(caption);
      }
    }
    const timer = window.setTimeout(stop, 5700);
    // A printed reading belongs to a particular graph. Listen only for the
    // lifetime of that ink: opening a menu or scrolling the page is not a
    // selection. Native option clicks also cover Enter and Space.
    const active = new AbortController();
    const options = { capture: true, passive: true, signal: active.signal };
    document.addEventListener(
      'click',
      (event) => {
        const node = event.target instanceof Element ? event.target : null;
        if (
          node?.closest(
            '[role="option"],[data-select-option],.sidebar-legend label[for^="checkbox-"],.sidebar-legend input,[data-testid^="quick-filter-"],#scatter-log-scale,label[for="scatter-log-scale"],#scatter-reset-filter,#scatter-hide-non-optimal,[data-testid="inference-run-context"] button:not([aria-haspopup])',
          )
        )
          stop();
      },
      options,
    );
    const watchZoom = (event: WheelEvent | TouchEvent) => {
      if (
        (event instanceof WheelEvent && (event.shiftKey || event.ctrlKey)) ||
        ('touches' in event && event.touches.length > 1)
      )
        stop();
    };
    svg.addEventListener('wheel', watchZoom, options);
    svg.addEventListener('touchmove', watchZoom, options);
    svg.addEventListener('dblclick', stop, options);
    window.addEventListener('popstate', stop, options);
    // Panning, date navigation and scale changes need not involve a menu
    // click. Compare native committed values on D3 draws rather than polling
    // the whole page or approximating dates and transformed coordinates.
    const dateRoot = document.querySelector('[data-testid="inference-run-context"]');
    const zoom = svg as SVGSVGElement & { __zoom?: { x: number; y: number; k: number } };
    const state = () =>
      [
        metric(),
        value('soloist'),
        value('checkout'),
        dateRoot?.querySelector('span[id$="-value"]')?.textContent,
        zoom.__zoom?.x ?? 0,
        zoom.__zoom?.y ?? 0,
        zoom.__zoom?.k ?? 1,
      ].join('|');
    const first = state();
    const observed = new MutationObserver(() => {
      if (!svg.isConnected || first !== state()) stop();
    });
    observed.observe(svg, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['transform'],
    });
    if (dateRoot)
      observed.observe(dateRoot, { childList: true, subtree: true, characterData: true });
    disposeScene = () => {
      active.abort();
      observed.disconnect();
      clearTimeout(timer);
      for (const off of held) off();
      scene.remove();
      caption.remove();
    };
    return true;
  };
  const click = (e: Event) => {
    const node = e.target;
    if (
      !(node instanceof Element) ||
      node.closest('svg[data-testid="d3-chart-svg"],.sp-family-plot')
    )
      return;
    const id = (Object.keys(controls) as Story[]).find((k) =>
      node.closest(`[data-testid="${controls[k]}"],#${controls[k]},label[for="${controls[k]}"]`),
    );
    if (!id) return;
    cancel();
    const original = value(id),
      svg = surface();
    let before: Leader | undefined;
    if (id === 'memory' && svg) {
      const plot = readPlot(svg);
      const leader = plot && ranked(rows(plot))[0];
      if (leader) before = { name: series(leader), y: leader.row.y, key: metric() };
    }
    let seen = '',
      stableAt = 0;
    const start = performance.now();
    const settle = () => {
      if (document.hidden || performance.now() - start > 45000) return;
      // Closing Quick Filters unmounts its switch. Keep the last actual
      // committed state, rather than querying a control that no longer exists.
      const v = value(id) ?? (id === 'milhouse' ? seen : ''),
        changed = v && (switches(id) ? v === 'true' && original !== 'true' : v !== original);
      if (changed && v !== seen) {
        seen = v;
        stableAt = performance.now();
      }
      const now = surface(),
        r = now?.getBoundingClientRect();
      if (
        changed &&
        now &&
        r &&
        r.bottom > (document.querySelector('header')?.getBoundingClientRect().bottom ?? 0) + 60 &&
        r.top < innerHeight - 90 &&
        !document.querySelector(
          '[role="dialog"]:not([data-state="closed"]),[role="listbox"][data-state="open"]',
        ) &&
        performance.now() - stableAt > (id === 'memory' ? 1850 : 480)
      ) {
        const plot = readPlot(now);
        if (plot && play(id, now, plot, before)) return;
      }
      poll = window.setTimeout(settle, 175);
    };
    // Read a switch after React commits but before the user closes its dialog.
    poll = window.setTimeout(settle, 0);
  };
  const stockPin = (e: Event) => {
    if (e.target instanceof Element && e.target.closest('.dot-hit-area')) cancel();
  };
  document.addEventListener('pointerdown', stockPin, { capture: true, passive: true });
  document.addEventListener('click', click, true);
  return () => {
    cancel();
    document.removeEventListener('pointerdown', stockPin, true);
    document.removeEventListener('click', click, true);
  };
}
