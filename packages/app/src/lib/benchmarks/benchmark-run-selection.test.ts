import { describe, expect, it } from 'bun:test';
import type { BenchmarkRow } from '@/lib/api/api';
import { mergeRunScopedRows } from './benchmark-transform';
import {
  dedupeAgenticHistoryRuns,
  dedupeRowsToLatestPerConfig,
  keepLatestReleaseRunPerLine,
  releaseSupersededDates,
} from './benchmark-run-selection';

const old = {
  id: 440948,
  model: 'glm5.2',
  hardware: 'gb300',
  framework: 'dynamo-trt',
  precision: 'fp4',
  benchmark_type: 'agentic_traces',
  isl: null,
  osl: null,
  spec_method: 'mtp',
  disagg: false,
  offload_mode: 'off',
  prefill_tp: 8,
  decode_tp: 8,
  conc: 1,
  date: '2026-09-01',
  workflow_run_id: 2396,
  run_started_at: '2026-09-01T21:32:27Z',
  run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/33219706372/attempts/2',
  metrics: {},
} as BenchmarkRow;
const replacement = [1, 20, 30, 60, 227, 260].map((conc, i) => ({
  ...old,
  id: 441595 + i,
  conc,
  disagg: true,
  offload_mode: 'on',
  prefill_tp: 4,
  date: '2026-09-11',
  workflow_run_id: 2437,
  run_started_at: '2026-09-11T17:00:36Z',
  run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/34413290524/attempts/1',
}));

describe('PR #2939 AgentX replacement', () => {
  it('drops the carried AGG point from current selection but preserves the earlier history', () => {
    expect(dedupeRowsToLatestPerConfig([old, ...replacement])).toEqual(replacement);
    expect(dedupeAgenticHistoryRuns([old, ...replacement])).toEqual([old, ...replacement]);
  });
  it('does not resurrect the AGG point when selecting the replacement run', () => {
    expect(mergeRunScopedRows(replacement, [old, ...replacement])).toEqual(replacement);
    expect(mergeRunScopedRows([old], replacement)).toEqual([old]);
  });
  it('keeps explicit append-only ancestors by logical snapshot identity', () => {
    const ancestor = {
      ...old,
      curve_date: '2026-09-11',
      curve_workflow_run_id: 2437,
      curve_run_started_at: replacement[0].run_started_at,
    };
    expect(dedupeRowsToLatestPerConfig([ancestor, ...replacement])).toEqual([
      ancestor,
      ...replacement,
    ]);
    expect(mergeRunScopedRows([ancestor, ...replacement], [old])).toEqual([
      ancestor,
      ...replacement,
    ]);
  });
  it('preserves unrelated curves when pinning an AgentX snapshot', () => {
    const other = { ...old, framework: 'sglang' };
    expect(mergeRunScopedRows(replacement, [old, other])).toEqual([...replacement, other]);
  });
});

it('keeps the other TokenSpeed drafter when selecting the latest or pinning a Kimi run', () => {
  const dspark = { ...old, model: 'kimik3.1', framework: 'tokenspeed' };
  const dflash = { ...dspark, id: 2, spec_method: 'draft_model' };
  const pd = { ...dflash, id: 3, disagg: true, date: '2026-09-11', workflow_run_id: 2437 };
  expect(dedupeRowsToLatestPerConfig([dspark, dflash, pd])).toEqual([dspark, pd]);
  expect(mergeRunScopedRows([pd], [dspark, dflash])).toEqual([pd, dspark]);
});

let nextId = 500000;
/** One run's curve on the GB300 Dynamo TRT-LLM FP4 AgentX line unless `line` moves it. */
function curve(
  model: string,
  date: string,
  concs: number[],
  line: Partial<BenchmarkRow> = {},
): BenchmarkRow[] {
  const workflowRunId = nextId++;
  return concs.map((conc) => ({
    ...old,
    id: nextId++,
    model,
    conc,
    date,
    workflow_run_id: workflowRunId,
    run_started_at: `${date}T04:49:42Z`,
    run_url: `https://github.com/SemiAnalysisAI/InferenceX/actions/runs/${workflowRunId}/attempts/1`,
    ...line,
  }));
}

