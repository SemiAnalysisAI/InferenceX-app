import { artifactClips } from '@/components/video-benchmark/artifact-clips';
import { canonical, type Json } from '@/components/video-benchmark/bundle';
import {
  liveHistoryEntry,
  videoHistoryEntry,
  type VideoHistoryObservation,
  type VideoHistoryPage,
} from '@/components/video-benchmark/history';
import { comparePoints, medianSpeedup } from '@/components/video-benchmark/comparison';
import { videoPoints } from '@/components/video-benchmark/points';
import { parseResultsState, resultProjection } from '@/components/video-benchmark/results';
import { referenceQualityFixture } from '@/components/video-benchmark/reference-quality.fixture';
import { verifiedQuality } from '@/components/video-benchmark/reference-quality';
import {
  plottedXMetric,
  resultsPlotSeries,
  resultsUnplotted,
} from '@/components/video-benchmark/results-chart';
import type { ResultsEvidence } from '@/components/video-benchmark/results-evidence';
import { videoReproduce } from '@/components/video-benchmark/reproduce';
import { videoPowerChips } from '@/components/video-benchmark/power-telemetry';
import { pointCell, withQuality } from '@/components/video-benchmark/stored';
import { timeSplit } from '@/components/video-benchmark/time-split';
import { videoPowerXView } from '@/lib/power/video-powerx';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi, mock } from 'bun:test';
import { GET } from './route';
import retainedHistory from '../../../../../../cypress/fixtures/api/video-history.json';

const source = (() => vi.fn())();
mock.module('@/app/api/video-runs/route', () => ({ GET: source }));

const observation: VideoHistoryObservation = {
  id: 'h200:c1',
  cell: 'c1',
  hardware: 'NVIDIA H200',
  concurrency: 1,
  runtime: 'frozen-runtime',
  workload: '1344x768 · 8s · 24fps · 50 steps · MiniMax-H3',
  workloadKey: 'frozen-workload',
  model: 'MiniMaxAI/MiniMax-H3',
  status: 'complete',
  valid: 20,
  completed: 20,
  scheduled: 20,
  failed: 0,
  samples: 20,
  p50: 100,
  p90: 110,
  energyKj: 400,
  participating: 4,
  allocated: 8,
  replicas: 1,
  wallSeconds: 3600,
  durationSeconds: 8,
  frameCount: 192,
  avgPowerW: 2000,
  enforcedLimitW: 2800,
  server: { tp: 2, ulysses: 2, attention: 'auto' },
};

function page(observations: VideoHistoryObservation[], nextPage: number | null): VideoHistoryPage {
  return {
    schemaVersion: 1,
    nextPage,
    entries: [
      {
        id: '123.456',
        runId: '123',
        publishedAt: '2026-09-20T00:00:00Z',
        approved: true,
        error: null,
        artifact: {
          id: 456,
          name: 'h3-video-123-1',
          expired: false,
          stored: true,
          size_in_bytes: 1,
        },
        sources: [
          {
            id: '123',
            sha256: 'a'.repeat(64),
            sourceSha: 'b'.repeat(40),
            hardware: 'NVIDIA H200',
            execution: 'complete',
            observedAt: '2026-09-19T00:00:00Z',
            kind: 'observation',
            observations,
            fidelity: null,
            calibration: null,
            releaseQualified: false,
            error: null,
          },
        ],
      },
    ],
  };
}

const pages = [
  page(
    [
      observation,
      {
        ...observation,
        id: 'h200:8g',
        participating: 8,
        p50: 130,
        p90: 140,
        server: { tp: 2, ulysses: 4, attention: 'auto' },
      },
      { ...observation, id: 'h200:c2', cell: 'c2', concurrency: 2, p50: 200, p90: 210 },
      {
        ...observation,
        id: 'smoke:c1',
        hardware: 'NVIDIA B200',
        samples: 3,
        workload: 'short smoke',
        workloadKey: 'short-smoke',
        p90: null,
      },
    ],
    2,
  ),
  page(
    [
      {
        ...observation,
        id: 'h100:c1',
        hardware: 'NVIDIA H100 80GB HBM3',
        p50: 120,
        p90: 130,
        wallSeconds: 4000,
      },
      { ...observation, p50: 999, p90: 999 }, // older re-export must not replace the first
    ],
    null,
  ),
];
const request = (query = '') => new NextRequest(`https://example.test/api/v1/views/video?${query}`);

interface CompactCell {
  point: { workloadKey: string | null };
}
interface CompactOverview {
  cells: CompactCell[];
  overlayCells: CompactCell[];
  workloadMix: CompactCell[];
  history: CompactCell[];
  chipConfigs: CompactCell[];
  workloadKey: string | null;
  options: { workloads: { key: string; identity: Json }[] };
}

/** What a reader rebuilds: every compact workload key replaced by its option's canonical identity. */
function withCanonicalKeys(body: CompactOverview) {
  const keys = new Map(body.options.workloads.map((w) => [w.key, canonical(w.identity)]));
  const expand = <T extends CompactCell>(item: T) => ({
    ...item,
    point: { ...item.point, workloadKey: keys.get(item.point.workloadKey!) },
  });
  return {
    ...body,
    cells: body.cells.map(expand),
    overlayCells: body.overlayCells.map(expand),
    workloadMix: body.workloadMix.map(expand),
    history: body.history.map(expand),
    chipConfigs: body.chipConfigs.map(expand),
    workloadKey: body.workloadKey && keys.get(body.workloadKey),
  };
}
function historyResponse(req: NextRequest) {
  const first = Number(req.nextUrl.searchParams.get('page')) - 1;
  const read = pages.slice(first, first + Number(req.nextUrl.searchParams.get('pages') ?? 1));
  return Response.json({
    schemaVersion: 1,
    entries: read.flatMap((item) => item.entries),
    nextPage: read.at(-1)!.nextPage,
  });
}

