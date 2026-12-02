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
  label: string;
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
    currentContext.uniformSliceDate === next.uniformSliceDate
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
