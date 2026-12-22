import { plotBounds, type PlotBounds } from '@/lib/d3-chart/plot-bounds';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const notes: string[] = [];
let sequence = 0;

export function note(line: string) {
  if (line && notes.at(-1) !== line) {
    notes.push(line);
    window.dispatchEvent(new Event('sp-chart-transcript'));
  }
}

export function mountTranscript(svg: SVGSVGElement, zh: boolean) {
  const details = document.createElement('details');
  const summary = document.createElement('summary');
  const list = document.createElement('ol');
  details.className = 'sp-chart-transcript no-export';
  summary.textContent = zh ? '第六频道 · 图表字幕记录' : 'Channel 6 · Chart transcript';
  details.append(summary, list);
  svg.closest('figure')?.after(details);
  let seen = 0;
  const sync = () => {
    while (seen < notes.length) {
      const item = document.createElement('li');
      item.textContent = notes[seen++];
      list.append(item);
    }
  };
  sync();
  window.addEventListener('sp-chart-transcript', sync);
  return () => {
    window.removeEventListener('sp-chart-transcript', sync);
    details.remove();
  };
}

export function clearTranscript() {
  notes.length = 0;
}

export const reserveCaption = () => ++sequence;

/** One physical ticker per chart, with the full uncropped read in the
 * transcript. Both existing speaker slots retain their own presentation. */
export function air(el: HTMLElement, line: string) {
  const reserved = el.parentElement?.querySelector<HTMLElement>('[data-episode-owner]');
  if (reserved && reserved !== el) {
    note(line);
    return;
  }
  for (const sibling of el.parentElement?.querySelectorAll<HTMLElement>(
    '.sp-guest-caption,.sp-fan-caption:not([data-story-copy])',
  ) ?? []) {
    if (sibling !== el) {
      sibling.textContent = '';
      sibling.removeAttribute('title');
      delete sibling.dataset.speaker;
      delete sibling.dataset.moment;
    }
  }
  el.textContent = line;
  el.title = line;
  note(line);
}

export function openCaption(el: HTMLElement, line: string, order = reserveCaption()) {
  el.dataset.order = String(order);
  delete el.dataset.retired;
  for (const other of document.querySelectorAll<HTMLElement>(
    ':is(.sp-guest-balloon,.sp-dispatch-card)[data-order]:not([hidden],[data-retired])',
  )) {
    if (other === el) continue;
    // The model change has two separate speakers: the measured peak and the
    // release-date newspaper. Keep their short caption and card in distinct seats.
    if (
      (el.dataset.guest === 'burns' && other.dataset.shot === 'grampa') ||
      (other.dataset.guest === 'burns' && el.dataset.shot === 'grampa')
    )
      continue;
    if (Number(other.dataset.order) <= order) other.dataset.retired = 'yes';
    else el.dataset.retired = 'yes';
  }
  note(line);
}

const visible = (e: Element) =>
  e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
interface Seat extends PlotBounds {
  score: number;
  overlap: number;
}