/** The JSON the view API answers `query` with. */
const viewBody = async (query: string) => {
  const response = await GET(request(query));
  return response.json();
};
/** One stored run of the default H200 deployment, at `p50` seconds. */
function run(runId: string, p50: number, nextPage: number | null): VideoHistoryPage {
  const read = page([{ ...observation, id: `h200:c1@${runId}`, p50, p90: p50 + 10 }], nextPage);
  const [published] = read.entries;
  published.id = `${runId}.1`;
  published.runId = runId;
  published.sources[0].observedAt = `2026-09-${runId.slice(-2)}T00:00:00Z`;
  return read;
}
const empty = (nextPage: number) => page([], nextPage);
/** The default H200 deployment served by `name`, at `p50` seconds over `wallSeconds`. */
const engine = (name: string, p50: number, wallSeconds: number) => ({
  ...observation,
  id: `h200:${name}`,
  p50,
  wallSeconds,
  results: { engine: name, optimizations: [], precision: 'bf16' } as unknown as ResultsEvidence,
});

beforeEach(() => {
  source.mockReset();
  source.mockImplementation((req: NextRequest) => {
    if (req.nextUrl.searchParams.get('format') === 'history') return historyResponse(req);
    return new Response(null, { status: 204 });
  });
});

describe('VideoGenX view API', () => {
  it('ranks each GPU basis at the exact slowest delivery in overview JSON only', async () => {
    // All engines share one GPU model. Equal prices sort by median, then point key.
    const rows = [
      { ...engine('sglang', 100, 3600), participating: 8 },
      { ...engine('vllm-omni', 100, 3600), participating: 8, allocated: null },
      { ...engine('diffusers', 125, 3600), participating: 8 },
      { ...engine('sol-engine', 125, 4000), participating: 1 },
      { ...engine('unpriced', 125, 4000), wallSeconds: null },
    ];
    const [fast, tied, slower, cheap, unpriced] = rows.map((row) => `123:${row.id}`);
    for (const row of rows) {
      row.results.verified = true;
      row.results.powerValid = true;
      row.results.clientP50 = row.p50;
      row.results.latencies = [...Array.from({ length: 19 }, () => row.p50), row.p50 + 5.001];
    }
    source.mockImplementation((req: NextRequest) =>
      req.nextUrl.searchParams.get('format') === 'history'
        ? Response.json(page(rows, null))
        : new Response(null, { status: 204 }),
    );
    const atLimit = 'r_deadline=130.001&r_tier=r';
    const { deadlineChoices } = await viewBody(atLimit);
    expect(deadlineChoices).toEqual({
      measured: 5,
      quickestMax: 105.001,
      byTime: [fast, tied, slower, cheap, unpriced],
      participating: [cheap, fast, tied, slower],
      allocated: [fast, slower, cheap],
    });
    rows.reverse();
    expect(await viewBody(atLimit)).toMatchObject({ deadlineChoices });
    const early = await viewBody('r_deadline=105');
    expect(early.deadlineChoices).toEqual({
      ...deadlineChoices,
      byTime: [],
      participating: [],
      allocated: [],
    });
    const tighter = await viewBody('r_deadline=130&r_tier=e');
    // Power was metered with all eight GPUs participating. Rank that electricity cost only once.
    expect(tighter.cells).toContainEqual(
      expect.objectContaining({ cost: expect.objectContaining({ allocated: expect.any(Object) }) }),
    );
    expect(tighter.deadlineChoices).toMatchObject({
      byTime: [fast, tied],
      participating: [fast, tied],
      allocated: [],
    });
    const hidden = await viewBody('r_hidden=h200');
    expect(hidden.deadlineChoices.measured).toBe(0);
    expect(await viewBody('view=engines')).not.toHaveProperty('deadlineChoices');
  });

  it('overlays an unstored named run from its live artifact read without approving it', async () => {
    const official = referenceQualityFixture(20, '124', 8, '4'.repeat(64)).stored;
    const history: VideoHistoryPage = {
      schemaVersion: 1,
      nextPage: null,
      entries: [{ ...videoHistoryEntry(official, '2026-09-20T00:00:00Z'), approved: true }],
    };
    const named = referenceQualityFixture(20, '123', 7, 'a'.repeat(64), 'Vera Rubin NVL72');
    const live: VideoHistoryPage = {
      schemaVersion: 1,
      nextPage: null,
      entries: [liveHistoryEntry(named.stored)],
    };
    const liveArtifact = withQuality(
      named.stored,
      verifiedQuality(named.attachment, named.descriptor, named.stored, '9'.repeat(64)),
    );
    source.mockImplementation((req: NextRequest) => {
      const query = req.nextUrl.searchParams;
      if (query.get('format') === 'history') return Response.json(history);
      if (query.get('format') === 'live' && query.get('run') === '123')
        return Response.json(query.get('artifact') === '7' ? liveArtifact : live);
      return new Response(null, { status: 204 });
    });
    const response = await GET(request('view=overview&unofficialrun=123'));
    const body = await response.json();
    const overlay = body.overlayCells.map(
      (cell: { point: { runId: string; approved: boolean } }) => [
        cell.point.runId,
        cell.point.approved,
      ],
    );
    expect(overlay.length).toBeGreaterThan(0);
    expect(overlay).toEqual(overlay.map(() => ['123', false]));
    expect(body.overlayCells[0].point.hardwareKey).toBe('vr200');
    const hidden = await viewBody('unofficialrun=123&r_hidden=vr200');
    expect(hidden.overlayCells).toEqual([]);
    expect(body.cells.map((cell: { point: { runId: string } }) => cell.point.runId)).toEqual([
      '124',
    ]);
    const [clip] = body.clipQuality.groups[0].clips;
    expect([
      clip.quality.candidate.run_id,
      clip.quality.psnrDb,
      clip.quality.reference.url,
    ]).toEqual(['123', 25, '']);
  });

  it('returns published clips with their PSNR and the frame scan of their own slot', async () => {
    const f = referenceQualityFixture(20);
    const { slot_id: slot, media_path: path } = f.attachment.pairs[0].candidate;
    f.stored.sources[0].assets = [[path, { url: '/clip.mp4', downloadUrl: '/clip.mp4' }]];
    const entry = { ...videoHistoryEntry(f.stored, '2026-09-20T00:00:00Z'), approved: true };
    const clips = artifactClips(
      withQuality(f.stored, verifiedQuality(f.attachment, f.descriptor, f.stored, '9'.repeat(64))),
    );
    const visual = { status: 'pending' };
    const answers: Record<string, object> = {
      history: { schemaVersion: 1, nextPage: null, entries: [entry] },
      clips,
      scans: Object.fromEntries(
        Object.keys(clips.sides).map((id) => [
          id,
          [
            ['another-slot', { status: 'failed' }],
            [slot, visual],
          ],
        ]),
      ),
    };
    let scanStatus = 204;
    source.mockImplementation((req: NextRequest) => {
      const format = req.nextUrl.searchParams.get('format')!;
      const answer = answers[format];
      if (format === 'scans' && !answer) return new Response(null, { status: scanStatus });
      return answer ? Response.json(answer) : new Response(null, { status: 204 });
    });
    const { clipQuality } = await viewBody('view=overview');
    expect(clipQuality.status).toBe('ready');
    expect(clipQuality.groups[0].clips).toEqual([
      expect.objectContaining({
        quality: expect.objectContaining({ psnrDb: 25 }),
        visual,
        frameScanStatus: 'pending',
      }),
    ]);
    answers.scans = Object.fromEntries(Object.keys(clips.sides).map((id) => [id, []]));
    const noResult = await viewBody('view=overview');
    expect(noResult.clipQuality.groups[0].clips[0].frameScanStatus).toBe('no_result');
    delete answers.scans;
    const unscanned = await viewBody('view=overview');
    expect(unscanned.clipQuality.groups[0].clips[0]).not.toHaveProperty('visual');
    expect(unscanned.clipQuality.groups[0].clips[0].frameScanStatus).toBe('unavailable');
    scanStatus = 503;
    const outage = await viewBody('view=overview');
    expect(outage.clipQuality.groups[0].clips[0]).toMatchObject({
      quality: { psnrDb: 25 },
      frameScanStatus: 'read_failed',
    });
  });

  it('returns the same results-page selection and economics with read-only stored media metadata', async () => {
    const history = structuredClone(retainedHistory) as unknown as VideoHistoryPage;
    history.nextPage = null;
    // The H200 run again under a wider plan puts a second workload in the workload mix.
    const other = structuredClone(history.entries.find((entry) => entry.runId === '34342452354')!);
    for (const widened of other.sources.flatMap((item) => item.observations)) {
      const identity = JSON.parse(widened.workloadKey!);
      identity.plan.generation.width = 1920;
      widened.workloadKey = canonical(identity);
      widened.id = `other-${widened.id}`;
    }
    history.entries.push(other);
    source.mockImplementation(() => Response.json(history));
    const query =
      'view=overview&r_tier=r&r_deadline=60&r_utilization=0.5&r_hidden=mi355x&unofficialrun=123&r_gpus=999&r_basis=allocated&r_x=p90';
    const response = await GET(request(query));
    expect(response.status).toBe(200);
    const body = await response.json();
    const { compactWorkloadKeys: _keys, ...expected } = resultProjection(
      videoPoints([history]),
      parseResultsState(query),
    );
    expect(withCanonicalKeys(body)).toMatchObject(expected);
    expect(body.cells.length).toBeGreaterThan(0);
    expect(body.workloadMix.length).toBeGreaterThan(0);
    // Each canonical identity travels once, on its option; nothing else in the response embeds it.
    expect(JSON.stringify(body)).not.toContain(String.raw`{\"plan\":`);
    const csvResponse = await GET(request(`${query}&format=csv`));
    const csv = await csvResponse.text();
    const [header, ...rows] = csv.trim().split('\r\n');
    const column = header.split(',').indexOf('workload_key');
    expect(new Set(rows.map((row) => row.split(',')[column]))).toEqual(new Set([body.workloadKey]));
    expect(body.params.view).toBe('overview');
    const removed = ['deploymentCells', 'overlayDeploymentCells', 'allCells', 'params.gpuCount'];
    for (const key of removed) expect(body).not.toHaveProperty(key);
    expect(body.params).toMatchObject({
      xMetric: 'p50',
      costBasis: 'participating',
      // The resolved default, as the inference view returns its precisions.
      precisions: ['bf16'],
    });
    const defaults = resultProjection(
      videoPoints([history]),
      parseResultsState(
        'r_tier=r&r_deadline=60&r_utilization=0.5&r_hidden=mi355x&unofficialrun=123',
      ),
    );
    expect(withCanonicalKeys(body).cells).toEqual(defaults.cells);
    expect(body.coverage.pagesRead).toBe(1);
    expect(
      source.mock.calls.every(([req]) =>
        ['history', 'live', 'clips', 'scans'].includes(req.nextUrl.searchParams.get('format')),
      ),
    ).toBe(true);
    const multiple = await GET(request('view=overview&unofficialruns=123,456'));
    const aliases = await GET(request('view=overview&unofficialrun=123&unofficialruns=456'));
    expect(multiple.status).toBe(400);
    expect(aliases.status).toBe(400);
  });
  it('defaults to the overview and reads the first five History pages in one call', async () => {
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('no-store');
    const body = await response.json();
    expect(body.params.view).toBe('overview');
    expect(body.coverage).toEqual({ pagesRead: 1, maxPages: 5, nextPage: null, truncated: false });
    expect(body.cells.map((cell: { point: { id: string } }) => cell.point.id)).toEqual([
      'h200:c1',
      'h200:8g',
      'h100:c1',
    ]);
    expect(source.mock.calls[0][0].nextUrl.searchParams.toString()).toBe(
      'format=history&page=1&pages=5',
    );
  });

  it('reports the same five-page bound and never silently presents truncated history as complete', async () => {
    source.mockImplementation(() => Response.json(page([], 6)));
    const response = await GET(request());
    const body = await response.json();
    expect(source).toHaveBeenCalledTimes(1);
    expect(body.coverage).toEqual({ pagesRead: 5, maxPages: 5, nextPage: 6, truncated: true });
    expect(body.cells).toEqual([]);
  });

  it.each([
    [0, 1],
    [1, 1],
    [10, 1],
    [11, 2],
    [30, 3],
    [41, 5],
  ])('counts %i complete-history entries as %i pages read', async (count, pagesRead) => {
    const entry = page([], null).entries[0];
    const entries = Array.from({ length: count }, () => entry);
    source.mockImplementation(() => Response.json({ schemaVersion: 1, entries, nextPage: null }));
    const response = await GET(request());
    const body = await response.json();
    expect(body.coverage).toEqual({ pagesRead, maxPages: 5, nextPage: null, truncated: false });
  });

  it('counts both pages when withdrawing two results leaves ten visible entries', async () => {
    const history = page([], null);
    const entries = Array.from({ length: 10 }, () => history.entries[0]);
    source.mockImplementation(() => Response.json({ ...history, entries, sourceEntryCount: 12 }));
    const response = await GET(request());
    const body = await response.json();
    expect(body.coverage.pagesRead).toBe(2);
  });

  it('reports a media read failure as unavailable', async () => {
    source.mockImplementation((req: NextRequest) =>
      req.nextUrl.searchParams.get('format') === 'clips'
        ? Response.json({ error: 'secret-token' }, { status: 503 })
        : historyResponse(req),
    );
    const overviewResponse = await GET(request('view=overview'));
    const body = await overviewResponse.json();
    expect(body.clipQuality.status).toBe('unavailable');
    expect(body.cells.length).toBeGreaterThan(0);
    expect(JSON.stringify(body)).not.toContain('secret-token');
  });

  it('rejects removed views and parameters and strips source errors instead of leaking private details', async () => {
    for (const query of [
      'view=dashboard',
      'view=compare',
      'view=discovery',
      'view=results',
      'view=tradeoff',
      'run=123',
      'run=123&artifact=456',
      'v_x=p50Latency',
      'page=2',
      'r_hidden=h100&r_hidden=h200',
      'view=scaling&format=csv',
      'view=detail',
    ]) {
      const response = await GET(request(query));
      expect(response.status).toBe(400);
    }
    expect(source).not.toHaveBeenCalled();
    source.mockImplementation(() =>
      Response.json({ error: 'secret-token https://private.test' }, { status: 503 }),
    );
    const response = await GET(request());
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'Source data unavailable' });
  });

  it('returns the PowerX video rows from the same transform, one engine per GPU', async () => {
    const sglang = engine('sglang', 100, 3600);
    sglang.results = { ...sglang.results, powerValid: true, peakPowerW: 2400 };
    const history = page([sglang, engine('vllm-omni', 120, 3600)], null);
    source.mockImplementation(() => Response.json(history));
    const query = `view=powerx&r_model=${encodeURIComponent(observation.model)}&r_x=videosPerGpuHour`;
    const response = await GET(request(query));
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('no-store');
    const body = await response.json();
    const expected = videoPowerXView(videoPoints([history]), {
      model: observation.model,
      workload: null,
      precisions: [],
      x: 'videosPerGpuHour',
    });
    expect(body).toMatchObject(structuredClone(expected));
    expect(body.rows.map((row: { engine: string }) => row.engine)).toEqual(['sglang']);
    expect(body.rows[0]).toMatchObject({ kjPerClip: 400, wattsPerGpu: 500 });
    expect(body.headroom[0]).toMatchObject({ peakWatts: 600, tdpWatts: 700 });
    // The Breakdown stack sits on the measured GPU watts and sums to the row's facility watts.
    const [stack] = body.powerBreakdowns[0].points;
    expect(stack).toMatchObject({ key: body.rows[0].key, gpus: body.rows[0].gpus });
    expect(stack.wattsPerGpu.gpu).toBe(500);
    expect(stack.totalWattsPerGpu).toBeCloseTo(body.rows[0].facilityWattsPerGpu, 6);
    expect(body.params).toMatchObject({ view: 'powerx', r_x: 'videosPerGpuHour' });
    for (const rejected of ['view=powerx', `view=powerx&r_model=x&unofficialrun=123`]) {
      source.mockClear();
      const refused = await GET(request(rejected));
      expect(refused.status).toBe(400);
      expect(source).not.toHaveBeenCalled();
    }
  });

  it('applies a facility pue to view=powerx only and rejects an invalid one', async () => {
    const sglang = engine('sglang', 100, 3600);
    sglang.results = { ...sglang.results, powerValid: true, peakPowerW: 2400 };
    const history = page([sglang], null);
    source.mockImplementation(() => Response.json(history));
    const query = `view=powerx&r_model=${encodeURIComponent(observation.model)}&r_x=videosPerGpuHour`;
    const plainResponse = await GET(request(query));
    const plainText = await plainResponse.text();
    const emptyResponse = await GET(request(`${query}&pue=`));
    expect(await emptyResponse.text()).toBe(plainText);
    const plain = JSON.parse(plainText);
    expect(plain.params).not.toHaveProperty('pue');

    const response = await GET(request(`${query}&pue=1.5`));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.params.pue).toBe(1.5);
    const [before] = plain.rows;
    const [after] = body.rows;
    expect(before.systemPower.pue).toBe(1.3);
    expect(after.systemPower.pue).toBe(1.5);
    expect(after.kjPerClip).toBe(before.kjPerClip);
    expect(after.wattsPerGpu).toBe(before.wattsPerGpu);
    expect(after.facilityWattsPerGpu / before.facilityWattsPerGpu).toBeCloseTo(1.5 / 1.3, 9);
    expect(after.facilityKjPerClip / before.facilityKjPerClip).toBeCloseTo(1.5 / 1.3, 9);
    expect(body.powerBreakdowns[0].points[0].totalWattsPerGpu).toBeCloseTo(
      after.facilityWattsPerGpu,
      6,
    );

    for (const [rejected, error] of [
      [`${query}&pue=0.9`, 'Invalid pue: 0.9 (finite number >= 1 required)'],
      [`${query}&pue=abc`, 'Invalid pue: abc (finite number >= 1 required)'],
      ['view=scaling&pue=1.5', 'pue applies to view=powerx only'],
    ]) {
      source.mockClear();
      const refused = await GET(request(rejected));
      expect(refused.status, rejected).toBe(400);
      expect(await refused.json()).toMatchObject({ error, param: 'pue' });
      expect(source).not.toHaveBeenCalled();
    }
  });

  it('answers 502 when the History read is incomplete', async () => {
    source.mockImplementation(() =>
      Response.json(page([observation], null), { headers: { 'X-VideoGenX-Incomplete': '1' } }),
    );
    const response = await GET(request());
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: 'Published history incomplete' });
  });
});

