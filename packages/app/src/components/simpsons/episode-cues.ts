import { formatHoverValue } from '@/components/inference/utils/tooltipUtils';
import { getHardwareConfig } from '@/lib/catalog/constants';
import { getDisplayLabel } from '@/lib/shared/utils';
import { air } from './caption-seats';
import { bound, type Dot, type Plot, type XY } from './chart-rail';
import { costReading, countReading, unitInTitle } from './stock-readings';
import { closeRails, frontierStops, type Measured } from './episode-routes';
import { ART } from './strings';
import { seatSceneLabel } from './scene-labels';

type Cue = 'cloud' | 'worst' | 'balloon' | 'hat' | 'nick' | 'chase' | 'donut' | 'monorail';
const pos = (p: XY) => `translate(${p.x.toFixed(2)}px,${p.y.toFixed(2)}px)`;
const label = (p: Dot) => getDisplayLabel(getHardwareConfig(p.hw, p.row?.model));
const known = (p: Dot): p is Dot & { row: { x: number; y: number } } =>
  Number.isFinite(p.row?.x) && Number.isFinite(p.row?.y);
const voice = (clip: string) =>
  window.dispatchEvent(new CustomEvent('sp-chart-voice', { detail: clip }));

/** Stock controls own their state and focus. Costumes and props live only on
 * the existing no-export surface, in its SVG-relative coordinate space. */