// All readings and candidates use viewport coordinates. Try boundaries of the
// actual obstacles rather than testing two sides and guessing which is free.
function seats(
  el: HTMLElement,
  area: PlotBounds,
  origin: DOMRect,
  obstacles: PlotBounds[],
  riders: PlotBounds[],
  speakers: PlotBounds[] = [],
): Seat[] {
  const w = el.offsetWidth,
    h = el.offsetHeight;
  const px = origin.left + Number(el.dataset.anchorX),
    py = origin.top + Number(el.dataset.anchorY);
  const l = area.left + 3,
    t = area.top + 3;
  const r = Math.max(l, area.right - w - 5),
    b = Math.max(t, area.bottom - h - 5);
  const xs = [px + 34, px - w - 34, px - w / 2, l, r];
  const ys = [py - h / 2, py + 14, py - h - 48, t, b, 82, innerHeight - h - 10];
  for (const q of obstacles) {
    xs.push(q.left - w - 6, q.right + 6);
    ys.push(q.top - h - 6, q.bottom + 6);
  }
  const result: Seat[] = [];
  const xx = new Set(xs.map((x) => clamp(x, l, r))),
    yy = new Set(ys.map((y) => clamp(y, t, b)));
  for (const x of xx)
    for (const y of yy) {
      // A caption may never sit on its own speaker, even if the sheet
      // leaves only a less favourable spot for the rest of the cast.
      if (speakers.some((q) => x < q.right && x + w > q.left && y < q.bottom && y + h > q.top))
        continue;
      let overlap = 0;
      for (const q of obstacles)
        overlap +=
          Math.max(0, Math.min(x + w + 3, q.right) - Math.max(x - 3, q.left)) *
          Math.max(0, Math.min(y + h + 3, q.bottom) - Math.max(y - 3, q.top));
      const clipped = Math.min(h, Math.max(0, 78 - y) + Math.max(0, y + h - innerHeight + 4));
      const pointerSide =
        el.dataset.shot === 'doh' && px > (area.left + area.right) / 2 === x + w / 2 > px;
      const riderInk = riders.reduce(
        (sum, q) =>
          sum +
          Math.max(0, Math.min(x + w, q.right) - Math.max(x, q.left)) *
            Math.max(0, Math.min(y + h, q.bottom) - Math.max(y, q.top)),
        0,
      );
      const score =
        overlap * 10000 +
        clipped * w * 200 +
        riderInk +
        Math.hypot(x + w / 2 - px, y + h / 2 - py) +
        (pointerSide ? 110 : 0);
      result.push({ left: x, top: y, right: x + w, bottom: y + h, score, overlap });
    }
  return result.sort(
    (left, right) =>
      Number(left.overlap > 0) - Number(right.overlap > 0) || left.score - right.score,
  );
}

/** Position the newest and any surviving earlier caption as a pair. A
 * dispatch actor has no box itself: measure the painted children and leave
 * room for their existing step/prop animations. Never mutate the stock tip. */