const STORE = 'https://store.public.blob.vercel-storage.com/h3-video-media/v1/objects';

/** Two approved runs whose first clip is stored, answered as the hidden transport does. */
function storedRuns({ approved = true, url = `${STORE}/a/original.mp4`, previewUrl = '' } = {}) {
  const fixtures = [
    referenceQualityFixture(20, '123', 7, 'a'.repeat(64), 'NVIDIA H200'),
    referenceQualityFixture(20, '124', 8, '4'.repeat(64), 'NVIDIA B200'),
  ];
  for (const { stored, attachment } of fixtures)
    stored.sources[0].assets = [
      [
        attachment.pairs[0].candidate.media_path,
        { url, downloadUrl: `${url}?download=1`, ...(previewUrl ? { previewUrl } : {}) },
      ],
    ];
  const history: VideoHistoryPage = {
    schemaVersion: 1,
    nextPage: null,
    entries: fixtures.map(({ stored }) => ({
      ...videoHistoryEntry(stored, '2026-09-20T00:00:00Z'),
      approved,
    })),
  };
  source.mockImplementation((req: NextRequest) => {
    const query = req.nextUrl.searchParams;
    if (query.get('format') === 'history') return Response.json(history);
    const f = fixtures.find(({ stored }) => stored.runId === query.get('run'));
    return f && query.get('format') === 'clips'
      ? Response.json(
          artifactClips(
            withQuality(
              f.stored,
              verifiedQuality(f.attachment, f.descriptor, f.stored, '9'.repeat(64)),
            ),
          ),
        )
      : new Response(null, { status: 204 });
  });
  return { fixtures, history };
}
interface KeyedCell {
  point: { runId: string; id: string; hardwareKey: string };
}
const keyOf = ({ point }: KeyedCell) => `${point.runId}:${point.id}`;
const pointQuery = (name: string, key: string) => `${name}=${encodeURIComponent(key)}`;

