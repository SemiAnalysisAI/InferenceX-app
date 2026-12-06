import { ART } from './strings';
import { celClock } from './cel-clock';
import { controlStories } from './control-stories';
import { chartTicket } from './chart-tickets';
import { mountGuests } from './guest-stars';
import { dropDetachedInput, finishInput, inputFor, wasBuffered } from './chart-inputs';
import { compareRelay } from './compare-relay';
import { flightPaper } from './flight-paper';
import { guardCardFlight } from './card-flight';
import { siblingStunts } from './sibling-stunts';
import { mountReadings } from './reading-scenes';
import { mountVisitors } from './springfield-visitors';
import { episodeCues } from './episode-cues';
import { noticePlane } from './notice-plane';
import { fieldShifts, quietPoint } from './field-shifts';
import { clearTranscript, note, placeCaptions } from './caption-seats';
import { getHardwareConfig } from '@/lib/catalog/constants';
import { getDisplayLabel } from '@/lib/shared/utils';
import './chart-cast.css';
import { beats, boardPose, runRide, type RailMark } from './prank-stage';
import { onPoint, planCircuit, tracksFor, type Track } from './series-circuit';
import {
  readPlot,
  sampleRail,
  steepestVisible,
  bound,
  lineAt,
  dist,
  type Box,
  type XY,
  type Plot,
} from './chart-rail';

const chart = 'svg[data-testid="d3-chart-svg"],svg[data-testid="waterfall-chart-svg"]';
const matrix =
  '[data-testid="overview-desktop-matrix"],[data-testid="overview-mobile-model"],[data-testid="overview-empty-state"]';
const syncBroadcastRail = () =>
  document.documentElement.toggleAttribute(
    'data-sp-live-rail',
    Boolean(
      document.querySelector(
        '.sp-family-plot[data-in-view="yes"][data-circuit]:not([data-circuit=""])',
      ),
    ),
  );
const names = ['bart', 'lisa', 'homer', 'marge', 'maggie'] as const;
type Name = (typeof names)[number];
const assets: Record<Name, string> = {
  bart: 'bart-ollie',
  lisa: 'lisa-sax',
  homer: 'homer-doze',
  marge: 'marge-ruler',
  maggie: 'maggie-sit',
};
const translate = (x: number, y: number) => `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0)`;
const send = (type: string, detail: unknown) =>
  window.dispatchEvent(new CustomEvent(type, { detail }));
const boxForBoard = (v: XY, next: XY, w: number, h: number): Box => {
  const side = next.x < v.x ? -1 : 1,
    a = (Math.atan2(next.y - v.y, Math.abs(next.x - v.x) || 0.01) - (22.5 * Math.PI) / 180) * side;
  const corners = [
    [-w * 0.429, -h * 0.872],
    [w * 0.571, -h * 0.872],
    [-w * 0.429, h * 0.128],
    [w * 0.571, h * 0.128],
  ].map(([x, y]) => [
    v.x + Math.cos(a) * x * side - Math.sin(a) * y,
    v.y + Math.sin(a) * x * side + Math.cos(a) * y,
  ]);
  const xs = corners.map((corner) => corner[0]),
    ys = corners.map((corner) => corner[1]);
  return {
    x: Math.min(...xs),
    y: Math.min(...ys),
    w: Math.max(...xs) - Math.min(...xs),
    h: Math.max(...ys) - Math.min(...ys),
  };
};
const makeActor = (name: Name, layer: HTMLElement) => {
  const node = document.createElement('span'),
    image = document.createElement('img');
  node.dataset.chartCast = name;
  node.className = `sp-family-cel sp-family-${name}`;
  image.src = `${ART}${assets[name]}.webp`;
  image.alt = '';
  image.draggable = false;
  node.append(image);
  layer.append(node);
  return {
    node,
    image,
    w: 0,
    h: 0,
    pose: '',
    box: { x: 0, y: 0, w: 0, h: 0 },
    home: { x: 0, y: 0, w: 0, h: 0 },
  };
};

