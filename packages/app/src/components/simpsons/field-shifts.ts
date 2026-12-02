import { getHardwareConfig } from '@/lib/catalog/constants';
import { getDisplayLabel } from '@/lib/shared/utils';
import { ART } from './strings';
import { costReading, countReading, outputUnit, unitInTitle } from './stock-readings';
import { formatHoverValue } from '@/components/inference/utils/tooltipUtils';
import { air, note } from './caption-seats';
import { bound, type Dot, type Plot } from './chart-rail';

type Film = 'detention' | 'pacifier' | 'receipt' | 'arpeggio';
const cast: Record<Film, string[]> = {
  detention: ['bart-chalk'],
  pacifier: ['maggie-crawl'],
  receipt: ['burns', 'smithers'],
  arpeggio: ['lisa-sax'],
};
const valid = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
/** The automatic field reports use these same stock samples as the cast's no-parking seats. */
export function quietPoint(kind: 'pacifier' | 'receipt', rows: Dot[]) {
  let chosen: Dot | undefined,
    best = Infinity;
  for (const p of rows) {
    if (!valid(p.row?.x) || !valid(p.row?.y)) continue;
    const n = kind === 'pacifier' ? p.row.conc : p.row.tokensPerDollarH?.y;
    if (!valid(n) || n <= 0) continue;
    const cost = kind === 'pacifier' ? n : -n;
    if (cost < best || (cost === best && kind === 'pacifier' && chosen && p.x < chosen.x)) {
      chosen = p;
      best = cost;
    }
  }
  return chosen;
}
export function fieldShifts(layer: HTMLElement, current: () => Plot | null) {
  const zh = document.documentElement.lang.startsWith('zh');
  const fmt = formatHoverValue,
    compact = formatHoverValue;
  const chalk = (n: number) =>
    zh
      ? `巴特留堂：我不会把这次实测外推到并发 ${countReading(n, zh)} 以外。`
      : `Bart’s detention: I will not extrapolate past conc ${countReading(n, zh)} on this pin.`;
  const axisUnit = (axis: 'x' | 'y', p: Dot) => {
    const legend =
      layer.previousElementSibling?.querySelector(`.${axis}-axis-label`)?.textContent ?? '';
    return (
      unitInTitle(legend) ||
      (axis === 'y' && p.row?.output_tput_per_gpu === p.row?.y ? outputUnit : axis)
    );
  };
  const surface = layer.parentElement!;
  const display = surface.closest('figure');
  const desk = () => surface.previousElementSibling?.querySelector<HTMLElement>('.sp-fan-caption');
  const stage = document.createElement('div');
  stage.className = 'sp-field-shift no-export';
  stage.hidden = true;
  layer.append(stage);
  let settle = 0,
    clock = 0,
    songPaint = 0,
    lastPin: Dot | undefined,
    flag = '';
  const off = () => {
    songPaint = 0;
    clearTimeout(settle);
    clearTimeout(clock);
    stage.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    stage.hidden = true;
    stage.replaceChildren();
    delete layer.dataset.chalkWriter;
    const ticker = desk();
    if (ticker && flag && ticker.dataset.film === flag) {
      if (ticker.dataset.moment === flag) {
        ticker.textContent = '';
        delete ticker.dataset.moment;
      }
      delete ticker.dataset.film;
    }
    flag = '';
  };
  const play = (kind: Film, pinned?: Dot) => {
    const plot = current();
    if (
      !plot ||
      layer.dataset.inView !== 'yes' ||
      document.hidden ||
      matchMedia('(forced-colors:active)').matches
    )
      return;
    const rows = plot.points.filter((p) => valid(p.row?.x) && valid(p.row?.y));
    let stops: Dot[] = [];
    if (kind === 'detention') {
      const pin = pinned ?? lastPin;
      const hit =
        pin &&
        rows.find((p) => p.hw === pin.hw && p.row!.x === pin.row?.x && p.row!.y === pin.row?.y);
      if (hit && valid(hit.row?.conc)) stops = [hit];
    } else if (kind === 'pacifier' || kind === 'receipt') {
      const at = quietPoint(kind, rows);
      if (at) stops = [at];
    } else {
      const front = rows
        .filter(
          (p) =>
            !rows.some(
              (q) =>
                q.row!.x! >= p.row!.x! &&
                q.row!.y! >= p.row!.y! &&
                (q.row!.x! > p.row!.x! || q.row!.y! > p.row!.y!),
            ),
        )
        .sort((a, b) => a.row!.x! - b.row!.x!);
      const distinct = front.filter((p, i) => !i || p.row!.x !== front[i - 1].row!.x);
      if (distinct.length > 0)
        stops = [
          ...new Set([
            distinct[0],
            distinct[Math.floor((distinct.length - 1) / 2)],
            distinct.at(-1)!,
          ]),
        ];
    }
    if (stops.length === 0) return;
    off();
    flag = kind;
    if (kind === 'detention') layer.dataset.chalkWriter = 'bart';
    stage.dataset.film = kind;
    stage.replaceChildren();
    for (const id of cast[kind]) {
      const image = document.createElement('img');
      image.alt = '';
      image.src = `${ART}${id}.webp`;
      stage.append(image);
    }
    if (kind === 'arpeggio') {
      const image = stage.querySelector('img');
      if (image)
        void image
          .decode()
          .then(() =>
            requestAnimationFrame(() => {
              if (stage.contains(image) && !stage.hidden) songPaint = performance.now();
            }),
          )
          .catch(() => {});
    }
    const prop = document.createElement('b');
    stage.append(prop);
    const title = document.createElement('span');
    title.className = 'sr-only';
    stage.append(title);
    stage.hidden = false;
    stage.dataset.startedAt = String(performance.now());
    const stamp = (i: number) => {
      const p = stops[i],
        row = p.row!,
        name = getDisplayLabel(getHardwareConfig(p.hw, row.model));
      const n =
        kind === 'receipt'
          ? 1_000_000 / row.tokensPerDollarH!.y
          : kind === 'arpeggio'
            ? row.y!
            : row.conc!;
      const words =
        kind === 'detention'
          ? chalk(n)
          : kind === 'pacifier'
            ? zh
              ? `玛姬的奶嘴停靠站：${name}，最小可见并发 ${countReading(n, zh)}。`
              : `Maggie’s pacifier stop: ${name}, smallest visible conc ${countReading(n, zh)}.`
            : kind === 'receipt'
              ? zh
                ? `史密瑟斯递上账单：${name} 每百万总 token TCO 为 ${costReading(n)}，全图最低。“好极了。”`
                : `Smithers hands Burns the bill: ${name}, ${costReading(n)}, the cheapest visible run. “Excellent.”`
              : zh
                ? `莉萨的 Pareto 前沿琶音：${name}，${compact(n)} ${axisUnit('y', p)}（横轴 ${fmt(row.x!)}）。`
                : `Lisa’s frontier arpeggio: ${name}, ${compact(n)} ${axisUnit('y', p)} at ${fmt(row.x!)} ${axisUnit('x', p)}.`;
      stage.dataset.hw = p.hw;
      stage.dataset.x = String(row.x);
      stage.dataset.y = String(row.y);
      stage.dataset.value = String(n);
      stage.dataset.step = String(i);
      prop.textContent =
        kind === 'detention'
          ? zh
            ? `我不会外推到并发 ${countReading(n, zh)} 以外。`
            : `I will not extrapolate past conc ${countReading(n, zh)}.`
          : kind === 'pacifier'
            ? `${zh ? '最小并发' : 'Min conc'} ${countReading(n, zh)}`
            : kind === 'receipt'
              ? costReading(n)
              : `♫ ${compact(n)} ${axisUnit('y', p)}`;
      title.textContent = words;
      const b = plot.bounds,
        old = new DOMMatrixReadOnly(stage.style.transform || undefined);
      const x = bound(p.x - stage.offsetWidth / 2, b.x + 1, b.x + b.w - stage.offsetWidth - 1);
      const tagX =
        x + stage.offsetWidth + prop.offsetWidth <= b.x + b.w - 1
          ? x + stage.offsetWidth
          : Math.max(b.x + 1, x - prop.offsetWidth);
      prop.style.left = `${tagX - x}px`;
      prop.style.top = '';
      const y = bound(p.y - stage.offsetHeight, b.y + 1, b.y + b.h - stage.offsetHeight - 1);
      stage.style.transform = `translate(${x}px,${y}px)`;
      if ((i || kind === 'pacifier') && !matchMedia('(prefers-reduced-motion:reduce)').matches) {
        for (const image of stage.querySelectorAll('img'))
          image.animate(
            [
              {
                transform: `translate(${i ? old.e - x : Math.max(b.x, x - 38) - x}px,${i ? old.f - y : 0}px)`,
              },
              { transform: 'none' },
            ],
            { duration: 370, easing: 'ease-out' },
          );
      }
      if (kind === 'pacifier')
        settle = window.setTimeout(() => {
          const img = stage.querySelector('img');
          if (img) img.src = `${ART}maggie-sit.webp`;
        }, 400);
      if (kind === 'detention')
        window.dispatchEvent(new CustomEvent('sp-chalk-read', { detail: words }));
      // A pin keeps its own broadcast. The chalk line is physically written
      // on its existing desk board, not a second speaking balloon.
      else {
        const ticker = desk();
        if (ticker && !ticker.dataset.episodeOwner) {
          const shortBill = zh
            ? `史密瑟斯的最低账单：${name}，${costReading(n)}。伯恩斯：“好极了！”`
            : `Smithers’ lowest bill: ${costReading(n)}, ${name}. Burns: “Excellent!”`;
          air(ticker, kind === 'receipt' && innerWidth <= 600 ? shortBill : words);
          ticker.dataset.moment = kind;
          ticker.dataset.film = kind;
        }
      }
      note(words);
      clearTimeout(clock);
      clock = window.setTimeout(
        () => (i + 1 < stops.length ? stamp(i + 1) : off()),
        kind === 'arpeggio' ? 2000 : 4000,
      );
    };
    stamp(0);
  };
  const call = (e: Event) => {
    const kind = (e as CustomEvent<Film>).detail;
    if (Object.hasOwn(cast, kind)) play(kind);
    else off();
  };
  const quiet = (kind: Film) => {
    if (
      flag ||
      layer.querySelector('.sp-sibling-stunt:not([hidden])') ||
      display?.querySelector(
        ':is(.sp-guest-balloon,.sp-dispatch-card):not([hidden],[data-retired])',
      )
    )
      return;
    play(kind);
  };
  return {
    call,
    off,
    play,
    songRemaining: () =>
      flag === 'arpeggio'
        ? songPaint
          ? Math.max(0, songPaint + 1450 - performance.now())
          : 100
        : null,
    quiet,
    pin: (p?: Dot) => {
      off();
      lastPin = p;
      if (valid(p?.row?.conc))
        window.dispatchEvent(new CustomEvent('sp-chalk-read', { detail: chalk(p.row.conc) }));
    },
    dispose: () => {
      off();
      stage.remove();
    },
  };
}