describe('VideoGenX clip fields', () => {
  it('returns seconds, outcome, file checks and the URL the player uses', async () => {
    const previewUrl = `${STORE}/b/web.mp4`;
    const { fixtures } = storedRuns({ previewUrl });
    const { clipQuality } = await viewBody('');
    const clips = clipQuality.groups.flatMap((group: { clips: object[] }) => group.clips);
    expect(clips).toHaveLength(2);
    const [side] = Object.values(artifactClips(fixtures[0].stored).sides);
    const own = clips.find((clip: { hardware: string }) => clip.hardware === 'h200');
    const record = side.records.find(({ slotId }) => slotId === own.slotId)!;
    expect(own.seconds).toBe(record.seconds);
    expect(own.outcome).toBe(record.outcome ?? null);
    expect(own.fileChecks).toEqual(new Map(side.fileChecks).get(own.slotId));
    expect(own.fileChecks.main.length).toBeGreaterThan(0);
    expect(own.url).toBe(previewUrl);
    const requests = clipQuality.requests.find(
      (item: { hardware: string }) => item.hardware === 'h200',
    );
    expect(requests.requests).toHaveLength(side.records.length);

    storedRuns();
    const original = await viewBody('');
    expect(original.clipQuality.groups[0].clips[0].url).toBe(`${STORE}/a/original.mp4`);
    expect(JSON.stringify(original)).not.toContain('download=1');
  });

  it.each([
    ['a query string', `${STORE}/a/clip.mp4?token=secret`],
    ['credentials', 'https://user:secret@example.test/clip.mp4'],
    ['a local path', '/api/video-runs/media?path=secret'],
  ])('withholds a clip URL with %s', async (_name, url) => {
    storedRuns({ url });
    const body = await viewBody('');
    expect(body.clipQuality.groups[0].clips[0].url).toBeNull();
    expect(JSON.stringify(body.clipQuality)).not.toContain('secret');
  });

  it('withholds the URL and file checks of an unapproved run', async () => {
    storedRuns({ approved: false });
    const body = await viewBody('unofficialrun=123');
    const clips = body.clipQuality.groups.flatMap((group: { clips: object[] }) => group.clips);
    expect(clips.length).toBeGreaterThan(0);
    for (const clip of clips) expect(clip).toMatchObject({ url: null, fileChecks: null });
    expect(JSON.stringify(body.clipQuality)).not.toContain('original.mp4');
  });
});

