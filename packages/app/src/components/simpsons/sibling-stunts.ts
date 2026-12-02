import { select } from 'd3';
import { getHardwareConfig } from '@/lib/catalog/constants';
import type { InferenceData } from '@/components/inference/types';
import { formatHoverValue } from '@/components/inference/utils/tooltipUtils';
import { countReading, outputUnit, ttftReading } from './stock-readings';
import { getDisplayLabel } from '@/lib/shared/utils';
import { air } from './caption-seats';
import { bound, dist, sampleRail, type Box, type Dot, type Plot, type XY } from './chart-rail';
import { ART } from './strings';

const gags = {
  'chalk-toll': { prop: 'task-tick', clip: 'bart-laugh', field: (d: Dot) => d.row?.conc },
  'sax-snatch': { prop: 'sax-prop', clip: 'sax', field: (d: Dot) => d.row?.output_tput_per_gpu },
  'donut-delay': {
    prop: 'donut',
    clip: 'donuts',
    field: (d: Dot) => (d.row?.median_ttft ?? NaN) * 1000,
  },
} as const;
type Gag = keyof typeof gags;

// Register the two painted wheel treads, not the centre of the cel's box.
// Both ends of each rigid axle chord come from the same visible stock stroke.
function boardOnRail(points: XY[], width: number, height: number) {
  const line = track(points);
  const spread = (width * 19) / 37;
  const poses: { center: XY; angle: number }[] = [];
  const step = Math.min(1, line.length / 120);
  for (let i = 0; i <= Math.ceil(line.length / step); i++) {
    const end = Math.min(line.length, i * step);
    let a = line.at(end);
    let low = 0;
    let high = end;
    if (dist(a, line.at(low)) < spread) continue;
    for (let k = 0; k < 16; k++) {
      const at = (low + high) / 2;
      if (dist(a, line.at(at)) > spread) low = at;
      else high = at;
    }
    let b = line.at((low + high) / 2);
    if (a.x > b.x) [a, b] = [b, a];
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    // On the 37×14 source, the bottoms of the wheels occupy columns
    // 6–7 and 25–26. Align the centres of the last opaque pixel rows.
    const dx = width * (16.5 / 37 - 0.5);
    const dy = height * (13.5 / 14 - 0.5);
    poses.push({
      center: {
        x: (a.x + b.x) / 2 - dx * Math.cos(angle) + dy * Math.sin(angle),
        y: (a.y + b.y) / 2 - dx * Math.sin(angle) - dy * Math.cos(angle),
      },
      angle: (angle * 180) / Math.PI,
    });
  }
  return (t: number) => {
    if (poses.length > 0) return poses[Math.round(bound(t, 0, 1) * (poses.length - 1))];
    // A clipped window can expose less rail than one wheelbase. Balance
    // on the rear truck rather than extrapolating a nonexistent stroke.
    const wheel = line.at(t * line.length);
    return {
      center: {
        x: wheel.x - width * (7 / 37 - 0.5),
        y: wheel.y - height * (13.5 / 14 - 0.5),
      },
      angle: 0,
    };
  };
}
type SeriesSample = Pick<InferenceData, 'date' | 'precision' | 'powerVariant'>;
interface Rider {
  node: HTMLElement;
  w: number;
  h: number;
}

// Distance along the selected painted path, not a tween between screen boxes.
function track(points: XY[]) {
  const stations = [0];
  points.slice(1).forEach((q, i) => stations.push(stations[i] + dist(q, points[i])));
  const length = stations.at(-1)!;
  return {
    length,
    at(d: number) {
      const to = bound(d, 0, length),
        i = Math.max(
          1,
          stations.findIndex((s) => s >= to),
        );
      const a = points[i - 1],
        b = points[i];
      const t = (to - stations[i - 1]) / (stations[i] - stations[i - 1] || 1);
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    },
  };
}

