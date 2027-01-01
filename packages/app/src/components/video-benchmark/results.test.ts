import { describe, expect, it } from 'bun:test';
import { withoutMapGroupBy } from '@/test/helpers';
import fixture from '../../../cypress/fixtures/api/video-history.json';
import type { VideoHistoryPage } from './history';
import type { VideoPoint } from './metrics';
import { videoPoints } from './points';
import {
  DEFAULT_RESULTS_STATE,
  isResultsParam,
  parseResultsState,
  resultMetadata,
  resultProjection,
  resultsSearch,
  type ResultCell,
  type ResultsState,
  workloadMenuLabels,
  workloadSummary,
} from './results';
import type { ResultsEvidence } from './results-evidence';

const points = videoPoints([fixture as unknown as VideoHistoryPage]);
const state = (): ResultsState => structuredClone(DEFAULT_RESULTS_STATE);
const eligible = points.find(
  (p) => p.hardwareKey === 'h200' && p.concurrency === 1 && p.scheduled === 20,
)!;
const evidence = (overrides: Partial<ResultsEvidence> = {}): ResultsEvidence => ({
  workloadHash: 'a'.repeat(64),
  manifestHash: 'b'.repeat(64),
  verified: true,
  engine: 'sglang',
  mode: 't2v',
  attempted: 20,
  notStarted: 0,
  latencies: Array.from({ length: 20 }, (_, i) => i + 1),
  clientP50: 10.5,
  powerValid: true,
  powerSamples: 0,
  peakPowerW: 1500,
  gpuMemoryMiB: null,
  warmupSeconds: null,
  failures: null,
  ...overrides,
});

const ids = (cells: ResultCell[]) => cells.map((c) => c.point.id).sort();

const run = (id: string, runId: string, observedAt: string, hardwareKey = 'h200') => ({
  ...eligible,
  id,
  runId,
  observedAt,
  hardwareKey,
});

const engineRun = (id: string, engine: string, hardwareKey = 'h200') => ({
  ...run(id, '300', '2026-11-03T05:00:00Z', hardwareKey),
  results: { ...eligible.results!, engine },
});

