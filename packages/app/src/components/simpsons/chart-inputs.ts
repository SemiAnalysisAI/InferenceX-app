import { readPlot } from './chart-rail';
import { inputFor, keepInput } from './chart-entry-input';
export { dropDetachedInput, finishInput, inputFor, wasBuffered } from './chart-entry-input';
const capture = (event: Event) => {
  const node = event.target instanceof Element ? event.target : null;
  if (
    event.type === 'click' &&
    !node?.closest(
      'button#scatter-reset-filter,button[data-testid="scatter-reset-filter"],[data-testid="chart-legend"] label,[data-testid="chart-legend"] input',
    )
  )
    return;
  if (event instanceof WheelEvent && (!event.shiftKey || event.ctrlKey)) return;
  const chart = node?.closest('figure');
  if (!node || !chart || chart.closest('[data-export-clone],[id$="-export"]')) return;
  const svg = chart.querySelector<SVGSVGElement>('svg[data-testid="d3-chart-svg"]');
  if (!svg) return;
  const keep = (input: Parameters<typeof keepInput>[1]) => keepInput(chart, input, event);
  if (chart.querySelector('.sp-family-plot[data-ready="yes"]')) return;
  if (event.type === 'click') {
    const reset = node.closest(
      'button[data-testid="scatter-reset-filter"],button#scatter-reset-filter',
    );
    if (reset && !reset.matches(':disabled')) {
      keep({ kind: 'reset', target: reset, count: readPlot(svg)?.points.length });
      return;
    }
    const label = node.closest<HTMLLabelElement>('[data-testid="chart-legend"] label');
    if (label?.control instanceof HTMLInputElement && node !== label.control) {
      keep({
        kind: 'legend',
        id: label.control.id,
        before: label.control.checked,
        points: readPlot(svg)?.points,
      });
    } else if (
      node instanceof HTMLInputElement &&
      node.closest('[data-testid="chart-legend"]') &&
      !inputFor(chart)
    ) {
      keep({ kind: 'legend', id: node.id, before: !node.checked, points: readPlot(svg)?.points });
    }
  } else if (
    svg.contains(node) &&
    ((event instanceof WheelEvent && event.shiftKey && !event.ctrlKey) ||
      (event instanceof TouchEvent && event.touches.length > 1))
  ) {
    if (inputFor(chart)?.kind === 'zoom') return;
    const points = readPlot(svg)?.points;
    if (points?.length)
      keep({ kind: 'zoom', points, transform: String(Reflect.get(svg, '__zoom')) });
  }
};
/** Installed before the optional cast chunk is requested. Only the theme reaction
 * is buffered; the native input event always continues, unmodified. */
export function watchChartInputs() {
  document.addEventListener('click', capture, { capture: true, passive: true });
  document.addEventListener('wheel', capture, { capture: true, passive: true });
  document.addEventListener('touchmove', capture, { capture: true, passive: true });
  return () => {
    document.removeEventListener('click', capture, true);
    document.removeEventListener('wheel', capture, true);
    document.removeEventListener('touchmove', capture, true);
  };
}