const tween = (time: number, from: number, to: number) => {
  const t = bound((time - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const xy = (x: number, y: number) => `translate(${x.toFixed(2)}px,${y.toFixed(2)}px)`;
const area = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

export function siblingStunts(
  layer: HTMLElement,
  current: () => Plot | null,
  cast: Record<'bart' | 'lisa' | 'maggie' | 'homer' | 'marge', Rider>,
) {
  const zh = document.documentElement.lang.startsWith('zh');
  const stage = document.createElement('div'),
    prop = document.createElement('span'),
    pic = document.createElement('img'),
    board = document.createElement('img'),
    gate = document.createElement('i'),
    tag = document.createElement('b');
  stage.className = 'sp-sibling-stunt no-export';
  stage.hidden = true;
  pic.alt = '';
  board.alt = '';
  prop.className = 'sp-stunt-prop';
  board.className = 'sp-loose-board';
  gate.className = 'sp-toll-gate';
  prop.append(pic);
  layer.append(stage);
  let clock = 0,
    frame = 0;
  const reset = new Map<HTMLImageElement, string>();
  const ticker = () =>
    layer.parentElement?.previousElementSibling?.querySelector<HTMLElement>('.sp-fan-caption');
  const stop = () => {
    clearTimeout(clock);
    cancelAnimationFrame(frame);
    if (stage.hidden) return;
    for (const { node } of Object.values(cast)) {
      delete node.dataset.siblingCel;
      delete node.dataset.railAudience;
      for (const v of ['pose', 'w', 'h', 'flip']) node.style.removeProperty(`--sp-scene-${v}`);
    }
    for (const [img, src] of reset) img.src = src;
    reset.clear();
    delete layer.dataset.sibling;
    stage.hidden = true;
    stage.replaceChildren();
    const el = ticker();
    if (el?.dataset.moment === stage.dataset.stunt && el) {
      el.textContent = '';
      delete el.dataset.moment;
    }
  };
  const play = (id: Gag, manual: boolean) => {
    const plot = current();
    if (
      !plot ||
      !Object.hasOwn(gags, id) ||
      document.hidden ||
      layer.dataset.inView !== 'yes' ||
      matchMedia('(forced-colors:active)').matches
    )
      return;
    // A single-marker date/precision/power variant can share a hardware key
    // with a drawn line. Match the actual stock path's series, not just hardware.
    const drawn = plot.lines.flatMap((line) => {
      const entry = select<SVGPathElement, { points?: SeriesSample[] }>(line.path).datum();
      const sample = line.path.matches('.roofline-path') ? entry?.points?.[0] : undefined;
      if (!sample) return [];
      const marks = sampleRail({ ...plot, lines: [line] }, '');
      return marks.length > 1 ? [{ line, sample, marks }] : [];
    });
    const gag = gags[id];
    const railsFor = (p: Dot) => {
      const row = p.row as (Dot['row'] & Partial<SeriesSample>) | undefined;
      return drawn.filter(
        ({ line, sample }) =>
          row &&
          line.hardware === p.hw &&
          row.date === sample.date &&
          row.precision === sample.precision &&
          row.powerVariant?.id === sample.powerVariant?.id,
      );
    };
    const rows = plot.points.filter((p) => Number.isFinite(gag.field(p)) && railsFor(p).length > 0);
    const p = rows.sort((a, b) => gag.field(b)! - gag.field(a)! || a.x - b.x)[0];
    if (!p) return;
    const candidates = railsFor(p)
      .map(({ marks }) => marks)
      .sort(
        (a, b) => Math.min(...a.map((q) => dist(p, q))) - Math.min(...b.map((q) => dist(p, q))),
      );
    const marks = candidates[0];
    if (!marks) return;
    stop();
    const n = gag.field(p)!,
      num = id === 'chalk-toll' ? countReading(n, zh) : formatHoverValue(n);
    const name = getDisplayLabel(getHardwareConfig(p.hw, p.row?.model));
    const value =
      id === 'chalk-toll'
        ? `${zh ? '并发' : 'conc'} ${num}`
        : id === 'sax-snatch'
          ? `${num} ${outputUnit}`
          : `TTFT ${ttftReading(p.row!.median_ttft!)}`;
    const text =
      id === 'chalk-toll'
        ? zh
          ? `莉萨在已绘曲线的并发最高处收费，巴特交假票：${name}，${value}。`
          : `Bart pays Lisa a fake toll at peak concurrency among drawn lines: ${name}, ${num}.`
        : id === 'sax-snatch'
          ? zh
            ? `巴特顺手牵走萨克斯，莉萨在已绘曲线的单芯片输出吞吐峰值夺回：${name}，${value}。`
            : `Lisa takes her sax back from Bart at peak output token throughput per chip among drawn lines: ${name}, ${value}.`
          : zh
            ? `莉萨用甜甜圈拦住滑板，巴特在已绘曲线的首个 token 延迟最高处接住：${name}，${value}。`
            : `Bart catches Lisa’s donut at the longest time to first token among drawn lines: ${name}, ${value}.`;
    const { x, y, w, h } = plot.bounds;
    stage.append(gate, board, prop, tag);
    stage.hidden = false;
    stage.dataset.startedAt = String(performance.now());
    stage.dataset.stunt = id;
    stage.dataset.hw = p.hw;
    stage.dataset.value = String(n);
    stage.dataset.x = String(p.row?.x);
    stage.dataset.y = String(p.row?.y);
    tag.textContent = value;
    pic.src = `${ART}${gag.prop}.webp`;
    board.src = `${ART}loose-board.webp`;
    layer.dataset.sibling = id;
    // Put the measurement on the unoccupied side of the action, within the grid.
    const label: Box = {
      x: bound(p.x + Math.max(105, w * 0.16), x + 2, x + w - tag.offsetWidth - 2),
      y: bound(p.y - (id === 'donut-delay' ? 90 : 31), y + 2, y + h - tag.offsetHeight - 2),
      w: tag.offsetWidth,
      h: tag.offsetHeight,
    };
    tag.style.transform = xy(label.x, label.y);
    const caption = ticker();
    if (caption) {
      air(caption, text);
      caption.dataset.moment = id;
    }
    const ix = marks.reduce((k, q, i) => (dist(q, p) < dist(marks[k], p) ? i : k), 0);
    const run = ix > marks.length / 2 ? marks.slice(0, ix + 1).toReversed() : marks.slice(ix);
    const rail = track(run),
      end = rail.length,
      sign = rail.at(end).x >= p.x ? 1 : -1;
    const small = plot.face.w < 560,
      height = small ? Math.max(47, cast.bart.h) : Math.max(90, cast.bart.h);
    const useGate = id === 'chalk-toll';
    const station = rail.at(Math.min(end * 0.24, 32));
    const gateWidth = 24,
      gateHeight = 26;
    const postX = bound(
      station.x - 27 * sign,
      sign > 0 ? 1 : 50,
      plot.face.w - (sign > 0 ? 50 : 1),
    );
    const gateY = bound(station.y + 2, 73, plot.face.h - gateHeight + 21);
    const boardWidth = small ? 67 : 74,
      boardHeight = small ? 26 : 28;
    const boardRide =
      id === 'donut-delay'
        ? boardOnRail(ix > marks.length / 2 ? marks.toReversed() : marks, boardWidth, boardHeight)
        : null;
    const svg = layer.previousElementSibling;
    const notices =
      small && svg
        ? [...svg.querySelectorAll('.known-issue-annotation rect,.known-issue-dismiss')].map(
            (el) => {
              const r = el.getBoundingClientRect();
              return { x: r.x - plot.origin.x, y: r.y - plot.origin.y, w: r.width, h: r.height };
            },
          )
        : [];
    // Reserve the complete costume envelope, not just the initial two poses:
    // a board approaching from a diagonal can otherwise skate through the tag.
    const actionBoxes = [p, ...run.filter((_, i) => i % 2 === 0)].map((q) => ({
      x: q.x - height - 3,
      y: q.y - height - 21,
      w: 2 * height + 6,
      h: height + 24,
    }));
    if (useGate) {
      actionBoxes.push({ x: postX - (sign < 0 ? 48 : 0), y: gateY - 72, w: 48, h: 76 });
    } else if (id === 'donut-delay') {
      for (const q of run) {
        actionBoxes.push({
          x: q.x - boardWidth / 2,
          y: q.y - 6 - boardHeight / 2,
          w: boardWidth,
          h: boardHeight,
        });
      }
    }
    const candidatesForTag: Box[] = [label];
    for (let yy = y + 2; yy <= y + h - label.h - 2; yy += 12)
      for (let xx = x + 2; xx <= x + w - label.w - 2; xx += 16)
        candidatesForTag.push({ x: xx, y: yy, w: label.w, h: label.h });
    const scoreTag = (box: Box) =>
      actionBoxes.reduce((sum, a) => sum + area(box, a), 0) * 10000 + dist(box, label);
    const best = candidatesForTag.reduce((a, b) => (scoreTag(a) < scoreTag(b) ? a : b));
    Object.assign(label, best);
    tag.style.transform = xy(label.x, label.y);
    // The rest of the family watches from real, visible data marks. Give
    // the siblings the rail, rather than fading or removing anyone.
    const reserved: Box[] = [
      label,
      ...run
        .filter((_, i) => i % 3 === 0)
        .map((q) => ({
          x: q.x - height * 0.92,
          y: q.y - height - 4,
          w: height * 1.84,
          h: height + 10,
        })),
    ];
    const seats = [...plot.points, ...plot.lines.flatMap((line) => line.guide)].filter(
      (q) => q.x >= x && q.x <= x + w && q.y >= y && q.y <= y + h,
    );
    for (const who of ['marge', 'homer', 'maggie'] as const) {
      const rider = cast[who];
      const ranked = seats
        .map((q) => {
          const seat = {
            x: bound(q.x - rider.w / 2, 0, plot.face.w - rider.w),
            y: q.y - rider.h,
            w: rider.w,
            h: rider.h,
          };
          const cost =
            reserved.reduce((sum, bx) => sum + area(seat, bx), 0) + Math.max(0, -seat.y) * rider.w;
          return { seat, cost };
        })
        .sort((a, b) => a.cost - b.cost);
      if (ranked.length === 0) continue;
      const seat = ranked[0].seat;
      reserved.push({ ...seat, x: seat.x - 4, y: seat.y - 4, w: seat.w + 8, h: seat.h + 8 });
      rider.node.dataset.railAudience = 'yes';
      rider.node.style.setProperty('--sp-scene-pose', xy(seat.x, seat.y));
    }
    const clear = (b: Box) =>
      notices.every((notice) => !area({ x: b.x - 2, y: b.y - 2, w: b.w + 4, h: b.h + 4 }, notice));
    const actor = (
      who: 'lisa' | 'bart',
      asset: string,
      q: XY,
      width: number,
      side: number,
      flip: boolean,
      lift = 0,
    ) => {
      const { node } = cast[who];
      const img = node.querySelector('img')!;
      if (!reset.has(img)) reset.set(img, img.src);
      if (node.dataset.siblingCel !== asset) {
        node.dataset.siblingCel = asset;
        img.src = `${ART}${asset}.webp`;
      }
      // The contact shoe is at the near edge of the character, never a tag.
      const seat = (mark: XY) => ({
        x: bound(mark.x - width / 2 + (side * width) / 2, 1, plot.face.w - width - 1),
        y: bound(mark.y - height - lift, 1, plot.face.h - height - 1),
        w: width,
        h: height,
      });
      let box = seat(q);
      if (id !== 'sax-snatch' && !clear(box)) {
        // Keep the two actors on opposite sides of the exact hand-off point.
        // At a notice over the rail, grip the same mark from below instead of
        // stepping sideways into the other actor's approach.
        for (const notice of notices)
          if (area({ ...box, y: box.y - 2, h: box.h + 4 }, notice))
            box = { ...box, y: notice.y + notice.h + 3 };
      }
      const { x: left, y: top } = box;
      node.style.setProperty('--sp-scene-w', `${width}px`);
      node.style.setProperty('--sp-scene-h', `${height}px`);
      node.style.setProperty('--sp-scene-flip', flip ? '-1' : '1');
      node.style.setProperty('--sp-scene-pose', xy(left, top));
      return { x: left + width / 2, y: top + height * 0.55 };
    };
    const image = (el: HTMLElement, center: XY, width: number, high: number, angle = 0) => {
      el.style.width = `${width}px`;
      el.style.height = `${high}px`;
      el.style.transform = `${xy(center.x - width / 2, center.y - high / 2)} rotate(${angle}deg)`;
    };
    gate.hidden = !useGate;
    board.hidden = id !== 'donut-delay';
    // A broad plinth and the narrow upright remain visible as the arm opens.
    Object.assign(gate.style, {
      width: `${gateWidth}px`,
      height: `${gateHeight}px`,
      left: `${postX - (sign < 0 ? gateWidth : 0)}px`,
      top: `${gateY}px`,
      border: '0',
      background:
        'linear-gradient(#ffc12c, #ffc12c) 1px 1px / 5px calc(100% - 2px) no-repeat, ' +
        'linear-gradient(#ffc12c, #ffc12c) 1px calc(100% - 1px) / calc(100% - 2px) 5px no-repeat, ' +
        'linear-gradient(#3d2732, #3d2732) 0 0 / 7px 100% no-repeat, ' +
        'linear-gradient(#3d2732, #3d2732) left bottom / 100% 7px no-repeat',
    });
    gate.style.setProperty('--sp-gate-side', String(sign));
    const start = performance.now();
    const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
    const draw = () => {
      if (document.hidden || layer.dataset.inView !== 'yes') {
        stop();
        return;
      }
      const t = still ? 7700 : performance.now() - start;
      const a = tween(t, 1150, 2100),
        b = tween(t, 3360, 4250),
        c = tween(t, 5630, 6890);
      const beat = t < 2100 ? 0 : t < 4250 ? 1 : t < 6890 ? 2 : 3;
      const pose = (values: number[]) =>
        values[0] +
        (values[1] - values[0]) * a +
        (values[2] - values[1]) * b +
        (values[3] - values[2]) * c;
      const bw = (height * 37) / 57,
        lw = (height * 42) / 46;
      if (useGate) {
        stage.dataset.beat = ['approach', 'halt', 'pass', 'depart'][beat];
        const stopD = Math.min(end * 0.42, 58),
          handD = Math.min(end * 0.17, 24);
        // The measured peak ends this path. Turn on it and skate back down
        // the same open rail; never extrapolate an imaginary continuation.
        const travel =
          t < 5630
            ? pose([end * 0.83, stopD, handD, handD])
            : t < 6000
              ? mix(handD, 0, tween(t, 5630, 6000))
              : end * 0.8 * tween(t, 6000, 6890);
        const q = rail.at(travel);
        const lisa = actor('lisa', 'lisa-toll', p, (height * 30) / 45, -sign, sign > 0);
        const bart = actor('bart', 'bart-carry', q, bw, sign, t < 6000 === sign > 0);
        const passTo = tween(t, 3800, 4250);
        image(
          prop,
          {
            x: bound(mix(bart.x - sign * 17, lisa.x + sign * 16, passTo), 16, plot.face.w - 16),
            y: bound(mix(bart.y, lisa.y, passTo), 13, plot.face.h - 13),
          },
          32,
          26,
        );
        gate.style.setProperty('--sp-gate-angle', `${-76 * tween(t, 5540, 5940)}deg`);
        prop.dataset.owner = passTo === 1 ? 'lisa' : 'bart';
      } else if (id === 'sax-snatch') {
        stage.dataset.beat = ['theft', 'chase', 'reclaim', 'solo'][beat];
        const chaseDist = Math.min(end * 0.4, 100);
        const q = rail.at(pose([end * 0.56, end * 0.29, 0, 0]));
        const l = rail.at(pose([end * 0.95, end * 0.29 + chaseDist, 0, 0]));
        const reclaimed = t >= 4250,
          solo = t >= 6890;
        const bart = actor('bart', 'bart-carry', q, bw, -sign, t < 5630 ? sign > 0 : sign < 0);
        const lisa = actor(
          'lisa',
          solo ? 'lisa-sax' : 'lisa-chase',
          l,
          solo ? (height * 104) / 124 : lw,
          sign,
          sign < 0,
        );
        // One instrument: carried at the skater's raised hand, passed to
        // Lisa's extended hand, then replaced by the actual playing cel.
        const hand = tween(t, 3800, 4250);
        prop.hidden = solo;
        image(
          prop,
          {
            x: mix(bart.x + sign * 14, lisa.x - sign * 13, hand),
            y: mix(bart.y - 8, lisa.y - 5, hand),
          },
          small ? 26 : 31,
          small ? 40 : 47,
          sign * 29,
        );
        prop.dataset.owner = reclaimed ? 'lisa' : 'bart';
      } else {
        stage.dataset.beat = ['release', 'roll', 'leap', 'catch'][beat];
        const far = rail.at(end);
        actor(
          'lisa',
          beat === 0 ? 'lisa-chase' : 'lisa-toll',
          far,
          beat === 0 ? lw : (height * 30) / 45,
          sign,
          sign < 0,
        );
        const jumped = t >= 3650,
          caught = t >= 6890;
        const bart = actor(
          'bart',
          caught ? 'bart-grab' : jumped ? 'bart-leap' : 'bart-carry',
          p,
          caught ? (height * 40) / 43 : jumped ? (height * 32) / 45 : bw,
          -sign,
          caught ? sign > 0 : sign < 0,
          jumped && !caught ? 17 : 0,
        );
        const roll = rail.at(pose([end, end * 0.5, 0, 0]));
        const grasp = tween(t, 5630, 6890);
        image(
          prop,
          { x: mix(roll.x, bart.x + sign * 16, grasp), y: mix(roll.y - 13, bart.y + 4, grasp) },
          28,
          27,
          pose([0, 150, 320, 335]) * sign,
        );
        const wheels = boardRide!(0.52 * tween(t, 3650, 4250) + 0.48 * tween(t, 5630, 6620));
        board.hidden = !jumped;
        image(board, wheels.center, boardWidth, boardHeight, wheels.angle);
        prop.dataset.owner = caught ? 'bart' : beat === 0 ? 'lisa' : 'rail';
      }
      if (!still) frame = requestAnimationFrame(draw);
    };
    prop.hidden = false;
    draw();
    if (manual) window.dispatchEvent(new CustomEvent('sp-chart-voice', { detail: gag.clip }));
    clock = window.setTimeout(stop, 8500);
  };
  const call = (e: Event) => {
    const id = (e as CustomEvent<Gag>).detail;
    if (Object.hasOwn(gags, id)) play(id, true);
    else stop();
  };
  return {
    call,
    play,
    stop,
    dispose: () => {
      stop();
      stage.remove();
    },
  };
}