describe('VideoGenX chart data', () => {
  beforeEach(() => {
    source.mockImplementation(historyResponse);
  });
  it.each([
    '',
    'r_x=gpus&r_optimal=0',
    'r_y=videosPerGpuHour&r_optimal=0',
    'r_y=kjPerClip&r_lossy=1',
    'r_hidden=h200',
    'r_tier=e',
    'r_x=bad&r_y=bad',
  ])('plots what the page plots for "%s"', async (query) => {
    const { chart, cells, overlayCells } = await viewBody(query);
    const state = parseResultsState(`?${query}`);
    const projection = resultProjection(videoPoints(pages), { ...state, hidden: [] });
    const shown = [...projection.cells, ...projection.overlayCells];
    expect(chart.x).toBe(plottedXMetric(state.xMetric, false));
    expect(chart.y).toBe(state.yMetric);
    const expected = resultsPlotSeries(shown, null, state).filter(
      (item) => !state.hidden.includes(item.hardwareKey),
    );
    expect(expected.length).toBeGreaterThan(0);
    expect(
      chart.series.map(({ key, points, frontier }: Record<string, unknown>) => ({
        key,
        points,
        frontier,
      })),
    ).toEqual(
      expected.map((item) => ({
        key: item.key,
        points: item.points.map(({ key, x, y, optimal }) => ({ key, x, y, optimal })),
        frontier: item.frontier.map(({ key }) => key),
      })),
    );
    expect(chart.unplotted).toEqual(resultsUnplotted(shown, state));
    const keys = new Set([...cells, ...overlayCells].map(keyOf));
    for (const { points } of chart.series)
      for (const { key } of points) expect(keys.has(key)).toBe(true);
  });

  it('plots Chip config history on p50, its points named in history', async () => {
    const { chipConfigs } = await viewBody('');
    const { chart, history } = await viewBody(
      `r_x=gpus&r_optimal=0&${pointQuery('r_configs', chipConfigs[0].key)}`,
    );
    expect(chart.x).toBe('p50');
    const keys = chart.series.flatMap(({ points }: { points: { key: string }[] }) =>
      points.map(({ key }) => key),
    );
    expect(keys.length).toBeGreaterThan(0);
    expect(history.map(keyOf)).toEqual(expect.arrayContaining(keys));
  });

  it('draws nothing for a model whose deployment is withheld', async () => {
    source.mockImplementation(() =>
      Response.json({
        ...page([{ ...observation, model: 'MiniMaxAI/MiniMax-M4' }], null),
      }),
    );
    const { chart, cells } = await viewBody('r_x=gpus');
    expect(cells).toHaveLength(1);
    expect(chart).toMatchObject({ series: [], unplotted: [] });
    const compared = await viewBody(
      `view=compare&r_against=reference&${pointQuery('r_point', keyOf(cells[0]))}`,
    );
    expect(compared).toMatchObject({ candidate: null, baseline: null, comparison: null });
  });
});

