import type { CostProvider, GPUDataPoint, InterpolatedResult } from './types';

export function paretoFrontUpperLeft<T>(
  points: T[],
  getX: (p: T) => number,
  getY: (p: T) => number,
): T[] {
  const n = points.length;
  if (n === 0) return [];

  const xs: number[] = [];
  const ys: number[] = [];
  const order: number[] = [];
  for (let i = 0; i < n; i++) {
    xs.push(getX(points[i]));
    ys.push(getY(points[i]));
    // A point with a NaN coordinate is not comparable, so it is never on the front.
    if (!Number.isNaN(xs[i]) && !Number.isNaN(ys[i])) order.push(i);
  }
  // Comparisons, not subtraction: Infinity - Infinity is NaN, which makes the sort order engine-defined.
  if (order.length > 32) {
    order.sort((a, b) =>
      xs[a] === xs[b] ? (ys[a] === ys[b] ? 0 : ys[a] > ys[b] ? -1 : 1) : xs[a] < xs[b] ? -1 : 1,
    );
  } else {
    for (let i = 1; i < order.length; i++) {
      const current = order[i];
      const cx = xs[current];
      const cy = ys[current];
      let j = i - 1;
      while (j >= 0) {
        const prev = order[j];
        if (!(cx === xs[prev] ? ys[prev] < cy : cx < xs[prev])) break;
        order[j + 1] = prev;
        j--;
      }
      order[j + 1] = current;
    }
  }

  const front: number[] = [];

  for (const i of order) {
    const px = xs[i];
    const py = ys[i];

    if (front.length > 0 && xs[front.at(-1)!] === px) {
      if (py > ys[front.at(-1)!]) {
        front[front.length - 1] = i;
      }
      continue;
    }

    while (front.length > 0 && py >= ys[front.at(-1)!]) {
      front.pop();
    }
    front.push(i);
  }

  return front.map((i) => points[i]);
}

export function sign(x: number): number {
  return x < 0 ? -1 : 1;
}

export function monotoneSlopes(xs: number[], ys: number[]): number[] {
  const n = xs.length;
  if (n < 2) return n === 1 ? [0] : [];

  const h: number[] = [];
  const s: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const hi = xs[i + 1] - xs[i];
    h.push(hi);
    s.push(hi === 0 ? 0 : (ys[i + 1] - ys[i]) / hi);
  }

  const m = xs.map(() => 0);
  for (let i = 1; i < n - 1; i++) {
    const s0 = s[i - 1];
    const s1 = s[i];
    const h0 = h[i - 1];
    const h1 = h[i];
    const p = (s0 * h1 + s1 * h0) / (h0 + h1);
    m[i] = (sign(s0) + sign(s1)) * Math.min(Math.abs(s0), Math.abs(s1), 0.5 * Math.abs(p)) || 0;
  }

  m[0] = h[0] ? (3 * s[0] - m[1]) / 2 : m[1];
  m[n - 1] = h[n - 2] ? (3 * s[n - 2] - m[n - 2]) / 2 : m[n - 2];

  return m;
}

/** Whole-number targets inside the measured range, or the one below it when it holds none. */
export function wholeInteractivityRange(min: number, max: number): { min: number; max: number } {
  const top = Math.floor(max);
  return { min: Math.min(Math.ceil(min), top), max: top };
}

/** Interactivity span the target slider covers, or null when nothing is measured. */
export function measuredInteractivityRange(
  points: readonly { interactivity: number }[],
): { min: number; max: number } | null {
  if (points.length === 0) return null;
  let min = Infinity;
  let max = -Infinity;
  for (const { interactivity } of points) {
    if (interactivity < min) min = interactivity;
    if (interactivity > max) max = interactivity;
  }
  return wholeInteractivityRange(min, max);
}