export function episodeCues(layer: HTMLElement, svg: SVGSVGElement, current: () => Plot | null) {
  const zh = document.documentElement.lang.startsWith('zh');
  const belowNotices = (p: XY, w: number, h: number): XY => {
    const origin = svg.getBoundingClientRect();
    const x = p.x + origin.x;
    const boxes = [...svg.querySelectorAll('.known-issue-annotation')]
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width && r.height && r.right > x && r.left < x + w)
      .sort((a, b) => a.top - b.top);
    let y = p.y;
    for (const r of boxes) {
      if (y + origin.y < r.bottom + 3 && y + origin.y + h > r.top) {
        y = r.bottom - origin.y + 3;
      }
    }
    return { x: p.x, y };
  };
  const strip = document.createElement('div');
  strip.className = 'sp-reading-scene sp-episode-scene no-export';
  strip.setAttribute('aria-hidden', 'true');
  strip.hidden = true;
  layer.append(strip);
  const bite = document.createElement('img');
  bite.className = 'sp-eaten-marker no-export';
  bite.alt = '';
  bite.src = `${ART}donut.webp`;
  bite.hidden = true;
  layer.append(bite);
  let eaten: Measured | undefined;
  const seatBite = () => {
    const plot = current();
    const p =
      eaten &&
      plot?.points.find(
        (q) => q.hw === eaten!.hw && q.row?.x === eaten!.row.x && q.row?.y === eaten!.row.y,
      );
    bite.hidden = !p;
    if (p && plot) {
      const mark = {
        x: bound(p.x - 15, plot.bounds.x, plot.bounds.x + plot.bounds.w - 30),
        y: bound(p.y - 15, plot.bounds.y, plot.bounds.y + plot.bounds.h - 30),
      };
      bite.style.transform = pos(plot.face.w < 560 ? belowNotices(mark, 30, 30) : mark);
    }
  };
  const resetBite = () => {
    eaten = undefined;
    bite.hidden = true;
  };
  const ticker = () =>
    layer.parentElement?.previousElementSibling?.querySelector<HTMLElement>('.sp-fan-caption');
  const controlSeat = document.createElement('div');
  controlSeat.className = 'sp-control-broadcast no-export';
  layer.parentElement?.parentElement?.append(controlSeat);
  let onAir: HTMLElement | null = null;
  let timer = 0;
  const restore: (() => void)[] = [];
  function stop() {
    clearTimeout(timer);
    resetBite();
    const t = onAir ?? ticker();
    if (t && t.dataset.moment === strip.dataset.episode) {
      delete t.dataset.moment;
      t.textContent = '';
    }
    if (t) delete t.dataset.episodeOwner;
    onAir = null;
    restore.splice(0).forEach((f) => f());
    strip.replaceChildren();
    strip.hidden = true;
    delete layer.dataset.episode;
  }
  function play(id: Cue, controlName: string) {
    const plot = current();
    if (!plot || document.hidden || matchMedia('(forced-colors:active)').matches) return;
    const rows = plot.points.filter(known);
    if (rows.length === 0) return;
    const g = plot.bounds,
      small = plot.face.w < 560;
    const units = (axis: 'x' | 'y') =>
      unitInTitle(svg.querySelector(`.${axis}-axis-label`)?.textContent || '');
    const fmt = (n: number, axis: 'x' | 'y') => `${formatHoverValue(n)} ${units(axis)}`.trim();
    const tallest = rows.reduce((a, b) => (a.row.y > b.row.y ? a : b));
    const lowest = rows.reduce((a, b) => (a.row.y < b.row.y ? a : b));
    const joint = id === 'balloon' || id === 'hat';
    // Consecutive x values on one series, not a distance between arbitrary
    // screen positions. Choose the widest gap so the prank reads on a phone.
    let pair: [typeof tallest, typeof tallest] | undefined;
    if (joint) {
      const groups = new Map<string, typeof rows>();
      for (const p of rows) {
        const group = groups.get(p.hw) || [];
        group.push(p);
        groups.set(p.hw, group);
      }
      for (const group of groups.values()) {
        group.sort((a, b) => a.row.x - b.row.x);
        for (let i = 1; i < group.length; i++) {
          const a = group[i - 1],
            b = group[i];
          if (b.row.x > a.row.x && (!pair || Math.abs(b.x - a.x) > Math.abs(pair[1].x - pair[0].x)))
            pair = [a, b];
        }
      }
      if (!pair) return;
    }
    const chase = id === 'chase' ? closeRails(plot, svg) : undefined;
    const stations = id === 'monorail' ? frontierStops(svg, rows) : [];
    const minCost =
      id === 'donut'
        ? rows
            .filter((p) => Number.isFinite(p.row.costh?.y) && p.row.costh!.y >= 0)
            .sort((a, b) => a.row.costh!.y - b.row.costh!.y)[0]
        : undefined;
    if (
      (id === 'chase' && !chase) ||
      (id === 'monorail' && stations.length < 2) ||
      (id === 'donut' && !minCost)
    )
      return;
    const from =
        chase?.a ?? stations[0] ?? minCost ?? pair?.[0] ?? (id === 'worst' ? lowest : tallest),
      to = chase?.b ?? stations.at(-1) ?? pair?.[1] ?? from;
    const delta = to.row.x - from.row.x,
      val =
        id === 'chase'
          ? chase!.gap
          : id === 'monorail'
            ? stations.length
            : id === 'nick'
              ? rows.length
              : id === 'donut'
                ? minCost!.row.costh!.y
                : joint
                  ? delta
                  : from.row.y;
    const tagValue =
      id === 'chase'
        ? `Δy ${fmt(val, 'y')}`
        : id === 'monorail'
          ? `${countReading(val, zh)} ${zh ? '站' : 'stops'}`
          : id === 'nick'
            ? `${countReading(val, zh)} ${zh ? '个数据点' : 'points'}`
            : id === 'donut'
              ? costReading(val)
              : joint
                ? `Δx ${fmt(delta, 'x')}`
                : fmt(val, 'y');
    stop();
    strip.dataset.episode = id;
    layer.dataset.episode = id;
    Object.assign(strip.dataset, {
      control: controlName,
      raw: String(val),
      startHw: from.hw,
      endHw: to.hw,
      startX: String(from.row.x),
      startY: String(from.row.y),
      endX: String(to.row.x),
      endY: String(to.row.y),
      anchorX: String(to.x),
      anchorY: String(to.y),
    });
    strip.hidden = false;
    strip.dataset.startedAt = String(performance.now());
    const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
    const animate = (el: HTMLElement, frames: Keyframe[]) => {
      const keys = still ? [frames.at(-1)!, frames.at(-1)!] : frames;
      const a = el.animate(keys, { duration: 4300, fill: 'both' });
      restore.push(() => a.cancel());
    };
    const clamp = (x: number, y: number, w: number, h: number) => ({
      x: bound(x, g.x + 2, g.x + g.w - w - 2),
      y: bound(y, g.y + 2, g.y + g.h - h - 2),
    });
    const image = (key: string, w: number, h: number, p: XY, role: string) => {
      const img = document.createElement('img');
      img.alt = '';
      img.draggable = false;
      img.src = `${ART}${key}.webp`;
      Object.assign(img.style, { width: `${w}px`, height: `${h}px`, transform: pos(p) });
      img.dataset.picture = key;
      img.dataset.part = role;
      strip.append(img);
      return img;
    };
    const actor = (
      who: 'bart' | 'lisa' | 'homer',
      key: string,
      w: number,
      h: number,
      frames: Keyframe[],
    ) => {
      const el = layer.querySelector<HTMLElement>(`[data-chart-cast="${who}"]`),
        img = el?.querySelector('img');
      if (!el || !img) return;
      const src = img.src;
      el.dataset.readingActor = id;
      el.dataset.episodeActor = id;
      img.dataset.picture = key;
      el.style.setProperty('--sp-read-w', `${w}px`);
      el.style.setProperty('--sp-read-h', `${h}px`);
      img.src = `${ART}${key}.webp`;
      // The perpetual rail uses transform. A stock rerender may install a
      // newer rail animation even while the prank is visibly in progress.
      // Keep the independent episode translation/rotation authoritative until
      // the last pose; the live circuit is still running underneath it.
      animate(
        el,
        frames.map(({ transform, ...rest }) => {
          const m = new DOMMatrix(String(transform));
          return { ...rest, translate: `${m.e}px ${m.f}px`, rotate: `${Math.atan2(m.b, m.a)}rad` };
        }),
      );
      restore.push(() => {
        img.src = src;
        delete img.dataset.picture;
        delete el.dataset.readingActor;
        delete el.dataset.episodeActor;
      });
      return img;
    };
    const target = document.createElement('i');
    target.className = 'sp-reading-target';
    Object.assign(target.style, { left: `${to.x - 8}px`, top: `${to.y - 8}px` });
    strip.append(target);
    let sentence: string;
    let tagY = to.y + 13;
    const trackFrames = (points: XY[], offset: (q: XY, i: number) => XY) =>
      points.map((p, i) => ({ transform: pos(offset(p, i)), offset: i / (points.length - 1) }));
    if (id === 'nick') {
      const w = small ? 49 : 77,
        h = small ? 71 : 110;
      const near = clamp(to.x + 8, to.y + 4, w, h);
      const seat = small ? belowNotices(near, w, h) : near;
      if (small) {
        // Connect the doctor's hand back to the exact sample even when stock
        // places two notice boxes immediately across the neighboring rail.
        const origin = svg.getBoundingClientRect();
        const visibleEdge = Math.max(
          to.y,
          ...[...svg.querySelectorAll('.known-issue-annotation rect')]
            .map((el) => el.getBoundingClientRect())
            .filter(
              (r) =>
                r.width &&
                r.height &&
                r.right > origin.left + Math.min(to.x, seat.x) - 3 &&
                r.left < origin.left + Math.max(to.x, seat.x) + 3 &&
                r.bottom > origin.top + to.y &&
                r.top < origin.top + seat.y + 8,
            )
            .map((r) => r.bottom - origin.top + 4),
        );
        const tip = { x: to.x, y: Math.min(seat.y + 6, visibleEdge) };
        const dx = seat.x - tip.x,
          dy = seat.y + 8 - tip.y;
        const pointer = document.createElement('i');
        pointer.className = 'sp-doctor-pointer';
        Object.assign(pointer.style, {
          left: `${tip.x}px`,
          top: `${tip.y}px`,
          width: `${Math.hypot(dx, dy)}px`,
          transform: `rotate(${Math.atan2(dy, dx)}rad)`,
        });
        strip.append(pointer);
        tagY = seat.y + h + 3;
      }
      image('nick-cel', w, h, seat, 'doctor');
      sentence = zh
        ? `尼克医生：“大家好！”重置后，他从 ${label(to)} 的最高点（${fmt(to.row.y, 'y')}）开始，向 ${tagValue}问好。`
        : `Dr. Nick: “Hi, everybody!” He greets ${tagValue} after Reset, starting at the highest reading: ${label(to)}, ${fmt(to.row.y, 'y')}.`;
      voice('nick-hi');
    } else if (id === 'donut') {
      const h = small ? 69 : 110,
        w = h * 0.67;
      const near = clamp(to.x + (to.x > g.x + g.w / 2 ? -w - 5 : 5), to.y - h * 0.6, w, h);
      const enter = clamp(near.x + (near.x < to.x ? -38 : 38), near.y - 10, w, h);
      const snackSeat = clamp(to.x - 17.5, to.y - 17.5, 35, 35);
      if (small) {
        // Check the whole swept area, including the tilted pose, so neither
        // the approach nor the final bite crosses the stock notice.
        const pad = 18;
        const x = Math.min(near.x - pad, enter.x - pad, snackSeat.x);
        const y = Math.min(enter.y - pad, snackSeat.y);
        const right = Math.max(Math.max(near.x, enter.x) + w + pad, snackSeat.x + 35);
        const bottom = Math.max(near.y + h + pad, snackSeat.y + 35);
        const drop = belowNotices({ x, y }, right - x, bottom - y).y - y;
        near.y += drop;
        enter.y += drop;
        snackSeat.y += drop;
      }
      actor('homer', 'homer', w, h, [
        { transform: pos(enter) },
        { transform: `${pos(near)} rotate(-15deg)`, offset: 0.4 },
        { transform: pos(near), offset: 0.72 },
        { transform: pos(near) },
      ]);
      const snack = image('donut', 35, 35, snackSeat, 'snack');
      animate(snack, [
        { opacity: 1 },
        { opacity: 1, offset: 0.29 },
        { opacity: 0, offset: 0.46 },
        { opacity: 0 },
      ]);
      eaten = to;
      seatBite();
      sentence = zh
        ? `霍默：“嗯……甜甜圈。”他咬了一口最便宜的标记：${label(to)}，${tagValue}。`
        : `Homer: “Mmm… donuts.” He leaves a bite on the cheapest marker: ${label(to)}, ${tagValue}.`;
      voice('donuts');
    } else if (id === 'chase' && chase) {
      const w = small ? 35 : 57,
        h = small ? 44 : 69;
      for (const [i, key] of ['itchy-cel', 'scratchy-cel'].entries()) {
        const path = i ? chase.second : chase.first;
        // Offset to opposite sides of the two rails: near-equal lines must not
        // stack one character on the other at their closest approach.
        const spot = (q: XY) => ({
          x: bound(q.x - (i ? 3 : w - 3), g.x, g.x + g.w - w),
          y: bound(q.y - h + 2, g.y, g.y + g.h - h),
        });
        const cel = image(key, w, h, spot(path[0]), i ? 'scratchy' : 'itchy');
        animate(cel, trackFrames(path, spot));
      }
      strip.dataset.trackA = JSON.stringify(chase.first);
      strip.dataset.trackB = JSON.stringify(chase.second);
      tagY = Math.min(chase.a.y, chase.b.y) - h - 29;
      sentence = zh
        ? `痒痒鼠与抓抓猫在最接近的两条曲线上追逐。横轴 ${fmt(from.row.x, 'x')}：${label(from)} 和 ${label(to)}，差 ${tagValue}。`
        : `Itchy & Scratchy chase along the two closest rails at x ${fmt(from.row.x, 'x')}: ${label(from)} and ${label(to)}, gap ${tagValue}.`;
      voice('fight');
    } else if (id === 'monorail') {
      const w = small ? 90 : 132,
        h = w * 0.48;
      const seat = (q: XY) => {
        const place = clamp(q.x - w * 0.5, q.y - h, w, h);
        if (!small) return place;
        const top = belowNotices({ x: place.x, y: g.y }, w, h + 34);
        return { ...place, y: Math.max(place.y, top.y + 34) };
      };
      const car = image('monorail-car', w, h, seat(stations[0]), 'car');
      animate(car, trackFrames(stations, seat));
      const bh = small ? 42 : 67,
        bw = bh * 0.65;
      actor(
        'bart',
        'bart-carry',
        bw,
        bh,
        trackFrames(stations, (q) => {
          const point = seat(q);
          return clamp(point.x + w * 0.43, point.y - bh * 0.7, bw, bh);
        }),
      );
      strip.dataset.stations = JSON.stringify(stations.map((q) => [q.hw, q.row.x, q.row.y]));
      sentence = zh
        ? `“单轨列车！”巴特沿当前 Pareto 前沿乘车，一共 ${tagValue}，从 ${label(from)} 到 ${label(to)}。`
        : `“Monorail!” Bart rides the visible Pareto frontier: ${tagValue}, from ${label(from)} to ${label(to)}.`;
      voice('lanley-idea');
    } else if (id === 'cloud' || id === 'worst') {
      const w = small ? 87 : 151,
        h = small ? 61 : 103;
      const notices = [...svg.querySelectorAll('.known-issue-annotation')]
        .map((e) => e.getBoundingClientRect())
        .filter((r) => r.width && r.height);
      const ceiling =
        small && id === 'cloud'
          ? Math.max(g.y + 3, ...notices.map((r) => r.bottom - plot.origin.y + 6))
          : g.y + 3;
      const pt = {
        x: bound(from.x + (from.x > g.x + g.w * 0.52 ? -w - 7 : 7), g.x + 3, g.x + g.w - w - 3),
        y: bound(from.y + (from.y < g.y + h ? 5 : -h - 3), ceiling, g.y + g.h - h - 3),
      };
      if (id === 'cloud' && small) tagY = pt.y + h + 3;
      const key = id === 'cloud' ? 'cloud' : 'critic';
      image(key, w, h, pt, 'guest').classList.add('sp-episode-frame');
      sentence =
        id === 'cloud'
          ? zh
            ? `“老翁对云怒吼！”阿贝在最高点挥拳：${label(from)}，${tagValue}。`
            : `“Old Man Yells at Cloud!” Abe raises his fist at the highest point: ${label(from)}, ${tagValue}.`
          : zh
            ? `漫画店老板：“史上。最差。跑分。”可见最低点：${label(from)}，${tagValue}。`
            : `Comic Book Guy: “Worst. Run. Ever.” The lowest plotted reading is ${label(from)}, ${tagValue}.`;
      voice(id === 'cloud' ? 'boring' : 'critic-worst');
    } else {
      const h = small ? 66 : 110,
        w = id === 'hat' ? h * 0.85 : h * 0.96,
        facing = to.x > from.x ? 1 : -1;
      const L = clamp(from.x - (facing > 0 ? w : 0), from.y - h, w, h);
      const B = clamp(to.x - w / 2, to.y - h, w, h);
      actor('lisa', id === 'balloon' ? 'lisa-chase' : 'lisa-sax', w, h, [
        { transform: pos(L) },
        { transform: `${pos(L)} rotate(${-9 * facing}deg)`, offset: 0.45 },
        { transform: pos(L) },
      ]);
      const launch = clamp(from.x + w * 0.62, from.y - h, w, h);
      const boardStart = id === 'hat' ? launch : B;
      const bart = actor('bart', id === 'hat' ? 'bart-carry' : 'bart-leap', w, h, [
        { transform: pos(boardStart) },
        { transform: pos(boardStart), offset: 0.25 },
        {
          transform: pos(clamp((boardStart.x + B.x) / 2, B.y - (small ? 30 : 55), w, h)),
          offset: 0.51,
        },
        { transform: pos(B), offset: 0.73 },
        { transform: pos(B) },
      ]);
      // The launch point is on the series; the departure label sits below it.
      const dest =
        id === 'hat' ? { x: to.x - 10, y: to.y - 12 } : { x: B.x + w * 0.45, y: B.y + h * 0.2 };
      const begin = {
        x: id === 'hat' ? launch.x + w * 0.5 : L.x + w * 0.76,
        y: id === 'hat' ? launch.y - 10 : L.y + h * 0.36,
      };
      const prop = document.createElement('i');
      prop.className = id === 'hat' ? 'sp-red-cap' : 'sp-water-bomb';
      strip.append(prop);
      const trajectory = Array.from({ length: 17 }, (_, i) => {
        const t = i / 16;
        return {
          offset: 0.16 + t * 0.54,
          transform: `${pos({
            x: bound(begin.x + (dest.x - begin.x) * t, g.x + 9, g.x + g.w - 45),
            y: bound(
              begin.y + (dest.y - begin.y) * t - Math.sin(Math.PI * t) * (small ? 41 : 75),
              g.y + 10,
              g.y + g.h - 48,
            ),
          })} rotate(${t * (id === 'hat' ? 220 : 28)}deg)`,
        };
      });
      animate(prop, [
        { ...trajectory[0], offset: 0, opacity: 1 },
        ...trajectory,
        { ...trajectory.at(-1)!, offset: 0.71, opacity: 1 },
        { ...trajectory.at(-1)!, offset: 0.72, opacity: id === 'balloon' ? 0 : 1 },
        { ...trajectory.at(-1)!, offset: 1, opacity: id === 'balloon' ? 0 : 1 },
      ]);
      if (id === 'balloon') {
        const soak = () => {
          if (bart) {
            bart.src = `${ART}bart-soaked.webp`;
            bart.dataset.picture = 'bart-soaked';
          }
          strip.dataset.beat = 'soaked';
        };
        strip.dataset.beat = 'throw';
        if (still) soak();
        else {
          const flight = window.setTimeout(() => {
            strip.dataset.beat = 'flight';
          }, 690);
          const impact = window.setTimeout(soak, 2980);
          restore.push(() => {
            clearTimeout(flight);
            clearTimeout(impact);
          });
        }
        const splash = document.createElement('i');
        splash.className = 'sp-splash';
        strip.append(splash);
        splash.style.transform = pos({ x: B.x + w * 0.15, y: B.y + h * 0.12 });
        animate(splash, [
          { opacity: 0 },
          { opacity: 0, offset: 0.67 },
          { opacity: 1, offset: 0.7 },
          { opacity: 1 },
        ]);
      }
      sentence =
        id === 'hat'
          ? zh
            ? `莉萨吹响萨克斯，把巴特的帽子吹到 ${label(to)} 的下一个点。横轴 ${fmt(from.row.x, 'x')} → ${fmt(to.row.x, 'x')}，${tagValue}。`
            : `Lisa’s sax blows Bart’s cap to the next ${label(to)} mark. From ${fmt(from.row.x, 'x')} to ${fmt(to.row.x, 'x')}: ${tagValue}.`
          : zh
            ? `莉萨从 ${label(from)} 曲线上扔出水球。巴特一跳，还是被淋湿了！两点横轴距离 ${tagValue}。`
            : `Lisa throws a water balloon from the ${label(from)} line. Bart jumps, but gets soaked! Distance to his mark: ${tagValue}.`;
      voice(id === 'hat' ? 'sax' : 'multi_aahh');
    }
    const tag = document.createElement('b');
    tag.className = 'sp-reading-tag';
    tag.textContent = tagValue;
    strip.append(tag);
    tag.style.transform = pos({
      x: bound(to.x - tag.offsetWidth / 2, g.x + 2, g.x + g.w - tag.offsetWidth - 2),
      y: bound(tagY, g.y + 2, g.y + g.h - tag.offsetHeight - 2),
    });
    seatSceneLabel(svg, layer, strip, tag, g, to, plot, restore);
    if (joint) {
      // One tag, two beats: the point of departure first, then its actual
      // distance to the destination. Reserve the wider text before seating.
      const departure = fmt(from.row.x, 'x');
      tag.style.minWidth = `${tag.offsetWidth}px`;
      tag.textContent = departure;
      const handoff = window.setTimeout(() => {
        tag.textContent = tagValue;
      }, 1350);
      restore.push(() => clearTimeout(handoff));
    }
    const t = ticker();
    if (t) {
      onAir = t;
      if (small) {
        const seat = t.getBoundingClientRect(),
          header = document.querySelector('header')?.getBoundingClientRect();
        if (seat.top < (header?.bottom ?? 0) + 4 || seat.bottom > innerHeight - 4) {
          const home = t.parentElement;
          if (home) {
            controlSeat.append(t);
            restore.push(() => home.append(t));
          }
        }
      }
      air(t, `${controlName} · ${sentence}`);
      t.dataset.moment = id;
      t.dataset.episodeOwner = id;
    }
    timer = window.setTimeout(stop, 5700);
  }
  return {
    play,
    stop,
    resetBite,
    seatBite,
    dispose() {
      stop();
      controlSeat.remove();
      strip.remove();
      bite.remove();
    },
  };
}
