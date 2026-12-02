import { ART } from './strings';
import { outputUnit, ttftReading, unitInTitle } from './stock-readings';
import { formatHoverValue } from '@/components/inference/utils/tooltipUtils';
import { zoomTransform } from 'd3';
import { chartExportSources } from '@/lib/d3-chart/export-registry';
import { getHardwareConfig } from '@/lib/catalog/constants';
import { getDisplayLabel } from '@/lib/shared/utils';
import type { Dot, Plot } from './chart-rail';
import {
  air,
  mountTranscript,
  note,
  openCaption,
  placeCaptions,
  reserveCaption,
} from './caption-seats';
import { onPoint } from './series-circuit';

type Guest = 'bob' | 'burns' | 'critic' | 'ralph' | 'nelson';
const faces = {
  bob: 'sideshow-bob',
  burns: 'burns',
  critic: 'critic',
  ralph: 'ralph',
  nelson: 'nelson',
};
const voices = {
  bob: 'bob-groan',
  burns: 'burns-excellent',
  critic: 'critic-worst',
  ralph: 'ralph-danger',
  nelson: 'ha-ha',
};
const finite = (x: number | undefined): x is number => typeof x === 'number' && Number.isFinite(x);
const voice = (id: Guest) =>
  window.dispatchEvent(new CustomEvent('sp-chart-voice', { detail: voices[id] }));
const display = (n: number, _zh: boolean) => formatHoverValue(n);
const label = (p: Dot) => getDisplayLabel(getHardwareConfig(p.hw, p.row?.model));
const selected = (id: string) =>
  document.querySelector(`[data-testid="${id}"]`)?.textContent?.trim() ?? '';
let pending: { guest: 'bob' | 'burns'; model: string; metric: string; order: number } | null = null;

/** The controls survive a plot remount. Compare their committed values, not clicks on the trigger. */
export function watchGuestControls() {
  let model = selected('model-selector'),
    metric = selected('yaxis-metric-selector'),
    timer = 0;
  const update = () => {
    const m = selected('model-selector'),
      y = selected('yaxis-metric-selector');
    const guest = model && m && m !== model ? 'burns' : metric && y && y !== metric ? 'bob' : null;
    if (m) model = m;
    if (y) metric = y;
    if (guest) {
      // Burns's peak read belongs to this committed change. The follow-up
      // release-date card must not become "older" merely because a remount
      // delivered the earlier peak read after the chart scrolled into view.
      pending = { guest, model, metric, order: reserveCaption() };
      window.dispatchEvent(new Event('sp-data-guest'));
    }
  };
  const selector = '[data-testid="model-selector"],[data-testid="yaxis-metric-selector"]';
  const watch = new MutationObserver((records) => {
    if (
      !records.some(
        (r) =>
          (r.target instanceof Element ? r.target : r.target.parentElement)?.closest(selector) ||
          [...r.addedNodes].some(
            (n) => n instanceof Element && (n.matches(selector) || n.querySelector(selector)),
          ),
      )
    )
      return;
    clearTimeout(timer);
    timer = window.setTimeout(update, 60);
  });
  watch.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
  });
  return () => {
    clearTimeout(timer);
    watch.disconnect();
    pending = null;
  };
}

