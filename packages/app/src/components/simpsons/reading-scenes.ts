import { formatHoverValue } from '@/components/inference/utils/tooltipUtils';
import { seatSceneLabel } from './scene-labels';
import { getHardwareConfig } from '@/lib/catalog/constants';
import { getDisplayLabel } from '@/lib/shared/utils';
import { air, placeCaptions } from './caption-seats';
import { bound, steepestVisible, type Dot, type Plot, type XY } from './chart-rail';
import { crossingData, findCrossing, readAxis } from './reading-rails';
import { ART } from './strings';
import { costReading, costTitle, countReading, outputUnit, unitInTitle } from './stock-readings';

type StockCue =
  | 'sling'
  | 'learnding'
  | 'hams'
  | 'phone'
  | 'crossing'
  | 'gorge'
  | 'hamster'
  | 'board-swap'
  | 'excellent';
const label = (p: Dot) => getDisplayLabel(getHardwareConfig(p.hw, p.row?.model));
const move = (x: number, y: number) => `translate(${x.toFixed(2)}px,${y.toFixed(2)}px)`;
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const stockUnit = unitInTitle;
interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
const collision = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.x + a.w + 3, b.x + b.w) - Math.max(a.x - 3, b.x)) *
  Math.max(0, Math.min(a.y + a.h + 3, b.y + b.h) - Math.max(a.y - 3, b.y));
const footprint = (frames: Keyframe[], w: number, h: number) => {
  const pose = frames.map((f) => new DOMMatrix(String(f.transform)));
  return pose.flatMap((at, i) => {
    const from = pose[Math.max(0, i - 1)];
    const steps = Math.max(1, Math.ceil(Math.hypot(at.e - from.e, at.f - from.f) / 12));
    const dx = (at.e - from.e) / steps,
      dy = (at.f - from.f) / steps;
    return Array.from({ length: steps }, (_, j) => ({
      x: from.e + j * dx + Math.min(0, dx),
      y: from.f + j * dy + Math.min(0, dy),
      w: w + Math.abs(dx),
      h: h + Math.abs(dy),
    }));
  });
};