describe('VideoGenX results contract', () => {
  it('preserves unknown allocation and planned measures rather than synthesizing values', () => {
    const point: VideoPoint = { ...eligible, allocated: null, energyKj: null };
    const row = resultProjection([point], state()).cells[0];
    expect(row.cost.participating).not.toBeNull();
    expect(row.cost.allocated).toBeNull();
    expect(row.joulesPerClip).toBeNull();
    expect(
      resultProjection([{ ...point, energyKj: 0 }], state()).cells[0].joulesPerClip,
    ).toBeNull();
    expect([row.deliveryMin, row.deliveryMax]).toEqual([null, null]);
    expect(row.deadlineAttainment).toBeNull();
    expect(row.metadata.mode).toBeNull();
    expect(row.videoSecondsPerSecond).toBeNull();
    expect(row.cost.participating!.perVideoSecond).toBeNull();
  });

  it('prices a clip on the reader’s own rate and on measured electricity without moving the published tiers', () => {
    // B200 on 8 GPUs: 20 valid clips in 390.865 s, 103.3333 decoded video-s, 150.78 kJ per clip.
    const point = {
      ...eligible,
      hardwareKey: 'b200',
      participating: 8,
      allocated: 8,
      valid: 20,
      wallSeconds: 390.865,
      videoSecondsPerHour: 951.735,
      energyKj: 150.78,
      avgPowerW: 7715,
      results: evidence(),
    };
    const cost = (change: Partial<ResultsState>, measured: Partial<VideoPoint> = {}) =>
      resultProjection([{ ...point, ...measured }], { ...state(), ...change }).cells[0].cost;
    expect(cost({}).participating!.perVideo).toBeCloseTo(0.07513, 5);
    expect(cost({ costTier: 'r' }).participating!.perVideo).toBeCloseTo(0.16069, 5);

    // $2.00 × 8 GPUs; a GPU the reader has not priced keeps the ownership rate.
    const custom = cost({ costTier: 'u', userRates: { b200: 2 } }).participating!;
    expect(custom.perVideo).toBeCloseTo(0.08686, 5);
    expect(custom.perHour).toBe(16);
    expect(cost({ costTier: 'u' }).participating!.perVideo).toBeCloseTo(0.07513, 5);

    // 150.78 kJ = 0.041883 kWh at the default $0.10; 7.715 kW of boards for an hour.
    const electricity = cost({ costTier: 'e' }).participating!;
    expect(electricity.perVideo).toBeCloseTo(0.004188, 6);
    expect(electricity.perVideoSecond).toBeCloseTo(0.000811, 6);
    expect(electricity.perHour).toBeCloseTo(0.7715, 6);
    expect(cost({ costTier: 'e', kwhPrice: 0.2 }).participating!.perVideo).toBeCloseTo(0.008377, 6);
    // No valid power measurement is no electricity cost, never $0; idle reserved boards were not metered.
    expect(cost({ costTier: 'e' }, { energyKj: null }).participating).toBeNull();
    expect(cost({ costTier: 'e' }, { participating: 4 })).toMatchObject({ allocated: null });
  });

  it('uses complete per-request populations for the clip-time range and deadline metrics without treating late clips as failures', () => {
    const point = { ...eligible, valid: 20, scheduled: 20, wallSeconds: 200, results: evidence() };
    const row = resultProjection([point], { ...state(), deadlineSeconds: 10 }).cells[0];
    expect([row.deliveryMin, row.deliveryMax]).toEqual([1, 20]);
    expect(row.deadlineAttainment).toBe(0.5);
    expect(row.deadlineGoodput).toBe(0.05);
    expect(row.point.failed).toBe(point.failed);
    const partial = { ...point, results: evidence({ latencies: [1, 2] }) };
    expect(resultProjection([partial], state()).cells[0].deadlineAttainment).toBeNull();
    expect(resultProjection([partial], state()).cells[0].deliveryMax).toBeNull();
  });

  it('keeps official and already-published overlay rows separate and respects every data selector', () => {
    const official = {
      ...eligible,
      id: 'official:c1',
      runId: '100',
      participating: 2,
      results: evidence(),
    };
    const overlay = { ...official, id: 'overlay:c1', runId: '200', participating: 4 };
    const selection = { ...state(), unofficialRun: '200' };
    const result = resultProjection([official, overlay], selection);
    expect(result.cells.map((c) => c.point.id)).toEqual(['official:c1']);
    expect(result.overlayCells.map((c) => c.point.id)).toEqual(['overlay:c1']);
    expect(result.overlayCells[0].overlay).toBe(true);
    // The named run's cells of another workload stay out of the workload mix too.
    const plan = JSON.parse(eligible.workloadKey!);
    plan.plan.generation.height = 512;
    const elsewhere = { ...overlay, id: 'overlay:512', workloadKey: JSON.stringify(plan) };
    expect(ids(resultProjection([official, overlay, elsewhere], selection).workloadMix)).toEqual(
      [],
    );
    expect(ids(resultProjection([official, overlay, elsewhere], state()).workloadMix)).toEqual([
      'overlay:512',
    ]);
    expect(resultProjection([official, overlay], selection, [overlay]).overlayCells).toHaveLength(
      1,
    );
    expect(resultProjection([official], selection).overlayCells).toEqual([]);
    expect(resultProjection([official, overlay], { ...selection, hidden: ['h200'] }).cells).toEqual(
      [],
    );
    expect(resultProjection([official], { ...state(), engine: 'different' }).cells).toEqual([]);
    expect(resultProjection([official], { ...state(), mode: 'i2v' }).cells).toEqual([]);
  });

  it.each(['gb300', 'rtx6000pro'])('lists qualified %s results', (hardwareKey) => {
    const result = resultProjection([{ ...eligible, hardwareKey }], state());
    expect(result.cells.map((cell) => cell.point.hardwareKey)).toEqual([hardwareKey]);
    expect(result.cells[0].cost.participating).not.toBeNull();
    expect(result.roster).toContain(hardwareKey);
  });

  it('keeps an exact unapproved overlay out of official cells, options for other runs and aggregates', () => {
    const official = { ...eligible, id: 'official:c1', runId: '100', results: evidence() };
    const named = {
      ...official,
      id: 'named:c1',
      runId: '200',
      hardwareKey: 'b200',
      approved: false,
      allocated: null,
    };
    const other = { ...named, id: 'other:c1', runId: '300', model: 'Other model' };
    const selection = { ...state(), unofficialRun: '200' };
    const result = resultProjection([official], selection, [named, other]);
    expect(result.cells.map((cell) => cell.point.id)).toEqual(['official:c1']);
    expect(result.overlayCells).toHaveLength(1);
    expect(result.overlayCells[0].point).toMatchObject({ id: 'named:c1', approved: false });
    expect(result.overlayCells[0].cost.participating).not.toBeNull();
    expect(result.overlayCells[0].cost.allocated).toBeNull();
    expect(JSON.stringify(result)).not.toContain('other:c1');
    for (const filter of [
      { hidden: ['b200'] },
      { engine: 'other' },
      { model: 'other' },
      { resolution: '1×1' },
      { duration: 1 },
      { mode: 'i2v' },
      { steps: 1 },
    ])
      expect(
        resultProjection([official], { ...selection, ...filter }, [named]).overlayCells,
      ).toEqual([]);
    expect(result.roster).toContain('b200');
    const cleared = resultProjection([official], state(), [named, other]);
    expect(cleared.roster).not.toContain('b200');
    expect(cleared.overlayCells).toEqual([]);
    expect(cleared.cells.map((cell) => cell.point.id)).toEqual(['official:c1']);
  });

  it('lists a workload once when a later prompt set supersedes an older one', () => {
    const identity = JSON.parse(eligible.workloadKey!);
    identity.plan.cases[0].prompt = 'A potter shapes a clay bowl.';
    const older = run('older:c1', '100', '2026-11-19T08:00:00Z');
    const newer = {
      ...run('newer:c1', '200', '2026-12-01T20:00:00Z'),
      workloadKey: JSON.stringify(identity),
    };
    const shown = resultProjection([older, newer], state());
    expect(shown.options.workloads).toEqual([
      { key: newer.id, label: newer.workload, slug: 'minimax-h3' },
    ]);
    expect(ids(shown.cells)).toEqual([newer.id]);
    expect(shown.workloadMix).toEqual([]);
    // The older prompt set's runs stay under Run date, and its cells never join the newer ones.
    expect(shown.runs.map((r) => r.id)).toEqual(['100', '200']);
    const earlier = resultProjection([older, newer], { ...state(), date: '2026-11-19' });
    expect(ids(earlier.cells)).toEqual([older.id]);
    expect(earlier.options.workloads.map((workload) => workload.key)).toEqual([older.id]);
    // A link that names the older prompt set opens the same entry on its latest run.
    expect(
      resultProjection([older, newer], { ...state(), workload: older.id }).state.workload,
    ).toBe(newer.id);
    // A named run is drawn against its own prompt set only.
    const named = { ...older, id: 'named:c1', runId: '300', hardwareKey: 'b200' };
    const overlay = resultProjection([older, newer, named], { ...state(), unofficialRun: '300' });
    expect(ids(overlay.cells)).toEqual([older.id]);
    expect(ids(overlay.overlayCells)).toEqual([named.id]);
  });

  it('offers a second approved model as a selectable workload and names it by its delivered clip length', () => {
    const identity = JSON.parse(eligible.workloadKey!);
    identity.plan.model_id = 'Wan-AI/Wan2.2-T2V-A14B-Diffusers';
    Object.assign(identity.plan.generation, { width: 832, height: 480, frame_count: 81, fps: 16 });
    delete identity.plan.generation.duration_seconds;
    const wan = {
      ...eligible,
      id: 'wan:c1',
      runId: '300',
      hardwareKey: 'b200',
      frameCount: 81,
      workloadKey: JSON.stringify(identity),
    };
    const offered = resultProjection([eligible, wan], state());
    expect(offered.options.workloads.map((workload) => workload.key).sort()).toEqual(
      [eligible.id, wan.id].sort(),
    );
    const selected = resultProjection([eligible, wan], { ...state(), workload: wan.id });
    expect(selected.cells.map((cell) => cell.point.id)).toEqual([wan.id]);
    const units = {
      stepsUnit: 'steps',
      clipLength: (clip: { seconds: number; frames: number; fps: number }) =>
        `${clip.seconds} s | ${clip.frames} | ${clip.fps}`,
    };
    expect(workloadSummary(wan, units)).toContain(
      'Wan-AI/Wan2.2-T2V-A14B-Diffusers · 832×480 · 5.06 s | 81 | 16 · ',
    );
    expect(resultMetadata(wan).size?.latentTokens).toBe(32_760);
    // No recorded frame count: the requested duration is never shown as the delivered length.
    expect(workloadSummary({ ...wan, frameCount: null }, units)).toContain('832×480 · 50 steps');
  });

  it('shows a preview result beside the latest run only and keeps it off the run list', () => {
    const preview = {
      ...run('preview', 'preview-run', '2026-11-05T05:00:00Z', 'a100'),
      preview: true,
    } satisfies VideoPoint;
    const input = [
      preview,
      run('b200', '200', '2026-11-03T01:00:00Z', 'b200'),
      run('h200', '100', '2026-11-01T06:00:00Z'),
      // Another GPU count of hardware a CI run measured: it would mix into that CI line.
      {
        ...run('h200:preview', 'preview-run', '2026-11-06T00:00:00Z'),
        participating: eligible.participating! * 2,
        preview: true,
      },
      // Hardware a CI run measured in FP8 only: the BF16 view holds no CI cell of it.
      {
        ...run('h100:fp8', '200', '2026-11-03T01:00:00Z', 'h100'),
        results: { ...eligible.results!, precision: 'fp8' },
      },
      { ...run('h100:preview', 'preview-run', '2026-11-06T00:00:00Z', 'h100'), preview: true },
    ] satisfies VideoPoint[];
    const latest = resultProjection(input, state());
    expect(latest.runs.map((r) => r.id)).toEqual(['100', '200']);
    expect(ids(latest.cells)).toEqual(['b200', 'h200', 'preview']);
    expect(latest.chipConfigs.map(({ point }) => point.hardwareKey)).toEqual(['b200', 'h200']);
    expect(latest.roster).toContain('a100');
    const earlier = resultProjection(input, { ...state(), date: '2026-11-01' });
    expect(ids(earlier.cells)).toEqual(['h200']);
    // With no CI run in view there is nothing to show it beside.
    expect(resultProjection([preview], state()).cells).toEqual([]);
    // A numeric label that equals the named run does not make the preview that run's overlay.
    const labelled = resultProjection([{ ...preview, runId: '200' }, ...input.slice(1)], {
      ...state(),
      unofficialRun: '200',
    });
    expect(labelled.cells.find((cell) => cell.point.preview)?.overlay).toBe(false);
  });

  it('leaves the default workload and a workload’s version to CI runs, whatever a preview adds', () => {
    const identity = JSON.parse(eligible.workloadKey!);
    identity.plan.cases[0].prompt = 'A potter shapes a clay bowl.';
    const older = run('older', '100', '2026-11-19T08:00:00Z');
    const newer = {
      ...run('newer', '200', '2026-12-01T20:00:00Z'),
      workloadKey: JSON.stringify(identity),
    };
    identity.plan.model_id = 'Wan-AI/Wan2.2-T2V-A14B-Diffusers';
    const wan = {
      ...run('wan', '300', '2026-12-02T00:00:00Z'),
      workloadKey: JSON.stringify(identity),
    };
    // Two previews: a second hardware type on Wan, and a later observation of the older prompt set.
    const previews = [
      { ...wan, id: 'wan:preview', hardwareKey: 'mi355x', runId: 'preview-run', preview: true },
      { ...run('older:preview', 'preview-run', '2026-12-05T00:00:00Z'), preview: true },
    ] satisfies VideoPoint[];
    const shown = resultProjection([older, newer, wan, ...previews], state());
    expect(ids(shown.cells)).toEqual(['newer']);
    expect(
      resultProjection([older, newer, wan, ...previews], {
        ...state(),
        workload: 'wan',
      }).options.workloads.map((workload) => workload.key),
    ).toEqual(['newer', 'wan']);
  });

  it('names a model’s workloads by resolution unless two share one, in either language', () => {
    const identity = JSON.parse(eligible.workloadKey!);
    Object.assign(identity.plan.generation, { width: 832, height: 480, frame_count: 81, fps: 16 });
    const small = {
      ...eligible,
      id: 'small:c1',
      frameCount: 81,
      workloadKey: JSON.stringify(identity),
    };
    const [large] = workloadMenuLabels([eligible], 'en');
    expect(workloadMenuLabels([eligible, small], 'zh')).toEqual([large, '832×480']);
    // Two workloads at one resolution read by their settings, in the page's language.
    const twin = { ...small, id: 'twin:c1' };
    const [en] = workloadMenuLabels([small, twin], 'en');
    const [zh] = workloadMenuLabels([small, twin], 'zh');
    expect(en).toStartWith('832×480 · 5.06 s (81 frames at 16 fps) · ');
    expect(en).toContain(' steps');
    expect(zh).toStartWith('832×480 · 5.06 s（81 帧，16 fps） · ');
    expect(zh).toContain(' 步');
  });

  it('shows each deployment as of the selected run date and run', () => {
    // Newest publication first, as the history pages deliver them.
    const rerun = run('h200:new', '300', '2026-11-03T05:00:00Z');
    const republished = run('h200:stale', '300', '2026-11-03T05:00:00Z');
    const b200 = run('b200', '200', '2026-11-03T01:00:00Z', 'b200');
    const first = run('h200:old', '100', '2026-11-01T06:00:00Z');
    const input = [rerun, republished, b200, first];
    const shown = (selection: Partial<ResultsState>) => {
      const result = resultProjection(input, { ...state(), ...selection });
      return [result.run?.id, ids(result.cells)];
    };
    const latest = resultProjection(input, state());
    expect(latest.runs.map((r) => r.id)).toEqual(['100', '200', '300']);
    expect(latest.options.dates).toEqual(['2026-11-01', '2026-11-03']);
    expect(shown({})).toEqual(['300', ['b200', 'h200:new']]);
    expect(shown({ date: '2026-11-03', run: '200' })).toEqual(['200', ['b200', 'h200:old']]);
    expect(shown({ date: '2026-11-01' })).toEqual(['100', ['h200:old']]);
    expect(shown({ date: '2026-11-02', run: '300' })).toEqual(['100', ['h200:old']]);
    const h200 = latest.chipConfigs.find(({ point }) => point.hardwareKey === 'h200')!.key;
    expect(latest.chipConfigs.map(({ point }) => point.hardwareKey)).toEqual(['b200', 'h200']);
    const history = (selection: Partial<ResultsState>) =>
      ids(resultProjection(input, { ...state(), configs: [h200], ...selection }).history);
    expect(history({})).toEqual(['h200:new', 'h200:old']);
    expect(history({ compareFrom: '2026-11-02' })).toEqual(['h200:new']);
    expect(history({ compareTo: '2026-11-02' })).toEqual(['h200:old']);
    const named = run('h200:named', '400', '2026-11-04T00:00:00Z');
    const overlaid = resultProjection(
      input,
      { ...state(), configs: [h200], unofficialRun: '400' },
      [named],
    ).history;
    expect(overlaid.filter((c) => c.overlay).map((c) => c.point.id)).toEqual(['h200:named']);
  });

  it('keeps Chip config history to one engine per GPU', () => {
    const input = [
      engineRun('h200:sglang', 'sglang'),
      engineRun('h200:vllm', 'vllm-omni'),
      engineRun('b200:vllm', 'vllm-omni', 'b200'),
    ];
    const { chipConfigs } = resultProjection(input, state());
    const key = (id: string) => chipConfigs.find(({ point }) => point.id === id)!.key;
    // The second engine picked on H200 is dropped; another GPU's engine stays.
    const picked = [key('h200:vllm'), key('h200:sglang'), key('b200:vllm')];
    const projection = resultProjection(input, { ...state(), configs: picked });
    expect(projection.state.configs).toEqual([key('h200:vllm'), key('b200:vllm')]);
    expect(ids(projection.history).toSorted()).toEqual(['b200:vllm', 'h200:vllm']);
  });

  it('projects the same results in browsers without Map.groupBy', () => {
    expect(withoutMapGroupBy(() => resultProjection(points, state()))).toEqual(
      resultProjection(points, state()),
    );
  });

  it('parses public control keys and preserves explicit zero prices', () => {
    const selection: ResultsState = {
      ...state(),
      model: 'MiniMaxAI/MiniMax-H3',
      workload: 'selected-source:c1',
      resolution: '1344×768',
      duration: 8,
      mode: 't2v',
      steps: 50,
      engine: 'sglang',
      date: '2026-10-18',
      run: '456',
      configs: ['b200:4g:tp2:u2'],
      compareFrom: '2026-09-01',
      compareTo: '2026-10-18',
      hidden: ['mi355x'],
      deadlineSeconds: 60,
      costTier: 'r',
      unofficialRun: '123',
      xMetric: 'gpus',
      yMetric: 'kjPerClip',
      costBasis: 'participating',
      optimal: false,
      point: '123:selected-source:c1',
    };
    expect(
      parseResultsState(
        'r_model=MiniMaxAI%2FMiniMax-H3&r_workload=selected-source%3Ac1&r_resolution=1344%C3%97768&r_duration=8&r_mode=t2v&r_steps=50&r_gpus=4&r_engine=sglang&r_date=2026-10-18&r_run=456&r_configs=b200%3A4g%3Atp2%3Au2&r_from=2026-09-01&r_to=2026-10-18&r_hidden=mi355x&r_deadline=60&r_tier=r&r_api=0.02&r_price_t2v=0&r_price_i2v=0.1&r_utilization=0.5&unofficialrun=123&r_x=gpus&r_y=kjPerClip&r_basis=allocated&r_optimal=0&r_point=123%3Aselected-source%3Ac1',
      ),
    ).toEqual(selection);
    expect(parseResultsState(resultsSearch(selection))).toEqual(selection);
    expect(parseResultsState(resultsSearch(state()))).toEqual(state());
    expect(resultsSearch(state())).toBe('');
    const shared = new URLSearchParams(resultsSearch(selection));
    expect(shared.get('unofficialruns')).toBe('123');
    expect(shared.has('unofficialrun')).toBe(false);
    for (const key of ['r_gpus', 'r_basis']) expect(shared.has(key)).toBe(false);
    // PR visualizer links spell the overlay `unofficialRun`, as the other dashboards accept.
    expect(parseResultsState('unofficialRun=43653414377').unofficialRun).toBe('43653414377');
    expect(parseResultsState('UnofficialRuns=7').unofficialRun).toBe('7');
    // Retired engine comparison: an old link still plots the best engine per GPU.
    expect(parseResultsState('r_compare=1&r_lossy=1')).toEqual({ ...state(), lossy: true });
    expect(
      parseResultsState(
        'r_api=NaN&r_deadline=-2&r_utilization=Infinity&r_x=p95&r_y=toString&r_basis=both&r_optimal=no&r_point=',
      ),
    ).toMatchObject({
      deadlineSeconds: 120,
      xMetric: 'p50',
      yMetric: 'usdPerClip',
      costBasis: 'participating',
      optimal: true,
      point: null,
    });
    // The former default is now spelled out, so a link shared before the change still opens it.
    const perDollar = { ...state(), yMetric: 'videoSecondsPerDollar' as const };
    expect(parseResultsState('r_y=videoSecondsPerDollar')).toEqual(perDollar);
    expect(resultsSearch(perDollar, 'api')).toBe('r_y=videoSecondsPerDollar');
    // The address bar names each selection as the rest of the site does; the API keeps r_ names.
    const page = new URLSearchParams(resultsSearch(selection));
    expect(Object.fromEntries(page)).toEqual({
      g_model: 'MiniMaxAI/MiniMax-H3',
      i_vwork: 'selected-source:c1',
      v_resolution: '1344×768',
      v_duration: '8',
      v_mode: 't2v',
      v_steps: '50',
      i_fw: 'sglang',
      g_rundate: '2026-10-18',
      g_runid: '456',
      i_gpus: 'b200:4g:tp2:u2',
      i_dstart: '2026-09-01',
      i_dend: '2026-10-18',
      // The hardware shown, as the inference legend keeps it.
      i_active: 'vr200,gb300,gb200,b300,b200,h200,h100,a100,rtx6000pro,rtx5090,rtx4090,ascend950pr',
      v_deadline: '60',
      v_tier: 'r',
      i_vx: 'gpus',
      i_metric: 'y_kjPerClip',
      i_optimal: '0',
      v_point: '123:selected-source:c1',
      unofficialruns: '123',
    });
    expect([...page.keys()].some((key) => key.startsWith('r_'))).toBe(false);
    // The API keeps its names, and the hidden hardware.
    const api = new URLSearchParams(resultsSearch(selection, 'api'));
    expect(api.get('r_hidden')).toBe('mi355x');
    expect(api.get('r_y')).toBe('kjPerClip');
    expect(api.has('i_active')).toBe(false);
    expect(parseResultsState(api)).toEqual(selection);
    // An unprefixed i_metric still reads, and the page name wins over an old link's.
    expect(parseResultsState('i_metric=videosPerGpuHour').yMetric).toBe('videosPerGpuHour');
    expect(parseResultsState('i_metric=y_kjPerClip&r_y=usdPerVideoSecond').yMetric).toBe(
      'kjPerClip',
    );
    expect(parseResultsState('i_active=b200,h200').hidden).toEqual([
      'vr200',
      'gb300',
      'gb200',
      'b300',
      'mi355x',
      'h100',
      'a100',
      'rtx6000pro',
      'rtx5090',
      'rtx4090',
      'ascend950pr',
    ]);
    for (const key of ['i_vwork', 'g_model', 'v_point', 'r_workload', 'r_gpus'])
      expect(isResultsParam(key)).toBe(true);
    for (const key of ['i_log', 'v_clip', 'i_seq', 'unofficialruns'])
      expect(isResultsParam(key)).toBe(false);
  });
  it('shares the reader’s prices in the link and ignores one that is not a positive number', () => {
    const priced: ResultsState = {
      ...state(),
      costTier: 'u',
      userRates: { b200: 2, h100: 1.5 },
      kwhPrice: 0.17,
    };
    expect(resultsSearch(priced)).toBe('v_tier=u&v_rates=b200%3A2%2Ch100%3A1.5&v_kwh=0.17');
    expect(parseResultsState(resultsSearch(priced))).toEqual(priced);
    expect(parseResultsState('r_tier=e&r_rates=b200:0,h100:x,:3&r_kwh=-1')).toEqual({
      ...state(),
      costTier: 'e',
    });
    expect(parseResultsState('r_tier=x').costTier).toBe('h');
  });
  it('keeps engines and workload-mix cohorts distinct rather than overwriting or pooling them', () => {
    const a = {
      ...eligible,
      id: 'first:c1',
      videoSecondsPerHour: 200,
      results: evidence({ engine: 'sglang' }),
    };
    const b = { ...eligible, id: 'second:c1', results: evidence({ engine: 'vllm-omni' }) };
    const plan = JSON.parse(eligible.workloadKey!);
    plan.plan.generation.height = 512;
    const c = { ...a, id: 'third:c1', workloadKey: JSON.stringify(plan) };
    const result = resultProjection([a, b, c], state());
    expect(ids(result.cells)).toEqual(['first:c1', 'second:c1']);
    // The mix carries only the other workload; the selected one's cells are `cells`.
    expect(ids(result.workloadMix)).toEqual(['third:c1']);
    // An engine only another workload measured is no choice for this cohort.
    const sol = { ...c, id: 'fourth:c1', results: evidence({ engine: 'sol-engine' }) };
    expect(resultProjection([a, b, c, sol], state()).options.engines).toEqual([
      'sglang',
      'vllm-omni',
    ]);
  });
  it('shows BF16 by default, FP8 when picked or named, and never lets one precision replace the other', () => {
    const bf16 = { ...eligible, id: 'bf16:c1', results: evidence({ engine: 'vllm-omni' }) };
    // Published later and otherwise the same deployment: without precision it would replace BF16.
    const fp8 = {
      ...bf16,
      id: 'fp8:c1',
      runId: '200',
      results: evidence({ engine: 'vllm-omni', precision: 'fp8' }),
    };
    const byDefault = resultProjection([fp8, bf16], state());
    expect(ids(byDefault.cells)).toEqual(['bf16:c1']);
    expect(byDefault.precisions).toEqual(['bf16']);
    expect(byDefault.options.precisions).toEqual(['fp8', 'bf16']);
    const picked = resultProjection([fp8, bf16], parseResultsState('r_prec=bf16,fp8'));
    expect(ids(picked.cells)).toEqual(['bf16:c1', 'fp8:c1']);
    expect(ids(resultProjection([fp8, bf16], parseResultsState('r_prec=fp8')).cells)).toEqual([
      'fp8:c1',
    ]);
    // A named FP8 run joins the default view as its overlay, as AgentX merges unofficial precisions.
    const named = resultProjection([bf16], { ...state(), unofficialRun: '200' }, [fp8]);
    expect(named.precisions).toEqual(['fp8', 'bf16']);
    expect(ids(named.overlayCells)).toEqual(['fp8:c1']);
    expect(ids(named.cells)).toEqual(['bf16:c1']);
  });
  it.each([
    ['recorded results without an engine', evidence({ engine: null })],
    ['legacy results without engine metadata', undefined],
  ] as const)('keeps only the latest deployment across runtime revisions for %s', (_, results) => {
    const newest = { ...eligible, id: 'newest:c1', runtime: 'b'.repeat(40), results };
    const previous = { ...newest, id: 'previous:c1', runtime: 'a'.repeat(40) };
    const recorded = { ...newest, id: 'recorded:c1', results: evidence({ engine: 'sglang' }) };
    const projection = resultProjection([newest, previous, recorded], state());
    expect(projection.cells.map((cell) => cell.point.id)).toEqual(['newest:c1', 'recorded:c1']);
    expect(projection.cells[0].metadata.engine).toBeNull();
    expect(projection.options.engines).toEqual(['sglang']);
    expect(
      resultProjection([newest, previous], { ...state(), engine: newest.runtime }).cells,
    ).toEqual([]);
  });
  it('uses the legacy P50 only when its complete identity explicitly records client delivery timing', () => {
    const old = resultProjection([eligible], state()).cells[0];
    expect(old.deliveryP50).toBe(eligible.p50);
    const native = { ...eligible, results: evidence({ clientP50: 42 }) };
    expect(resultProjection([native], state()).cells[0].deliveryP50).toBe(42);
    expect(
      resultProjection([{ ...native, results: evidence({ clientP50: null }) }], state()).cells[0]
        .deliveryP50,
    ).toBeNull();
    const identity = JSON.parse(eligible.workloadKey!);
    identity.semantics.boundary = 'harness_seconds';
    expect(
      resultProjection([{ ...eligible, workloadKey: JSON.stringify(identity) }], state()).cells[0]
        .deliveryP50,
    ).toBeNull();
  });
});
