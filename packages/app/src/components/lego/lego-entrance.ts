/**
 * The entrance, played once when the visitor switches to the theme: bricks pour down the page
 * and click into place over the header, row by row and left to right, and the header comes
 * out from under them built. On the landing page Emmet runs across under it and the giant
 * hand presses the last brick down on the wordmark; on a page with a chart the spaceship
 * crosses the chart instead (see the caller). About four seconds, and nothing in it takes
 * pointer input.
 */
import { prefersReducedMotion } from './lego-store';

const COLORS = ['#d01012', '#ffcf00', '#0057a6', '#00963a', '#f47b20', '#ffffff'];
const IMG = '/decorative/lego/img/';

export interface LegoEntranceOptions {
  /** A chart is on the page: Emmet and the hand stay out of its way. */
  chart: boolean;
  /** A brick clicked into the header. */
  onSnap: (step: number) => void;
  /** The hand pressed the last brick down. */
  onPress: () => void;
}

/** Plays the entrance; the returned function stops it and removes everything. */
export function playLegoEntrance(options: LegoEntranceOptions): () => void {
  const header = document.querySelector('header');
  const bar = header?.getBoundingClientRect();
  if (!header || !bar || bar.width < 200 || bar.height < 24) return () => {};
  const still = prefersReducedMotion();
  const layer = document.createElement('div');
  layer.className = 'lego-entrance no-export';
  layer.dataset.legoEntrance = options.chart ? 'chart' : 'home';
  layer.setAttribute('aria-hidden', 'true');
  document.body.append(layer);
  const timers = new Set<number>();
  const later = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
  };
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const rows = 2;
  const brickHeight = Math.ceil(bar.height / rows);
  const columns = Math.max(6, Math.round(bar.width / (brickHeight * 1.9)));
  const brickWidth = bar.width / columns;
  const landing = still ? 0 : 1700;

  for (let row = rows - 1; row >= 0; row--) {
    for (let column = 0; column < columns; column++) {
      // Bottom row first, left to right; the upper row is laid half a brick over, as on a wall.
      const order = (rows - 1 - row) * columns + column;
      const brick = document.createElement('i');
      brick.style.width = `${brickWidth.toFixed(1)}px`;
      brick.style.height = `${brickHeight}px`;
      brick.style.setProperty(
        '--lego-entrance-color',
        COLORS[(column * 3 + row * 2) % COLORS.length],
      );
      const x = bar.left + column * brickWidth + (row === 0 ? -brickWidth / 2 : 0);
      const y = bar.top + row * brickHeight;
      const rest = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      brick.style.transform = rest;
      layer.append(brick);
      if (still) continue;
      const delay = (order / (rows * columns)) * landing;
      const from = `translate3d(${(x + (((order * 53) % 160) - 80)).toFixed(1)}px, ${(-brickHeight - 40 - ((order * 37) % (vh * 0.5))).toFixed(1)}px, 0) rotate(${((order * 47) % 90) - 45}deg)`;
      brick.animate(
        [
          { transform: from, opacity: 1, easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)' },
          {
            transform: `translate3d(${x.toFixed(1)}px, ${(y - 7).toFixed(1)}px, 0)`,
            offset: 0.82,
            easing: 'ease-in',
          },
          { transform: rest, opacity: 1 },
        ],
        { duration: 620, delay, fill: 'backwards' },
      );
      if (order % Math.max(1, Math.round((rows * columns) / 14)) === 0) {
        later(() => options.onSnap(order), delay + 600);
      }
    }
  }

  // The giant hand comes down on the wordmark and presses the last brick home.
  const mark = header.querySelector('a, img, svg')?.getBoundingClientRect();
  const pressX = mark ? mark.left + Math.min(mark.width, 150) * 0.5 : bar.left + 70;
  const hand = document.createElement('img');
  hand.className = 'lego-entrance-hand';
  hand.src = `${IMG}hand.webp`;
  hand.alt = '';
  hand.decoding = 'async';
  const handWidth = Math.min(190, Math.max(110, vw * 0.14));
  hand.style.width = `${handWidth}px`;
  const down = `translate3d(${(pressX - handWidth * 0.12).toFixed(1)}px, ${(bar.bottom - handWidth * 0.46).toFixed(1)}px, 0) rotate(-24deg)`;
  hand.style.transform = down;
  layer.append(hand);
  if (still) {
    later(() => options.onPress(), 300);
  } else {
    const up = `translate3d(${(pressX + handWidth * 0.5).toFixed(1)}px, ${(-handWidth * 1.1).toFixed(1)}px, 0) rotate(-24deg)`;
    hand.animate(
      [
        { transform: up, offset: 0 },
        { transform: up, offset: 0.34, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' },
        {
          transform: `translate3d(${(pressX - handWidth * 0.12).toFixed(1)}px, ${(bar.bottom - handWidth * 0.46 - 12).toFixed(1)}px, 0) rotate(-24deg)`,
          offset: 0.49,
        },
        { transform: down, offset: 0.54 },
        { transform: down, offset: 0.87, easing: 'ease-in' },
        { transform: up, offset: 1 },
      ],
      { duration: 3900, fill: 'both' },
    );
    later(() => options.onPress(), 3900 * 0.54);
  }

  // Emmet, late for work, runs the width of the page under the header.
  if (!options.chart && !still) {
    const runner = document.createElement('img');
    runner.className = 'lego-entrance-runner';
    runner.src = `${IMG}emmet-run.webp`;
    runner.alt = '';
    runner.decoding = 'async';
    const height = vw < 640 ? 84 : 132;
    runner.style.height = `${height}px`;
    layer.append(runner);
    const y = bar.bottom + 6;
    const frames: Keyframe[] = [];
    for (let step = 0; step <= 12; step++) {
      const t = step / 12;
      frames.push({
        transform: `translate3d(${(-height + (vw + height * 2) * t).toFixed(1)}px, ${(y - (step % 2) * 12).toFixed(1)}px, 0) rotate(${step % 2 ? 6 : -6}deg)`,
        offset: t,
      });
    }
    runner.animate(frames, { duration: 3300, delay: 500, fill: 'both', easing: 'linear' });
  }

  // The bricks have done their work: the header is built.
  const total = still ? 1700 : 4100;
  later(() => {
    layer.dataset.done = 'true';
  }, total - 280);
  later(() => layer.remove(), total);

  return () => {
    for (const id of timers) window.clearTimeout(id);
    timers.clear();
    layer.remove();
  };
}
