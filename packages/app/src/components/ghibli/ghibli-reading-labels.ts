/** The y-axis metric's config key (`y_…`), as the stock selector holds it. The pinned panel's
 * printer, formatHoverValue, takes this key to print power in watts. */
export function yMetricKey(): string | undefined {
  const value = document.querySelector<HTMLElement>('[data-testid="yaxis-metric-selector"]')
    ?.dataset.value;
  if (!value) return undefined;
  return value.startsWith('y_') ? value : `y_${value}`;
}

export function filmRunLabel(hw: string, precision: string, conc: number, zh: boolean): string {
  const labels = [
    ...document.querySelectorAll<HTMLLabelElement>('[data-testid="chart-legend"] label'),
  ];
  const label = labels.find((l) => l.htmlFor.endsWith(`-${hw}`))?.textContent?.trim();
  return `${label || hw.replaceAll('_', ' ')} · ${precision.toUpperCase()} · ${zh ? '并发' : 'conc'} ${conc}`;
}