describe('VideoGenX comparison view', () => {
  it('compares two deployments and pairs their clips as the stage does', async () => {
    storedRuns();
    const { cells } = await viewBody('');
    const [b200, h200] = ['b200', 'h200'].map((key) =>
      cells.find((cell: KeyedCell) => cell.point.hardwareKey === key)!,
    );
    const query = `view=compare&${pointQuery('r_point', keyOf(b200))}&${pointQuery('r_against', keyOf(h200))}`;
    const body = await viewBody(query);
    expect(body.candidate).toEqual(b200);
    expect(body.baseline).toEqual(h200);
    expect(body.params).toMatchObject({
      view: 'compare',
      point: keyOf(b200),
      against: keyOf(h200),
    });
    expect(body.comparison).toEqual({
      medianSpeedup: medianSpeedup(h200.point, b200.point),
      ...comparePoints(h200.point, b200.point),
      relativeCost: {
        participating: b200.cost.participating.perVideo / h200.cost.participating.perVideo,
        allocated:
          b200.cost.allocated && h200.cost.allocated
            ? b200.cost.allocated.perVideo / h200.cost.allocated.perVideo
            : null,
      },
      relativeEnergy:
        b200.point.energyKj && h200.point.energyKj
          ? b200.point.energyKj / h200.point.energyKj
          : null,
    });
    expect(body.clips.status).toBe('ready');
    expect(body.clips.pairs).toHaveLength(1);
    expect(body.clips.pairs[0]).toMatchObject({
      candidate: { hardware: 'b200', url: `${STORE}/a/original.mp4` },
      baseline: { hardware: 'h200', url: `${STORE}/a/original.mp4` },
    });
    expect(body.clips.requests.map((item: { hardware: string }) => item.hardware)).toEqual([
      'b200',
      'h200',
    ]);

    // A hidden or unknown baseline stays null and never borrows another deployment.
    for (const other of [`${query}&r_hidden=h200`, query.replace(/r_against=.*/u, 'r_against=1:x')])
      expect(await viewBody(other)).toMatchObject({
        candidate: { point: { id: b200.point.id } },
        baseline: null,
        comparison: null,
        clips: { pairs: [{ baseline: null }] },
      });
    // Without its candidate, the baseline's clips are never returned as the candidate's.
    expect(await viewBody(`${query}&r_hidden=b200`)).toMatchObject({
      candidate: null,
      comparison: null,
      clips: { status: 'unavailable', pairs: [] },
    });
  });

  it('plays a deployment against its reference, and gives a lossless one no twin', async () => {
    storedRuns();
    const { cells } = await viewBody('');
    const point = pointQuery('r_point', keyOf(cells[0]));
    const reference = await viewBody(`view=compare&${point}&r_against=reference`);
    expect(reference).toMatchObject({ baseline: null, comparison: null });
    expect(reference.clips.pairs[0].candidate.quality.reference.case_id).toBe('drum-taps');
    expect(await viewBody(`view=compare&${point}&r_against=twin`)).toMatchObject({
      baseline: null,
      comparison: null,
    });
  });

  it('resolves twin to the lossless deployment the page pairs a lossy one with', async () => {
    const results = {
      engine: 'sglang',
      precision: 'bf16',
      optimizations: [] as string[],
      powerValid: true,
    };
    source.mockImplementation((req: NextRequest) =>
      req.nextUrl.searchParams.get('format') === 'history'
        ? Response.json(
            page(
              [
                { ...observation, results } as unknown as VideoHistoryObservation,
                {
                  ...observation,
                  id: 'h200:lossy',
                  p50: 50,
                  results: { ...results, optimizations: ['teacache'] },
                } as unknown as VideoHistoryObservation,
              ],
              null,
            ),
          )
        : new Response(null, { status: 204 }),
    );
    const body = await viewBody('view=compare&r_point=123:h200:lossy&r_against=twin');
    expect(body.candidate.point.id).toBe('h200:lossy');
    expect(body.baseline.point.id).toBe('h200:c1');
    expect(body.comparison.medianSpeedup).toBe(2);
    expect(body.clips).toEqual({ status: 'unavailable', pairs: [], requests: [] });
  });

  it.each([
    'view=compare',
    'view=compare&r_point=1:a',
    'view=compare&r_against=1:a',
    'view=compare&r_point=1:a&r_against=1:a',
    'view=compare&r_point=1:a&r_against=1:b&r_against=1:c',
    'view=compare&r_point=1:a&r_against=1:b&format=csv',
    'r_against=1:a',
    'view=detail&r_point=1:a&r_against=1:b',
  ])('rejects %s', async (query) => {
    const response = await GET(request(query));
    expect(response.status).toBe(400);
  });
});

