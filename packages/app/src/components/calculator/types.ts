import type { BenchmarkRow } from '@/lib/api/api';

export type CalculatorMode = 'interactivity_to_throughput' | 'throughput_to_interactivity';

export type CostProvider = 'costh' | 'costr';

export type CostType = 'total' | 'input' | 'output';

export type BarMetric = 'throughput' | 'power' | 'cost';

export interface GPUDataPoint {
  sourceRow?: BenchmarkRow;
  hwKey: string;
  interactivity: number;
  ttft?: number;
  e2eLatency?: number;
  date?: string;
  throughput: number;
  outputThroughput: number;
  inputThroughput: number;
  cacheHitRate?: number;
  cacheIncomplete?: boolean;
  theoreticalCacheHitRate?: number;
  inputTokenShare?: number;
  concurrency: number;
  dp?: number;
  tp: number;
  precision: string;
  ep?: number;
  dp_attention?: boolean;
  disagg?: boolean;
  costh: number;
  costr: number;
  costhi: number;
  costri: number;
  costhOutput: number;
  costrOutput: number;
  tpPerMw: number;
  inputTpPerMw: number;
  outputTpPerMw: number;
  /**
   * All-in power and cost of the average chip, set only on a row whose prefill and
   * decode pools run on different chips. Absent rows use their hardware's own figures.
   */
  deploymentSpecs?: { power: number; costh: number; costr: number };
}

export interface InterpolatedResult {
  /** P90 achieved by a single qualifying run, not an interpolated target. */
  measuredInteractivity?: number;
  hwKey: string;
  resultKey: string;
  precision?: string;
  value: number;
  outputTputValue: number;
  inputTputValue: number;
  cost: number;
  costInput: number;
  costOutput: number;
  tpPerMw: number;
  inputTpPerMw: number;
  outputTpPerMw: number;
  cacheHitRate?: number;
  cacheIncomplete?: boolean;
  theoreticalCacheHitRate?: number;
  inputTokenShare?: number;
  concurrency: number;
  nearestPoints: GPUDataPoint[];
  /** Position of the result between its two `nearestPoints`, 0 at the first and 1 at the second. */
  nearestShare?: number;
  clamped?: boolean;
  clampedAbove?: boolean;
  clampedBelow?: boolean;
  isOverlay?: boolean;
  runIndex?: number;
  runLabel?: string;
  runUrl?: string;
}
