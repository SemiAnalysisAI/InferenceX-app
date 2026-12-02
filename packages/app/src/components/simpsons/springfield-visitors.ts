import { ART } from './strings';
import { bound, type Dot, type Plot, type XY } from './chart-rail';
import { seatSceneLabel } from './scene-labels';
import { visitorReading, visitKey, type Edition } from './visitor-readings';

type Input = Parameters<typeof visitorReading>[4];
const dateSelector =
  '[data-testid="inference-run-context"] button[id$="-trigger"] span[id$="-value"]';
const stockDate = () => document.querySelector(dateSelector)?.textContent?.trim() || '';
const axes = (svg: SVGSVGElement) =>
  ['x', 'y'].map((k) => svg.querySelector(`.${k}-axis-label`)?.textContent).join('/');
const stamp = (p: Plot, svg: SVGSVGElement) =>
  `${location.search}|${axes(svg)}|${stockDate()}|${p.bounds.w}/${p.bounds.h}|${p.points.map((q) => `${visitKey(q)}/${q.row?.model}/${q.x.toFixed(1)}/${q.y.toFixed(1)}`).join(';')}`;

/** Small self-contained drawings. Stock points own input and focus; neither
 * the printable SVG nor the chart's DOM order acquires a theme node. */
export function mountVisitors(layer: HTMLElement, svg: SVGSVGElement, current: () => Plot | null) {
  const zh = document.documentElement.lang.startsWith('zh');
  const enabled =
    svg.dataset.testid === 'd3-chart-svg' &&
    Boolean(svg.closest('[data-testid="inference-chart-display"]'));
  let strip: HTMLDivElement | undefined,
    timer = 0,
    finish = 0,
    signature = '',
    epoch = 0;
  const restore: (() => void)[] = [];
  let stockInput: AbortController | undefined;
  const dateRoot = enabled ? document.querySelector('[data-testid="inference-run-context"]') : null;
  let lastDate = stockDate(),
    zoomBefore: Dot[] | undefined;
  const clear = () => {
    epoch++;
    stockInput?.abort();
    stockInput = undefined;
    clearTimeout(timer);
    clearTimeout(finish);
    signature = '';
    if (strip) {
      strip.remove();
      strip = undefined;
      window.dispatchEvent(new Event('sp-number-seat'));
    }
    restore.splice(0).forEach((f) => f());
  };
  const paint = (id: Edition, p: Plot, input: Input) => {
    const r = visitorReading(id, p, svg, zh, input);
    if (!r) return false;
    const stage = document.createElement('div');
    strip = stage;
    stage.className = 'sp-visitor-edition no-export';
    stage.inert = true;
    stage.setAttribute('aria-hidden', 'true');
    Object.assign(stage.dataset, {
      edition: id,
      raw: String(r.raw),
      unit: r.units,
      first: visitKey(r.a),
      second: r.b ? visitKey(r.b) : '',
      startedAt: String(performance.now()),
      date: input.date || '',
      title: r.title,
      context: r.detail,
    });
    layer.append(stage);
    const g = p.bounds,
      small = p.face.w < 560;
    const notices = [
      ...svg.querySelectorAll('.known-issue-annotation rect,.known-issue-dismiss'),
    ].map((e) => {
      const b = e.getBoundingClientRect();
      return {
        l: b.left - p.origin.left,
        r: b.right - p.origin.left,
        t: b.top - p.origin.top,
        b: b.bottom - p.origin.top,
      };
    });
    const pose = (q: XY, w: number, h: number, lift = 0) => {
      const x = bound(q.x - w / 2, g.x, g.x + g.w - w);
      let y = bound(q.y - h - lift, g.y, g.y + g.h - h);
      for (const n of notices)
        if (x < n.r && x + w > n.l && y < n.b && y + h > n.t)
          y = bound(n.b + 2, g.y, g.y + g.h - h);
      return `translate(${x.toFixed(2)}px,${y.toFixed(2)}px)`;
    };
    const figure = (art: string, from: XY, to?: XY) => {
      const cel = document.createElement('img');
      cel.alt = '';
      cel.draggable = false;
      cel.src = `${ART}${art}.webp`;
      const ratio: Record<string, number> = {
        'bart-windmill': 106 / 236,
        'lisa-air-kick': 196 / 236,
        'troy-host': 74 / 236,
        'stonecutter-one': 103 / 236,
        'disco-point': 94 / 236,
        'moleman-football': 161 / 231,
        'apu-goodbye': 174 / 236,
        'ned-ski': 167 / 236,
        'kang-podium': 153 / 236,
        'kodos-podium': 121 / 236,
      };
      const aspect = ratio[art] || 1,
        h = Math.max(small ? 52 : 80, Math.ceil(28 / aspect)),
        w = h * aspect;
      const resident =
        id === 'air-kick'
          ? layer.querySelector<HTMLElement>(
              `[data-chart-cast="${art === 'bart-windmill' ? 'bart' : 'lisa'}"]`,
            )
          : null;
      const portrait = resident?.querySelector('img');
      if (resident && portrait) {
        const old = portrait.getAttribute('src')!;
        resident.dataset.readingActor = id;
        resident.dataset.visitorSuit = art;
        resident.style.setProperty('--sp-read-w', `${w}px`);
        resident.style.setProperty('--sp-read-h', `${h}px`);
        portrait.src = cel.src;
        restore.push(() => {
          delete resident.dataset.readingActor;
          delete resident.dataset.visitorSuit;
          portrait.src = old;
        });
      } else {
        cel.style.width = `${w}px`;
        cel.style.height = `${h}px`;
        cel.style.transform = pose(from, w, h);
        stage.append(cel);
      }
      if (to) {
        const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
        const dest = pose(to, w, h);
        let keys: Keyframe[] = [
          { transform: pose(from, w, h), offset: 0 },
          { transform: pose(from, w, h), offset: 0.18 },
          { transform: pose(mid, w, h, id === 'disco' ? 0 : small ? 25 : 44), offset: 0.43 },
          { transform: dest, offset: 0.7 },
          { transform: dest, offset: 1 },
        ];
        if (id === 'disco') {
          const guide = p.lines
            .find((line) => line.hardware === r.a.hw)
            ?.guide.filter((q) => q.x > Math.min(from.x, to.x) && q.x < Math.max(from.x, to.x))
            .sort((a, b) => (a.x - b.x) * Math.sign(to.x - from.x));
          if (guide?.length)
            keys = [
              keys[0],
              keys[1],
              ...guide.map((q, i) => ({
                transform: pose(q, w, h),
                offset: 0.18 + (0.52 * (i + 1)) / (guide.length + 1),
              })),
              keys[3],
              keys[4],
            ];
        }
        const quiet = matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (quiet)
          keys = [
            { ...keys[0], offset: 0 },
            { ...keys[0], offset: 1 },
          ];
        if (resident)
          keys = keys.map(({ transform, ...rest }) => {
            const m = new DOMMatrix(String(transform));
            return { ...rest, translate: `${m.e}px ${m.f}px` };
          });
        const motion = (resident || cel).animate(keys, {
          duration: 2250,
          easing: 'ease-in-out',
          fill: 'both',
        });
        restore.push(() => motion.cancel());
      }
    };
    figure(r.guest, r.a, id === 'air-kick' || id === 'disco' ? r.b : undefined);
    if (r.partner && r.b) figure(r.partner, r.b, id === 'air-kick' ? r.a : undefined);
    for (const q of r.b ? [r.a, r.b] : [r.a]) {
      const ring = document.createElement('i');
      ring.className = 'sp-visitor-mark sp-reading-target';
      ring.style.left = `${q.x - 7}px`;
      ring.style.top = `${q.y - 7}px`;
      stage.append(ring);
    }
    const paper = document.createElement('b'),
      title = document.createElement('span'),
      number = document.createElement('strong'),
      context = document.createElement('small');
    paper.className = 'sp-visitor-paper';
    title.textContent = r.title;
    number.textContent = r.value;
    context.textContent = r.detail;
    paper.append(title, number, context);
    stage.append(paper);
    seatSceneLabel(svg, layer, stage, paper, g, r.b || r.a, p, restore);
    signature = stamp(p, svg);
    finish = window.setTimeout(clear, 5200);
    return true;
  };
  const request = (id: Edition, input: Input = {}, delay = 550) => {
    if (!enabled) return;
    clear();
    stockInput = new AbortController();
    const changed = (e: Event) => {
      const target = e.target instanceof Element ? e.target : null;
      if (id === 'air-kick' && target?.closest('[role="dialog"],[data-slot="dialog-overlay"]'))
        return;
      if (
        target?.closest(
          'input,select,[role="option"],[role="combobox"],button,[data-testid$="-selector"]',
        )
      )
        clear();
    };
    document.addEventListener('pointerdown', changed, {
      capture: true,
      passive: true,
      signal: stockInput.signal,
    });
    window.addEventListener('popstate', clear, { signal: stockInput.signal });
    const serial = epoch,
      until = performance.now() + 15000;
    let previous = '';
    const settle = () => {
      if (
        serial !== epoch ||
        !svg.isConnected ||
        document.hidden ||
        matchMedia('(forced-colors:active)').matches
      )
        return;
      const p = current();
      const taken =
        document.querySelector('[role="dialog"][data-state="open"],dialog[open]') ||
        layer.querySelector(
          '.sp-control-story:not([hidden]),.sp-reading-scene:not([hidden]),.sp-episode-scene:not([hidden])',
        );
      if (!taken && layer.dataset.inView === 'yes' && !layer.hidden && p?.points.length) {
        const next = stamp(p, svg);
        if (next === previous && paint(id, p, input)) return;
        previous = next;
      }
      if (performance.now() < until) timer = window.setTimeout(settle, 180);
    };
    timer = window.setTimeout(settle, delay);
  };
  const dateChange = new MutationObserver(() => {
    const next = stockDate();
    if (!next || next === lastDate) return;
    lastDate = next;
    request('troy', { date: next }, 700);
  });
  if (dateRoot)
    dateChange.observe(dateRoot, { childList: true, subtree: true, characterData: true });
  const duringZoom = (event: WheelEvent | TouchEvent) => {
    if (!enabled) return;
    if (event instanceof WheelEvent && (!event.shiftKey || event.ctrlKey)) return;
    if (event instanceof TouchEvent && event.touches.length < 2) return;
    const p = current();
    if (!p) return;
    zoomBefore ??= [...p.points];
    request('rigel', { before: zoomBefore }, 650);
  };
  return {
    zoomFrom: (points: Dot[]) => {
      zoomBefore = points;
      request('rigel', { before: points }, 650);
    },
    control(control?: string) {
      if (!enabled || !control) return;
      if (control.startsWith('checkbox-')) return;
      zoomBefore = undefined;
      if (control.startsWith('legend-points-')) request('air-kick', { series: control.slice(14) });
      else if (control === 'scatter-concurrency-labels') request('stonecutters', {}, 6750);
      else if (control === 'scatter-point-labels') request('moleman', {}, 7050);
      else if (control === 'scatter-perf-ruler') request('disco', {}, 6350);
      else if (control === 'scatter-parallelism-labels') request('flanders', {}, 6650);
      else if (control !== 'point-details-close') clear();
    },
    zoom: duringZoom,
    autoFit(points = current()?.points) {
      if (!points || !enabled) return;
      zoomBefore = [...points];
      request('rigel', { before: zoomBefore }, 6900);
    },
    close(pin: Dot) {
      request('apu', { pin }, 380);
    },
    pin() {
      if (signature || timer) clear();
    },
    validate(p: Plot) {
      if (signature && stamp(p, svg) !== signature) clear();
    },
    dispose() {
      dateChange.disconnect();
      clear();
    },
  };
}
