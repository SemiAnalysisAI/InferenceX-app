export interface OnionChartContext {
  model: string;
  isl: number;
  osl: number;
  benchmarkType: string;
  precisions: string[];
  xField: string;
  yMetricKey: string;
  datePickerText: string;
  urlRunDate: string;
  uniformSliceDate: string;
  /** The address-bar settings the onion rebuild reads, so a change to them rebuilds it. */
  transformKey: string;
}

export interface OnionConfigPoint {
  configKey: string;
  baseSeriesKey: string;
  hwKey: string;
  precision: string;
  conc: number;
  rawX: number;
  rawY: number;
  actualDate: string;
}

export interface OnionStockSnapshot {
  status: 'idle' | 'loading' | 'no-earlier-date' | 'ready';
  model: string;
  selectedDate: string;
  prevDate: string;
  curByConfig: ReadonlyMap<string, OnionConfigPoint>;
  prevByConfig: ReadonlyMap<string, OnionConfigPoint>;
}

const EMPTY_MAP: ReadonlyMap<string, OnionConfigPoint> = new Map();

let currentContext: OnionChartContext | null = null;
const contextListeners = new Set<() => void>();

let currentSnapshot: OnionStockSnapshot = {
  status: 'idle',
  model: '',
  selectedDate: '',
  prevDate: '',
  curByConfig: EMPTY_MAP,
  prevByConfig: EMPTY_MAP,
};
const snapshotListeners = new Set<() => void>();

function sameArray(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

export function makeOnionConfigKey(hwKey: string, precision: string, conc: number | null) {
  return `${hwKey}|${precision.toUpperCase()}|${conc ?? -1}`;
}

export function publishOnionChartContext(next: OnionChartContext | null) {
  if (
    currentContext &&
    next &&
    currentContext.model === next.model &&
    currentContext.isl === next.isl &&
    currentContext.osl === next.osl &&
    currentContext.benchmarkType === next.benchmarkType &&
    sameArray(currentContext.precisions, next.precisions) &&
    currentContext.xField === next.xField &&
    currentContext.yMetricKey === next.yMetricKey &&
    currentContext.datePickerText === next.datePickerText &&
    currentContext.urlRunDate === next.urlRunDate &&
    currentContext.uniformSliceDate === next.uniformSliceDate &&
    currentContext.transformKey === next.transformKey
  ) {
    return;
  }
  if (!currentContext && !next) return;
  currentContext = next;
  for (const listener of contextListeners) listener();
}

export function getOnionChartContext(): OnionChartContext | null {
  return currentContext;
}

export function subscribeOnionChartContext(listener: () => void): () => void {
  contextListeners.add(listener);
  return () => {
    contextListeners.delete(listener);
  };
}

export function publishOnionStockSnapshot(next: OnionStockSnapshot) {
  currentSnapshot = next;
  for (const listener of snapshotListeners) listener();
}

export function getOnionStockSnapshot(): OnionStockSnapshot {
  return currentSnapshot;
}

export function subscribeOnionStockSnapshot(listener: () => void): () => void {
  snapshotListeners.add(listener);
  return () => {
    snapshotListeners.delete(listener);
  };
}

// The onion bridge fetches run history, so it mounts only while the onion skin tool is on.
let onionToolActive = false;
const toolListeners = new Set<() => void>();

export function setOnionToolActive(active: boolean) {
  if (onionToolActive === active) return;
  onionToolActive = active;
  for (const listener of toolListeners) listener();
}

export function isOnionToolActive(): boolean {
  return onionToolActive;
}

export function subscribeOnionToolActive(listener: () => void): () => void {
  toolListeners.add(listener);
  return () => {
    toolListeners.delete(listener);
  };
}

/**
 * Whether a run rebuilt from history carries the same x and y the chart plots for it. The rebuild
 * follows stock's transform with the settings in the address bar, but page-only inputs such as
 * custom costs change the plotted values without leaving a trace there.
 */
export function matchesPlotted(entry: OnionConfigPoint, plottedX: number, plottedY: number) {
  return sameValue(entry.rawX, plottedX) && sameValue(entry.rawY, plottedY);
}

/** Equal up to float noise from summing the same inputs in a different order. */
function sameValue(rebuilt: number, plotted: number) {
  return Math.abs(rebuilt - plotted) <= Math.max(1e-9, Math.abs(plotted) * 1e-6);
}