export function mountReadings(layer: HTMLElement, svg: SVGSVGElement, current: () => Plot | null) {
  const zh = document.documentElement.lang.startsWith('zh');
  const stage = document.createElement('div');
  stage.className = 'sp-reading-scene no-export';
  stage.hidden = true;
  layer.append(stage);
  let end = 0,
    sheetPic: HTMLElement | undefined;
  const held: (() => void)[] = [];
  const ticker = () =>
    layer.parentElement?.previousElementSibling?.querySelector<HTMLElement>('.sp-fan-caption');
  const clear = () => {
    clearTimeout(end);
    held.splice(0).forEach((restore) => restore());
    sheetPic?.remove();
    sheetPic = undefined;
    const slot = ticker();
    if (slot?.dataset.moment && slot.dataset.moment === stage.dataset.reading) {
      slot.textContent = '';
      delete slot.dataset.moment;
    }
    stage.hidden = true;
    stage.replaceChildren();
    for (const key of ['other', 'inlet', 'outlet', 'xReading']) delete stage.dataset[key];
    delete layer.dataset.reading;
  };
  const play = (id: StockCue, pin?: Dot, previous?: Dot) => {
    const plot = current();
    if (!plot || document.hidden || matchMedia('(forced-colors:active)').matches) return;
    const rows = plot.points.filter((q) => finite(q.row?.x) && finite(q.row?.y));
    if (rows.length === 0) return;
    const { bounds: grid, face } = plot;
    const short = face.w < 560;
    const ys = rows.map((q) => q.row!.y!).sort((a, b) => a - b);
    const median = (ys[(ys.length - 1) >> 1] + ys[ys.length >> 1]) / 2;
    const cross = id === 'crossing' ? findCrossing(plot) : undefined;
    const gorge = id === 'gorge' ? steepestVisible(plot) : undefined;
    const tied =
      id === 'board-swap'
        ? rows
            .flatMap((a, i) =>
              rows
                .slice(i + 1)
                .filter(
                  (b) =>
                    finite(a.row?.conc) &&
                    a.row.conc === b.row?.conc &&
                    a.hw !== b.hw &&
                    [a, b].every((p) => plot.lines.some((l) => l.hardware === p.hw)) &&
                    Math.abs(a.x - b.x) > Math.min(45, grid.w * 0.13),
                )
                .map((b) => [a, b] as const),
            )
            .sort(
              ([a, b], [c, d]) =>
                Math.hypot(c.x - d.x, c.y - d.y) - Math.hypot(a.x - b.x, a.y - b.y),
            )[0]
        : undefined;
    const ordinate = (q: XY, axis: 'x' | 'y') =>
      readAxis(svg, axis, { x: q.x + plot.origin.x, y: q.y + plot.origin.y });
    const scenePoint = (q: XY, hw: string): Dot => ({
      ...q,
      hw,
      row: { x: ordinate(q, 'x'), y: ordinate(q, 'y'), model: rows[0].row?.model },
    });
    const computed = cross && crossingData(svg, cross, ordinate(cross.p, 'x'));
    const point =
      id === 'board-swap'
        ? tied?.[1]
        : id === 'phone' || id === 'hamster'
          ? pin
          : id === 'crossing'
            ? cross &&
              computed && {
                ...scenePoint(cross.p, cross.first.name),
                row: { ...rows[0].row, x: computed.x, y: computed.y },
              }
            : id === 'gorge'
              ? gorge && scenePoint(gorge.clipped.at(-1)!, gorge.line.hardware)
              : id === 'excellent'
                ? rows
                    .filter((q) => finite(q.row?.costh?.y) && q.row!.costh!.y >= 0)
                    .sort((a, b) => a.row!.costh!.y - b.row!.costh!.y)[0]
                : id === 'hams'
                  ? rows.reduce((a, b) => (b.row!.x! > a.row!.x! ? b : a))
                  : id === 'learnding'
                    ? rows.filter((q) => q.row!.y! > 0).sort((a, b) => a.row!.y! - b.row!.y!)[0]
                    : rows.reduce((a, b) =>
                        Math.abs(b.row!.y! - median) > Math.abs(a.row!.y! - median) ? b : a,
                      );
    if (!point || !finite(point.row?.y) || !finite(point.row?.x)) return;
    const axis = id === 'hams' ? 'x' : 'y';
    const title = svg.querySelector(`.${axis}-axis-label`)?.textContent?.trim() || axis;
    const unit =
      id === 'board-swap'
        ? zh
          ? '并发'
          : 'conc'
        : id === 'excellent'
          ? '$'
          : stockUnit(title) ||
            (axis === 'y' && point.row.output_tput_per_gpu === point.row.y ? outputUnit : '');
    const raw =
      id === 'board-swap'
        ? point.row.conc!
        : id === 'excellent'
          ? point.row.costh!.y
          : id === 'hamster' && finite(previous?.row?.y)
            ? point.row.y - previous!.row!.y!
            : id === 'gorge' && gorge
              ? ordinate(gorge.clipped[0], 'y') - point.row.y
              : point.row[axis]!;
    if (!finite(raw)) return;
    const print = (n: number) =>
      id === 'excellent'
        ? costReading(n)
        : id === 'board-swap'
          ? `${unit} ${countReading(n, zh)}`
          : `${formatHoverValue(n)}${unit ? ` ${unit}` : ''}`;
    const value =
        id === 'hamster'
          ? `${raw < 0 ? '−' : raw > 0 ? '+' : ''}${print(Math.abs(raw))}`
          : print(raw),
      name = label(point);
    let caption: string, art: string;
    if (id === 'sling') {
      art = 'bart-sling';
      caption = zh
        ? `“吃我的短裤吧！”巴特瞄准偏离中位数 ${print(median)} 最远的点：${name}，${value}。`
        : `“Eat my shorts!” Bart targets the point farthest from the median (${print(median)}): ${name}, ${value}.`;
    } else if (id === 'learnding') {
      art = 'ralph';
      caption = zh
        ? `“我学会会了！”拉尔夫从对数轴上最低的正值读起：${name}，${value}。`
        : `“I’m learnding!” Ralph starts at the lowest positive reading on the log scale: ${name}, ${value}.`;
    } else if (id === 'hams') {
      art = 'hams';
      caption = zh
        ? `“蒸汉堡！”斯金纳在横轴最远端上菜：${name}，${value}。`
        : `“Steamed hams!” Skinner serves lunch at the largest visible x: ${name}, ${value}.`;
    } else if (id === 'crossing' && cross) {
      art = 'bart-carry';
      const other = label({ ...point, hw: cross.second.name });
      const xunit = stockUnit(svg.querySelector('.x-axis-label')?.textContent ?? '') ?? '';
      const xval = `${formatHoverValue(point.row.x)} ${xunit}`.trim();
      const otherValue = print(point.row.y);
      caption = zh
        ? `莉萨拉走曲线，巴特在交点换轨！x ${xval}：${name} ${value}；${other} ${otherValue}。`
        : `Lisa pulls the line away. Bart ollies across at x ${xval}: ${name} ${value}; ${other} ${otherValue}.`;
    } else if (id === 'gorge' && gorge) {
      art = 'homer';
      caption = zh
        ? `“哎呀，卡兰巴！”霍默沿最陡的可见曲线跌入春田峡谷：${name}，下降 ${value}。`
        : `“Ay, caramba!” Homer falls down Springfield Gorge on the steepest visible rail: ${name}, a drop of ${value}.`;
    } else if (id === 'excellent') {
      art = 'burns-steeple';
      caption = zh
        ? `伯恩斯：“太妙了。”按${costTitle(zh)}（自有 · 超大规模云厂商批量采购）比较，${name} 最低：${value}。`
        : `Burns: “Excellent.” Lowest ${costTitle(zh)} at hyperscaler volume: ${name}, ${value}.`;
    } else if (id === 'board-swap' && tied) {
      art = 'bart-leap';
      caption = zh
        ? `“别大惊小怪，老兄！”莉萨偷走滑板，巴特从 ${label(tied[0])} 跳到 ${name}；两点并发同为 ${countReading(raw, zh)}。`
        : `“Don’t have a cow, man!” Lisa steals the board. Bart jumps from ${label(tied[0])} to ${name}; both marks tie at conc ${countReading(raw, zh)}.`;
    } else if (id === 'hamster') {
      if (!previous || !finite(previous.row?.y)) return;
      art = 'hamster-fair';
      caption = zh
        ? `莉萨的仓鼠对巴特：本次固定点 ${name} ${print(point.row.y)} 减上次 ${label(previous)} ${print(previous.row.y)}，差 ${value}。`
        : `Lisa’s hamster vs. Bart: this reading (${name}, ${print(point.row.y)}) minus the last (${label(previous)}, ${print(previous.row.y)}) is ${value}.`;
    } else if (id === 'phone') {
      const panel =
        svg.closest('figure')?.querySelector<HTMLElement>('[data-testid="point-details-panel"]') ??
        document.querySelector<HTMLElement>('[data-testid="point-details-panel"]');
      if (!panel?.checkVisibility()) return;
      art = 'prank-line';
      caption = zh
        ? `巴特：“阿尔·科霍利克在吗？是 ${name} 打来的。”莫：“等我逮住你这小子！固定点是 ${value}。”`
        : `Bart: “Al Coholic? ${name} calling.” Moe: “When I catch you, punk! That pin reads ${value}.”`;
    } else return;
    clear();
    stage.dataset.reading = id;
    layer.dataset.reading = id;
    Object.assign(stage.dataset, {
      hw: point.hw,
      raw: String(raw),
      median: String(median),
      unit,
      anchorX: String(point.x),
      anchorY: String(point.y),
    });
    stage.hidden = false;
    stage.dataset.startedAt = String(performance.now());
    const img = document.createElement('img');
    img.alt = '';
    img.draggable = false;
    img.dataset.picture = art;
    if (id === 'sling') img.dataset.pixel = '';
    img.src = `${ART}${art}.webp`;
    stage.append(img);
    const h =
      id === 'sling'
        ? short
          ? 58
          : 116
        : id === 'excellent'
          ? short
            ? 64
            : 114
          : short
            ? 50
            : 76;
    const w =
      id === 'sling'
        ? (h * 45) / 58
        : id === 'excellent'
          ? (h * 200) / 240
          : id === 'learnding'
            ? h * 0.76
            : h * 1.36;
    img.style.width = `${w}px`;
    img.style.height = `${h}px`;
    const right = point.x < grid.x + grid.w / 2;
    const ax = bound(point.x + (right ? 7 : -w - 7), 0, face.w - w);
    const ay =
      id === 'excellent' && point.y - h < grid.y
        ? bound(point.y + 6, grid.y, face.h - h)
        : bound(point.y - h, 0, face.h - h);
    img.style.transform = move(ax, ay);
    if (id === 'learnding') {
      const neighbor = layer.querySelector<HTMLElement>(
        '.sp-data-star[data-guest="nelson"]:not([hidden])',
      );
      if (neighbor) {
        const seen = neighbor.getBoundingClientRect(),
          base = layer.getBoundingClientRect();
        const left = seen.left - base.left,
          rightEdge = seen.right - base.left;
        const candidates = [point.x + 7, point.x - w - 7, rightEdge + 4, left - w - 4];
        const seat = candidates
          .map((x) => bound(x, grid.x, grid.x + grid.w - w))
          .find((x) => x >= rightEdge + 2 || x + w <= left - 2);
        if (seat !== undefined)
          img.style.transform = move(seat, bound(ay, grid.y, grid.y + grid.h - h));
      }
    }
    const ring = document.createElement('i');
    ring.className = 'sp-reading-target';
    ring.style.left = `${point.x - 8}px`;
    ring.style.top = `${point.y - 8}px`;
    stage.append(ring);
    const tag = document.createElement('b');
    tag.className = 'sp-reading-tag';
    tag.dataset.spNumber = '';
    tag.textContent = value;
    stage.append(tag);
    tag.style.transform = move(
      bound(
        id === 'gorge'
          ? point.x + (right ? (short ? 49 : 90) : -tag.offsetWidth - (short ? 49 : 90))
          : point.x - tag.offsetWidth / 2,
        grid.x,
        grid.x + grid.w - tag.offsetWidth,
      ),
      id === 'excellent' && ay >= point.y
        ? bound(ay + h + 4, grid.y, grid.y + grid.h - tag.offsetHeight)
        : point.y + tag.offsetHeight + 14 < grid.y + grid.h
          ? point.y + 12
          : Math.max(grid.y, ay - tag.offsetHeight - 4),
    );
    // Costumes use the existing cast member, not a second Bart or Homer.
    // WAAPI only changes paint; the stock SVG and its scales remain untouched.
    const cast = (
      who: string,
      asset: string,
      width: number,
      height: number,
      frames: Keyframe[],
    ) => {
      const el = layer.querySelector<HTMLElement>(`[data-chart-cast="${who}"]`),
        pic = el?.querySelector('img');
      if (!el || !pic) return;
      const original = pic.getAttribute('src')!;
      el.dataset.readingActor = id;
      pic.dataset.picture = asset;
      el.style.setProperty('--sp-read-w', `${width}px`);
      el.style.setProperty('--sp-read-h', `${height}px`);
      pic.src = `${ART}${asset}.webp`;
      const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
      const poses = frames.map(({ transform, ...rest }) => {
        const m = new DOMMatrix(String(transform)),
          reflected = m.a * m.d - m.b * m.c < 0;
        const angle = Math.atan2(reflected ? -m.b : m.b, reflected ? -m.a : m.a);
        return {
          ...rest,
          translate: `${m.e}px ${m.f}px`,
          rotate: `${angle}rad`,
          scale: reflected ? '-1 1' : '1',
        };
      });
      const action = el.animate(still ? [poses.at(-1)!, poses.at(-1)!] : poses, {
        duration: 4600,
        fill: 'both',
      });
      held.push(() => {
        action.cancel();
        delete el.dataset.readingActor;
        delete pic.dataset.picture;
        pic.src = original;
      });
      return el;
    };
    const parked: Rect[] = [];
    const partner = (marks: XY[], width: number, height: number, prefer: XY) => {
      const choices = marks.flatMap((q) =>
        [-width, -width * 0.5, 0].flatMap((dx) =>
          [-height, 0].map((dy) => ({
            x: bound(q.x + dx, grid.x, grid.x + grid.w - width),
            y: bound(q.y + dy, grid.y, grid.y + grid.h - height),
            w: width,
            h: height,
          })),
        ),
      );
      const score = (a: Rect) =>
        parked.reduce((n, b) => n + collision(a, b), 0) * 1000 +
        Math.hypot(a.x + width / 2 - prefer.x, a.y + height - prefer.y);
      const best = choices.reduce((a, b) => (score(a) <= score(b) ? a : b));
      parked.push(best);
      return move(best.x, best.y);
    };
    if (id === 'sling') {
      img.remove();
      const H = short ? 58 : 174,
        W = (H * 45) / 58;
      let launchX = bound(
        point.x + (right ? 1 : -1) * (short ? 52 : 112),
        grid.x + 2,
        grid.x + grid.w - W - 2,
      );
      let launchY = bound(point.y - H - (short ? 12 : 20), grid.y + 2, grid.y + grid.h - H - 2);
      {
        const origin = svg.getBoundingClientRect();
        const notices = [
          ...svg.querySelectorAll('.known-issue-annotation rect,.known-issue-dismiss'),
        ]
          .map((el) => el.getBoundingClientRect())
          .map((r) => ({
            x: r.left - origin.left,
            y: r.top - origin.top,
            w: r.width,
            h: r.height,
          }));
        let best = Infinity;
        const home = { x: launchX + W / 2, y: launchY + H };
        for (const q of [...rows, ...plot.lines.flatMap((line) => line.guide)]) {
          if (q.x < grid.x || q.x > grid.x + grid.w || q.y < grid.y || q.y > grid.y + grid.h)
            continue;
          const x = bound(q.x - W / 2, grid.x + 2, grid.x + grid.w - W - 2),
            y = q.y - H;
          if (y < grid.y + 2 || y + H > grid.y + grid.h - 2) continue;
          const ink = notices.reduce((sum, r) => sum + collision({ x, y, w: W, h: H }, r), 0);
          const d = 10000 * ink + Math.hypot(q.x - home.x, q.y - home.y);
          if (d < best) {
            best = d;
            launchX = x;
            launchY = y;
          }
        }
      }
      const faceLeft = launchX + W / 2 > point.x;
      const pose = move(launchX, launchY) + (faceLeft ? ' scaleX(-1)' : '');
      parked.push({ x: launchX, y: launchY, w: W, h: H });
      cast('bart', art, W, H, [{ transform: pose }, { transform: pose }]);
      const stone = document.createElement('i');
      stone.className = 'sp-sling-stone';
      stage.append(stone);
      const start = { x: launchX + W * (faceLeft ? 0.1 : 0.9), y: launchY + H * 0.31 };
      if (matchMedia('(prefers-reduced-motion:reduce)').matches) {
        stone.style.transform = move(point.x - 5, point.y - 5);
      } else {
        const arc = Array.from({ length: 19 }, (_, i) => {
          const t = i / 18;
          return {
            transform: move(
              start.x + (point.x - start.x) * t - 5,
              start.y + (point.y - start.y) * t - 5 - Math.sin(Math.PI * t) * (short ? 28 : 56),
            ),
            offset: t * 0.54,
          };
        });
        stone.animate([...arc, { ...arc.at(-1)!, offset: 1 }], {
          duration: 2200,
          iterations: 2,
          fill: 'both',
        });
      }
      window.dispatchEvent(new CustomEvent('sp-chart-voice', { detail: 'shorts' }));
    }
    if (id === 'crossing' && cross) {
      window.dispatchEvent(new CustomEvent('sp-chart-voice', { detail: 'cowabunga' }));
      img.remove();
      const H = short ? 56 : 90,
        W = (H * 37) / 57;
      const noticeRects = [...svg.querySelectorAll('.known-issue-annotation rect')].map((el) => {
        const n = el.getBoundingClientRect();
        const r = svg.getBoundingClientRect();
        return { x: n.left - r.left, y: n.top - r.top, w: n.width, h: n.height };
      });
      const board = (q: XY, lift = 0) => {
        const x = bound(q.x - W * 0.48, grid.x, grid.x + grid.w - W);
        let y = bound(q.y - H - lift, grid.y, grid.y + grid.h - H);
        // On the approach the board can hang below the rail instead of letting
        // the stock accuracy banner erase the rider's head.
        for (const n of noticeRects)
          if (collision({ x, y, w: W, h: H }, n))
            y = bound(n.y + n.h + 4, grid.y, grid.y + grid.h - H);
        return move(x, y);
      };
      const frames: Keyframe[] = [
        { transform: board(cross.inlet[0]), offset: 0 },
        ...cross.inlet.map((q, i) => ({
          transform: board(q, Math.max(0, i - 7) * (short ? 3 : 6)),
          offset: 0.19 + i * 0.024,
        })),
        ...cross.outlet.map((q, i) => ({
          transform: board(q, Math.max(0, 3 - i) * (short ? 3 : 6)),
          offset: 0.46 + i * 0.031,
        })),
        { transform: board(cross.outlet.at(-1)!), offset: 1 },
      ];
      cast('bart', 'bart-carry', W, H, frames);
      parked.push(...footprint(frames, W, H));
      const rail =
        plot.lines
          .find((l) => l.hardware === cross.second.name)
          ?.guide.filter(
            (q) =>
              q.x >= grid.x && q.x <= grid.x + grid.w && q.y >= grid.y && q.y <= grid.y + grid.h,
          ) ?? [];
      const lisa = partner([cross.lisa, ...rail], H * 0.67, H, cross.lisa);
      cast('lisa', 'lisa-toll', H * 0.67, H, [{ transform: lisa }, { transform: lisa }]);
      stage.dataset.other = cross.second.name;
      stage.dataset.xReading = String(point.row.x);
      stage.dataset.inlet = JSON.stringify(cross.inlet);
      stage.dataset.outlet = JSON.stringify(cross.outlet);
      const cord = document.createElement('i');
      cord.className = 'sp-chalk-cord';
      stage.append(cord);
      const hand = { x: parked.at(-1)!.x + H * 0.22, y: parked.at(-1)!.y + H * 0.52 },
        dx = cross.lisa.x - hand.x,
        dy = cross.lisa.y - hand.y;
      cord.style.width = `${Math.hypot(dx, dy)}px`;
      cord.style.transform = `${move(hand.x, hand.y)} rotate(${Math.atan2(dy, dx)}rad)`;
    }
    if (id === 'gorge' && gorge) {
      img.remove();
      const H = short ? 48 : 89,
        W = H * 1.82;
      const middle = gorge.clipped[Math.floor(gorge.clipped.length / 2)];
      const panel = document.createElement('img');
      panel.alt = '';
      panel.src = `${ART}gorge.webp`;
      panel.className = 'sp-gorge-inset';
      layer.prepend(panel);
      held.push(() => panel.remove());
      const pw = short ? 83 : 158,
        ph = pw * 0.57;
      Object.assign(panel.style, {
        width: `${pw}px`,
        height: `${ph}px`,
        transform: move(
          bound(middle.x - pw * 0.42, grid.x, grid.x + grid.w - pw),
          bound(middle.y - ph * 0.4, grid.y, grid.y + grid.h - ph),
        ),
      });
      const feet = (q: XY, rot: number) =>
        `${move(
          bound(q.x - W / 2, 0, face.w - W),
          bound(q.y - H / 2, 0, face.h - H),
        )} rotate(${rot}deg)`;
      // Land on the last rail mark with the whole costume on the inward
      // side, instead of freezing a rotated body across the axis boundary.
      const landing = gorge.clipped.at(-1)!;
      const landed = move(
        bound(landing.x - W / 2, grid.x + 3, grid.x + grid.w - W - 3),
        bound(landing.y - H * 0.8, grid.y + 3, grid.y + grid.h - H - 3),
      );
      cast('homer', 'gorge-fall', W, H, [
        ...gorge.clipped.map((q, i) => ({
          transform: feet(q, -19 + (188 * i) / (gorge.clipped.length - 1)),
          offset: (i / (gorge.clipped.length - 1)) * 0.84,
        })),
        { transform: landed, offset: 0.9 },
        { transform: landed, offset: 1 },
      ]);
      window.dispatchEvent(new CustomEvent('sp-chart-voice', { detail: 'ay-caramba' }));
    }
    if (id === 'board-swap' && tied) {
      img.remove();
      const [a, b] = tied,
        H = short ? 55 : 90,
        W = (H * 32) / 45;
      const at = (q: XY, lift = 0) =>
        move(bound(q.x - W / 2, 0, face.w - W), bound(q.y - H - lift, 0, face.h - H));
      const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const frames = [
        { transform: at(a) },
        { transform: at(a), offset: 0.25 },
        { transform: at(middle, short ? 42 : 80), offset: 0.45 },
        { transform: at(b), offset: 0.68 },
        { transform: at(b) },
      ];
      cast('bart', 'bart-leap', W, H, frames);
      parked.push(...footprint(frames, W, H));
      const lisa = partner([a, ...rows.filter((p) => p.hw === a.hw)], H * 0.67, H, a);
      cast('lisa', 'lisa-toll', H * 0.67, H, [{ transform: lisa }, { transform: lisa }]);
      const board = document.createElement('img');
      board.alt = '';
      board.dataset.picture = 'loose-board';
      board.src = `${ART}loose-board.webp`;
      board.style.width = `${short ? 46 : 74}px`;
      board.style.height = `${short ? 26 : 30}px`;
      stage.append(board);
      const feet = move(a.x - W / 2, a.y - 11);
      board.animate(
        [
          { transform: feet },
          { transform: feet, offset: 0.23 },
          { transform: `${lisa} translateY(${H * 0.6}px) rotate(-22deg)`, offset: 0.55 },
          { transform: `${lisa} translateY(${H * 0.6}px) rotate(-22deg)` },
        ],
        { duration: 4600, fill: 'both' },
      );
      stage.dataset.other = a.hw;
    }
    if (id === 'phone') {
      // Keep the portrait on the chart, not on the native panel's title or close action.
      const panel = document.querySelector<HTMLElement>('[data-testid="point-details-panel"]');
      if (panel) {
        const portrait = document.createElement('img');
        portrait.alt = '';
        portrait.className = 'sp-phone-portrait no-export';
        portrait.src = img.src;
        const bottom =
          Math.min(
            grid.y + grid.h,
            panel.getBoundingClientRect().top - layer.getBoundingClientRect().top,
          ) - 27;
        portrait.style.left = `${bound(point.x - 15, grid.x, grid.x + grid.w - 30)}px`;
        portrait.style.top = `${bound(point.y + 20, grid.y, bottom)}px`;
        layer.append(portrait);
        sheetPic = portrait;
      }
    }
    if (parked.length > 0) {
      const tw = tag.offsetWidth,
        th = tag.offsetHeight;
      let best = { x: grid.x, y: grid.y },
        low = Infinity;
      for (let y = grid.y; y <= grid.y + grid.h - th; y += 6)
        for (let x = grid.x; x <= grid.x + grid.w - tw; x += 6) {
          const score =
            parked.reduce((n, b) => n + collision({ x, y, w: tw, h: th }, b), 0) * 1000 +
            Math.hypot(x + tw / 2 - point.x, y + th / 2 - point.y);
          if (score < low) {
            low = score;
            best = { x, y };
          }
        }
      tag.style.transform = move(best.x, best.y);
    }
    if (
      id === 'gorge' ||
      id === 'excellent' ||
      id === 'sling' ||
      id === 'phone' ||
      id === 'hamster'
    )
      seatSceneLabel(svg, layer, stage, tag, grid, point, plot, held);
    const slot = ticker();
    if (slot) {
      air(slot, caption);
      slot.dataset.moment = id;
    }
    if (id === 'phone')
      window.dispatchEvent(new CustomEvent('sp-phone-dialogue', { detail: { name, value } }));
    if (id === 'phone' || id === 'hamster')
      window.dispatchEvent(new CustomEvent('sp-compact-reading', { detail: { id, value } }));
    placeCaptions(svg);
    window.dispatchEvent(new Event('sp-number-seat'));
    end = window.setTimeout(clear, 5700);
    return true;
  };
  return {
    play,
    clear,
    dispose() {
      clear();
      stage.remove();
    },
  };
}
