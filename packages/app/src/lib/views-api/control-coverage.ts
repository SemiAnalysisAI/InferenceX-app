import type { UrlStateKey } from '@/lib/routing/url-state';

import type { ReadonlyView } from './registry';

type Control =
  | { readonly view: ReadonlyView; readonly param: string; readonly note?: string }
  | { readonly endpoint: string; readonly param: string; readonly note?: string }
  /** The data behind the control is always returned; the control only picks from it. */
  | { readonly derived: string }
  /** Drawing, labels or colors only. */
  | { readonly presentation: string };

const inference = (param: string, note?: string): Control => ({
  view: 'inference',
  param,
  ...(note ? { note } : {}),
});
const fleet = (param: string): Control => ({ view: 'fleet', param });
const profit = (param: string): Control => ({ view: 'profit-estimator-per-gigawatt', param });
const labels: Control = { presentation: 'Shows or hides labels; every point carries the fields.' };
const colors: Control = { presentation: 'Changes line colors or emphasis, not the data.' };
const legend: Control = { presentation: 'Opens or closes the chart legend, not the data.' };

/**
 * Every share-link control and the API parameter that sets the same thing, or why it has none.
 * Values are not always spelled alike: this is an audit, not a URL translator.
 */
export const CONTROL_API_COVERAGE = {
  g_model: inference('model'),
  g_rundate: inference('date'),
  g_runid: inference('runId'),
  g_tco: inference('tcoBasis'),
  g_chips: inference('chipBasis'),
  g_engine: inference('engine'),
  // Linked comparisons keep i_accelerators and i_speed outside PARAM_DEFAULTS.
  // Select the ordered pair from the rankings at readAt and use readBaseline for its ratio.
  i_seq: inference('scenario', 'The landing comparison pins agentic-traces.'),
  i_prec: inference('precisions', 'The landing comparison pins fp4.'),
  i_metric: inference(
    'metric',
    'Linked comparisons default to y_tokensPerDollarH and can select y_tokensPerDollarR or y_tpPerGpu.',
  ),
  i_costs: inference('userCosts'),
  i_revenue: inference('priceSource'),
  i_pctl: inference('percentile'),
  i_mstat: inference('xstat'),
  i_tokens: inference('tokenBasis'),
  i_mem: inference('memoryBasis', 'Only owned pricing supports by-use in linked comparisons.'),
  i_putil: inference('utilization'),
  i_pbview: {
    presentation: 'Draws the power breakdown as bars or a stacked area over the same parts.',
  },
  i_pbpoint: inference('breakdownPoints'),
  i_xmetric: inference('xmetric'),
  i_e2e_xmetric: inference('xmetric'),
  i_xmode: inference('xmode'),
  i_vx: { view: 'video', param: 'r_x' },
  i_vwork: { view: 'video', param: 'r_workload' },
  i_scale: { presentation: 'Axis scale; readings follow the default (automatic) x scale.' },
  i_gpus: inference('gpus'),
  i_dates: inference('dates'),
  i_dstart: inference('start'),
  i_dend: inference('end'),
  i_optimal: inference('optimal'),
  i_best: inference('best'),
  i_label: labels,
  i_nolabel: labels,
  i_hc: colors,
  i_log: { presentation: 'Logarithmic y axis; readings follow the default linear y axis.' },
  i_legend: legend,
  i_advlabel: labels,
  i_conclabel: labels,
  i_offloadlabel: labels,
  i_frameworklabel: labels,
  i_gradlabel: labels,
  i_frontier: { derived: 'Each point has a frontier flag; /api/v1/pareto returns the boundary.' },
  i_linelabel: labels,
  i_active: { derived: 'Legend visibility is a subset of the returned series; filter by hwKey.' },
  i_vendor: inference('vendors'),
  i_fw: inference('frameworks'),
  i_disagg: inference('deployment'),
  i_spec: inference('spec'),
  i_focus: colors,
  i_focus_date: colors,
  i_neon: colors,
  i_neon_keys: colors,
  i_power: inference('power'),
  i_topology: inference('topologies'),
  i_ptlines: {
    endpoint: '/api/v1/gpu-metrics-point/stats',
    param: 'series',
    note: 'series=1 returns per-GPU rows and their mean; the control picks which are drawn.',
  },
  i_ptaxis: {
    derived: 'Wall, elapsed or serving time; stats series=1 returns the origin for all three.',
  },
  i_ptwindow: { derived: 'stats series=1 returns the full trace and the serving-window bounds.' },
  i_ptfocus: { derived: 'Focuses one trace; stats takes one point id and returns its traces.' },
  i_ptutility: {
    derived: 'Adds the all-in rating line: powerBreakdowns[].allInProvisionedWattsPerGpu.',
  },
  i_ptraw: { presentation: 'Smooths the drawn line; stats series=1 returns unsmoothed buckets.' },
  i_ptconc: { derived: 'Picks the timeline’s concurrency; request that point’s id from stats.' },
  i_rulers: inference(
    'readAt',
    'Vertical rulers. Match the visible gpus and best setting for systemRank at each target and source. Ratios use readBaseline.',
  ),
  i_hrulers: inference('readBaseline', 'Horizontal rulers: readings[].xMaxRatioToBaseline.'),
  i_pcompare: { derived: 'Overlays power boundaries; request each boundary as its own metric.' },
  i_role: inference('role'),
  i_at: inference('breakdownAt'),
  i_szat: inference('sizingAt'),
  i_szhr: inference('sizingHeadroom'),
  i_szgpu: { derived: 'Picks the highlighted chip; sizing.rows returns every chip.' },
  i_vpoint: { presentation: 'Selects the highlighted video point; the view returns every point.' },
  i_vat: { presentation: 'Highlights a clip latency; the video view returns every point.' },
  i_szmetric: { derived: 'Each sizing row returns both GPU counts and throughput per MW.' },
  i_overview_current: inference('currentConfig'),
  i_overview_baseline: inference('baselineConfig'),
  e_rundate: { view: 'evaluation', param: 'date' },
  e_bench: { view: 'evaluation', param: 'benchmark' },
  e_hc: colors,
  e_labels: labels,
  e_legend: legend,
  e_active: { view: 'evaluation', param: 'gpus' },
  r_range: { view: 'reliability', param: 'range' },
  r_pct: { derived: 'The reliability view returns success counts and rates together.' },
  r_hc: colors,
  r_legend: legend,
  r_active: { view: 'reliability', param: 'gpus' },
  c_mw: fleet('mw'),
  c_costcap: { view: 'calculator', param: 'costcap' },
  c_price: fleet('price'),
  c_oprice: fleet('oprice'),
  c_life: fleet('horizon'),
  c_power: profit('powerBasis'),
  c_ivmin: { view: 'first-token', param: 'minInteractivity' },
  c_ttft: { view: 'first-token', param: 'caps' },
  c_cfg: { view: 'cache-reuse', param: 'config' },
  c_recipe: { view: 'cache-reuse', param: 'recipe' },
  c_ivtarget: profit('target'),
  c_tpmode: profit('throughputMode'),
  c_ly: fleet('metric'),
  c_ramp: fleet('ramp'),
  c_cache: fleet('cache'),
  c_mtbi: fleet('mtbi'),
  c_rec: fleet('recovery'),
} satisfies Record<UrlStateKey, Control>;