export function mountGuests(
  layer: HTMLElement,
  current: () => Plot | null,
  refreshPlot: () => void,
  prank: (who: 'homer' | 'bart' | 'lisa', point: Dot) => void,
) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)'),
    forced = matchMedia('(forced-colors: active)');
  const zh = document.documentElement.lang.startsWith('zh'),
    timers = new Set<number>();
  const svg = layer.previousElementSibling as SVGSVGElement;
  const removeTranscript = mountTranscript(svg, zh);
  const desk = document.createElement('div'),
    fan = document.createElement('span');
  desk.className = 'sp-broadcast-runway no-export';
  const bumper = document.createElement('div'),
    still = document.createElement('img'),
    listing = document.createElement('span'),
    station = document.createElement('b'),
    hint = document.createElement('small'),
    donuts = document.createElement('span');
  bumper.className = 'sp-runway-bumper';
  still.alt = '';
  donuts.className = 'sp-runway-donuts';
  for (let i = 0; i < 3; i++) {
    const donut = document.createElement('img');
    donut.alt = '';
    donut.src = `${ART}donut.webp`;
    donuts.append(donut);
  }
  listing.append(station, hint);
  bumper.append(still, listing, donuts);
  desk.append(bumper);
  hint.textContent = zh
    ? '点两次样本争旗 · 切换对数轴看尼尔森'
    : 'Pin twice for the flag · Toggle Log Scale for Nelson';
  let lastListing = '';
  const tune = () => {
    const plot = current();
    if (!plot) return;
    const channel = document.documentElement.dataset.simpsonsChannel ?? 'day';
    const count = new Set(plot.points.filter((p) => finite(p.row?.y)).map((p) => p.hw)).size;
    const identity = `${channel}/${count}`;
    if (lastListing === identity) return;
    lastListing = identity;
    still.src = `${ART}${channel === 'tavern' ? 'bar-door' : channel === 'plant' ? 'plant-shift' : 'anchor-desk'}.webp`;
    station.textContent = zh
      ? `第六频道 · ${count} 个可见系列`
      : `CHANNEL 6 · ${count} visible series`;
    bumper.dataset.broadcast = channel;
    if (!document.hidden && !reduced.matches && layer.dataset.inView === 'yes')
      [...donuts.children].forEach((d, i) =>
        d.animate(
          [
            { transform: 'translateY(0) rotate(0deg)' },
            { transform: 'translateY(-5px) rotate(22deg)', offset: 0.5 },
            { transform: 'translateY(0) rotate(0deg)' },
          ],
          { duration: 540, delay: i * 95, iterations: 3 },
        ),
      );
  };
  const retune = new MutationObserver(tune);
  retune.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-simpsons-channel'],
  });
  const frame = svg.parentElement!;
  frame.before(desk);
  const star = document.createElement('div'),
    art = document.createElement('img'),
    caption = document.createElement('span'),
    rake = document.createElement('i');
  const balloon = document.createElement('small');
  const contact = document.createElement('i');
  contact.className = 'sp-guest-contact';
  contact.hidden = true;
  layer.append(contact);
  balloon.className = 'sp-guest-balloon';
  balloon.hidden = true;
  layer.append(balloon);
  star.className = 'sp-data-star no-export';
  star.hidden = true;
  art.alt = '';
  star.append(art, rake);
  layer.append(star);
  caption.className = 'sp-guest-caption no-export';
  for (const line of [caption, fan]) {
    line.setAttribute('role', 'status');
    line.setAttribute('aria-live', 'polite');
    line.setAttribute('aria-atomic', 'true');
    desk.append(line);
  }
  fan.className = 'sp-fan-caption';
  let ownedFan = '';
  let transform = zoomTransform(svg).toString(),
    resetUntil = 0,
    zoomTimer = 0,
    fanTimer = 0;
  let pins = 0,
    criticAt = -Infinity,
    active: Guest | null = null,
    closeTimer = 0,
    commitTimer = 0;
  const wait = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
  };
  const hide = () => {
    contact.hidden = true;
    balloon.hidden = true;
    star.hidden = true;
    caption.textContent = '';
    caption.removeAttribute('title');
    delete caption.dataset.speaker;
    delete star.dataset.guest;
    active = null;
  };
  const stop = () => {
    clearTimeout(closeTimer);
    clearTimeout(commitTimer);
    commitTimer = 0;
    clearTimeout(zoomTimer);
    clearTimeout(fanTimer);
    if (ownedFan && fan.dataset.moment === ownedFan) {
      fan.textContent = '';
      delete fan.dataset.moment;
    }
    ownedFan = '';
    timers.forEach(clearTimeout);
    timers.clear();
    hide();
  };
  const ready = () =>
    !document.hidden && !forced.matches && layer.dataset.inView === 'yes' && current();
  const show = (id: Guest, p: Dot, line: string, walk = false, silent = false, order?: number) => {
    const plot = ready();
    if (!plot) return;
    const was = active;
    active = id;
    const height = innerWidth < 500 ? 63 : 87,
      width = height * 0.7;
    if (star.parentElement !== layer) layer.append(star);
    delete star.dataset.docked;
    caption.dataset.speaker = id;
    desk.dataset.newest = 'guest';
    air(caption, line);
    const spot = onPoint(p, width, height, plot.face);
    const grid = plot.bounds;
    if (id === 'burns' || id === 'bob' || id === 'critic') {
      spot.x = Math.max(grid.x, Math.min(spot.x, grid.x + grid.w - width));
      spot.y = Math.max(
        grid.y,
        Math.min(p.y - height < grid.y ? p.y + 2 : p.y - height, grid.y + grid.h - height),
      );
    } else if (id === 'nelson') {
      // Ralph stands on the inward side of the same minimum. Nelson holds
      // the other side; at an edge he hangs down from the mark instead.
      spot.x = Math.max(
        grid.x,
        Math.min(p.x + (p.x < grid.x + grid.w / 2 ? -width - 4 : 4), grid.x + grid.w - width),
      );
      spot.y = Math.max(grid.y, Math.min(p.y - height, grid.y + grid.h - height));
    }
    const origin = layer.getBoundingClientRect();
    const blocked = [
      ...document.querySelectorAll<HTMLElement>(
        '[data-chart-tooltip],[data-testid="point-details-panel"]',
      ),
    ]
      .filter((el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
      .map((el) => el.getBoundingClientRect());
    // Keep the prop and actor on the visible side of the pin. Leave the contact
    // ring on the datum even when the native sheet covers that side of the grid.
    for (const q of blocked) {
      const x = origin.left + spot.x,
        y = origin.top + spot.y;
      if (
        x < q.right + 10 &&
        x + width > q.left - 10 &&
        y < q.bottom + 10 &&
        y + height > q.top - 10
      ) {
        const options = [
          { x: spot.x, y: q.top - origin.top - height - 12 },
          { x: q.left - origin.left - width - 12, y: spot.y },
          { x: q.right - origin.left + 12, y: spot.y },
          { x: spot.x, y: q.bottom - origin.top + 12 },
        ].filter(
          (s) =>
            s.x >= grid.x &&
            s.y >= grid.y &&
            s.x + width <= grid.x + grid.w &&
            s.y + height <= grid.y + grid.h,
        );
        const nearest = options.sort(
          (a, b) => Math.hypot(a.x - spot.x, a.y - spot.y) - Math.hypot(b.x - spot.x, b.y - spot.y),
        )[0];
        if (nearest) Object.assign(spot, nearest);
      }
    }
    star.hidden = false;
    contact.hidden = false;
    contact.style.transform = `translate(${p.x - 6}px,${p.y - 6}px)`;
    star.dataset.guest = id;
    star.dataset.point = `${p.hw}:${p.row?.x}:${p.row?.y}`;
    art.src = `${ART}${faces[id]}.webp`;
    star.style.width = `${width}px`;
    star.style.height = `${height}px`;
    const pose = `translate(${spot.x}px,${spot.y}px)`;
    star.getAnimations().forEach((a) => a.cancel());
    const walkIn =
      walk && !reduced.matches
        ? star.animate(
            [
              ...(was === 'bob' && star.style.transform
                ? [{ transform: star.style.transform }]
                : []),
              ...(plot.lines.find((l) => l.hardware === p.hw)?.guide ?? [])
                .filter(
                  (q) =>
                    q.x <= p.x &&
                    q.x >= plot.bounds.x &&
                    q.y >= plot.bounds.y &&
                    q.y <= plot.bounds.y + plot.bounds.h,
                )
                .slice(-16)
                .map((q) => {
                  const b = onPoint(q, width, height, plot.face);
                  return { transform: `translate(${b.x}px,${b.y}px)` };
                }),
              { transform: pose },
            ],
            { duration: 490, easing: 'ease-out' },
          )
        : null;
    star.style.transform = pose;
    // Let the guest claim the actual result; put the duplicate balloon on whichever side fits.
    balloon.dataset.guest = id;
    balloon.textContent =
      id === 'burns' && finite(p.row?.y)
        ? `${zh ? '好极了！' : 'Excellent!'} ${formatHoverValue(p.row.y)} ${unitInTitle(svg.querySelector('.y-axis-label')?.textContent ?? '')}`
        : line;
    balloon.hidden = Boolean(walkIn);
    if (!silent || !balloon.dataset.order || was !== id) openCaption(balloon, line, order);
    else note(line);
    balloon.dataset.anchorX = String(p.x);
    balloon.dataset.anchorY = String(p.y);
    placeCaptions(svg);
    if (walkIn)
      walkIn.onfinish = () => {
        if (active !== id || star.hidden || balloon.dataset.retired) return;
        balloon.hidden = false;
        placeCaptions(svg);
      };
    window.dispatchEvent(new Event('sp-guest-placed'));
    if (id === 'bob' && !reduced.matches)
      rake.animate(
        [
          { transform: 'rotate(-79deg)' },
          { transform: 'rotate(8deg)' },
          { transform: 'rotate(-60deg)' },
        ],
        { duration: 650, delay: walk ? 380 : 0 },
      );
    if (!silent) {
      if (id === 'bob' && walk) wait(() => voice(id), 380);
      else voice(id);
    }
    clearTimeout(closeTimer);
    closeTimer = window.setTimeout(hide, 3300);
  };
  const readPeak = (peak: Dot, metric: string, reflow = false, order?: number) => {
    const unit = finite(peak.row?.output_tput_per_gpu)
      ? `${display(peak.row.output_tput_per_gpu, zh)} ${outputUnit}`
      : '';
    const value = display(peak.row!.y!, zh);
    show(
      'burns',
      peak,
      zh
        ? `“好极了。” ${label(peak)} · ${metric} ${value}${unit ? ` · ${unit}` : ''}`
        : `“Excellent.” ${label(peak)} · ${metric}: ${value}${unit ? ` · ${unit}` : ''}`,
      false,
      reflow,
      order,
    );
  };
  const playPending = () => {
    const task = pending,
      plot = ready();
    if (!task || !plot) return;
    const pts = plot.points.filter((p) => finite(p.row?.y));
    if (pts.length === 0) return;
    if (
      task.guest === 'bob' &&
      document.querySelector<HTMLElement>('[data-testid="yaxis-metric-selector"]')?.dataset
        .value === 'y_outputTputPerGpu' &&
      pts.some((p) => p.row?.y !== p.row?.output_tput_per_gpu)
    )
      return;
    if (task.guest === 'burns') {
      const routeModel = new URLSearchParams(location.search).get('g_model');
      if (
        routeModel &&
        pts.some((p) => p.row?.model) &&
        !pts.some((p) => p.row?.model === routeModel)
      )
        return;
    }
    const peak = pts.reduce((a, b) => (a.y <= b.y ? a : b)),
      rows = pts.filter((p) => p.hw === peak.hw).sort((a, b) => a.x - b.x || a.y - b.y);
    pending = null;
    stop();
    if (task.guest === 'burns') {
      readPeak(peak, task.metric, false, task.order);
      return;
    }
    const series = rows.filter((p, i) => !i || Math.abs(p.x - rows[i - 1].x) > 0.2);
    // One-sided minima at the plotted ends count; on a plateau only its first sample gets a rake.
    const troughs = series.filter(
      (p, i, a) =>
        (i === 0 || p.y > a[i - 1].y + 0.01) && (i === a.length - 1 || p.y >= a[i + 1].y - 0.01),
    );
    troughs.forEach((p, i) => {
      const act = () =>
        show(
          'bob',
          p,
          zh
            ? `踩中耙子！${label(p)} · ${task.metric} ${display(p.row!.y!, true)}`
            : `Rake! ${label(p)} · ${task.metric}: ${display(p.row!.y!, false)}`,
          true,
        );
      if (i) wait(act, 1400 * i);
      else act();
    });
  };
  const queue = () => {
    if (!pending || commitTimer) return;
    commitTimer = window.setTimeout(() => {
      commitTimer = 0;
      playPending();
    }, 430);
  };
  const trouble = (pin?: Dot) => {
    const plot = ready();
    if (!plot) return;
    let worst: Dot | undefined,
      gap = 0;
    for (const p of plot.points)
      for (const l of plot.lines)
        if (finite(p.row?.y) && l.hardware === p.hw)
          for (let i = 1; i < l.guide.length; i++) {
            const a = l.guide[i - 1],
              b = l.guide[i];
            if (p.x < Math.min(a.x, b.x) || p.x > Math.max(a.x, b.x) || Math.abs(b.x - a.x) < 0.01)
              continue;
            const separation = p.y - (a.y + ((b.y - a.y) * (p.x - a.x)) / (b.x - a.x));
            if (separation > gap) {
              gap = separation;
              worst = p;
            }
          }
    // A tightly cropped phone view can contain only frontier points. Give the
    // actual lowest visible sample instead of inventing a gap or skipping Ralph.
    const below = worst && gap > 1;
    if (!below)
      worst = plot.points.filter((p) => finite(p.row?.y)).sort((a, b) => a.row!.y! - b.row!.y!)[0];
    if (!worst) {
      // A deep pinch can commit a perfectly valid crop containing axes and
      // parts of lines but no measured markers. Don't point offscreen.
      stop();
      active = 'ralph';
      star.hidden = false;
      star.dataset.guest = 'ralph';
      star.dataset.docked = 'yes';
      delete star.dataset.point;
      art.src = `${ART}ralph.webp`;
      star.style.height = innerWidth < 500 ? '63px' : '87px';
      star.style.width = innerWidth < 500 ? '44.1px' : '60.9px';
      star.style.transform = 'none';
      desk.prepend(star);
      desk.dataset.newest = 'guest';
      caption.dataset.speaker = 'ralph';
      air(
        caption,
        zh
          ? '“我有危险！” 当前缩放范围内没有可见样本。'
          : '“I’m in danger!” No measured points in this zoom window.',
      );
      voice('ralph');
      closeTimer = window.setTimeout(hide, 3300);
      return;
    }
    if (worst)
      show(
        'ralph',
        worst,
        (zh
          ? `“我有危险！” ${label(worst)} · ${below ? '低于本系列 Pareto 前沿最远的样本' : '当前可见最低值'}：${display(worst.row!.y!, true)}`
          : `“I’m in danger!” ${label(worst)} · ${below ? 'furthest below its own frontier' : 'lowest visible value'}: ${display(worst.row!.y!, false)}`) +
          (pin && finite(pin.row?.y)
            ? ` · ${zh ? '固定点：' : 'Pin: '}${label(pin)}, ${display(pin.row.y, zh)}`
            : ''),
      );
  };
  const hover = () => {
    const plot = ready();
    if (!plot || performance.now() - criticAt < 5000 || (active && active !== 'critic')) return;
    const q = plot.points
      .filter((p) => finite(p.row?.median_ttft))
      .reduce<Dot | undefined>(
        (a, b) => (!a || a.row!.median_ttft! < b.row!.median_ttft! ? b : a),
        undefined,
      );
    if (!q) return;
    criticAt = performance.now();
    const reading = ttftReading(q.row!.median_ttft!);
    show(
      'critic',
      q,
      zh
        ? `“史上最差的一集。” 史上。最差。延迟。${label(q)} · 首个 token ${reading}`
        : `“Worst episode ever.” Worst. Latency. Ever. ${label(q)} · TTFT ${reading}`,
    );
  };
  const zoom = () => {
    if (document.hidden || forced.matches) return;
    clearTimeout(zoomTimer);
    zoomTimer = window.setTimeout(
      () => {
        const committed = zoomTransform(svg).toString();
        if (committed === transform) return;
        transform = committed;
        refreshPlot();
        trouble();
      },
      Math.max(180, resetUntil - performance.now()),
    );
  };
  const line = (id: string, text: string) => {
    if (fan.dataset.episodeOwner) {
      note(text);
      return;
    }
    ownedFan = id;
    fan.dataset.moment = id;
    desk.dataset.newest = 'fan';
    air(fan, text);
    clearTimeout(fanTimer);
    fanTimer = window.setTimeout(() => {
      if (fan.dataset.moment !== id) return;
      fan.textContent = '';
      delete fan.dataset.moment;
    }, 3600);
  };
  const winner = (p: Dot) => {
    const plot = ready();
    const peak =
      plot && plot.points.filter((q) => finite(q.row?.y)).sort((a, b) => b.row!.y! - a.row!.y!)[0];
    if (!peak) return;
    const lisa = p.hw === peak.hw,
      score =
        `${label(peak)} · ${display(peak.row!.y!, zh)} ${unitInTitle(svg.querySelector('.y-axis-label')?.textContent ?? '')}`.trim();
    line(
      'leader',
      zh
        ? `${lisa ? '莉萨用萨克斯换走滑板！' : '巴特抢走领先者的旗子！'} 当前领先：${score}`
        : `${lisa ? 'Lisa swaps the leader’s board for her sax!' : 'Bart steals the leader’s flag!'} Visible leader: ${score}`,
    );
    prank(lisa ? 'lisa' : 'bart', peak);
  };
  const knee = () => {
    const plot = ready();
    if (!plot) return;
    // Pick a real interior frontier sample, not an interpolated bend or the
    // closest scatter point from a competing series. Compute in screen space.
    let largest = 0,
      best: Dot | undefined;
    for (const l of plot.lines) {
      const pts = plot.points
        .filter(
          (p) =>
            p.hw === l.hardware &&
            finite(p.row?.y) &&
            l.guide.slice(1).some((b, i) => {
              const a = l.guide[i],
                dx = b.x - a.x,
                dy = b.y - a.y;
              const t = Math.max(
                0,
                Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)),
              );
              return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy) < 4;
            }),
        )
        .sort((a, b) => a.x - b.x);
      if (pts.length < 3) continue;
      const a = pts[0],
        b = pts.at(-1)!,
        dx = b.x - a.x,
        dy = b.y - a.y;
      const bend = (p: Dot) =>
        Math.abs(dx * (a.y - p.y) - (a.x - p.x) * dy) / (Math.hypot(dx, dy) || 1);
      const p = pts.slice(1, -1).sort((left, right) => bend(right) - bend(left))[0];
      if (bend(p) < 2) continue;
      if (bend(p) > largest) {
        largest = bend(p);
        best = p;
      }
    }
    if (best) {
      const p = best;
      layer.dataset.kneeSeries = p.hw;
      layer.dataset.kneeDistance = String(largest);
      line(
        'knee',
        zh
          ? `“嗯……甜甜圈。” 霍默咬了一口 Pareto 前沿拐点：${label(p)} · ${display(p.row!.y!, true)}`
          : `“Mmm… donuts.” Homer takes a bite at the frontier knee: ${label(p)} · ${display(p.row!.y!, false)}`,
      );
      prank('homer', p);
    }
  };
  const readScale = (reflow = false) => {
    const plot = ready();
    const low =
      plot && plot.points.filter((p) => finite(p.row?.y)).sort((a, b) => a.row!.y! - b.row!.y!)[0];
    if (!low || !plot) return false;
    // Both the stock scale and the ink on its canvas must have committed.
    // A React switch render alone can still expose the previous point layer.
    let log = false;
    chartExportSources.get(svg)?.((props, scales) => {
      log = props.yScale?.type === 'log' && 'base' in scales.yScale;
    });
    const axis = svg.querySelector<SVGGElement & { __axis?: (v: number) => number }>('.y-axis'),
      matrix = axis?.getScreenCTM(),
      y = axis?.__axis?.(low.row!.y!);
    if (
      !log ||
      !matrix ||
      y === undefined ||
      !Number.isFinite(y) ||
      Math.abs(new DOMPoint(0, y).matrixTransform(matrix).y - (low.y + plot.origin.top)) > 3
    )
      return false;
    if (
      svg.closest('figure')?.querySelector('#scatter-log-scale')?.getAttribute('aria-checked') !==
      'true'
    )
      return false;
    show(
      'nelson',
      low,
      zh
        ? `“哈！哈！” ${label(low)} · 可见最低值：${display(low.row!.y!, true)}`
        : `“Ha-ha!” ${label(low)} · lowest visible ${selected('yaxis-metric-selector')}: ${display(low.row!.y!, false)}`,
      false,
      reflow,
    );
    return true;
  };
  const visibility = () => {
    if (document.hidden || forced.matches) stop();
    else queue();
  };
  window.addEventListener('sp-data-guest', queue);
  let seatFrame = 0;
  const place = () => {
    seatFrame = 0;
    if (!balloon.hidden && !balloon.dataset.retired) placeCaptions(svg);
  };
  // Tooltip styling and contents can change after the native pointer event,
  // including on a pin. Let the stock panel commit before reading geometry,
  // coalescing the tooltip's mutations into one seat check before paint.
  const tips = new MutationObserver(() => {
    if (!seatFrame && !balloon.hidden && !balloon.dataset.retired)
      seatFrame = requestAnimationFrame(place);
  });
  const watchTips = () => {
    for (const tip of document.querySelectorAll('[data-chart-tooltip]'))
      tips.observe(tip, { attributes: true, childList: true, subtree: true });
  };
  watchTips();
  window.addEventListener('sp-plot-mounted', watchTips);
  document.addEventListener('visibilitychange', visibility);
  forced.addEventListener('change', visibility);
  return {
    hover,
    stop,
    pin: (point?: Dot) => {
      ++pins;
      if (pins % 3 === 0 || pins % 2 === 0 || active !== 'critic') stop();
      if (pins % 3 === 0) trouble(point);
      else if (pins % 2 === 0 && point) winner(point);
      else hover();
      return active === 'critic' ? 1350 : 0;
    },
    zoom,
    resetZoom: () => {
      stop();
      resetUntil = performance.now() + 900;
      zoom();
    },
    knee,
    scale: () => readScale(),
    zoomFrom: (before: string) => {
      transform = before;
      zoom();
    },
    refresh: (changed = false) => {
      if (changed) {
        if (active === 'nelson') {
          if (!readScale(true)) stop();
        } else if (active === 'burns') {
          const points = current()?.points.filter((p) => finite(p.row?.y));
          if (points?.length)
            readPeak(
              points.reduce((best, p) => (p.y < best.y ? p : best)),
              selected('yaxis-metric-selector'),
              true,
            );
          else stop();
        } else stop();
      }
      tune();
      queue();
      if (zoomTransform(svg).toString() !== transform) zoom();
    },
    dispose: () => {
      stop();
      removeTranscript();
      tips.disconnect();
      cancelAnimationFrame(seatFrame);
      window.removeEventListener('sp-plot-mounted', watchTips);
      retune.disconnect();
      star.remove();
      contact.remove();
      balloon.remove();
      caption.remove();
      desk.remove();
      window.removeEventListener('sp-data-guest', queue);
      document.removeEventListener('visibilitychange', visibility);
      forced.removeEventListener('change', visibility);
    },
  };
}