export function hermiteInterpolate(
  xs: number[],
  ys: number[],
  m: number[],
  targetX: number,
): number {
  const n = xs.length;
  if (n === 0) return 0;
  if (n === 1) return ys[0];

  if (targetX <= xs[0]) return ys[0];
  if (targetX >= xs[n - 1]) return ys[n - 1];

  let lo = 0;
  let hi = n - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= targetX) lo = mid;
    else hi = mid;
  }

  const hh = xs[hi] - xs[lo];
  if (hh === 0) return ys[lo];

  const t = (targetX - xs[lo]) / hh;
  const t2 = t * t;
  const t3 = t2 * t;

  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;

  return h00 * ys[lo] + h10 * hh * m[lo] + h01 * ys[hi] + h11 * hh * m[hi];
}

/** A mixed-hardware point one of whose chips publishes no rate on the tier: cost 0. */
const unpricedMixed = (p: GPUDataPoint, costProvider: CostProvider) =>
  p.deploymentSpecs !== undefined && !(p.deploymentSpecs[costProvider] > 0);

/**
 * The points a cost cap may select from. A mixed-hardware point with a pool that has no
 * published rate stores its cost as 0; it has no cost to fit under a cap, so it must
 * neither count as free nor shadow a priced point on the frontier. Callers size the
 * capped result from these same points. Returns `points` itself when none is dropped.
 */
export function costEligiblePoints(
  points: GPUDataPoint[],
  costProvider: CostProvider,
): GPUDataPoint[] {
  const unpriced = (p: GPUDataPoint) => unpricedMixed(p, costProvider);
  return points.some(unpriced) ? points.filter((p) => !unpriced(p)) : points;
}

/**
 * The points a cost cap is solved and sized on.
 *
 * Normally every cost-eligible point: one hourly rate lies behind the whole curve, so
 * cost falls as throughput rises and the throughput frontier is also the cost frontier.
 * Mixed-hardware points whose pools are in different ratios have different hourly rates,
 * so a point can be dominated on throughput and still be the only one under the cap, and
 * there is no deployment between two of them to interpolate to. For such a group the
 * candidates are the measured points that fit the cap themselves, which makes the answer
 * the furthest affordable measured configuration. Callers must size the capped result
 * from the returned points.
 */
export function costCapPoints(
  points: GPUDataPoint[],
  targetCost: number,
  costProvider: CostProvider,
  costType: 'total' | 'input' | 'output',
): GPUDataPoint[] {
  // A point with no cost of the selected type (no throughput of that type measured) says
  // nothing about the cap, so it is not a candidate either.
  const priced = costEligiblePoints(points, costProvider);
  const costed = priced.filter((p) => getCostField(p, costProvider, costType) > 0);
  const eligible = costed.length === priced.length ? priced : costed;
  const rates = eligible.map((p) => p.deploymentSpecs?.[costProvider]);
  const sameRate = rates.every((rate) =>
    rate === undefined || rates[0] === undefined
      ? rate === rates[0]
      : Math.abs(rate - rates[0]) <= 1e-9 * Math.max(rate, rates[0]),
  );
  if (sameRate) return eligible;
  return eligible.filter((p) => getCostField(p, costProvider, costType) <= targetCost);
}

export function getCostField(
  p: GPUDataPoint,
  costProvider: CostProvider,
  costType: 'total' | 'input' | 'output',
): number {
  if (costType === 'input') {
    return costProvider === 'costh' ? p.costhi : p.costri;
  }
  if (costType === 'output') {
    return costProvider === 'costh' ? p.costhOutput : p.costrOutput;
  }
  return p[costProvider];
}

export function recoverReciprocalNumerator(
  values: readonly number[],
  throughputs: readonly number[],
): number | null {
  const RELATIVE_TOLERANCE = 1e-3;
  let numerator: number | null = null;

  for (let i = 0; i < values.length; i += 1) {
    const value = values[i];
    const throughput = throughputs[i];
    if (value === undefined || throughput === undefined) continue;
    if (!(value > 0) || !(throughput > 0)) continue;

    const candidate = value * throughput;
    if (numerator === null) {
      numerator = candidate;
    } else if (Math.abs(candidate - numerator) > Math.abs(numerator) * RELATIVE_TOLERANCE) {
      return null;
    }
  }

  return numerator;
}

