import { setAttrIfChanged, setStyleIfChanged } from '../chart-update';

/** Keep the original stroke (including gradient URLs) intact for palette changes and reset. */
export function setCurveNeon(path: SVGPathElement, enabled: boolean, baseColor: string): void {
  setStyleIfChanged(path, '--neon-base', enabled ? baseColor : '');
  setAttrIfChanged(path, 'data-neon', enabled ? 'true' : null);
}
