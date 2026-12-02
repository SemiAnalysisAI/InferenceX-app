/**
 * The theme's type for the page's own text arrives after the page has painted (the stock face first, the theme's
 * faces once they have loaded). Swapping faces re-wraps text, so the swap is made only where it moves nothing:
 * with every face loaded, the type is switched on for the whole page in one task, each stock text block is measured
 * before and after, and a block whose lines or box would change keeps the stock face. No frame is painted between
 * the measuring and the switch.
 */

const FACES = [
  '600 18px CsgoDisplay',
  '700 18px CsgoDisplay',
  '400 16px CsgoBody',
  '600 16px CsgoBody',
];

const BLOCKS = [
  'h1',
  'h2',
  'h3',
  'h4',
  'p',
  'li',
  'dt',
  'dd',
  'figcaption',
  'blockquote',
  'summary',
  "[data-slot='card-title']",
  "[data-slot='card-description']",
  "[data-testid='unofficial-domain-notice']",
].join(',');

interface Box {
  el: HTMLElement;
  top: number;
  height: number;
  lines: number;
}

function linesOf(el: HTMLElement): number {
  const range = document.createRange();
  range.selectNodeContents(el);
  const tops = new Set<number>();
  for (const rect of range.getClientRects())
    if (rect.width > 0 && rect.height > 0) tops.add(Math.round(rect.top));
  return tops.size;
}

function read(list: HTMLElement[]): Box[] {
  const y = window.scrollY;
  return list.map((el) => {
    const rect = el.getBoundingClientRect();
    return { el, top: rect.top + y, height: rect.height, lines: linesOf(el) };
  });
}

function candidates(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(BLOCKS)].filter(
    (el) =>
      el.textContent !== null &&
      el.textContent.trim().length > 0 &&
      !el.closest('svg, [aria-hidden="true"], .csgo-board, [class*="csgo-"]') &&
      el.getClientRects().length > 0,
  );
}

/** Switches the theme's type on where it moves nothing. Returns the cleanup. */
export function settleType(): () => void {
  const root = document.documentElement;
  let stopped = false;
  const apply = () => {
    if (stopped) return;
    const list = candidates();
    const before = read(list);
    root.dataset.csgoFonts = 'on';
    for (let pass = 0; pass < 4; pass += 1) {
      const after = read(list);
      let moved = 0;
      let off = 0;
      for (const [i, now] of after.entries()) {
        const was = before[i]!;
        if (
          Math.abs(now.top - was.top) > 0.4 ||
          Math.abs(now.height - was.height) > 0.4 ||
          now.lines !== was.lines
        ) {
          off += 1;
          if (now.el.dataset.csgoKeep === undefined) {
            now.el.dataset.csgoKeep = '';
            moved += 1;
          }
        }
      }
      if (off === 0) return;
      if (moved === 0) break;
    }
    // Something still moves after four rounds: the stock type stays on the whole page.
    for (const el of list) delete el.dataset.csgoKeep;
    delete root.dataset.csgoFonts;
  };
  const ready = Promise.race([
    Promise.all(FACES.map((face) => document.fonts.load(face))),
    new Promise((resolve) => {
      window.setTimeout(resolve, 6000);
    }),
  ]);
  ready
    .then(() => {
      if (stopped) return;
      const loaded = FACES.every((face) => document.fonts.check(face));
      if (loaded) apply();
    })
    .catch(() => undefined);
  return () => {
    stopped = true;
    delete root.dataset.csgoFonts;
    for (const el of document.querySelectorAll<HTMLElement>('[data-csgo-keep]'))
      delete el.dataset.csgoKeep;
  };
}
