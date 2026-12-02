/** The pinned panel's formatHoverValue precision, kept in the theme chunk so Home
 * does not import the inference route and its hardware registry. */
export function panelNumber(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (a >= 1e4) return `${(n / 1e3).toFixed(1)}K`;
  if (a >= 100) return n.toFixed(0);
  if (a >= 10) return n.toFixed(1);
  return String(Number(n.toFixed(2)));
}
export function filmRunLabel(hw: string, precision: string, conc: number, zh: boolean): string {
  const labels = [
    ...document.querySelectorAll<HTMLLabelElement>('[data-testid="chart-legend"] label'),
  ];
  const label = labels.find((l) => l.htmlFor.endsWith(`-${hw}`))?.textContent?.trim();
  return `${label || hw.replaceAll('_', ' ')} · ${precision.toUpperCase()} · ${zh ? '并发' : 'conc'} ${conc}`;
}