export function placeCaptions(svg: SVGSVGElement) {
  const layer = svg.parentElement?.querySelector<HTMLElement>('.sp-family-plot');
  const grid = plotBounds(svg);
  if (!layer || !grid) return;
  const captions = [
    ...layer.querySelectorAll<HTMLElement>(
      ':is(.sp-guest-balloon,.sp-dispatch-card)[data-order]:not([hidden],[data-retired],[data-docked])',
    ),
  ]
    .filter(visible)
    .sort((a, b) => Number(b.dataset.order) - Number(a.dataset.order));
  if (captions.length === 0) return;
  const origin = layer.getBoundingClientRect();
  const obstacles: PlotBounds[] = [];
  for (const node of [
    ...svg.querySelectorAll('.known-issue-annotation rect,.known-issue-dismiss'),
    ...document.querySelectorAll('[data-chart-tooltip],[data-testid="point-details-panel"]'),
    ...layer.querySelectorAll('.sp-reading-scene:not([hidden]) > :is(img,b)'),
    ...layer.querySelectorAll(
      ".sp-field-shift:not([hidden]) > :is(b,img),.sp-data-star:not([hidden]),.sp-data-star:not([hidden]) i,.sp-dispatch-player:not([hidden]) > *,.sp-family-plot[data-act^='flag-'] :is([data-chart-cast='bart'] img,[data-chart-cast='lisa'] img,[data-gag='flag'])",
    ),
  ]) {
    if (!visible(node)) continue;
    const q = node.getBoundingClientRect();
    if (q.width && q.height) {
      const pad = node.closest('.sp-dispatch-player') ? 13 : 2;
      obstacles.push({
        left: q.left - pad,
        right: q.right + pad,
        top: q.top - pad,
        bottom: q.bottom + pad,
      });
    }
  }
  const [newest, older] = captions;
  // The mark's two speakers may trade places, never borrow an axis gutter.
  // Prefer an unoccupied spot among equally safe seats, without stopping the
  // family members that continue to travel underneath the annotation layer.
  const riders = [...layer.querySelectorAll('[data-chart-cast] > img')]
    .filter(visible)
    .map((n) => n.getBoundingClientRect());
  const speakerBoxes = (e: HTMLElement) =>
    [
      ...layer.querySelectorAll(
        e.classList.contains('sp-guest-balloon')
          ? '.sp-data-star:not([hidden])'
          : '.sp-dispatch-player:not([hidden]) > :is(img,.sp-smithers)',
      ),
    ]
      .filter(visible)
      .map((n) => {
        const q = n.getBoundingClientRect();
        // Leave the whole step and tilt clear, not only its sampled frame.
        const pad = n.closest('.sp-dispatch-player') ? 16 : 2;
        return {
          left: q.left - pad,
          right: q.right + pad,
          top: q.top - pad,
          bottom: q.bottom + pad,
        };
      });
  const available = seats(newest, grid, origin, obstacles, riders, speakerBoxes(newest));
  if (available.length === 0) return;
  let first = available[0],
    second: Seat | undefined;
  if (older) {
    // Each rectangle's feasible cells are bounded by the grid and the fixed
    // obstacles. A free pair is separated horizontally or vertically, so the
    // two independently enumerated edge sets suffice. Never remeasure or
    // re-sort an entire candidate set for every possible first seat.
    const prior = seats(older, grid, origin, obstacles, riders, speakerBoxes(older)).filter(
      (s) => !s.overlap,
    );
    for (const trial of available) {
      if (trial.overlap && first.overlap === 0) break;
      const candidate = prior.find(
        (s) =>
          s.right + 5 <= trial.left ||
          trial.right + 5 <= s.left ||
          s.bottom + 5 <= trial.top ||
          trial.bottom + 5 <= s.top,
      );
      if (candidate) {
        first = trial;
        second = candidate;
        break;
      }
    }
    if (
      !second &&
      innerWidth <= 600 &&
      older.dataset.guest !== 'burns' &&
      older.dataset.shot !== 'grampa'
    )
      older.dataset.retired = 'yes';
    else
      second ??= seats(older, grid, origin, [...obstacles, first], riders, speakerBoxes(older))[0];
  }
  const move = (e: HTMLElement, s: Seat) => {
    e.style.transform = `translate(${s.left - origin.left}px,${s.top - origin.top}px)`;
  };
  move(newest, first);
  if (older && second) move(older, second);
  // A translation can need an extra line. Keep Bart at the pinned mark and
  // move only his little board to the clearest adjacent side of the writer.
  const chalk = layer.querySelector<HTMLElement>(
    '.sp-field-shift[data-film="detention"]:not([hidden])',
  );
  const board = chalk?.querySelector('b');
  if (chalk && board) {
    const a = chalk.getBoundingClientRect(),
      w = board.offsetWidth,
      h = board.offsetHeight;
    const cards = second ? [first, second] : [first];
    const covers = (x: number, y: number, q: PlotBounds) =>
      Math.max(0, Math.min(x + w + 2, q.right) - Math.max(x - 2, q.left)) *
      Math.max(0, Math.min(y + h + 2, q.bottom) - Math.max(y - 2, q.top));
    const native = [
      ...document.querySelectorAll('[data-chart-tooltip],[data-testid="point-details-panel"]'),
    ]
      .filter(visible)
      .map((n) => n.getBoundingClientRect());
    const xs = [
      a.right,
      a.left - w,
      a.left,
      ...cards.flatMap((q) => [q.left - w - 4, q.right + 4]),
    ];
    const ys = [
      a.top,
      a.bottom + 3,
      a.top - h - 3,
      ...cards.flatMap((q) => [q.top - h - 4, q.bottom + 4]),
    ];
    let best = Infinity;
    let left = 0;
    let top = 0;
    for (const xx of xs)
      for (const yy of ys) {
        const x = clamp(xx, grid.left + 2, grid.right - w - 2);
        const y = clamp(yy, grid.top + 2, grid.bottom - h - 2);
        const ink = cards.reduce((n, q) => n + covers(x, y, q), 0) + covers(x, y, a);
        const cover = native.reduce((n, q) => n + covers(x, y, q), 0);
        const d =
          ink * 1e7 +
          cover * 1e3 +
          Math.hypot(x + w / 2 - (a.left + a.width / 2), y + h / 2 - (a.top + a.height / 2));
        if (d < best) {
          best = d;
          left = x - a.left;
          top = y - a.top;
        }
      }
    board.style.left = `${left}px`;
    board.style.top = `${top}px`;
  }
}