function attach(svg: SVGSVGElement) {
  const parent = svg.parentElement!;
  const card = svg.closest('figure') ?? parent;
  let inputFrame = 0;
  const display = svg.closest<HTMLElement>('[data-testid="inference-chart-display"]');
  if (display) display.dataset.spReceived = 'yes';
  const waterfall = svg.dataset.testid === 'waterfall-chart-svg';
  if (waterfall) parent.classList.add('sp-waterfall-frame');
  const layer = document.createElement('div');
  const compare = compareRelay(svg);
  layer.className = 'sp-family-plot no-export';
  // The SVG owns every hit target. This whole sibling is decoration, even
  // when its moving drawings are physically on top of a native sample.
  layer.inert = true;
  layer.setAttribute('aria-hidden', 'true');
  svg.after(layer);
  const clock = celClock(layer);
  const c = Object.fromEntries(names.map((n) => [n, makeActor(n, layer)])) as Record<
    Name,
    ReturnType<typeof makeActor>
  >;
  const hair = document.createElement('i');
  hair.className = 'sp-hair-extension';
  c.marge.node.prepend(hair);
  const notes = document.createElement('i');
  notes.className = 'sp-sax-notes';
  notes.textContent = '♪ ♫';
  c.lisa.node.append(notes);
  const hedge = document.createElement('span');
  hedge.className = 'sp-family-hedge';
  layer.append(hedge);
  const prop = document.createElement('i');
  prop.className = 'sp-family-prop';
  layer.append(prop);
  const still = matchMedia('(prefers-reduced-motion: reduce)'),
    contrast = matchMedia('(forced-colors: active)');
  let plot: Plot | null = null,
    rail: RailMark[] = [],
    selected = '',
    previous = '',
    round = 0,
    inView = false,
    shown = false,
    first = true;
  const fields = fieldShifts(layer, () => plot);
  const stunts = siblingStunts(layer, () => plot, c);
  const readings = mountReadings(layer, svg, () => plot);
  const visitors = mountVisitors(layer, svg, () => plot);
  const episodes = episodeCues(layer, svg, () => plot);
  let hover: XY | null = null,
    hovered = '',
    anchorX = 0,
    anchorY = 0,
    recentPin = -Infinity,
    pinSequence = 0,
    lastReach = -Infinity,
    started = -Infinity,
    heldUntil = 0,
    retreat = false;
  let knee: { row: Plot['points'][number]; until: number } | null = null;
  let ride: Animation | null = null,
    active = true;
  let tracks: Track[] = [],
    plan: ReturnType<typeof planCircuit> | null = null,
    circuit: Animation[] = [];
  let parked = false;
  const stopCircuit = () => {
    circuit.forEach((a) => a.cancel());
    circuit = [];
    parked = false;
  };
  const parkCircuit = () => {
    if (parked || circuit.length === 0) return;
    parked = true;
    for (const a of circuit) a.pause();
  };
  const resumeCircuit = () => {
    if (!inView || document.hidden || still.matches || contrast.matches || !plan) return;
    if (circuit.length > 0) {
      if (parked) {
        parked = false;
        for (const a of circuit) a.play();
      }
      return;
    }
    circuit = plan.start();
    clock.newRide(circuit);
  };
  const legendEnds = new Map<string, XY>();
  let hiddenSeries = '';
  const planted = () => {
    if (!plot || !hiddenSeries || layer.dataset.waiting === 'axis') return false;
    const toggle = document.querySelector<HTMLInputElement>(
      `#${CSS.escape(`checkbox-${hiddenSeries}`)}`,
    );
    if (!(toggle instanceof HTMLInputElement) || toggle.checked) {
      hiddenSeries = '';
      return false;
    }
    const last = legendEnds.get(hiddenSeries),
      a = c.homer;
    if (!last) return false;
    const b = onPoint(last, a.w, a.h, plot.face);
    move('homer', b);
    src('homer', 'homer');
    a.node.dataset.tucked = 'yes';
    hedge.dataset.on = 'yes';
    hedge.style.width = `${a.w * 0.98}px`;
    hedge.style.height = `${a.h * 0.83}px`;
    hedge.style.transform = translate(b.x + a.w * 0.05, b.y + a.h * 0.22);
    return true;
  };
  const timers = new Map<string, number>(),
    player = new Map<string, Animation>();
  const after = (which: string, ms: number, task: () => void) => {
    clearTimeout(timers.get(which));
    timers.set(
      which,
      window.setTimeout(() => {
        timers.delete(which);
        if (active) task();
      }, ms),
    );
  };
  const cancel = (tag: string) => {
    const a = player.get(tag);
    if (a) {
      a.cancel();
      player.delete(tag);
    }
  };
  const animate = (tag: string, node: HTMLElement, frames: Keyframe[], ms: number) => {
    cancel(tag);
    if (still.matches || document.hidden || contrast.matches) return;
    const a = node.animate(frames, { duration: ms, easing: 'ease-in-out' });
    player.set(tag, a);
    a.onfinish = () => {
      if (player.get(tag) === a) player.delete(tag);
    };
  };
  const move = (name: Name, box: Box, pose = translate(box.x, box.y)) => {
    const a = c[name];
    a.box = box;
    a.pose = pose;
    a.node.style.transform = pose;
  };
  const shape = (n: Name, w: number, h: number) => {
    c[n].w = w;
    c[n].h = h;
    c[n].node.style.width = `${w}px`;
    c[n].node.style.height = `${h}px`;
  };
  const src = (n: Name, id: string) => {
    if (c[n].node.dataset.siblingCel || c[n].node.dataset.readingActor) return;
    const path = `${ART}${id}.webp`;
    if (c[n].image.getAttribute('src') !== path) c[n].image.src = path;
  };
  const stopRide = () => {
    if (ride) {
      ride.cancel();
      ride = null;
    }
    for (const tag of ['prank', 'prop']) cancel(tag);
    clearTimeout(timers.get('beat'));
    clearTimeout(timers.get('land'));
    circuit.forEach((a) => clock.hold(a, false));
    delete prop.dataset.gag;
    if (prop.parentElement !== layer) layer.append(prop);
    delete layer.dataset.act;
  };
  let seatKey = '';
  const restSeats = new Map<Name, XY>();
  const place = () => {
    if (!plot) return;
    const p = plot.bounds,
      small = innerWidth <= 600,
      h = small ? 47 : 70;
    shape('bart', (h * 230) / 264, h);
    shape('lisa', ((h - 4) * 104) / 124, h - 4);
    shape('marge', Math.max(24.5, (h * 62) / 198), Math.max(h, (24.5 * 198) / 62));
    shape('homer', (h - 6) * 0.6, h - 6);
    shape('maggie', (h - 8) * 0.77, h - 8);
    const hold = (name: Name, pt: XY) => {
      const a = c[name],
        b = onPoint(pt, a.w, a.h, plot!.face);
      a.home = b;
      move(name, b);
    };
    const b = c.bart;
    const marks = plot.points.length > 0 ? plot.points : rail;
    // When a zoom contains neither a measured marker nor a usable piece of a
    // rail, don't manufacture five data positions. Wait together on the axis.
    if (marks.length === 0) {
      layer.dataset.waiting = 'axis';
      knee = null;
      clearTimeout(timers.get('track-finger'));
      for (const tag of ['knee', 'crawl']) cancel(tag);
      for (const [i, name] of names.entries()) {
        const a = c[name];
        const seat = {
          x: p.x + ((i + 0.5) * p.w) / names.length - a.w / 2,
          y: p.y + p.h - a.h,
          w: a.w,
          h: a.h,
        };
        a.home = seat;
        move(name, seat);
      }
      delete c.homer.node.dataset.knee;
      return;
    }
    delete layer.dataset.waiting;
    if (rail.length > 1) {
      const at = rail[0],
        to = rail[1];
      b.home = boxForBoard(at, to, b.w, b.h);
      move('bart', b.home, boardPose(at, to, b.w, b.h));
    } else hold('bart', marks[0] ?? p);
    const peak = plot.points.length > 0 ? (plot.peak ?? marks[0]) : marks[0];
    hold('lisa', peak);
    const nextKey = `${plot.signature}:${h}`;
    if (seatKey === nextKey && restSeats.size === 3) {
      for (const [name, at] of restSeats) hold(name, at);
      if (hover) readOff(hover);
      return;
    }
    restSeats.clear();
    seatKey = nextKey;
    const used: XY[] = [peak, ...(rail.length > 0 ? [rail[0]] : [])];
    for (const film of ['pacifier', 'receipt'] as const) {
      const report = quietPoint(film, plot.points);
      if (report) used.push(report);
    }
    // Include measured curve positions so a dense sample cloud doesn't
    // force the sleepers onto the same knot as both moving riders.
    const seats = [
      ...marks,
      ...plot.lines.flatMap((l) =>
        l.guide.filter((v) => v.x >= p.x && v.x <= p.x + p.w && v.y >= p.y && v.y <= p.y + p.h),
      ),
    ];
    plan = tracks.length > 0 ? planCircuit(tracks, c.bart, c.lisa) : null;
    const touring = plan?.swept ?? [],
      face = plot.face,
      clearance = 16;
    for (const [name, x, y] of [
      ['marge', 0.94, 0.85],
      ['homer', 0.22, 0.38],
      ['maggie', 0.55, 0.68],
    ] as const) {
      const goal = { x: p.x + p.w * x, y: p.y + p.h * y };
      const score = (v: XY) => {
        const seat = onPoint(v, c[name].w, c[name].h, face);
        const cx = seat.x + seat.w / 2,
          cy = seat.y + seat.h / 2;
        let nearest = clearance;
        for (const t of touring) {
          const dx = Math.abs(cx - t.x) - t.w - seat.w / 2,
            dy = Math.abs(cy - t.y) - t.h - seat.h / 2;
          nearest = Math.min(nearest, Math.max(dx, dy));
        }
        return (
          dist(v, goal) +
          (p.w > 600 ? Math.max(0, Math.abs(v.x - goal.x) - p.w * 0.2) * 9 : 0) +
          used.reduce((n, t) => n + Math.max(0, h * 1.55 - dist(v, t)) * 30, 0) +
          (clearance - nearest) * 30
        );
      };
      const chosen =
        seats.reduce<{ point: XY; cost: number } | null>((best, point) => {
          const cost = score(point);
          return !best || cost < best.cost ? { point, cost } : best;
        }, null)?.point ?? goal;
      used.push(chosen);
      restSeats.set(name, chosen);
      hold(name, chosen);
    }
    if (hover) readOff(hover);
  };
  const guests = mountGuests(
    layer,
    () => plot,
    () => refresh(),
    (who, point) => {
      if (!plot || layer.dataset.waiting === 'axis') return;
      const a = c[who];
      if (who === 'homer') {
        src('homer', 'homer');
        const spot = onPoint(point, a.w, a.h, plot.face);
        const start = a.pose;
        knee = { row: point, until: performance.now() + 3650 };
        move('homer', spot);
        a.node.dataset.knee = 'bite';
        const digits =
          point.row?.y?.toLocaleString(document.documentElement.lang || 'en', {
            maximumSignificantDigits: 5,
          }) ?? '';
        a.node.style.setProperty('--sp-knee-value', `"${digits}"`);
        a.node.style.setProperty('--sp-knee-pose', translate(spot.x, spot.y));
        animate(
          'knee',
          a.node,
          [{ transform: start }, { transform: translate(spot.x, spot.y) }],
          260,
        );
        after('knee-release', 3650, () => {
          knee = null;
          delete a.node.dataset.knee;
          if (!retreat) src('homer', 'homer-doze');
          refresh();
        });
      } else {
        selected = point.hw;
        perform(true, false, who);
      }
      if (who === 'homer') send('sp-chart-voice', 'donuts');
    },
  );
  const refresh = (changed = false) => {
    if (!active || !svg.isConnected || !inView || document.hidden) return;
    const next = readPlot(svg);
    if (!next) {
      layer.hidden = true;
      return;
    }
    layer.hidden = false;
    const altered = Boolean(previous) && next.signature !== previous;
    plot = next;
    visitors.validate(next);
    episodes.seatBite();
    anchorX = next.origin.left + scrollX;
    anchorY = next.origin.top + scrollY;
    layer.style.width = `${next.face.w}px`;
    layer.style.height = `${next.face.h}px`;
    noticePlane(layer, svg);
    if (previous !== next.signature || !shown || changed) {
      if (!layer.dataset.act?.startsWith('flag-') || altered) stopRide();
      if (previous !== next.signature || !shown) {
        stopCircuit();
        plan = null;
        seatKey = '';
        tracks = tracksFor(next);
        rail = tracks[0]?.marks ?? [];
        layer.dataset.circuit = tracks.map((t) => t.hardware || 'line').join(' ');
        syncBroadcastRail();
      }
      hair.style.transform = 'scaleY(1)';
      hover = null;
      hovered = '';
      retreat = false;
      delete hedge.dataset.on;
      delete c.homer.node.dataset.tucked;
      src('homer', 'homer-doze');
      place();
      planted();
      shown = true;
      layer.dataset.ready = 'yes';
      if (!altered) window.dispatchEvent(new Event('sp-plot-mounted'));
      if (altered && changed && !still.matches) after('drop', 460, () => perform(false));
    } else if (!ride && !hover && performance.now() > heldUntil) {
      place();
      planted();
    }
    if (knee && performance.now() < knee.until) {
      const at = next.points.find(
        (p) =>
          p.hw === knee?.row.hw && p.row?.x === knee.row.row?.x && p.row?.y === knee.row.row?.y,
      );
      if (at) {
        const pose = onPoint(at, c.homer.w, c.homer.h, next.face);
        move('homer', pose);
        c.homer.node.style.setProperty('--sp-knee-pose', translate(pose.x, pose.y));
        src('homer', 'homer');
      }
    }
    previous = next.signature;
    guests.refresh(altered);
    scheduleInput();
    resumeCircuit();
  };
  function readOff(p: XY) {
    if (!plot || layer.dataset.waiting === 'axis') return;
    const a = c.marge,
      scalp = a.home.y + a.h * 0.33;
    const ratio = bound((scalp - p.y) / Math.max(1, a.h * 0.33), 1, 24);
    hair.style.transform = `scaleY(${ratio})`;
    layer.dataset.reading = 'point';
    after('track-finger', 110, () => {
      if (!plot || !hover || document.hidden) return;
      const m = c.maggie;
      const box = onPoint(p, m.w, m.h, plot.face);
      const from = m.pose,
        before = m.box.x;
      if (dist(m.box, box) > 2) {
        move('maggie', box);
        src('maggie', still.matches ? 'maggie-sit' : 'maggie-crawl');
        animate(
          'crawl',
          m.node,
          [
            { transform: from },
            {
              transform: `${translate((before + box.x) / 2, box.y - 3)} rotate(-4deg)`,
              offset: 0.75,
            },
            { transform: m.pose },
          ],
          440,
        );
        after('sit', 450, () => src('maggie', 'maggie-sit'));
      }
    });
  }
  function leave() {
    if (!plot || !shown) return;
    clearTimeout(timers.get('track-finger'));
    hovered = '';
    hover = null;
    delete layer.dataset.reading;
    hair.style.transform = 'scaleY(1)';
    if (performance.now() > heldUntil && !hiddenSeries) {
      src('homer', 'homer-doze');
      cancel('reach');
    }
    cancel('crawl');
    src('maggie', 'maggie-sit');
    move('maggie', c.maggie.home);
  }
  function nearby(e: PointerEvent | MouseEvent) {
    if (!plot || document.hidden || !shown || contrast.matches) return;
    const xy = { x: e.pageX - anchorX, y: e.pageY - anchorY };
    let nearest = null,
      min = 17;
    for (const p of plot.points) {
      const d = dist(p, xy);
      if (d < min) {
        nearest = p;
        min = d;
      }
    }
    if (!nearest) {
      if (hover) leave();
      if (min === 17 && plot.lines.length > 0) {
        const target = (e.target as Element)?.closest?.('[data-hw-key]');
        selected =
          target instanceof SVGElement && target.dataset.hwKey
            ? target.dataset.hwKey
            : lineAt(plot.lines, xy) || selected;
      }
      return;
    }
    const id = `${nearest.hw}/${nearest.x}/${nearest.y}`;
    if (id === hovered) return;
    hovered = id;
    hover = nearest;
    if (nearest.hw) selected = nearest.hw;
    readOff(nearest);
    guests.hover();
    const h = c.homer,
      now = performance.now();
    if (!retreat && !hiddenSeries && now - lastReach > 1700) {
      lastReach = now;
      src('homer', 'homer');
      h.node.dataset.lunch = 'yes';
      const lunch = onPoint(nearest, h.w, h.h, plot.face);
      animate(
        'reach',
        h.node,
        [
          { transform: h.pose },
          {
            transform: `${translate(lunch.x, lunch.y)} rotate(9deg)`,
            offset: 0.38,
          },
          {
            transform: `${translate(lunch.x, lunch.y)} rotate(3deg)`,
            offset: 0.68,
          },
          { transform: h.pose },
        ],
        1060,
      );
      send('sp-chart-voice', 'donuts');
      after('doze', 1500, () => {
        delete h.node.dataset.lunch;
        if (!retreat) src('homer', 'homer-doze');
      });
    }
  }
  let lastReadPin: { point: Plot['points'][number]; axis: string } | undefined;
  const livePanel = () =>
    (svg.closest('figure') ?? parent).querySelector<HTMLElement>(
      '[data-testid="point-details-panel"]',
    );
  let pinEpoch = 0;
  const releasePin = (forget = false) => {
    pinEpoch++;
    const departing = lastReadPin?.point;
    if (forget) lastReadPin = undefined;
    clearTimeout(timers.get('detention-after-phone'));
    clearTimeout(timers.get('moe-phone'));
    if (layer.dataset.pinned) {
      delete layer.dataset.pinned;
      fields.off();
      readings.clear();
      guests.stop();
      send('sp-chalk-read', '');
      window.dispatchEvent(new Event('sp-pin-release'));
      if (!forget && departing) visitors.close(departing);
    }
  };
  const panelWatch = new MutationObserver(() => {
    if (!livePanel()?.checkVisibility()) {
      panelWatch.disconnect();
      releasePin();
    }
  });
  function pin(e: MouseEvent) {
    if (!svg.contains(e.target as Node)) return;
    if (
      !(e.target instanceof Element) ||
      !e.target.closest('.dot-hit-area,.dot-group,.data-point,.unofficial-overlay-pt')
    ) {
      releasePin(true);
      return;
    }
    const samples = plot?.points;
    visitors.pin();
    const xy = { x: e.pageX - anchorX, y: e.pageY - anchorY };
    const shotNumber = ++pinSequence;
    const epoch = pinEpoch;
    // Snapshot the input and the existing samples, not layout. Geometry,
    // captions, audio and cast updates all run after the native panel paint.
    after(`guest-pin-${shotNumber}`, 100, () => {
      if (epoch !== pinEpoch) return;
      const point = samples?.reduce<(typeof samples)[number] | undefined>(
        (a, b) => (!a || dist(b, xy) < dist(a, xy) ? b : a),
        undefined,
      );
      const details = livePanel();
      const current = () =>
        epoch === pinEpoch && shotNumber === pinSequence && Boolean(livePanel()?.checkVisibility());
      if (point && details?.checkVisibility()) {
        layer.dataset.pinned = 'yes';
        for (let el = details.parentElement; el && el !== document.body; el = el.parentElement) {
          panelWatch.observe(el, { childList: true });
          if (el === svg.closest('figure')) break;
        }
        readings.clear();
        window.dispatchEvent(new Event('sp-pin-cut'));
        fields.pin(point);
        stunts.stop();
        const guestBeat = guests.pin(point);
        after('detention-after-phone', 6900, () => {
          if (current()) {
            readings.clear();
            fields.play('detention', point);
          }
        });
        if (point && details?.checkVisibility()) send('sp-dispatch-pin', { ...point, guestBeat });
        if (point && details?.checkVisibility()) {
          const axis = svg.querySelector('.y-axis-label')?.textContent ?? '';
          const before = lastReadPin;
          lastReadPin = { point, axis };
          if (
            before?.axis === axis &&
            (before.point.hw !== point.hw ||
              before.point.row?.x !== point.row?.x ||
              before.point.row?.y !== point.row?.y)
          )
            after('moe-phone', 2550, () => {
              if (current()) readings.play('hamster', point, before.point);
            });
          else
            after('moe-phone', guestBeat + 100, () => {
              if (
                current() &&
                document.querySelector('.sp-dispatch-card[data-shot="moe"]:not([hidden])')
              )
                readings.play('phone', point);
            });
        }
        if (details?.checkVisibility() && Number.isFinite(point?.row?.conc))
          send('sp-bus-ticket', point?.row?.conc);
      } else {
        releasePin();
        return;
      }
      if (!point || performance.now() - recentPin < 550) return;
      recentPin = performance.now();
      send('sp-chart-voice', 'pacifier');
      animate(
        'pacifier',
        c.maggie.image,
        [{ transform: 'scale(1)' }, { transform: 'scale(1.07,.93)' }, { transform: 'scale(1)' }],
        310,
      );
    });
  }
  const relay = (loser: 'bart' | 'lisa', follow: boolean) => {
    if (compare.send(loser, c[loser].node, follow)) return;
    const charts = [...document.querySelectorAll<HTMLElement>('.sp-family-plot,.sp-matrix-cast')];
    const next = charts[(charts.indexOf(layer) + 1) % charts.length];
    if (next !== layer) next?.dispatchEvent(new CustomEvent('sp-cross-card', { detail: loser }));
    if (still.matches || contrast.matches || document.hidden || !next) return;
    const destination =
      next === layer
        ? (chartTicket(svg.closest('figure'))?.querySelector<HTMLElement>('.simpsons-chart-cue') ??
          document.querySelector<HTMLElement>('.simpsons-chart-cue'))
        : next.querySelector<HTMLElement>(`[data-chart-cast="${loser}"]`);
    const a = c[loser].node.getBoundingClientRect();
    const b = destination?.getBoundingClientRect() ?? next.getBoundingClientRect();
    if (!a.width || !b.width) return;
    const guest = document.createElement('img');
    guest.className = 'sp-transfer-guest no-export';
    guest.dataset.traveller = loser;
    guest.alt = '';
    guest.src = c[loser].image.src;
    guest.style.width = `${c[loser].w}px`;
    guest.style.height = `${c[loser].h}px`;
    const clearPaper = flightPaper(guest, true);
    const startX = bound(a.x, 4, innerWidth - c[loser].w - 4),
      startY = bound(a.y, 62, innerHeight - c[loser].h - 4),
      targetX = bound(b.x, 3, innerWidth - c[loser].w - 3),
      targetY = bound(b.y - c[loser].h, 62, innerHeight - c[loser].h - 3);
    const trip = guest.animate(
      [
        { transform: translate(startX, startY), opacity: 0 },
        {
          transform: translate(startX + 5, startY - 5),
          opacity: 1,
          offset: 0.12,
        },
        {
          transform: `${translate((startX + targetX) / 2, Math.max(56, Math.min(startY, targetY) - 55))} rotate(-14deg)`,
          opacity: 1,
          offset: 0.52,
        },
        { transform: translate(targetX, targetY), opacity: 0 },
      ],
      { duration: 1080, easing: 'ease-in-out' },
    );
    const endFlight = guardCardFlight(
      trip,
      { x: startX, y: startY },
      { x: (startX + targetX) / 2, y: Math.max(56, Math.min(startY, targetY) - 55) },
      { x: targetX, y: targetY },
      c[loser].w,
      c[loser].h,
    );
    player.get('transfer')?.cancel();
    player.set('transfer', trip);
    const finish = () => {
      endFlight();
      clearPaper();
      if (player.get('transfer') === trip) player.delete('transfer');
    };
    trip.addEventListener('finish', finish, { once: true });
    trip.addEventListener('cancel', finish, { once: true });
  };
  function perform(manual: boolean, withKnee = true, flagWinner?: 'bart' | 'lisa') {
    if (
      !plot ||
      layer.dataset.sibling ||
      layer.dataset.waiting === 'axis' ||
      !shown ||
      !inView ||
      document.hidden ||
      contrast.matches ||
      document.querySelector('[role="dialog"][data-state="open"]')
    )
      return;
    if (
      !manual &&
      (still.matches ||
        performance.now() - started < 3500 ||
        performance.now() < Math.max(heldUntil, manualUntil))
    )
      return;
    if (
      !manual &&
      ![...document.querySelectorAll<HTMLElement>('.sp-family-plot[data-in-view="yes"]')].every(
        (el) => el === layer || !el.dataset.act,
      )
    )
      return;
    stopRide();
    const steep = manual && withKnee ? steepestVisible(plot) : undefined;
    let detentionRail: RailMark[] | undefined;
    if (steep) {
      selected = steep.line.hardware;
      layer.dataset.detentionSeries = selected;
      layer.dataset.detentionPath = steep.line.d;
      layer.dataset.detentionSlope = String(steep.slope);
      const hardware = getDisplayLabel(
        getHardwareConfig(selected, plot.points.find((p) => p.hw === selected)?.row?.model),
      );
      const precision = steep.line.path.dataset.precision?.toUpperCase();
      const artist = precision ? `${hardware} · ${precision}` : hardware;
      const zh = document.documentElement.lang.startsWith('zh');
      const report = zh
        ? `巴特留堂：最陡可见下坡是 ${artist}，每横移 1 像素下降 ${steep.slope.toFixed(2)} 像素。`
        : `Bart’s detention rail: ${artist} has the steepest visible descent, ${steep.slope.toFixed(2)} px down per horizontal pixel.`;
      note(report);
      send('sp-chalk-read', report);
      stopCircuit();
      const exact = sampleRail({ ...plot, lines: [steep.line] }, '');
      const winning = exact.length >= 3 ? exact : steep.clipped;
      detentionRail = winning;
      tracks = [
        { hardware: selected, marks: winning },
        ...tracks.filter(
          (t) =>
            t.hardware !== selected ||
            dist(t.marks[0], winning[0]) > 0.5 ||
            dist(t.marks.at(-1)!, winning.at(-1)!) > 0.5,
        ),
      ];
      rail = detentionRail;
    }
    const current =
      detentionRail ??
      (manual || selected ? sampleRail(plot, selected, manual && !selected) : rail);
    const path = current.length > 0 ? current : rail;
    if (manual && withKnee) guests.knee();
    if (path.length < 3) return;
    started = performance.now();
    const act = flagWinner ? Number(flagWinner === 'lisa') : round++ % beats.length;
    const lisaWins = beats[act].winner === 1;
    layer.dataset.act = ['slingshot', 'sax-switch', 'return', 'quiz', 'units', 'icing', 'nelson'][
      act
    ];
    if (flagWinner) layer.dataset.act = `flag-${flagWinner}`;
    circuit.forEach((a) => clock.hold(a, true));
    const bartStart = getComputedStyle(c.bart.node).transform;
    if (!still.matches) ride = runRide(c.bart.node, path, c.bart.w, c.bart.h, bartStart);
    const l = c.lisa,
      lisaStart = getComputedStyle(l.node).transform,
      origin = layer.getBoundingClientRect(),
      rect = l.node.getBoundingClientRect(),
      from = { x: rect.x - origin.x, y: rect.y - origin.y },
      at = path[Math.floor(path.length * 0.59)];
    const goal = onPoint(at, l.w, l.h, plot.face);
    animate(
      'prank',
      l.node,
      [
        { transform: lisaStart, offset: 0 },
        { transform: lisaStart, offset: 0.24 },
        {
          transform: `${translate(
            (from.x + goal.x) / 2,
            Math.min(from.y, goal.y) - l.h * 0.66,
          )} rotate(-14deg)`,
          offset: 0.39,
        },
        { transform: translate(goal.x, goal.y), offset: 0.52 },
        {
          transform: `${translate(
            goal.x + (lisaWins ? 0 : l.w * 0.33),
            goal.y - (lisaWins ? 0 : l.h * 0.28),
          )} rotate(${lisaWins ? 0 : 17}deg)`,
          offset: 0.65,
        },
        {
          transform: translate((from.x + goal.x) / 2, Math.min(from.y, goal.y) - l.h * 0.5),
          offset: 0.85,
        },
        { transform: lisaStart, offset: 1 },
      ],
      4300,
    );
    prop.dataset.gag = ['balloon', 'donut', 'donut', 'quiz', 'units', 'donut', 'nelson'][act];
    prop.textContent = act === 3 ? 'F' : act === 4 ? 'ms ≠ s' : '';
    if (flagWinner) {
      prop.dataset.gag = 'flag';
      prop.textContent = '1';
      c.bart.node.append(prop);
    }
    const target = { x: goal.x + l.w / 2, y: goal.y + l.h * 0.48 };
    const dotIndex = path.findIndex((pt, i) => pt.marker && i > path.length * 0.25);
    const launch = lisaWins && dotIndex !== -1 ? dotIndex : Math.floor(path.length * 0.22);
    const start = path[launch];
    const propX = prop.offsetWidth / 2,
      propY = prop.offsetHeight / 2;
    const roll = Array.from({ length: 10 }, (_, i) => {
      const t = i / 9,
        rollPoint = path[Math.min(path.length - 1, launch + Math.round(t * path.length * 0.25))];
      return {
        offset: 0.14 + t * 0.39,
        opacity: 1,
        transform: translate(rollPoint.x - propX, rollPoint.y - propY - Math.sin(t * Math.PI) * 6),
      };
    });
    if (!flagWinner)
      animate(
        'prop',
        prop,
        [
          { transform: translate(start.x, start.y), opacity: 0, offset: 0 },
          {
            transform: translate(start.x, start.y - 12),
            opacity: 0,
            offset: 0.13,
          },
          ...roll,
          {
            transform: translate((target.x + start.x) / 2, Math.min(target.y, start.y) - 34),
            opacity: 1,
            offset: 0.57,
          },
          { transform: translate(target.x, target.y), opacity: 1, offset: 0.78 },
          {
            transform: `${translate(target.x + 8, target.y + 4)} scale(1.4,.35)`,
            opacity: 0,
            offset: 0.86,
          },
          { opacity: 0, offset: 1 },
        ],
        4300,
      );
    // On a narrow chart the speaking card occupies half of the plot. Hold
    // the opening travel at readable speed before carrying the flag down the
    // rest of the same sampled stroke. No resized cel, relocated dot or redraw.
    const readBeat = Boolean(flagWinner && innerWidth <= 600 && !still.matches);
    const extraTravel = readBeat ? 2184 : 0;
    if (readBeat) {
      const actors = [ride, player.get('prank')];
      for (const animation of actors) animation?.updatePlaybackRate(0.16);
      after('flag-read', 2600, () => {
        for (const animation of actors)
          if (animation?.playState === 'running') animation.updatePlaybackRate(1);
      });
    }
    if (flagWinner) {
      const until = performance.now() + 4400 + extraTravel;
      const clear = () => {
        if (
          !active ||
          !svg.isConnected ||
          !layer.dataset.act?.startsWith('flag-') ||
          performance.now() > until
        )
          return;
        const transform = getComputedStyle(c.bart.node).transform;
        const facing = new DOMMatrixReadOnly(transform === 'none' ? undefined : transform);
        prop.style.setProperty(
          '--sp-pennant-facing',
          facing.a * facing.d - facing.b * facing.c < 0 ? '-1' : '1',
        );
        placeCaptions(svg);
        after('flag-seat', 55, clear);
      };
      clear();
    }
    after('beat', still.matches ? 30 : 2750, () => {
      if (document.hidden || !inView) return;
      send('sp-chart-beat', {
        winner: lisaWins ? 1 : 0,
        clip: beats[act].clip,
        manual,
      });
      relay(lisaWins ? 'bart' : 'lisa', manual && !flagWinner);
    });
    after('land', still.matches ? 550 : 4520 + extraTravel, () => {
      stopRide();
      resumeCircuit();
    });
  }
  let waiting: Name | null = null;
  const receive = (e: Event) => {
    const n = (e as CustomEvent<Name>).detail,
      a = c[n];
    if (!a || still.matches) return;
    if (!plot || ride || !inView) {
      waiting = n;
      return;
    }
    waiting = null;
    round = n === 'bart' ? 0 : 1;
    layer.dataset.arrival = n;
    after('arrived', 650, () => delete layer.dataset.arrival);
    animate(
      'arrival',
      a.node,
      [
        {
          transform: translate(plot.bounds.x + plot.bounds.w - a.w, a.box.y - a.h * 0.25),
          opacity: 0,
        },
        {
          transform: translate((plot.bounds.x + plot.bounds.w + a.box.x) / 2, a.box.y - a.h * 0.4),
          opacity: 1,
        },
        { transform: a.pose, opacity: 1 },
      ],
      520,
    );
  };
  let lastToggle = '',
    lastToggleAt = 0;
  let manualUntil = 0;
  const idleAvailable = () => performance.now() >= manualUntil;
  const remainingBeat = () => {
    const films = [...layer.querySelectorAll<HTMLElement>('[data-started-at]:not([hidden])')];
    return Math.max(
      0,
      ...films.map((el) => Number(el.dataset.startedAt) + 1030 - performance.now()),
    );
  };
  const clearScene = () => {
    episodes.stop();
    readings.clear();
    fields.off();
    stunts.stop();
  };
  // Timers belong to the stock action that scheduled them. Replacing that
  // action also retires its delayed caption, not just the currently visible tag.
  const takeScene = (ms: number) => {
    manualUntil = performance.now() + ms;
    for (const key of [
      'episode',
      'gorge-reading',
      'swap-reading',
      'feature-reading',
      'frontier-song',
      'reading',
      'detention-after-phone',
      'moe-phone',
      'flag-read',
      'log-scale',
      'desk-replay',
      'finish-beat',
    ]) {
      clearTimeout(timers.get(key));
      timers.delete(key);
    }
    const remainder = remainingBeat();
    if (remainder > 0) after('finish-beat', remainder, clearScene);
    else clearScene();
    stopRide();
    guests.stop();
  };
  const reactLegend = (input: HTMLInputElement) => {
    if (!plot) return;
    const hw = input.id.replace(/^checkbox-/, ''),
      signature = `${hw}/${input.checked}`;
    if (signature === lastToggle && performance.now() - lastToggleAt < 550) return;
    lastToggle = signature;
    lastToggleAt = performance.now();
    takeScene(9000);
    const line = plot.lines.find(
      (v) => v.hardware === hw || (hw.endsWith(v.hardware) && v.hardware),
    );
    const end =
      line?.b ??
      legendEnds.get(hw) ??
      plot.points.filter((q) => q.hw === hw).sort((a, b) => b.x - a.x)[0] ??
      c.homer.home;
    const h = c.homer,
      anchor = onPoint(end, h.w, h.h, plot.face);
    const out = input.checked;
    after('gorge-reading', 2650, () => {
      refresh(true);
      readings.play(out ? 'board-swap' : 'gorge');
    });
    if (!out) legendEnds.set(hw, end);
    hiddenSeries = out ? '' : hw;
    delete c.homer.node.dataset.tucked;
    stopRide();
    heldUntil = performance.now() + 2500;
    retreat = true;
    leave();
    src('homer', 'homer');
    move('homer', anchor);
    layer.dataset.legend = out ? 'return' : 'retreat';
    hedge.style.width = `${h.w * 0.96}px`;
    hedge.style.height = `${h.h * 0.84}px`;
    hedge.style.transform = translate(anchor.x + h.w * 0.48, anchor.y + h.h * 0.2);
    hedge.dataset.on = 'yes';
    animate(
      'foliage',
      hedge,
      [
        { transform: `${hedge.style.transform} scaleY(${out ? 1 : 0.1})` },
        { transform: `${hedge.style.transform} scaleY(${out ? 0.1 : 1})` },
      ],
      out ? 2050 : 780,
    );
    const tucked = translate(anchor.x + h.w * 0.62, anchor.y + 3),
      bare = h.pose;
    animate(
      'hedge',
      h.node,
      out
        ? [
            { transform: tucked, opacity: 0.13 },
            { transform: bare, opacity: 1 },
            { transform: h.pose },
          ]
        : [
            { transform: bare, opacity: 1 },
            { transform: bare, opacity: 1, offset: 0.25 },
            { transform: tucked, opacity: 0.14, offset: 0.77 },
            { transform: tucked, opacity: 0.14 },
          ],
      2150,
    );
    after('hedge-end', 2200, () => {
      retreat = false;
      delete layer.dataset.legend;
      delete hedge.dataset.on;
      src('homer', 'homer-doze');
      refresh(true);
      if (!out) planted();
    });
  };
  const watch = new MutationObserver((rs) => {
    if (!inView || document.hidden) return;
    if (
      rs.some((r) => {
        const e = r.target as Element;
        return r.type === 'attributes'
          ? e.matches(
              'path.roofline-path,path.line-path,.zoom-group,.chart-root,clipPath rect,svg[data-testid="d3-chart-svg"]',
            ) && r.oldValue !== e.getAttribute(r.attributeName!)
          : [...r.addedNodes, ...r.removedNodes].some(
              (n) =>
                n instanceof Element &&
                (n.matches(
                  '.chart-root,.zoom-group,.canvas-point-layer,.bar,path.roofline-path,path.line-path,.ll-bg',
                ) ||
                  n.querySelector('.chart-root,.canvas-point-layer,.ll-bg')),
            );
      })
    )
      after('layout', 12, () => {
        if (!retreat) refresh(true);
      });
  });
  watch.observe(svg, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeOldValue: true,
    attributeFilter: ['d', 'transform', 'width', 'height', 'viewBox'],
  });
  const resize = new ResizeObserver(() => after('resize', 55, () => refresh()));
  resize.observe(svg);
  const visible = new IntersectionObserver((entries) => {
    inView = entries.some((v) => v.isIntersecting);
    clock.active(inView && !document.hidden && !still.matches && !contrast.matches);
    layer.dataset.inView = inView ? 'yes' : 'no';
    syncBroadcastRail();
    if (inView) {
      refresh();
      if (waiting) receive(new CustomEvent('sp-cross-card', { detail: waiting }));
      after('fitted', 650, () => refresh());
      after('settle', 1450, () => refresh());
      if (first) {
        first = false;
        after('first-ride', 4600, () => perform(false));
        after('first-pacifier', 9900, () => {
          if (idleAvailable()) fields.quiet('pacifier');
        });
        after('first-receipt', 22800, () => {
          if (idleAvailable()) fields.quiet('receipt');
        });
        for (const [i, id] of (['chalk-toll', 'sax-snatch', 'donut-delay'] as const).entries())
          after(id, 35600 + i * 14900, () => {
            if (
              idleAvailable() &&
              !layer.dataset.pinned &&
              !layer.querySelector('.sp-field-shift:not([hidden])')
            )
              stunts.play(id, false);
          });
      }
    } else {
      stunts.stop();
      stopRide();
      parkCircuit();
      leave();
    }
  });
  visible.observe(svg);
  let cycle = document.hidden ? 0 : window.setInterval(() => perform(false), 17200);
  const vis = () => {
    if (document.hidden && inView && !still.matches && !contrast.matches) clock.suspend();
    else clock.active(inView && !document.hidden && !still.matches && !contrast.matches);
    clearInterval(cycle);
    if (still.matches || contrast.matches) stopCircuit();
    if (!document.hidden) cycle = window.setInterval(() => perform(false), 17200);
    if (document.hidden || contrast.matches) {
      stopRide();
      leave();
      player.forEach((a) => a.cancel());
      player.clear();
    } else {
      // A tab coming forward needs no synchronous new curve survey if its
      // stock axes did not change. Resume the known route, then re-read the
      // live geometry after the foreground frame (and any opening tap).
      resumeCircuit();
      after('foreground-layout', 120, () => refresh());
    }
  };
  const cue = () => {
    if (!inView) {
      inView = true;
      layer.dataset.inView = 'yes';
      refresh();
    }
    refresh();
    perform(true);
  };
  const scroll = () => {
    if (inView && !document.hidden)
      after('origin', 70, () => {
        const r = svg.getBoundingClientRect();
        anchorX = r.x + scrollX;
        anchorY = r.y + scrollY;
      });
  };
  // A hover on a real sample may immediately become a pin. Let the stock
  // input/render task finish before starting a cast reaction to that hover.
  const hoverInput = (e: PointerEvent) => after('hover-input', 55, () => nearby(e));
  const exit = () => {
    clearTimeout(timers.get('hover-input'));
    leave();
  };
  const playFrontierSong = () => {
    refresh();
    fields.play('arpeggio');
  };
  const settleTarget = (target: Element, priorCount?: number) => {
    const trigger = target.closest('button[id],button[data-testid],label[for],input[id]');
    const nativeControl =
      trigger?.getAttribute('for') ||
      trigger?.id ||
      (trigger instanceof HTMLElement ? trigger.dataset.testid : undefined);
    const control = nativeControl?.endsWith('-pareto-frontier')
      ? 'scatter-pareto-frontier'
      : nativeControl;
    visitors.control(control);
    const episodeButtons = [
      'scatter-framework-label',
      'scatter-offloading-label',
      'scatter-gradient-labels',
      'scatter-pareto-frontier',
      'scatter-concurrency-labels',
      'scatter-hide-non-optimal',
      'scatter-reset-filter',
    ];
    if (control && episodeButtons.includes(control)) {
      const resetAction = control === 'scatter-reset-filter';
      const beforeCount = resetAction ? (priorCount ?? readPlot(svg)?.points.length) : undefined;
      const boarding =
        control === 'scatter-hide-non-optimal' &&
        card.querySelector('#scatter-hide-non-optimal')?.getAttribute('aria-checked') === 'true';
      const delay = resetAction ? 160 : boarding ? 1450 : 650;
      const earliestCut = performance.now() + remainingBeat() + 20;
      const songDeadline = earliestCut + 4800;
      takeScene(control === 'scatter-hide-non-optimal' ? 17000 : delay + 5700);
      const label =
        card.querySelector(`label[for="${nativeControl}"]`)?.textContent?.trim() ||
        trigger?.textContent?.trim() ||
        '';
      if (control === 'scatter-reset-filter') episodes.resetBite();
      let lastCount = -1,
        stableSince = 0;
      const showEpisode = () => {
        // Reset can remount the canvas point layer after the switch state has
        // committed. Read that live canvas, not the previous in-view cache.
        const measured = readPlot(svg);
        if (measured) plot = measured;
        if (control === 'scatter-reset-filter') {
          const count = measured?.points.length ?? 0;
          if (count !== lastCount) {
            lastCount = count;
            stableSince = performance.now();
          }
          const reset = card.querySelector<HTMLButtonElement>(
            '[data-testid="scatter-reset-filter"]',
          );
          if (!reset?.disabled) lastCount = -1;
          if (
            !reset?.disabled ||
            count === 0 ||
            performance.now() - stableSince <
              (beforeCount !== undefined && count !== beforeCount ? 70 : 325) ||
            performance.now() < earliestCut
          ) {
            after('episode', 75, showEpisode);
            return;
          }
        }
        const name =
          control === 'scatter-hide-non-optimal'
            ? 'monorail'
            : control === 'scatter-concurrency-labels'
              ? 'donut'
              : control === 'scatter-pareto-frontier'
                ? 'chase'
                : control === 'scatter-reset-filter'
                  ? 'nick'
                  : control === 'scatter-framework-label'
                    ? 'balloon'
                    : control === 'scatter-offloading-label'
                      ? 'hat'
                      : card
                            .querySelector('#scatter-gradient-labels')
                            ?.getAttribute('aria-checked') === 'true'
                        ? 'cloud'
                        : 'worst';
        if (
          name === 'monorail' &&
          card.querySelector(`#${control}`)?.getAttribute('aria-checked') !== 'true'
        )
          return;
        if (name === 'monorail' && performance.now() < songDeadline) {
          const rest = fields.songRemaining();
          if (rest === null || rest > 0) {
            if (rest === null && performance.now() >= earliestCut) playFrontierSong();
            after('episode', rest === null ? 100 : Math.max(50, rest), showEpisode);
            return;
          }
        }
        const zh = document.documentElement.lang.startsWith('zh');
        const state =
          name === 'cloud' || name === 'monorail'
            ? zh
              ? '（开）'
              : ' (on)'
            : name === 'worst'
              ? zh
                ? '（关）'
                : ' (off)'
              : '';
        clearScene();
        episodes.play(name, label + state);
      };
      // Sample the settled reset while the preceding visual beat finishes;
      // the reveal still honours that beat rather than cutting a scene short.
      after(
        'episode',
        control === 'scatter-reset-filter' ? delay : Math.max(delay, remainingBeat() + 20),
        showEpisode,
      );
    }
    if (control === 'scatter-parallelism-labels')
      after('swap-reading', 700, () => {
        refresh(true);
        readings.play('board-swap');
      });
    if (control === 'scatter-high-contrast') {
      const expires = performance.now() + 5200;
      const tryCrossing = () => {
        if (!svg.isConnected) return;
        // The switch commits before the redraw. A phone may still be down
        // at the controls or the outgoing rails may not intersect. Keep this
        // one intent until a real crossing exists, never invent a value.
        if (inView) {
          refresh();
          if (readings.play('crossing')) return;
        }
        if (performance.now() < expires) after('feature-reading', 180, tryCrossing);
      };
      after('feature-reading', 650, tryCrossing);
    } else if (control === 'scatter-hide-non-optimal')
      after('feature-reading', 7350, () => {
        refresh(true);
        readings.play('excellent');
      });
    if (
      control === 'scatter-point-labels' ||
      control === 'scatter-line-labels' ||
      control === 'scatter-log-scale'
    )
      // On phones the scale switch is below the plotting area. Allow the
      // viewport to reach Nelson's sentence before Ralph takes the ticker.
      after('reading', control === 'scatter-log-scale' ? 3100 : 1150, () => {
        if (
          control === 'scatter-log-scale' &&
          card.querySelector('#scatter-log-scale')?.getAttribute('aria-checked') !== 'true'
        )
          return;
        refresh();
        readings.play(
          control === 'scatter-point-labels'
            ? 'sling'
            : control === 'scatter-log-scale'
              ? 'learnding'
              : 'hams',
        );
      });
    if (target.closest('#scatter-hide-non-optimal,label[for="scatter-hide-non-optimal"]'))
      after('frontier-song', Math.max(150, remainingBeat() + 60), () => {
        if (
          card.querySelector('#scatter-hide-non-optimal')?.getAttribute('aria-checked') === 'true'
        ) {
          // Start the first actual note on its frontier point as the train
          // boards. Give it a complete readable beat before the conductor
          // speaks, then reprise the whole score after Burns's reading.
          send('sp-chart-voice', 'sax');
          playFrontierSong();
          after('frontier-song', 13100, playFrontierSong);
        } else playFrontierSong();
      });
    if (target.closest('[data-testid$="reset-filter"],[data-testid="zoom-reset-button"]')) {
      releasePin(true);
      guests.resetZoom();
      after('control', 0, () => refresh(true));
      after('control-settled', 260, () => refresh());
    }
  };
  const settleControl = (event: Event) => {
    if (
      event.target instanceof Element &&
      !(wasBuffered(event) && inputFor(card)?.kind === 'reset')
    )
      settleTarget(event.target);
  };
  function scheduleInput() {
    if (!inputFrame && inputFor(card) && inView && !document.hidden && !contrast.matches)
      inputFrame = requestAnimationFrame(() => {
        inputFrame = 0;
        const intent = inputFor(card);
        if (!intent || !active || !plot || !inView || layer.dataset.ready !== 'yes') return;
        if (intent.kind === 'scale') {
          if (!guests.scale()) return; // the next native layout/visibility commit tries again
        } else if (intent.kind === 'legend') {
          const item = card.querySelector<HTMLInputElement>(`#${CSS.escape(intent.id)}`);
          if (!item || item.checked === intent.before) return;
          if (intent.points) visitors.autoFit(intent.points);
          reactLegend(item);
        } else if (intent.kind === 'reset') {
          settleTarget(intent.target, intent.count);
        } else {
          if (String(Reflect.get(svg, '__zoom')) === intent.transform) return;
          guests.zoomFrom(intent.transform);
          visitors.zoomFrom(intent.points);
        }
        finishInput(card, intent);
      });
  }
  card.addEventListener('sp-stock-input', scheduleInput);
  svg.addEventListener('pointermove', hoverInput, { passive: true });
  svg.addEventListener('pointerdown', clock.input, { capture: true, passive: true });
  svg.addEventListener('pointerleave', exit);
  parent.addEventListener('click', pin, true);
  svg.addEventListener('wheel', guests.zoom, { passive: true, capture: true });
  svg.addEventListener('wheel', visitors.zoom, { passive: true, capture: true });
  svg.addEventListener('touchmove', visitors.zoom, { passive: true, capture: true });
  const pinch = (e: TouchEvent) => {
    if (e.touches.length > 1) guests.zoom();
  };
  svg.addEventListener('touchend', guests.zoom, {
    passive: true,
    capture: true,
  });
  svg.addEventListener('pointerup', guests.zoom, {
    passive: true,
    capture: true,
  });
  svg.addEventListener('touchmove', pinch, { passive: true, capture: true });
  svg.addEventListener('sp-family-cue', cue);
  layer.addEventListener('sp-cross-card', receive);
  const dispatchFlight = (e: Event) => {
    if (!plot || !inView || still.matches || contrast.matches) return;
    const { lead, row } = (
      e as CustomEvent<{
        lead: 'bart' | 'lisa';
        row: { x: number; y: number; hwKey?: string; hw?: string };
      }>
    ).detail;
    // Both siblings are already on the leader’s measured rail, with the
    // flag attached to Bart's hand. Do not override that ride with a second
    // independent flight to a different series.
    if (lead === 'lisa' && layer.dataset.act?.startsWith('flag-')) return;
    const target = plot.points.find(
      (p) => p.hw === (row.hwKey ?? row.hw) && p.row?.x === row.x && p.row?.y === row.y,
    );
    if (!target) return;
    const rival = plot.points
      .filter((p) => p.hw !== target.hw)
      .sort((a, b) => dist(b, target) - dist(a, target))[0];
    for (const [who, point] of [
      [lead, target],
      [lead === 'bart' ? 'lisa' : 'bart', rival],
    ] as const) {
      if (!point) continue;
      const actor = c[who],
        pose = getComputedStyle(actor.node).transform,
        start = new DOMMatrixReadOnly(pose === 'none' ? undefined : pose);
      const dest = onPoint(point, actor.w, actor.h, plot.face);
      animate(
        `dispatch-${who}`,
        actor.node,
        [
          { transform: pose === 'none' ? actor.pose : pose },
          {
            transform: `${translate((start.e + dest.x) / 2, Math.max(0, Math.min(start.f, dest.y) - actor.h * 0.72))} rotate(${who === 'bart' ? -20 : 15}deg)`,
            offset: 0.34,
          },
          { transform: translate(dest.x, dest.y), offset: 0.58 },
          { transform: translate(dest.x, dest.y), offset: 0.86 },
          { transform: pose === 'none' ? actor.pose : pose },
        ],
        1800,
      );
    }
  };
  window.addEventListener('sp-dispatch-flight', dispatchFlight);
  const unpin = (e: Event) => {
    if (e instanceof KeyboardEvent && e.key === 'Escape') releasePin();
  };
  document.addEventListener('keydown', unpin);
  document.addEventListener('pointerdown', unpin, true);
  card.addEventListener('click', settleControl);
  // One owner for the handoff: independent window listeners can clear a
  // replay in the same dispatch that starts it. Let the previous action
  // finish its first readable beat, then run the selected field or stunt.
  const deskOwnsStation = (event: Event) => {
    const wait = remainingBeat();
    for (const id of ['chalk-toll', 'sax-snatch', 'donut-delay']) {
      clearTimeout(timers.get(id));
      timers.delete(id);
    }
    takeScene(9000);
    after('desk-replay', wait + 25, () => {
      const rect = svg.getBoundingClientRect();
      if (document.hidden || rect.bottom <= 0 || rect.top >= innerHeight) return;
      inView = true;
      layer.dataset.inView = 'yes';
      refresh(true);
      fields.call(event);
      stunts.call(event);
    });
  };
  window.addEventListener('sp-field-call', deskOwnsStation);
  const legend = (e: Event) => {
    const input = e.target;
    if (input instanceof HTMLInputElement && input.closest('[data-testid="chart-legend"]'))
      reactLegend(input);
  };
  const labelClick = (e: Event) => {
    const label = e.target instanceof Element ? e.target.closest('label') : null;
    if (!label?.closest('[data-testid="chart-legend"]')) return;
    const input = label.control;
    if (!(input instanceof HTMLInputElement) || input.getAttribute('aria-disabled') === 'true')
      return;
    const id = input.id,
      before = input.checked;
    visitors.autoFit();
    after('legend-switch', 80, () => {
      const now = document.querySelector(`#${CSS.escape(id)}`);
      if (now instanceof HTMLInputElement && now.checked !== before) reactLegend(now);
    });
  };
  card.addEventListener('click', labelClick, true);
  card.addEventListener('change', legend, true);
  document.addEventListener('visibilitychange', vis);
  window.addEventListener('scroll', scroll, { passive: true });
  still.addEventListener('change', vis);
  contrast.addEventListener('change', vis);
  return () => {
    active = false;
    cancelAnimationFrame(inputFrame);
    card.removeEventListener('sp-stock-input', scheduleInput);
    dropDetachedInput(card);
    clock.stop();
    stopCircuit();
    clearInterval(cycle);
    guests.dispose();
    svg.removeEventListener('touchend', guests.zoom, true);
    svg.removeEventListener('pointerup', guests.zoom, true);
    svg.removeEventListener('wheel', guests.zoom, true);
    svg.removeEventListener('touchmove', pinch, true);
    stopRide();
    compare.dispose();
    fields.dispose();
    stunts.dispose();
    readings.dispose();
    svg.removeEventListener('wheel', visitors.zoom, true);
    svg.removeEventListener('touchmove', visitors.zoom, true);
    visitors.dispose();
    episodes.dispose();
    timers.forEach(clearTimeout);
    player.forEach((a) => a.cancel());
    watch.disconnect();
    resize.disconnect();
    visible.disconnect();
    panelWatch.disconnect();
    svg.removeEventListener('pointermove', hoverInput);
    svg.removeEventListener('pointerdown', clock.input, true);
    svg.removeEventListener('pointerleave', exit);
    parent.removeEventListener('click', pin, true);
    svg.removeEventListener('sp-family-cue', cue);
    layer.removeEventListener('sp-cross-card', receive);
    card.removeEventListener('change', legend, true);
    card.removeEventListener('click', labelClick, true);
    window.removeEventListener('sp-dispatch-flight', dispatchFlight);
    document.removeEventListener('keydown', unpin);
    document.removeEventListener('pointerdown', unpin, true);
    card.removeEventListener('click', settleControl);
    window.removeEventListener('sp-field-call', deskOwnsStation);
    if (waterfall) parent.classList.remove('sp-waterfall-frame');
    document.removeEventListener('visibilitychange', vis);
    window.removeEventListener('scroll', scroll);
    still.removeEventListener('change', vis);
    contrast.removeEventListener('change', vis);
    layer.remove();
    syncBroadcastRail();
  };
}
/** In the overview the result is a table, not a scatter. Reserve its header edge so
 * the family can sit above the actual platform columns without hiding a cost. */
