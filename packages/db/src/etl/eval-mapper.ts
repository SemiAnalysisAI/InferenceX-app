import { normalizeLegacyTpuRow, physicalChipCount } from './tpu-normalization';
import { resolveRunFramework } from './run-framework-overrides';
import { PRECISION_KEYS } from '@semianalysisai/inferencex-constants';
import type { ConfigParams } from './config-cache';
import { resolveConfigTopology } from './topology';
import type { SkipTracker } from './skip-tracker';
import {
  resolveModelKey,
  hwToGpuKey,
  normalizeFramework,
  normalizePrecision,
  normalizeSpecMethod,
  parseNum,
  parseInt2,
  parseIslOsl,
} from './normalizers';

type ScoreFamily = 'em_strict' | 'accuracy' | 'em_flexible';

/** Mirror infx.results.evals.build_rows, including failed tasks without a usable score. */
function taskMetrics(
  data: Record<string, any>,
  task: string,
  raw: unknown,
): Record<string, number> {
  const failed = { infrastructure_success: 0, integration_error: 1, n_eff: 0 };
  const count = data['n-samples']?.[task]?.effective;
  if (
    (data.integration_error !== undefined && data.integration_error !== null) ||
    ('n-samples' in data && !(Number.isFinite(count) && count > 0)) ||
    !raw ||
    typeof raw !== 'object' ||
    Array.isArray(raw)
  )
    return failed;

  const results = raw as Record<string, unknown>;
  const metrics: Record<string, number> = {};
  if (count !== undefined) metrics.n_eff = count;
  const config = data.configs?.[task];
  const base = config?.metric_list?.[0]?.metric ?? 'exact_match';
  const scores = new Map<ScoreFamily, { value: unknown; se: unknown }>();
  function set(family: ScoreFamily, metric: string, suffix = '') {
    scores.set(family, {
      value: results[metric + suffix],
      se: results[`${metric}_stderr${suffix}`],
    });
  }
  const filters = config?.filter_list;
  if (Array.isArray(filters) && filters.length > 0) {
    for (const filter of filters) {
      const name = filter?.name;
      if (typeof name !== 'string') continue;
      if (name.includes('strict')) set('em_strict', base, `,${name}`);
      else if (name.includes('flex') || name.includes('extract'))
        set('em_flexible', base, `,${name}`);
      else if (base === 'acc' && name === 'none') set('accuracy', base, ',none');
    }
  } else if ('acc' in results) {
    set('accuracy', 'acc');
  } else if (!config && !(base in results)) {
    // Older lm-eval archives omitted configs but kept the canonical filter names.
    set('em_strict', base, ',strict-match');
    set('em_flexible', base, ',flexible-extract');
  } else {
    set('em_strict', base);
  }
  const primary = [scores.get('em_strict'), scores.get('accuracy'), scores.get('em_flexible')].find(
    (entry) => entry?.value !== undefined && entry.value !== null,
  );
  const score = primary?.value;
  if (typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > 1) return failed;
  for (const [family, { value, se }] of scores) {
    if (family === 'accuracy') continue;
    if (typeof value === 'number' && Number.isFinite(value)) metrics[family] = value;
    if (typeof se === 'number' && Number.isFinite(se) && se >= 0) metrics[`${family}_se`] = se;
  }
  metrics.score = score;
  const se = primary?.se;
  if (typeof se === 'number' && Number.isFinite(se) && se >= 0) metrics.score_se = se;
  // Keep the extra task-specific numeric fields exposed by individual evals.
  for (const [key, value] of Object.entries(results)) {
    if (
      key === 'alias' ||
      key === 'score_se' ||
      key in metrics ||
      /^exact_match(?:_stderr)?,(?:strict-match|flexible-extract)$/u.test(key)
    )
      continue;
    const n = parseNum(value);
    if (n !== undefined) metrics[key] = n;
  }
  return metrics;
}

export interface EvalParams {
  config: ConfigParams;
  task: string;
  isl: number | null;
  osl: number | null;
  conc: number | null;
  lmEvalVersion: string | null;
  metrics: Record<string, number>;
}

