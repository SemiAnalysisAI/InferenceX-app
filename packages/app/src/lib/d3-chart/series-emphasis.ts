import { select } from 'd3';

import { setStyleIfChanged } from './chart-update';

export function emphasizeSeries<T = unknown>(
  root: Element | null,
  hovered: string | null,
  selector = '[data-line-key]',
  matches: (datum: T, mark: SVGElement, key: string) => boolean = (_, mark, key) =>
    mark.dataset.lineKey === key,
) {
  if (!root) return;
  select(root)
    .selectAll<SVGElement, T>(selector)
    .each(function (datum) {
      const dim = hovered !== null && !matches(datum, this, hovered);
      setStyleIfChanged(this, 'opacity', dim ? '0.15' : '');
    });
}