function attachMatrix(surface: HTMLElement) {
  const desktop = surface instanceof HTMLTableElement;
  const ledge = document.createElement('div');
  ledge.className = 'sp-matrix-cast no-export';
  ledge.setAttribute('aria-hidden', 'true');
  if (desktop) surface.before(ledge);
  else surface.prepend(ledge);
  const cast = names.map((n) => makeActor(n, ledge));
  let frame = 0;
  const place = () => {
    frame = 0;
    const r = surface.getBoundingClientRect();
    if (r.width < 50) return;
    const h = innerWidth > 600 ? 52 : 35;
    const ref = desktop
      ? [...surface.querySelectorAll('thead th')]
      : [...surface.querySelectorAll('[data-testid="overview-mobile-platform-row"]')];
    const valued = desktop
      ? [...surface.querySelectorAll<HTMLElement>('tbody tr')].find(
          (tr) => tr.querySelectorAll('td').length >= ref.length - 1,
        )
      : surface;
    const records = desktop ? [...(valued?.querySelectorAll('td') ?? [])] : ref;
    const priced = records
      .map((cell, i) => ({
        i: desktop ? i + 1 : i,
        price: Number(
          /\$\s*(?<price>[\d.,]+)/.exec(cell.textContent ?? '')?.groups?.price?.replaceAll(',', ''),
        ),
      }))
      .filter((v) => Number.isFinite(v.price))
      .sort((a, b) => a.price - b.price);
    const low = priced[0]?.i ?? 0,
      high = priced.at(-1)?.i ?? Math.max(0, ref.length - 1);
    const lanes = [low, high, 0, Math.floor(ref.length / 2), Math.max(0, ref.length - 1)];
    const placed: number[] = [];
    for (const [i, a] of cast.entries()) {
      const w = h * [0.87, 0.84, 0.6, 0.32, 0.77][i];
      const col = ref[lanes[i]]?.getBoundingClientRect();
      const preferred =
        desktop && col
          ? col.left - r.left + col.width / 2
          : ((lanes[i] + 0.5) / Math.max(1, ref.length)) * r.width;
      let best = r.width / 2,
        gap = Infinity;
      for (let x = w / 2 + 4; x < r.width - w / 2 - 2; x += 3) {
        if (placed.some((v) => Math.abs(x - v) < h * 0.95)) continue;
        if (Math.abs(x - preferred) < gap) {
          gap = Math.abs(x - preferred);
          best = x;
        }
      }
      placed.push(best);
      a.node.style.width = `${w}px`;
      a.node.style.height = `${h}px`;
      a.node.style.transform = translate(best - w / 2, 3);
    }
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(place);
  };
  const resize = new ResizeObserver(schedule);
  resize.observe(surface);
  const change = new MutationObserver((rs) => {
    if (rs.some((r) => !ledge.contains(r.target))) schedule();
  });
  change.observe(surface, {
    childList: true,
    characterData: true,
    subtree: true,
  });
  const near = (e: PointerEvent) => {
    for (const a of cast) {
      const r = a.node.getBoundingClientRect();
      a.node.classList.toggle(
        'sp-step-aside',
        e.clientX > r.left - 50 &&
          e.clientX < r.right + 50 &&
          e.clientY > r.top - 50 &&
          e.clientY < r.bottom + 50,
      );
    }
  };
  const off = () => cast.forEach((a) => a.node.classList.remove('sp-step-aside'));
  const card = surface.closest<HTMLElement>('[data-slot="card"]') ?? surface;
  card.addEventListener('pointermove', near, { passive: true });
  card.addEventListener('pointerleave', off);
  place();
  return () => {
    cancelAnimationFrame(frame);
    resize.disconnect();
    change.disconnect();
    card.removeEventListener('pointermove', near);
    card.removeEventListener('pointerleave', off);
    ledge.remove();
  };
}
export function mountFamily() {
  const stopStories = controlStories();
  const scenes = new Map<SVGSVGElement, () => void>();
  const matrices = new Map<HTMLElement, () => void>();
  let frame = 0;
  const unmask = new MutationObserver(() => {
    if (!frame) frame = requestAnimationFrame(sync);
  });
  const sync = () => {
    frame = 0;
    unmask.disconnect();
    for (const [svg, dispose] of scenes)
      if (!svg.isConnected) {
        dispose();
        scenes.delete(svg);
      }
    for (const svg of document.querySelectorAll<SVGSVGElement>(chart)) {
      if (scenes.has(svg) || svg.closest('[data-export-clone],[id$="-export"]')) continue;
      // The stock selector temporarily hides the figure from accessibility
      // while its popup is open. Closing it need not replace a single SVG node.
      const mask = svg.closest('[aria-hidden="true"]');
      if (mask) unmask.observe(mask, { attributes: true, attributeFilter: ['aria-hidden'] });
      else scenes.set(svg, attach(svg));
    }
    for (const [surface, dispose] of matrices)
      if (!surface.isConnected) {
        dispose();
        matrices.delete(surface);
      }
    for (const surface of document.querySelectorAll<HTMLElement>(matrix))
      if (!matrices.has(surface)) matrices.set(surface, attachMatrix(surface));
  };
  const observer = new MutationObserver((rs) => {
    if (
      !frame &&
      rs.some((r) =>
        [...r.addedNodes, ...r.removedNodes].some(
          (n) =>
            n instanceof Element &&
            (n.matches(`${chart},${matrix}`) || n.querySelector(`${chart},${matrix}`)),
        ),
      )
    )
      frame = requestAnimationFrame(sync);
  });
  observer.observe(document.body, { childList: true, subtree: true });
  sync();
  return () => {
    stopStories();
    observer.disconnect();
    unmask.disconnect();
    cancelAnimationFrame(frame);
    scenes.forEach((dispose) => dispose());
    matrices.forEach((dispose) => dispose());
    clearTranscript();
  };
}