export function mapEvalRow(
  meta: Record<string, any>,
  results: Record<string, any>,
  tracker: SkipTracker,
  runId?: string | number | null,
): EvalParams[] {
  meta = normalizeLegacyTpuRow(meta, runId);
  const tasksDict = results.results;
  if (!tasksDict || typeof tasksDict !== 'object' || Array.isArray(tasksDict)) return [];
  const taskEntries = Object.entries(tasksDict);
  if (taskEntries.length === 0) return [];
  const modelKey =
    resolveModelKey(meta) ??
    resolveModelKey({
      model: results.model_name || results.configs?.[taskEntries[0][0]]?.metadata?.model,
    });
  if (!modelKey) {
    tracker.skips.unmappedModel++;
    const raw = String(meta.infmax_model_prefix ?? meta.model ?? '');
    if (raw) tracker.unmappedModels.add(raw);
    return [];
  }

  const gpuKey = hwToGpuKey(String(meta.hw ?? ''));
  if (!gpuKey) {
    tracker.skips.unmappedHw++;
    const raw = String(meta.hw ?? '');
    if (raw) tracker.unmappedHws.add(raw);
    return [];
  }

  const { framework: declaredFramework, disagg: disaggFromFw } = normalizeFramework(
    String(meta.framework ?? ''),
    meta.disagg,
  );
  const { framework } = resolveRunFramework(runId, declaredFramework);
  const precision = normalizePrecision(String(meta.precision ?? ''));
  if (!PRECISION_KEYS.has(precision)) {
    tracker.unmappedPrecisions.add(precision);
  }
  const specMethod = normalizeSpecMethod(meta.spec_decoding);
  const lmEvalVersion = results.lm_eval_version ? String(results.lm_eval_version) : null;
  const config: ConfigParams = {
    hardware: gpuKey,
    framework,
    model: modelKey,
    precision,
    specMethod,
    ...resolveConfigTopology(meta, framework, disaggFromFw),
  };

  const isl = parseInt2(meta.isl) ?? null;
  const osl = parseInt2(meta.osl) ?? null;

  return taskEntries.map(([taskName, rawMetrics]) => {
    const metrics = taskMetrics(results, taskName, rawMetrics);
    const dp = physicalChipCount(meta.dp);
    if (dp !== undefined) metrics.dp = dp;

    return {
      config,
      task: taskName.toLowerCase(),
      isl: isl === 0 ? null : isl,
      osl: osl === 0 ? null : osl,
      conc: parseInt2(meta.conc) ?? null,
      lmEvalVersion,
      metrics,
    };
  });
}

export function mapAggEvalRow(
  row: Record<string, any>,
  tracker: SkipTracker,
  runId?: string | number | null,
): EvalParams | null {
  row = normalizeLegacyTpuRow(row, runId);
  const modelKey = resolveModelKey(row);
  if (!modelKey) {
    tracker.skips.unmappedModel++;
    const raw = String(row.model ?? '');
    if (raw) tracker.unmappedModels.add(raw);
    return null;
  }

  const gpuKey = hwToGpuKey(String(row.hw ?? ''));
  if (!gpuKey) {
    tracker.skips.unmappedHw++;
    const raw = String(row.hw ?? '');
    if (raw) tracker.unmappedHws.add(raw);
    return null;
  }

  const task = String(row.task ?? '').toLowerCase();
  if (!task) return null;

  const { framework: declaredFramework, disagg: disaggFromFw } = normalizeFramework(
    String(row.framework ?? ''),
    row.disagg,
  );
  const { framework } = resolveRunFramework(runId, declaredFramework);
  const precision = normalizePrecision(String(row.precision ?? ''));
  if (!PRECISION_KEYS.has(precision)) {
    tracker.unmappedPrecisions.add(precision);
  }
  const specMethod = normalizeSpecMethod(row.spec_decoding);

  const islOsl = row.source ? parseIslOsl(String(row.source)) : null;

  const metrics: Record<string, number> = {};
  const add = (key: string, val: any) => {
    const n = parseNum(val);
    if (n !== undefined) metrics[key] = n;
  };
  add('em_strict', row.em_strict);
  add('em_strict_se', row.em_strict_se);
  add('em_flexible', row.em_flexible);
  add('em_flexible_se', row.em_flexible_se);
  add('n_eff', row.n_eff);
  add('score', row.score);
  add('score_se', row.score_se);
  const dp = physicalChipCount(row.dp);
  if (dp !== undefined) metrics.dp = dp;

  return {
    config: {
      hardware: gpuKey,
      framework,
      model: modelKey,
      precision,
      specMethod,
      ...resolveConfigTopology(row, framework, disaggFromFw),
    },
    task,
    isl: islOsl?.isl ?? null,
    osl: islOsl?.osl ?? null,
    conc: parseInt2(row.conc) ?? null,
    lmEvalVersion: null,
    metrics:
      row.infrastructure_success === false ||
      (row.integration_error !== null && row.integration_error !== undefined)
        ? { infrastructure_success: 0, integration_error: 1, n_eff: 0 }
        : metrics,
  };
}