describe('VideoGenX qualification', () => {
  describe('Scaling, Engines, repeatability and detail views', () => {
    it('scales each drawn line from its fewest GPUs and leaves a hidden chip out', async () => {
      const { lines } = await viewBody('view=scaling');
      expect(
        lines.map((line: { hardwareKey: string; baseline: { point: { id: string } } }) => [
          line.hardwareKey,
          line.baseline.point.id,
        ]),
      ).toEqual([['h200', 'h200:c1']]);
      // 4 → 8 GPUs at one wall time: the median grows from 100 to 130 s and each clip costs
      // twice the GPU-seconds, so half the linear efficiency.
      expect(lines[0].steps).toHaveLength(1);
      const [step] = lines[0].steps;
      expect([step.cell.point.id, step.ideal, step.speedup, step.efficiency]).toEqual([
        'h200:8g',
        2,
        100 / 130,
        0.5,
      ]);
      expect([lines[0].baseline.gpuSecondsPerClip, step.cell.gpuSecondsPerClip]).toEqual([
        720, 1440,
      ]);
      const hidden = await viewBody('view=scaling&r_hidden=h200');
      expect(hidden.lines).toEqual([]);
      expect(hidden.params).toMatchObject({ view: 'scaling', hidden: ['h200'] });
    });

    it('sets every engine side by side while the Engine control narrows the chart to one', async () => {
      const history = page([engine('sglang', 100, 3600), engine('vllm-omni', 125, 3000)], null);
      source.mockImplementation(() => Response.json(history));
      const { engines, rows, params } = await viewBody('view=engines&r_engine=sglang');
      expect(params.engine).toBe('sglang');
      expect(engines).toEqual(['sglang', 'vllm-omni']);
      expect(rows).toHaveLength(1);
      const [row] = rows;
      expect(Object.keys(row.cells)).toEqual(['sglang', 'vllm-omni']);
      // SGLang's median is 1.25× sooner; its 3600 s wall against 3000 s makes its clip 20% dearer.
      expect([row.gpus, row.faster, row.speedup, row.relativeCost]).toEqual([
        4,
        'sglang',
        1.25,
        1.2,
      ]);
    });

    it('gives a named run’s two engines rows of their own and a hidden chip’s engine no column', async () => {
      const official = page(
        [
          engine('sglang', 100, 3600),
          { ...engine('sol-engine', 90, 3000), id: 'h100:sol', hardware: 'NVIDIA H100 80GB HBM3' },
        ],
        null,
      ).entries[0];
      const named = page(
        [
          { ...engine('sglang', 110, 3600), id: 'named:sglang' },
          { ...engine('vllm-omni', 99, 3600), id: 'named:vllm' },
        ],
        null,
      ).entries[0];
      const history: VideoHistoryPage = {
        schemaVersion: 1,
        nextPage: null,
        entries: [{ ...named, id: '124.456', runId: '124', approved: false }, official],
      };
      source.mockImplementation(() => Response.json(history));
      const { engines, rows } = await viewBody('view=engines&unofficialrun=124&r_hidden=h100');
      expect(engines).toEqual(['sglang', 'vllm-omni']);
      expect(
        rows.map((row: { overlay: boolean; cells: Record<string, unknown>; faster: string }) => [
          row.overlay,
          Object.keys(row.cells),
          row.faster,
        ]),
      ).toEqual([
        [false, ['sglang'], null],
        [true, ['vllm-omni', 'sglang'], 'vllm-omni'],
      ]);
    });

    it('reads the deployment detail from the artifact of the point r_point names', async () => {
      const official = referenceQualityFixture(20, '124', 8, '4'.repeat(64));
      const history: VideoHistoryPage = {
        schemaVersion: 1,
        nextPage: null,
        entries: [{ ...videoHistoryEntry(official.stored, null), approved: true }],
      };
      source.mockImplementation((req: NextRequest) =>
        Response.json(
          req.nextUrl.searchParams.get('format') === 'history' ? history : official.stored,
        ),
      );
      const overview = await viewBody('view=overview');
      const [first] = overview.cells;
      const point = `r_point=${encodeURIComponent(`${first.point.runId}:${first.point.id}`)}`;
      const { cell, detail } = await viewBody(`view=detail&${point}`);
      expect(cell.point.id).toBe(first.point.id);
      // The cell the detail page reads through usePublishedCell.
      const stored = pointCell(official.stored, first.point)!;
      expect(detail.timeSplit).toEqual(timeSplit(stored.cell));
      // The Reproduce sheet's command, configs and environment, from the same builder.
      expect(detail.reproduce).toEqual(videoReproduce(stored.bundle, stored.cell));
      // The per-chip power statistics the telemetry table computes.
      expect(detail.powerChips).toEqual(videoPowerChips(stored.bundle, stored.cell));
      expect(
        detail.settings.find((setting: { id: string }) => setting.id === 'gpus').value,
      ).toEqual({ state: 'recorded', value: first.point.participating });
      expect(
        await viewBody(`view=detail&${point}&r_hidden=${first.point.hardwareKey}`),
      ).toMatchObject({
        cell: null,
        detail: null,
      });
    });

    it('counts runs from History pages past the first read toward repeatability', async () => {
      const deep = [
        run('20', 100, 2),
        empty(3),
        empty(4),
        empty(5),
        empty(6),
        run('11', 110, null),
      ];
      source.mockImplementation((req: NextRequest) => {
        const first = Number(req.nextUrl.searchParams.get('page')) - 1;
        const read = deep.slice(first, first + Number(req.nextUrl.searchParams.get('pages')));
        return Response.json({
          schemaVersion: 1,
          entries: read.flatMap((item) => item.entries),
          nextPage: read.at(-1)!.nextPage,
        });
      });
      const { cells, coverage } = await viewBody('view=repeatability');
      expect(coverage.truncated).toBe(true);
      expect(cells.map((cell: { point: { runId: string } }) => cell.point.runId)).toEqual(['20']);
      expect(cells[0].repeatability).toEqual({
        runs: 2,
        since: '2026-09-11',
        min: 100,
        max: 110,
        otherRevisions: 0,
      });
      expect(source.mock.calls.map(([req]) => req.nextUrl.searchParams.get('page'))).toEqual([
        '1',
        '6',
      ]);
    });
  });
});