export function reciprocalMetricAt(numerator: number | null, throughput: number): number {
  if (numerator === null || !(throughput > 0)) return 0;
  return numerator / throughput;
}

const TYPE_THROUGHPUT = {
  total: (p: GPUDataPoint) => p.throughput,
  input: (p: GPUDataPoint) => p.inputThroughput,
  output: (p: GPUDataPoint) => p.outputThroughput,
} as const;

/**
 * The hourly rate behind one token type's cost. Rows on one chip type share a single
 * rate across all three types, recovered jointly as before. A mixed-hardware curve has
 * a different rate per type (prefill chip, decode chip, their average), so when no
 * single rate fits, each type recovers its own.
 */
function recoverCostRateFor(
  sorted: readonly GPUDataPoint[],
  costProvider: CostProvider,
  costType: 'total' | 'input' | 'output',
): number | null {
  const joint = recoverCostRate(sorted, costProvider);
  if (joint !== null || !sorted.some((p) => p.deploymentSpecs)) return joint;
  return recoverReciprocalNumerator(
    sorted.map((p) => getCostField(p, costProvider, costType)),
    sorted.map(TYPE_THROUGHPUT[costType]),
  );
}

function recoverCostRate(
  sorted: readonly GPUDataPoint[],
  costProvider: CostProvider,
): number | null {
  return recoverReciprocalNumerator(
    [
      ...sorted.map((p) => getCostField(p, costProvider, 'total')),
      ...sorted.map((p) => getCostField(p, costProvider, 'output')),
      ...sorted.map((p) => getCostField(p, costProvider, 'input')),
    ],
    [
      ...sorted.map((p) => p.throughput),
      ...sorted.map((p) => p.outputThroughput),
      ...sorted.map((p) => p.inputThroughput),
    ],
  );
}

export function maxInteractivityAtCost(
  points: GPUDataPoint[],
  targetCost: number,
  costProvider: CostProvider,
  costType: 'total' | 'input' | 'output',
): number | null {
  if (points.length === 0 || targetCost <= 0) return null;

  const frontier = paretoFrontUpperLeft(
    costCapPoints(points, targetCost, costProvider, costType),
    (p) => p.interactivity,
    (p) => p.throughput,
  );
  if (frontier.length === 0) return null;

  const getCost = (p: GPUDataPoint) => getCostField(p, costProvider, costType);
  const sorted = [...frontier].toSorted((a, b) => a.interactivity - b.interactivity);

  // Hardware with no published rate for this tier stores every cost as 0; it has no cost to
  // fit under the cap, so it is not eligible at any target.
  if (!sorted.some((p) => getCost(p) > 0)) return null;

  if (sorted.length === 1) {
    return getCost(sorted[0]) <= targetCost ? sorted[0].interactivity : null;
  }

  const xs = sorted.map((p) => p.interactivity);
  const getTput = (p: GPUDataPoint) =>
    costType === 'input'
      ? p.inputThroughput
      : costType === 'output'
        ? p.outputThroughput
        : p.throughput;
  const tputs = sorted.map(getTput);
  const costs = sorted.map(getCost);
  const rate = recoverCostRateFor(sorted, costProvider, costType);
  const ys = rate === null ? costs : tputs;
  const slopes = monotoneSlopes(xs, ys);
  const lo = Math.min(...ys);
  const hi = Math.max(...ys);
  const splineAt = (x: number) => Math.max(lo, Math.min(hi, hermiteInterpolate(xs, ys, slopes, x)));
  const costAt = (x: number) =>
    rate === null ? splineAt(x) : reciprocalMetricAt(rate, splineAt(x));

  const minX = xs[0];
  const maxX = xs.at(-1)!;

  if (costAt(maxX) <= targetCost) return maxX;

  const STEPS = 512;
  const step = (maxX - minX) / STEPS;
  let below = -1;
  for (let i = STEPS - 1; i >= 0; i--) {
    const x = minX + i * step;
    if (costAt(x) <= targetCost) {
      below = x;
      break;
    }
  }
  // Cost need not fall steadily along the curve (mixed-hardware points differ in their
  // hourly rate), so a measured point can be affordable on its own and sit between two
  // samples, above every affordable sample. Always check the measured points and keep
  // whichever is further along.
  below = Math.max(below, xs.findLast((x) => costAt(x) <= targetCost) ?? -1);
  if (below < 0) return null;

  let loX = below;
  let hiX = Math.min(below + step, maxX);
  for (let iter = 0; iter < 40; iter++) {
    const mid = (loX + hiX) / 2;
    if (costAt(mid) <= targetCost) loX = mid;
    else hiX = mid;
  }
  return loX;
}