describe('interchangeable point releases on one chart line', () => {
  const glm52 = curve('glm5.2', '2026-11-11', [1, 20, 30, 60, 227, 260]);
  const glm53 = curve('glm5.3', '2026-12-10', [30, 46, 384, 480, 512, 640, 720]);
  const kimiLine = { hardware: 'b200', framework: 'vllm', precision: 'fp8' };

  it('shows only the release that ran last on a line both have run on (InferenceX#5399)', () => {
    expect(dedupeRowsToLatestPerConfig([...glm52, ...glm53])).toEqual(glm53);
  });
  it('gives the line back to the older release when it runs again', () => {
    const line = { hardware: 'mi355x', framework: 'sglang', precision: 'fp8' };
    const newer = curve('glm5.3', '2026-12-01', [1, 2, 4, 8, 10, 16, 24], line);
    const rerun = curve('glm5.2', '2026-12-04', [1, 2, 4, 8, 10, 12, 16], line);
    expect(dedupeRowsToLatestPerConfig([...rerun, ...newer])).toEqual(rerun);
  });
  it('picks the later run of two on the same day', () => {
    const line = { hardware: 'mi355x', framework: 'sglang' };
    const earlier = curve('glm5.3', '2026-11-18', [1, 2, 4], {
      ...line,
      run_started_at: '2026-11-18T01:48:26Z',
    });
    const later = curve('glm5.2', '2026-11-18', [1, 2, 4], {
      ...line,
      run_started_at: '2026-11-18T02:08:30Z',
    });
    expect(dedupeRowsToLatestPerConfig([...later, ...earlier])).toEqual(later);
  });
  it('leaves a release on the lines only it has run', () => {
    const only52 = curve('glm5.2', '2026-11-05', [1, 36, 48], {
      hardware: 'gb200',
      framework: 'dynamo-sglang',
    });
    expect(dedupeRowsToLatestPerConfig([...only52, ...glm52, ...glm53])).toEqual([
      ...only52,
      ...glm53,
    ]);
    expect(keepLatestReleaseRunPerLine(glm52)).toEqual(glm52);
  });
  it('does not let a different model take the line', () => {
    const flash = curve('glm5.3flash', '2026-12-09', [1, 4]);
    expect(dedupeRowsToLatestPerConfig([...glm52, ...flash])).toEqual([...glm52, ...flash]);
  });
  it('keeps every release of a model whose releases are not interchangeable', () => {
    const first = curve('kimik2.5', '2026-06-01', [4, 8], kimiLine);
    const second = curve('kimik2.6', '2026-04-01', [4, 8], kimiLine);
    expect(dedupeRowsToLatestPerConfig([...first, ...second])).toEqual([...first, ...second]);
    expect(dedupeAgenticHistoryRuns([...first, ...second])).toEqual([...first, ...second]);
    expect(releaseSupersededDates([...first, ...second])(second[0])).toBeUndefined();
  });

  it('keeps a run in a history until a later run of the other release takes the line', () => {
    const line = { hardware: 'mi355x', framework: 'sglang', precision: 'fp8' };
    const before = curve('glm5.2', '2026-11-20', [1, 2], line);
    const newer = curve('glm5.3', '2026-12-01', [1, 2], line);
    const rerun = curve('glm5.2', '2026-12-04', [1, 2], line);
    const refresh = curve('glm5.3', '2026-12-08', [1, 2], line);
    const history = [...before, ...newer, ...rerun, ...refresh, ...glm52];
    expect(dedupeAgenticHistoryRuns(history)).toEqual(history);
    const supersededFrom = releaseSupersededDates(history);
    expect(supersededFrom(before[0])).toBe('2026-12-01');
    expect(supersededFrom(newer[0])).toBe('2026-12-04');
    expect(supersededFrom(rerun[0])).toBe('2026-12-08');
    expect(supersededFrom(refresh[0])).toBeUndefined();
    expect(supersededFrom(glm52[0])).toBeUndefined();
  });
  it('drops the earlier of two same-day runs from the history', () => {
    const line = { hardware: 'mi355x', framework: 'sglang' };
    const earlier = curve('glm5.3', '2026-11-18', [1, 2], {
      ...line,
      run_started_at: '2026-11-18T01:48:26Z',
    });
    const later = curve('glm5.2', '2026-11-18', [1, 2], {
      ...line,
      run_started_at: '2026-11-18T02:08:30Z',
    });
    expect(dedupeAgenticHistoryRuns([...later, ...earlier])).toEqual(later);
  });

  it('lets an explicitly selected earlier run hold its line', () => {
    const elsewhere = curve('glm5.3', '2026-12-01', [1, 4], { framework: 'dynamo-sglang' });
    const merged = mergeRunScopedRows(glm52, [...glm52, ...glm53, ...elsewhere]);
    expect(merged).toEqual([...glm52, ...elsewhere]);
    expect(dedupeRowsToLatestPerConfig(merged)).toEqual([...glm52, ...elsewhere]);
  });
  it('takes the other release off the line of a selected run', () => {
    expect(mergeRunScopedRows(glm53, [...glm52, ...glm53])).toEqual(glm53);
  });
  it('leaves the other releases of a non-interchangeable model beside a selected run', () => {
    const first = curve('kimik2.5', '2026-06-01', [4, 8], kimiLine);
    const second = curve('kimik2.6', '2026-04-01', [4, 8], kimiLine);
    expect(mergeRunScopedRows(second, [...first, ...second])).toEqual([...second, ...first]);
  });
});
