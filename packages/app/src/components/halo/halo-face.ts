/** The theme's face on stock chart legends and on the hint line under a plot.
 *
 *  A legend column beside a plot is as wide as its text, and the plot takes the rest of the row:
 *  a legend drawn before the face had arrived came out 14px wider (stock sans at the theme's
 *  weight), the chart fitted itself to the narrower plot, and both were laid out again when the
 *  face came in. The hint line under a plot wrapped to a second line in the same state on a narrow
 *  window and went back to one when the face came in, which moved the legend under it. The stock
 *  rows of a legend and the hint line therefore keep the weight and sans they have without the
 *  theme until the root carries data-halo-face (globals.css, halo-theme.css), and this marks the
 *  root once both weights of the face are in. A legend column that is already on the page at that
 *  moment keeps the width it has, so the plot beside it keeps its width as well, and a hint line
 *  that would lose a line keeps its height; both go back to fitting their text the next time the
 *  legend's rows change or the window is resized. The stock scenario selector, a button as wide
 *  as its text, waits for the mark in the same way. If the face does not arrive the root is not
 *  marked and nothing is held. */
const FACES = ['600 1em Industry', '700 1em Industry'];
const LEGEND = "[data-testid='chart-legend']";
const HINT = "[data-testid='chart-instructions']";
const PLOT = "svg[data-testid='d3-chart-svg']";

const besidePlot = (node: HTMLElement) => Boolean(node.previousElementSibling?.querySelector(PLOT));

/** The ancestor of a legend that sits beside the plot in one row, if the two share a row. */
function legendColumn(legend: HTMLElement): HTMLElement | null {
  for (let node: HTMLElement | null = legend; node; node = node.parentElement) {
    if (!besidePlot(node)) continue;
    const row = node.parentElement;
    return row && getComputedStyle(row).flexDirection === 'row' ? node : null;
  }
  return null;
}

export function armHaloFace(): () => void {
  const root = document.documentElement;
  const held = new Set<() => void>();
  let live = true;
  const holdColumn = (legend: HTMLElement) => {
    const column = legendColumn(legend);
    if (!column || column.style.inlineSize) return;
    column.style.inlineSize = `${column.getBoundingClientRect().width}px`;
    const rows = new MutationObserver(() => free());
    const free = () => {
      rows.disconnect();
      window.removeEventListener('resize', free);
      column.style.removeProperty('inline-size');
      held.delete(free);
    };
    rows.observe(legend.querySelector('ul') ?? legend, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    window.addEventListener('resize', free);
    held.add(free);
  };
  const holdLine = (line: HTMLElement, before: number) => {
    if (line.style.minBlockSize || line.getBoundingClientRect().height >= before) return;
    line.style.minBlockSize = `${before}px`;
    const free = () => {
      window.removeEventListener('resize', free);
      line.style.removeProperty('min-block-size');
      held.delete(free);
    };
    window.addEventListener('resize', free);
    held.add(free);
  };
  const mark = () => {
    if (!live || !FACES.every((face) => document.fonts.check(face))) return;
    for (const legend of document.querySelectorAll<HTMLElement>(LEGEND)) holdColumn(legend);
    const lines = [...document.querySelectorAll<HTMLElement>(HINT)].map(
      (line) => [line, line.getBoundingClientRect().height] as const,
    );
    root.dataset.haloFace = '';
    for (const [line, before] of lines) holdLine(line, before);
  };
  Promise.all(FACES.map((face) => document.fonts.load(face))).then(mark, mark);
  return () => {
    live = false;
    for (const free of held) free();
    delete root.dataset.haloFace;
  };
}