/**
 * Lowest measured `getX`. The front drops a slower run that also delivers less, yet that run
 * shows that a target below the front was measured.
 */
export function lowestMeasured<T>(
  points: readonly T[],
  getX: (p: T) => number,
  getY: (p: T) => number,
): number {
  let lowest = Infinity;
  for (const point of points) {
    const x = getX(point);
    if (x > 0 && x < lowest && getY(point) > 0) lowest = x;
  }
  return lowest;
}

export function interpolateForGPU(
  points: GPUDataPoint[],
  targetValue: number,
  mode: 'interactivity_to_throughput' | 'throughput_to_interactivity',
  costProvider: CostProvider,
): InterpolatedResult | null {
  if (points.length === 0) return null;

  const hwKey = points[0].hwKey;

  const getInputValue = (p: GPUDataPoint) =>
    mode === 'interactivity_to_throughput' ? p.interactivity : p.throughput;
  const getOutputValue = (p: GPUDataPoint) =>
    mode === 'interactivity_to_throughput' ? p.throughput : p.interactivity;

  const frontier = paretoFrontUpperLeft(points, getInputValue, getOutputValue);
  if (frontier.length === 0) return null;

  const sorted = [...frontier].toSorted((a, b) => getInputValue(a) - getInputValue(b));

  const minInput = getInputValue(sorted[0]);
  const maxInput = getInputValue(sorted.at(-1)!);

  const clampedTarget = Math.max(minInput, Math.min(maxInput, targetValue));
  const clampedBelow = targetValue < lowestMeasured(points, getInputValue, getOutputValue);
  const clampedAbove = targetValue > maxInput;
  const clamped = clampedBelow || clampedAbove;

  if (sorted.length === 1) {
    return {
      hwKey,
      resultKey: hwKey,
      value: getOutputValue(sorted[0]),
      outputTputValue: sorted[0].outputThroughput,
      inputTputValue: sorted[0].inputThroughput,
      cost: getCostField(sorted[0], costProvider, 'total'),
      costInput: getCostField(sorted[0], costProvider, 'input'),
      costOutput: getCostField(sorted[0], costProvider, 'output'),
      tpPerMw: sorted[0].tpPerMw,
      inputTpPerMw: sorted[0].inputTpPerMw,
      outputTpPerMw: sorted[0].outputTpPerMw,
      cacheHitRate: sorted[0].cacheHitRate,
      ...(sorted[0].cacheIncomplete ? { cacheIncomplete: true } : {}),
      theoreticalCacheHitRate: sorted[0].theoreticalCacheHitRate,
      inputTokenShare: sorted[0].inputTokenShare,
      concurrency: sorted[0].concurrency,
      nearestPoints: [sorted[0]],
      clamped,
      clampedAbove,
      clampedBelow,
    };
  }

  const xs = sorted.map(getInputValue);

  const buildMetric = (extract: (p: GPUDataPoint) => number, runs = sorted) => {
    const knots = runs === sorted ? xs : runs.map(getInputValue);
    const ys = runs.map(extract);
    let lo = ys[0];
    let hi = ys[0];
    for (let i = 1; i < ys.length; i++) {
      if (ys[i] < lo) lo = ys[i];
      if (ys[i] > hi) hi = ys[i];
    }
    const slopes = monotoneSlopes(knots, ys);
    const raw = hermiteInterpolate(knots, ys, slopes, clampedTarget);
    return Math.max(lo, Math.min(hi, raw));
  };

  const value = buildMetric(getOutputValue);
  const outputTputValue = buildMetric((p) => p.outputThroughput);
  const inputTputValue = buildMetric((p) => p.inputThroughput);

  let nearestPoints: GPUDataPoint[];
  let nearestShare = 0;
  if (clampedTarget <= minInput) {
    nearestPoints = [sorted[0]];
  } else if (clampedTarget >= maxInput) {
    nearestPoints = [sorted.at(-1)!];
  } else {
    let lowerIdx = 0;
    for (let i = 0; i < sorted.length - 1; i++) {
      if (getInputValue(sorted[i]) <= clampedTarget) lowerIdx = i;
    }
    nearestPoints = [sorted[lowerIdx], sorted[lowerIdx + 1]];
    const from = getInputValue(nearestPoints[0]);
    const span = getInputValue(nearestPoints[1]) - from;
    nearestShare = span > 0 ? (clampedTarget - from) / span : 0;
  }
  const totalTputAtTarget = mode === 'interactivity_to_throughput' ? value : clampedTarget;
  const costAt = (costType: 'total' | 'input' | 'output', throughput: number) => {
    const rate = recoverCostRateFor(sorted, costProvider, costType);
    if (rate !== null) return reciprocalMetricAt(rate, throughput);
    if (!nearestPoints.every((p) => p.deploymentSpecs)) {
      return buildMetric((p) => getCostField(p, costProvider, costType));
    }
    // Mixed points in different pool ratios have different hourly rates: the rate follows
    // the result between its two points, as fleet sizing does, over its own throughput.
    const [lower, upper] = [nearestPoints[0], nearestPoints.at(-1)!].map(
      (p) => getCostField(p, costProvider, costType) * TYPE_THROUGHPUT[costType](p),
    );
    return reciprocalMetricAt(lower + (upper - lower) * nearestShare, throughput);
  };

  // Only the runs the result draws on can leave it without a cost or a cache rate.
  const drawnOn = nearestShare > 0 ? nearestPoints : nearestPoints.slice(0, 1);
  // A mixed-hardware point whose tier is unpublished has no cost, and neither does a
  // result that draws on it: a priced neighbour's rate must not price it.
  const priced = !drawnOn.some((p) => unpricedMixed(p, costProvider));
  const cost = priced ? costAt('total', totalTputAtTarget) : 0;
  const costInput = priced ? costAt('input', inputTputValue) : 0;
  const costOutput = priced ? costAt('output', outputTputValue) : 0;

  const tpPerMw = buildMetric((p) => p.tpPerMw);
  const inputTpPerMw = buildMetric((p) => p.inputTpPerMw);
  const outputTpPerMw = buildMetric((p) => p.outputTpPerMw);
  const concurrency = Math.round(buildMetric((p) => p.concurrency));

  const buildRate = (key: 'cacheHitRate' | 'theoreticalCacheHitRate' | 'inputTokenShare') => {
    const measured = (p: GPUDataPoint) => typeof p[key] === 'number';
    return drawnOn.every(measured)
      ? buildMetric((p) => p[key]!, sorted.every(measured) ? sorted : sorted.filter(measured))
      : undefined;
  };

  return {
    hwKey,
    resultKey: hwKey,
    value,
    outputTputValue,
    inputTputValue,
    cost,
    costInput,
    costOutput,
    tpPerMw,
    inputTpPerMw,
    outputTpPerMw,
    cacheHitRate: buildRate('cacheHitRate'),
    ...(drawnOn.some((p) => p.cacheIncomplete) ? { cacheIncomplete: true } : {}),
    theoreticalCacheHitRate: buildRate('theoreticalCacheHitRate'),
    inputTokenShare: buildRate('inputTokenShare'),
    concurrency,
    nearestPoints,
    nearestShare,
    clamped,
    clampedAbove,
    clampedBelow,
  };
}
