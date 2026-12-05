// @test-environment jsdom
import { readFileSync } from 'node:fs';

import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { afterEach, describe, expect, it, vi } from 'bun:test';

import { ThemeProvider } from '@/components/ui/theme-provider';
import { overlayRunColor } from '@/lib/charts/overlay-run-style';
import { APP_THEMES } from '@/lib/themes/themes';
import {
  $,
  $$,
  click,
  contains,
  dispatch,
  eventually,
  fakeLayout,
  findContaining,
  get,
  intercept,
  isVisible,
  observeRequests,
  render,
  searchParam,
  select,
  type,
  type FetchRoute,
  type InterceptedRequest,
} from '@/test/dom';
import { withProviders } from '@/test/mock-providers';

import retainedHistory from '../../../cypress/fixtures/api/video-history.json';
import { servingArtifact } from '../../../cypress/support/video-artifacts';
import type { VideoHistoryObservation, VideoHistoryPage } from './history';
import type { VideoPoint } from './metrics';
import { videoPoints } from './points';
import { parseResultsState } from './results';
import type { ResultsEvidence } from './results-evidence';
import VideoDashboard from './VideoDashboard';

// Every video request must be a read; media is never published from here.
let videoRequests: InterceptedRequest[] = [];
afterEach(() => {
  for (const request of videoRequests) {
    expect(request.method).toBe('GET');
    expect(request.url.searchParams.get('format')).not.toBe('media');
  }
  videoRequests = [];
});

function readOnlyVideoRequests() {
  observeRequests((request) => {
    if (request.url.pathname === '/api/video-runs') videoRequests.push(request);
  });
  intercept('GET', '/api/video-runs?run=*', { status: 204 });
}

/** A clone of the retained metadata; mutations are test data, not benchmark evidence. */
function resultHistory(edit?: (observation: VideoHistoryObservation) => void): VideoHistoryPage {
  const page = structuredClone(retainedHistory) as unknown as VideoHistoryPage;
  for (const entry of page.entries)
    for (const source of entry.sources)
      for (const observation of source.observations) edit?.(observation);
  return page;
}

async function mount({
  pathname = '/vgx',
  search = '?r_y=videosPerGpuHour',
  edit,
  editPage,
  theme,
}: {
  pathname?: string;
  search?: string;
  edit?: (observation: VideoHistoryObservation) => void;
  editPage?: (page: VideoHistoryPage) => void;
  theme?: 'light' | 'dark';
} = {}): Promise<FetchRoute> {
  if (theme) localStorage.setItem('theme', theme);
  // The Cypress viewport was 1280 px wide; the chart sizes itself from its container.
  fakeLayout(1280, 600);
  readOnlyVideoRequests();
  const page = resultHistory(edit);
  editPage?.(page);
  const history = intercept('GET', '/api/video-runs?format=history&page=1*', { body: page });
  window.history.replaceState(null, '', `${window.location.pathname}${search}`);
  const dashboard = (
    <PathnameContext.Provider value={pathname}>
      <VideoDashboard />
    </PathnameContext.Provider>
  );
  render(
    withProviders(
      theme ? (
        <ThemeProvider
          attribute="class"
          defaultTheme={theme}
          enableSystem={false}
          themes={APP_THEMES}
        >
          {dashboard}
        </ThemeProvider>
      ) : (
        dashboard
      ),
    ),
  );
  await eventually(() => expect(history.calls.length).toBeGreaterThan(0));
  await eventually(() => expect(isVisible($('[data-testid="video-results"]'))).toBe(true));
  return history;
}

const points = (selector = '') => $$(`[data-testid="video-results-chart"] .dot-group${selector}`);
const hardwarePoints = (hardware: string) => points(`[data-hardware="${hardware}"]`);
const offStage = (hardware: string) =>
  hardwarePoints(hardware).filter((point) => !Object.hasOwn(point.dataset, 'clipRole'));
const playing = () => points('[data-clip-role="playing"]');
const clipVideo = () => $('[data-testid="video-results-clip"][data-hardware="b200"] video');
const previousRun = () =>
  get('[data-testid="results-run-context"] button[aria-label="Previous run"]');
/** The streamed dashboard replaces the pending shell, so an edit made in it would be lost. */
const focusFirstControl = (focusable: boolean) => {
  const button = get<HTMLButtonElement>('[data-testid="video-results"] button');
  button.focus();
  expect(document.activeElement === button).toBe(focusable);
};
/** d3 keeps each point's datum on its node. */
const datum = <T,>(node: Element) => (node as unknown as { __data__: T }).__data__;
const gpusOf = (node: Element) =>
  datum<{ cell: { point: VideoPoint } }>(node).cell.point.participating;
const config = () => get<HTMLSelectElement>('[data-testid="video-results-config"]');
const against = () => get<HTMLSelectElement>('[data-testid="video-results-against"]');
const fastest = () => get('[data-testid^="video-results-quick-answer-fastest"]');
const stagePill = (side: 'a' | 'b') =>
  get(`[data-side="${side}"] [data-testid="video-results-pill"]`);
const text = (selector: string) => get(selector).textContent ?? '';
/** A point's centre in the plot, as the pointer position of a mouse event there. */
const centre = (point: Element) => {
  const { x, y } = /translate\((?<x>[\d.]+),(?<y>[\d.]+)\)/u.exec(
    point.getAttribute('transform')!,
  )!.groups!;
  return { clientX: Number(x), clientY: Number(y) };
};
const legendRows = () => $$('[data-testid="chart-legend"] li label').map((row) => row.textContent);
const enter = (node: Element) => dispatch(node, new MouseEvent('mouseenter'));
const leave = (node: Element) => dispatch(node, new MouseEvent('mouseleave'));
const shape = (node: Element) => get('.visible-shape', node);
const labelOf = (point: Element) => get<SVGTextElement>('.point-label', point);
const openPoint = async (hardware: string, overlay = false) => {
  click(
    await eventually(() =>
      get(
        `[data-testid="video-results-chart"] .dot-group[data-hardware="${hardware}"][data-overlay="${overlay}"] .visible-shape`,
      ),
    ),
  );
  click(
    await eventually(() =>
      get('[data-testid="point-details-panel"] [data-action="view-telemetry"]'),
    ),
  );
};
const toggleHardware = (hardware: string) => click(get(`label[for="checkbox-${hardware}"]`));
/** A chart point as its table row names it: "b200", or "b200 · unofficial" for a named run. */
const drawnChip = (point: HTMLElement) =>
  point.dataset.overlay === 'true'
    ? `${point.dataset.hardware} · unofficial`
    : point.dataset.hardware;
const tableRows = (table: Element) => $$<HTMLTableRowElement>('tbody tr', table);
const rowChip = (row: HTMLTableRowElement) => row.cells[0].textContent.toLowerCase();
/** The Y axis ticks from the bottom up: each one's value and its distance from the plot's top. */
const yTicks = () =>
  $$('[data-testid="video-results-chart"] .y-axis .tick').map((tick) => ({
    value: Number(tick.textContent),
    top: Number(/,(?<top>[\d.]+)\)/u.exec(tick.getAttribute('transform')!)!.groups!.top),
  }));
const fillOf = (hardware: string) =>
  get(
    `[data-testid="video-results-chart"] .dot-group[data-hardware="${hardware}"] .visible-shape`,
  ).getAttribute('fill');
const chooseEngine = (label: string) =>
  click(contains('button', label, get('[data-testid="results-engine"]')));
const plottedY = (hardware: string) =>
  datum<{ y: number }>(points(`[data-hardware="${hardware}"][data-overlay="false"]`)[0]).y;
const chooseOption = async (selector: string, option: string) => {
  click(get(selector));
  click(await eventually(() => contains('[data-select-option]', option)));
};
const popstate = (search: string) => {
  window.history.replaceState(null, '', `${window.location.pathname}${search}`);
  dispatch(window, new PopStateEvent('popstate'));
};

const B200_RUN = '34341996789';
const FRAME = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="9"/>')}`;
/** Leaves the B200 run unapproved on a workload no approved source publishes. */
const namedOnlyWorkload = (page: VideoHistoryPage) => {
  const entry = page.entries.find((item) => item.runId === B200_RUN)!;
  entry.approved = false;
  let namedWorkload = '';
  for (const source of entry.sources)
    for (const observation of source.observations) {
      const workload = JSON.parse(observation.workloadKey!);
      workload.plan.cases[0].seed += 1;
      observation.workloadKey = JSON.stringify(workload);
      if (observation.concurrency === 1) namedWorkload = observation.id;
    }
  return namedWorkload;
};

/**
 * Adds 1-, 2- and 8-GPU points to the B200 run, drawn and playable but neither its lead nor where
 * the stage opens: 1 and 2 GPUs are slower but more efficient, 8 GPUs is the fastest, costliest
 * end. Serves the run's published clips with first frames. Returns the read's route and URL.
 */
interface FrontierRead {
  route: FetchRoute;
  read: string;
}
const b200Frontier = (page: VideoHistoryPage, frame = FRAME): FrontierRead => {
  for (const entry of page.entries) entry.publishedAt = '2026-11-01T00:00:00.000Z';
  const source = page.entries.find((entry) => entry.runId === B200_RUN)!.sources[0];
  const lead = source.observations.find((observation) => observation.concurrency === 1)!;
  for (const [gpus, p50] of [
    [1, 300],
    [2, 150],
    [8, 40],
  ])
    source.observations.push({ ...lead, id: `${lead.id}-g${gpus}`, participating: gpus, p50 });
  const point = videoPoints([page]).find((item) => item.id === lead.id)!;
  const saved = servingArtifact(Number(B200_RUN), point.artifactId, 'NVIDIA B200');
  saved.sources[0].checksums = saved.sources[0].checksums.map(([path, sha]) => [
    path,
    path === 'manifest.json' ? lead.id.split(':')[0] : sha,
  ]);
  saved.sources[0].assets = saved.sources[0].assets.map(([path, asset]) => [
    path,
    { ...asset, posterUrl: frame },
  ]);
  const read = `/api/video-runs?run=${B200_RUN}&artifact=${point.artifactId}&format=published`;
  return { route: intercept('GET', read, { body: saved }), read };
};

/** Adds an unapproved re-export of the B200 run, so the official B200 line stays drawn. */
const NAMED_RUN = '90000000003';
const addNamedRun = (page: VideoHistoryPage) => {
  const named = structuredClone(page.entries.find((entry) => entry.runId === B200_RUN)!);
  named.runId = NAMED_RUN;
  named.artifact.id = 99993;
  named.approved = false;
  // Distinct observation IDs, so neither copy displaces the other's points.
  for (const source of named.sources)
    for (const observation of source.observations) observation.id = `named-${observation.id}`;
  page.entries.unshift(named);
};

const evidence = (observation: VideoHistoryObservation): ResultsEvidence => ({
  workloadHash: 'a'.repeat(64),
  manifestHash: observation.id.split(':')[0],
  verified: true,
  engine: 'sglang',
  mode: 't2v',
  attempted: 20,
  notStarted: 0,
  latencies: Array.from({ length: 20 }, (_, index) => 70 + index * 0.5),
  clientP50: 75,
  powerValid: true,
  powerSamples: 2,
  peakPowerW: 3900,
  gpuMemoryMiB: null,
  warmupSeconds: 38.2,
  failures: { timeout: 0, oom: 0, engine: 0, transport: 0, other: 0 },
});

const engines = () => [...new Set(hardwarePoints('b200').map((group) => group.dataset.engine))];

/** Mounts with the approved B200 C1 point's receipt stored, where its detail view reads it. */
async function mountWithReceipt() {
  let read = '';
  let saved!: ReturnType<typeof servingArtifact>;
  await mount({
    editPage: (page) => {
      const point = videoPoints([page]).find(
        (item) => item.hardwareKey === 'b200' && item.concurrency === 1,
      )!;
      saved = servingArtifact(Number(point.runId), point.artifactId, 'NVIDIA B200');
      saved.sources[0].checksums = saved.sources[0].checksums.map(([path, sha]) => [
        path,
        path === 'manifest.json' ? point.id.split(':')[0] : sha,
      ]);
      read = `/api/video-runs?run=${point.runId}&artifact=${point.artifactId}&format=published`;
      intercept('GET', read, { body: saved });
    },
  });
  const document = (path: string) =>
    saved.sources[0].documents.find(([name]) => name === path)![1] as unknown;
  return { document, restore: () => intercept('GET', read, { body: saved }) };
}

describe('VideoGenX Results', () => {
  it('shows the loading state without reading History while the server streams the cohort', async () => {
    readOnlyVideoRequests();
    const history = intercept('GET', '/api/video-runs?format=history&page=*', {
      body: { schemaVersion: 1, entries: [], nextPage: null },
    });
    const initialData = { state: parseResultsState('?r_tier=r'), history: null, sides: {} };
    render(
      withProviders(
        <PathnameContext.Provider value="/vgx">
          <VideoDashboard initialData={initialData} pending />
        </PathnameContext.Provider>,
      ),
    );
    // The clips lead the page with a status of their own.
    expect(get('[role="status"]:not(#comparison-clips *)').textContent).toContain(
      'Loading video results',
    );
    // The chart card waits as a skeleton, never as an empty chart.
    expect(isVisible(get('[data-testid="video-results-chart-skeleton"]'))).toBe(true);
    expect(document.querySelector('[data-testid="video-results-chart"]')).toBeNull();
    expect(isVisible(get('[data-testid="video-results"]'))).toBe(true);
    expect(history.calls).toHaveLength(0);
    focusFirstControl(false);
    render(
      withProviders(
        <PathnameContext.Provider value="/vgx">
          <VideoDashboard initialData={initialData} />
        </PathnameContext.Provider>,
      ),
    );
    await eventually(() => expect(history.calls.length).toBeGreaterThan(0));
    await eventually(() => focusFirstControl(true));
  });

  it('ignores retired controls and plots every named-run GPU count on either X axis', async () => {
    await mount({
      search:
        '?unofficialrun=34341996789&r_gpus=3&r_basis=allocated&r_x=p90&r_y=videosPerGpuHour&r_optimal=0',
      editPage: (page) => {
        const entry = page.entries.find((item) => item.runId === '34341996789')!;
        entry.approved = false;
        const source = entry.sources[0];
        const fourGpu = source.observations.find((observation) => observation.cell === 'c1')!;
        source.observations.push({
          ...structuredClone(fourGpu),
          id: 'two-gpu:c1',
          participating: 2,
          allocated: 2,
        });
      },
    });
    const consoleError = vi.spyOn(console, 'error');
    const overlay = '[data-hardware="b200"][data-overlay="true"]';
    expect($('[data-testid="results-table"]')).toBeNull();
    expect($('[data-testid="results-gpus"]')).toBeNull();
    expect($('[data-testid="results-cost-basis"]')).toBeNull();
    await eventually(() =>
      expect(text('[data-testid="video-results-chart"] .x-axis-label')).toContain(
        'Median time to generate',
      ),
    );
    await eventually(() => expect(points(overlay)).toHaveLength(2));
    // Same latency on half the boards doubles videos per GPU-hour, so the 4-GPU cell is dominated.
    expect(points(`${overlay}[data-optimal="false"]`)).toHaveLength(1);
    const values = points(overlay)
      .map((point) => datum<{ y: number }>(point).y)
      .toSorted((a, b) => a - b);
    expect(values[1]).toBeCloseTo(values[0] * 2, 9);
    click(get('[data-testid="results-x-metric"]'));
    const unmeasured = await eventually(() => text('[data-testid="results-x-unmeasured"]'));
    expect(unmeasured).toContain('Quality loss vs lossless (LPIPS)');
    expect(unmeasured).toContain('Per-GPU peak memory');
    click(contains('[data-select-option]', 'GPUs per deployment'));
    await eventually(() => expect(searchParam('r_x')).toBe('gpus'));
    await eventually(() =>
      expect(text('#video-results-chart-title')).toContain('vs. GPUs per deployment'),
    );
    await eventually(() =>
      expect(text('[data-testid="video-results-chart"] .x-axis-label')).toBe('GPUs per deployment'),
    );
    await eventually(() =>
      expect(
        points(overlay)
          .map((point) => datum<{ x: number }>(point).x)
          .toSorted(),
      ).toEqual([2, 4]),
    );
    expect(points(`${overlay}[data-optimal="false"]`)).toHaveLength(1);
    expect($('[data-testid="video-results-chart"] .dot-group .point-label')).toBeNull();
    expect(
      consoleError.mock.calls.some((args) => /Cannot update a component/u.test(String(args[0]))),
    ).toBe(false);
    click(get('label[for="video-results-optimal"]'));
    await eventually(() => {
      expect(points(overlay)).toHaveLength(1);
      expect(points(overlay)[0].dataset.optimal).toBe('true');
    });
    expect(searchParam('r_optimal')).toBeNull();
    for (const key of ['r_gpus', 'r_basis']) expect(searchParam(key)).toBeNull();
    enter(points(overlay)[0]);
    await eventually(() =>
      expect(text('[data-chart-tooltip="video-results-chart"] [data-hover-notice]')).toBe(
        '✕ #34341996789',
      ),
    );
    expect(text('[data-chart-tooltip="video-results-chart"]')).toContain('Median s');
    leave(points(overlay)[0]);
    toggleHardware('b200');
    await eventually(() => expect(hardwarePoints('b200')).toHaveLength(0));
    expect(points(overlay)).toHaveLength(0);
  });

  it('names the latency and its sample in the zh hover card, where the GPU axis title does not', async () => {
    await mount({
      pathname: '/zh/vgx',
      search: '?r_x=gpus&r_y=videosPerGpuHour',
      edit: (observation) => {
        observation.results = evidence(observation);
      },
    });
    enter(
      await eventually(() =>
        get('[data-testid="video-results-chart"] .dot-group[data-hardware="b200"]'),
      ),
    );
    await eventually(() =>
      expect(text('[data-chart-tooltip="video-results-chart"]')).toContain('中位耗时 (s)'),
    );
    expect(text('[data-chart-tooltip="video-results-chart"] [data-clip-sample]')).toBe(
      '20 条视频：70.0–79.5 s',
    );
  });

  it('labels every line’s points with their GPU counts and says what a median summarises', async () => {
    await mount({
      edit: (observation) => {
        observation.results = evidence(observation);
        // H100 lost two clips, so its median is of 18.
        if (observation.hardware.includes('H100')) {
          observation.valid = 18;
          observation.failed = 2;
          observation.results.latencies = observation.results.latencies!.slice(0, 18);
        }
      },
      editPage: (page) => {
        b200Frontier(page);
      },
    });
    await eventually(() => expect(hardwarePoints('b200')).toHaveLength(4));
    // The unit is named once per line, on its fewest GPUs.
    expect(
      hardwarePoints('b200')
        .map((point) => labelOf(point).textContent)
        .toSorted(),
    ).toEqual(['1 GPU', '2', '4', '8']);
    // A line nobody hovers or plays shows its label too.
    const h200 = hardwarePoints('h200')[0];
    expect(Object.hasOwn(h200.dataset, 'clipRole')).toBe(false);
    await eventually(() => expect(labelOf(h200).style.display).toBe(''));
    expect(labelOf(h200).textContent).toBe('4 GPU');
    const h100 = hardwarePoints('h100')[0];
    const sample = '[data-chart-tooltip="video-results-chart"] [data-clip-sample]';
    enter(hardwarePoints('b200')[0]);
    await eventually(() => expect(text(sample)).toBe('70.0 to 79.5 s across 20 clips'));
    leave(hardwarePoints('b200')[0]);
    enter(h100);
    await eventually(() => expect(text(sample)).toBe('70.0 to 78.5 s across 18 valid clips of 20'));
    click(shape(h100));
    await eventually(() =>
      expect(text('[data-testid="point-details-panel"]')).toContain(
        'Min to max70.0 to 78.5 s across 18 valid clips of 20',
      ),
    );
  });

  it('shows a named unapproved run without an approved cohort and clears it without promotion', async () => {
    const history = await mount({
      search: '?unofficialrun=34341996789&r_y=videosPerGpuHour&r_view=side',
      editPage: (page) => {
        for (const entry of page.entries) entry.approved = false;
      },
    });
    await eventually(() => {
      expect(hardwarePoints('b200').length).toBeGreaterThan(0);
      for (const point of hardwarePoints('b200')) expect(point.dataset.overlay).toBe('true');
    });
    await eventually(() =>
      expect(text('[data-testid="video-results-clip"][data-hardware="b200"]')).toContain(
        'Unofficial run',
      ),
    );
    click(get('[data-testid="video-results-sources"] summary'));
    await eventually(() =>
      expect(text('[data-testid="video-results-sources"]')).toContain('No matching receipt'),
    );
    expect(points('[data-overlay="false"]')).toHaveLength(0);
    const requestCount = history.calls.length;
    click(get('[data-testid="results-overlay-dismiss"]'));
    await eventually(() => expect($('[data-testid="results-overlay"]')).toBeNull());
    expect(history.calls).toHaveLength(requestCount);
    expect(points()).toHaveLength(0);
    expect($('[data-testid="video-results-stage"]')).toBeNull();
    // Rewriting the results keys keeps the clip stage's own keys.
    expect(searchParam('r_view')).toBe('side');
  });

  it('shows a lossy named run’s clip, which leads no card, in the overlay color', async () => {
    await mount({
      search: '?unofficialrun=34341996789&r_y=videosPerGpuHour',
      editPage: (page) => {
        for (const entry of page.entries) {
          const named = entry.runId === '34341996789';
          if (named) entry.approved = false;
          for (const observation of entry.sources[0].observations)
            observation.results = {
              ...evidence(observation),
              optimizations: named ? ['first-block-cache'] : [],
            };
        }
      },
    });
    const clip = await eventually(() => {
      const found = get('[data-testid="video-results-clip"][data-hardware="b200"]');
      expect(found.textContent).toContain('Unofficial run');
      return found;
    });
    for (const dot of $$('[data-testid="video-results-pill"] .rounded-full', clip))
      expect(dot.getAttribute('style')).toContain(overlayRunColor(0));
    expect($$('[data-testid="video-results-pill"] .rounded-full', clip).length).toBeGreaterThan(0);
  });

  it('opens a link that names only a run on the workload that run measured', async () => {
    await mount({
      search: '?unofficialRun=34341996789&r_y=videosPerGpuHour',
      editPage: namedOnlyWorkload,
    });
    await eventually(() => {
      expect(hardwarePoints('b200').length).toBeGreaterThan(0);
      for (const point of hardwarePoints('b200')) expect(point.dataset.overlay).toBe('true');
    });
    expect(hardwarePoints('h200')).toHaveLength(0);
    // A workload only the run publishes has no model slug, so the link carries a point ID.
    await eventually(() => expect(searchParam('r_workload')).toMatch(/:c1$/u));
    click(get('[data-testid="results-overlay-dismiss"]'));
    await eventually(() => {
      expect(hardwarePoints('h200').length).toBeGreaterThan(0);
      for (const point of hardwarePoints('h200')) expect(point.dataset.overlay).toBe('false');
    });
    expect(window.location.search).not.toContain('r_workload=');
  });

  it('restores the approved workload after dismissing an explicitly selected named-only workload', async () => {
    let sourceId = '';
    await mount({
      // The link's own workload wins over the one the named run measured.
      search: '?unofficialrun=34341996789&r_y=videosPerGpuHour&r_workload=minimax-h3',
      editPage: (page) => {
        sourceId = namedOnlyWorkload(page);
      },
    });
    await eventually(() => expect(hardwarePoints('h200').length).toBeGreaterThan(0));
    const params = new URLSearchParams(window.location.search);
    params.set('r_workload', sourceId);
    window.history.pushState(null, '', `${window.location.pathname}?${params}`);
    dispatch(window, new PopStateEvent('popstate'));
    await eventually(() => {
      expect(hardwarePoints('b200').length).toBeGreaterThan(0);
      for (const point of hardwarePoints('b200')) expect(point.dataset.overlay).toBe('true');
      expect(hardwarePoints('h200')).toHaveLength(0);
    });
    click(get('[data-testid="results-overlay-dismiss"]'));
    await eventually(() => {
      expect(hardwarePoints('h200').length).toBeGreaterThan(0);
      for (const point of hardwarePoints('h200')) expect(point.dataset.overlay).toBe('false');
      expect(hardwarePoints('b200')).toHaveLength(0);
    });
    expect(window.location.search).not.toContain('r_workload=');
    expect(window.location.search).not.toContain('unofficialrun');
  });

  it('switches between approved models from the benchmark config', async () => {
    await mount({
      // A filter left over from the previous workload must not hide the next one.
      search: '?r_y=videosPerGpuHour&r_steps=50',
      editPage: (page) => {
        const entry = page.entries.find((item) => item.runId === B200_RUN)!;
        for (const source of entry.sources)
          for (const observation of source.observations) {
            const workload = JSON.parse(observation.workloadKey!);
            workload.plan.model_id = 'Wan-AI/Wan2.2-T2V-A14B-Diffusers';
            workload.plan.generation.num_inference_steps = 40;
            observation.workloadKey = JSON.stringify(workload);
          }
      },
    });
    await eventually(() => expect(hardwarePoints('h200').length).toBeGreaterThan(0));
    expect(hardwarePoints('b200')).toHaveLength(0);
    expect(isVisible(get('[data-testid="results-benchmark-config"]'))).toBe(true);
    expect(text('#results-workload')).toContain('MiniMax H3');
    click(get('#results-workload'));
    click(await eventually(() => contains('[role="option"]', 'Wan-AI/Wan2.2-T2V-A14B-Diffusers')));
    await eventually(() => {
      expect(hardwarePoints('b200').length).toBeGreaterThan(0);
      expect(hardwarePoints('h200')).toHaveLength(0);
    });
    await eventually(() =>
      expect(text('#video-results-chart-title')).toContain('Wan-AI/Wan2.2-T2V-A14B-Diffusers'),
    );
    expect(searchParam('r_workload')).toBe('wan2.2-t2v-a14b-diffusers');
    expect(searchParam('r_steps')).toBeNull();
  });

  it('opens the named re-export, not the official cell, when both share an observation ID', async () => {
    const namedRun = '90000000001';
    let approvedMedia!: FetchRoute;
    let namedMedia!: FetchRoute;
    await mount({
      editPage: (page) => {
        const original = page.entries.find((entry) => entry.runId === '34341996789')!;
        const reexport = structuredClone(original);
        reexport.runId = namedRun;
        reexport.artifact.id = 99991;
        reexport.approved = false;
        page.entries.unshift(reexport);
        const point = videoPoints([page]).find(
          (item) => item.hardwareKey === 'b200' && item.concurrency === 1,
        )!;
        const saved = servingArtifact(Number(point.runId), point.artifactId, 'NVIDIA B200');
        saved.sources[0].checksums = saved.sources[0].checksums.map(([path, sha]) => [
          path,
          path === 'manifest.json' ? point.id.split(':')[0] : sha,
        ]);
        intercept('GET', 'https://media.test/*', {
          body: new Uint8Array(readFileSync('cypress/fixtures/video-results/candidate.mp4')),
          headers: { 'Content-Type': 'video/mp4' },
        });
        approvedMedia = intercept(
          'GET',
          `/api/video-runs?run=${point.runId}&artifact=${point.artifactId}&format=published`,
          { body: saved },
        );
        namedMedia = intercept(
          'GET',
          `/api/video-runs?run=${namedRun}&artifact=99991&format=published`,
          { status: 204 },
        );
      },
    });
    await eventually(() => expect(approvedMedia.calls.length).toBeGreaterThan(0));
    await eventually(() => expect(clipVideo()).not.toBeNull());
    popstate(`?unofficialrun=${namedRun}&r_y=videosPerGpuHour`);
    await eventually(() => expect(hardwarePoints('b200')).toHaveLength(2));
    await eventually(() => expect(namedMedia.calls.length).toBeGreaterThan(0));
    await eventually(() => expect(clipVideo()).toBeNull());
    await openPoint('b200', true);
    await eventually(() =>
      expect(searchParam('r_point')).toMatch(new RegExp(`^${namedRun}:`, 'u')),
    );
    await eventually(() =>
      expect(text('[data-testid="video-results-detail"] h1')).toContain('B200'),
    );
    expect(text('[data-testid="video-results-detail"]')).toContain(`Unofficial run #${namedRun}`);
    click(get('[data-testid="results-detail-tab-sources"]'));
    await eventually(() => {
      const detail = text('[data-testid="video-results-detail"]');
      expect(detail).toContain(namedRun);
      expect(detail).toContain('99991');
      expect(detail).toContain('No matching approval receipt');
    });
    click(get('[data-testid="results-detail-back"]'));
    // The remounted chart first draws the point pinned before the detail view, enlarged, and
    // binds its click handlers on the next display pass, which also restores resting radii.
    await eventually(() => {
      const radii = hardwarePoints('b200').map((point) => shape(point).getAttribute('r'));
      expect(radii).toHaveLength(2);
      expect(new Set(radii).size).toBe(1);
    });
    await openPoint('b200');
    click(await eventually(() => get('[data-testid="results-detail-tab-sources"]')));
    await eventually(() => {
      const detail = text('[data-testid="video-results-detail"]');
      expect(detail).toContain('34341996789');
      expect(detail).not.toContain(namedRun);
    });
    click(get('[data-testid="results-detail-back"]'));
    // Back is a history traversal whose popstate lands tasks later, restoring the overview's URL;
    // a legend toggle made before then would be undone, so wait for the detail to close.
    await eventually(() => expect($('[data-testid="video-results-detail"]')).toBeNull());
    toggleHardware('b200');
    await eventually(() => expect(hardwarePoints('b200')).toHaveLength(0));
    toggleHardware('b200');
    await eventually(() => expect(hardwarePoints('b200')).toHaveLength(2));
    click(get('[data-testid="results-overlay-dismiss"]'));
    await eventually(() => expect(clipVideo()).not.toBeNull());
    // One read for the stage and one for the approved cell's detail; dismissing adds none.
    expect(approvedMedia.calls).toHaveLength(2);
    await eventually(() => {
      expect(hardwarePoints('b200')).toHaveLength(1);
      expect(hardwarePoints('b200')[0].dataset.overlay).toBe('false');
    });
  });

  it('shows the engine-reported peak memory against one card, or says the run recorded none', async () => {
    const { document, restore } = await mountWithReceipt();
    const memory = '[data-testid="results-detail-memory"]';
    await openPoint('b200');
    await eventually(() =>
      expect(text(memory)).toBe('Not recorded for this runpeak reported by the engine'),
    );
    click(get('[data-testid="results-detail-back"]'));
    await eventually(() => expect($('[data-testid="video-results-detail"]')).toBeNull());
    // The warmup and first four clips of a Wan2.2 B200 receipt (run 43669876970), in MB.
    const run = document('gpu/c1/baseline/run.json') as {
      records: { provider_metrics: { peak_memory_mb: number } }[];
    };
    for (const [index, peak] of [68072, 68312, 68292, 68290, 68290].entries())
      run.records[index].provider_metrics = { peak_memory_mb: peak };
    restore();
    await openPoint('b200');
    await eventually(() =>
      expect(text(memory)).toBe("68.3 GBpeak reported by the engine38%of one B200's 180 GB"),
    );
  });

  it('reads peaks for the fit matrix only once it is opened, and tells measured from predicted', async () => {
    const read = Promise.withResolvers<void>();
    await mount({
      edit: (observation) => {
        if (observation.hardware.includes('B200'))
          observation.server = { tp: 1, ulysses: 4, attention: null };
      },
      editPage: (page) => {
        const point = videoPoints([page]).find(
          (item) => item.hardwareKey === 'b200' && item.concurrency === 1,
        )!;
        const saved = servingArtifact(Number(point.runId), point.artifactId, 'NVIDIA B200');
        saved.sources[0].checksums = saved.sources[0].checksums.map(([path, sha]) => [
          path,
          path === 'manifest.json' ? point.id.split(':')[0] : sha,
        ]);
        // The peak of Wan2.2 on one B200 (run 43669876970), in MB.
        const run = saved.sources[0].documents.find(
          ([path]) => path === 'gpu/c1/baseline/run.json',
        )![1] as unknown as { records: { provider_metrics: { peak_memory_mb: number } }[] };
        for (const record of run.records) record.provider_metrics = { peak_memory_mb: 70398 };
        intercept(
          'GET',
          `/api/video-runs?run=${point.runId}&artifact=${point.artifactId}&format=published`,
          () => read.promise.then(() => ({ body: saved })),
        );
      },
    });
    const matrix = get<HTMLDetailsElement>('[data-testid="video-results-fit-matrix"]');
    const cells = () => $$('td', matrix).map((cell) => cell.textContent);
    await eventually(() => expect(points()).toHaveLength(3));
    expect(cells()).toEqual([]);
    matrix.open = true;
    dispatch(matrix, new Event('toggle'));
    // While the reads are out, the cards are named and every cell holds its place.
    await eventually(() => expect($$('td [data-slot="skeleton"]', matrix)).toHaveLength(5));
    expect($$('thead th', matrix).map((th) => th.textContent)).toContain('B200180 GB');
    expect(get('[role="status"]', matrix).textContent).toContain('Reading peak memory');
    read.resolve();
    await eventually(() =>
      expect(cells()).toEqual([
        'B200 · 180 GB70.4 GB · 39%Measured · 4 GPU',
        'H200 · 141 GBRan only with weights split across 2 GPUsMeasured · TP2 · peak not recorded',
        'H100 · 80 GBRan only with weights split across 2 GPUsMeasured · TP2 · peak not recorded',
        'RTX 5090 · 32 GBNot run · predicted not to fitneeds about 70.4 GB, as measured on B200 (4 GPU)',
        'RTX 4090 · 24 GBNot run · predicted not to fitneeds about 70.4 GB, as measured on B200 (4 GPU)',
      ]),
    );
  });

  it('shows the first clip and where the time goes, with engine stages only for a run that recorded them', async () => {
    const { document, restore } = await mountWithReceipt();
    const time = '[data-testid="results-detail-time"]';
    await openPoint('b200');
    // The fixture's receipt: a 120 s warmup, 120 s clips, no accepted or terminal boundary, no block.
    await eventually(() =>
      expect(text(time)).toBe(
        '120 sfirst clip after load+0%against the steady median of 120 s' +
          'Steady median clip · measured by the client: Not recorded' +
          'Stage timing not recorded for this run',
      ),
    );
    click(get('[data-testid="results-detail-back"]'));
    await eventually(() => expect($('[data-testid="video-results-detail"]')).toBeNull());
    // The block a future bundle carries, with Wan2.2 on SGLang's figures (run 44198185716).
    (
      document('serving-smoke.json') as { cells: { metrics: Record<string, unknown> }[] }
    ).cells[0].metrics.time_breakdown = {
      client_measured: {
        submit_to_accepted_median_seconds: 0.00526,
        accepted_to_terminal_median_seconds: 28.23,
        terminal_to_media_median_seconds: 0.0395,
      },
      cold_start: {
        first_request_submit_to_media_seconds: 28.68,
        steady_submit_to_media_median_seconds: 28.274,
        server_entry_started_at: '2026-11-17T23:22:44.000000Z',
        launcher_ready_at: '2026-11-17T23:51:46.989871Z',
      },
      engine_reported: {
        stage_median_seconds: {
          DecodingStage: 0.9675,
          DenoisingStage: 27.0787,
          TimestepPreparationStage: 0.0002,
        },
        unavailable_reason: null,
      },
    };
    restore();
    await openPoint('b200');
    await eventually(() =>
      expect(text(time)).toStartWith(
        '28.7 sfirst clip after load+1.4%against the steady median of 28.3 s' +
          'Steady median clip · measured by the client' +
          'Request accepted0.00526 s0.02%Waiting on the engine28.2 s99.84%Download0.0395 s0.14%' +
          'Inside the engine wait · reported by the engine' +
          'DenoisingStage27.1 s95.77%DecodingStage0.968 s3.42%In no stage0.184 s0.65%' +
          'Stages under 0.01 s, not listed: 1' +
          'Server start to ready: 1,743 s (29 min)',
      ),
    );
  });

  it('applies the sample floor, preserves unknown allocation and drops every planned placeholder', async () => {
    await mount({
      edit: (observation) => {
        if (observation.hardware.includes('H100')) {
          observation.samples = 9;
          observation.valid = 9;
        }
        if (observation.hardware.includes('H200')) observation.allocated = null;
      },
    });
    expect(text('[data-testid="results-how-to-read"] h2')).toBe('How to Read These Results');
    expect($('details[data-testid^="results-"] > summary h2')).toBeNull();
    expect(text('[data-testid="results-not-measured"]')).toContain('LoRA switch time');
    expect($('[data-testid="results-empty"][data-state="planned"]')).toBeNull();
    await eventually(() => expect(points()).toHaveLength(2));
    expect(hardwarePoints('h100')).toHaveLength(0);
    expect($('#checkbox-h100')).toBeNull();
    click(
      get('[data-testid="video-results-chart"] .dot-group[data-hardware="h200"] .visible-shape'),
    );
    // An unrecorded allocation shows only the GPUs used, not a dangling "of —".
    await eventually(() => {
      const setup = text('[data-slot="point-details-setup"]');
      expect(setup).toContain('GPUs');
      expect(setup).not.toContain(' of ');
    });
    const tco = text('[data-testid="results-tco-table"]');
    expect(tco).toContain('B200');
    expect(tco).not.toContain('MI355X');
    expect(text('[data-testid="results-tco-rate"]')).toBe('1.73');
    await chooseOption(
      '[data-testid="results-chart-config"] [data-testid="results-cost-tier"]',
      'Rent – 3-Year Commit',
    );
    await eventually(() => expect(searchParam('r_tier')).toBe('r'));
    await eventually(() => expect(text('[data-testid="results-tco-rate"]')).toBe('3.70'));
  });

  it('views results as of an earlier run and compares a chip config over time', async () => {
    await mount({
      search: '?r_y=videosPerGpuHour',
      // Retained projections predate the output-seconds rate that prices a video-second.
      edit: (observation) => {
        observation.videoSecondsPerHour = 400;
      },
      editPage: (page) => {
        for (const entry of page.entries)
          if (entry.runId === '34341996789') entry.publishedAt = '2026-11-01T00:00:00.000Z';
      },
    });
    await eventually(() => expect(text('#run-select')).toContain('Run 3/3'));
    await eventually(() => expect(points()).toHaveLength(3));
    click(previousRun());
    await eventually(() => expect(text('#run-select')).toContain('Run 2/3'));
    expect(searchParam('r_run')).toBe('34341996789');
    await eventually(() => expect(points('[data-hardware="h200"]')).toHaveLength(0));
    expect(points()).toHaveLength(2);
    click(get('[data-testid="results-run-context"] button[aria-label="Next run"]'));
    await eventually(() => expect(text('#run-select')).toContain('Run 3/3'));
    await eventually(() => expect(points()).toHaveLength(3));
    click(get('[data-testid="results-chip-config"]'));
    click(await eventually(() => contains('[role="option"]', 'B200 · 4 GPU · TP2 × Ulysses 2')));
    await eventually(() => expect(searchParam('r_configs')).toBe('b200:na:4g:tp2:u2'));
    await eventually(() => expect(points()).toHaveLength(1));
    expect(points('[data-hardware="b200"]')[0].textContent).toContain('2026-09-09');
    expect(text('[data-testid="results-compare-history"]')).toContain('Comparison Date Range');
    // Run 1/3 predates B200, so its history point lies outside the as-of cells yet still opens.
    click(previousRun());
    await eventually(() => expect(text('#run-select')).toContain('Run 2/3'));
    click(previousRun());
    await eventually(() => expect(text('#run-select')).toContain('Run 1/3'));
    click(
      await eventually(() =>
        get('[data-testid="video-results-chart"] .dot-group[data-hardware="b200"] .visible-shape'),
      ),
    );
    // The stage plays that history point, and its TCO comes from the history cell too.
    await eventually(() => expect(searchParam('r_clip')).toMatch(/^34341996789:/u));
    await eventually(() =>
      expect(text('[data-testid="video-results-readout"] [data-metric="cost"] dd')).toMatch(
        /^\$\d/u,
      ),
    );
    // Against the reference the readout still says how many requests stand behind the subject.
    expect(text('[data-testid="video-results-readout-population"]')).toBe(
      '20 of 20 valid clips · concurrency 1',
    );
    click(get('[data-testid="point-details-panel"] [data-action="view-telemetry"]'));
    await eventually(() =>
      expect(text('[data-testid="video-results-detail"] h1')).toContain('B200'),
    );
    expect(searchParam('r_point')).toMatch(/^34341996789:/u);
  });

  it('plots the selected Y metric with participating GPUs and median latency', async () => {
    await mount({
      search: '?r_basis=allocated',
      edit: (observation) => {
        observation.videoSecondsPerHour = 400;
      },
    });
    expect(text('#video-results-chart-title')).toBe(
      'MiniMax H3 $ per clip (owned-GPU TCO) vs. Median time to generate one clip',
    );
    expect(get('#video-results-chart-title img').getAttribute('src')).toBe(
      '/logos/minimax-color.svg',
    );
    await eventually(() =>
      expect(text('[data-testid="video-results-chart"] .x-axis-label')).toBe(
        'Median time to generate one 8 s clip at 24 fps (s)',
      ),
    );
    // B200 reserves eight boards, but only the four participating boards are charged: 20 clips
    // in 1,561.7 s at 4 × $1.73 per hour.
    await eventually(() => expect(Math.abs(plottedY('b200') - 0.1501)).toBeLessThan(5e-5));
    await chooseOption('[data-testid="results-y-metric"]', 'Video-seconds per $1 of owned-GPU TCO');
    await eventually(() => expect(searchParam('r_y')).toBe('videoSecondsPerDollar'));
    await eventually(() =>
      expect(Math.abs(plottedY('b200') - 400 / (4 * 1.73))).toBeLessThan(1e-9),
    );
    await chooseOption('[data-testid="results-y-metric"]', 'GPU energy per valid clip (kJ)');
    await eventually(() => expect(searchParam('r_y')).toBe('kjPerClip'));
    await eventually(() =>
      expect(text('#video-results-chart-title')).toContain('GPU energy per valid clip'),
    );
    await eventually(() => expect(Math.abs(plottedY('b200') - 301.1)).toBeLessThanOrEqual(0.1));
  });

  it('names the rented dollar and keeps a GPU without a rental rate on the legend', async () => {
    await mount({
      search: '?r_tier=r',
      edit: (observation) => {
        observation.videoSecondsPerHour = 400;
        if (observation.hardware.includes('H100')) observation.hardware = 'NVIDIA A100';
      },
    });
    await eventually(() =>
      expect(text('[data-testid="video-results-chart"] .y-axis-label')).toBe(
        '$ per clip (GPU rental)',
      ),
    );
    expect(text('#video-results-chart-title')).toBe(
      'MiniMax H3 $ per clip (GPU rental) vs. Median time to generate one clip',
    );
    await eventually(() => expect(hardwarePoints('b200').length).toBeGreaterThan(0));
    expect(hardwarePoints('a100')).toHaveLength(0);
    expect(text('label[for="checkbox-a100"]')).toBe('A100 · no rental rate');
    // Owning has a rate for it, so its line and its plain legend row return.
    await chooseOption('[data-testid="results-cost-tier"]', 'Owning at Large Hyperscaler Volume');
    await eventually(() => expect(hardwarePoints('a100').length).toBeGreaterThan(0));
    expect(text('label[for="checkbox-a100"]')).not.toContain('no rental rate');
  });

  it('prices clips by measured electricity at the reader’s $/kWh and names a GPU without power', async () => {
    await mount({
      search: '?r_tier=e',
      edit: (observation) => {
        observation.videoSecondsPerHour = 400;
        if (observation.hardware.includes('H100')) observation.energyKj = null;
      },
    });
    await eventually(() =>
      expect(text('#video-results-chart-title')).toBe(
        'MiniMax H3 $ per clip (GPU electricity) vs. Median time to generate one clip',
      ),
    );
    await eventually(() => expect(hardwarePoints('b200').length).toBeGreaterThan(0));
    expect(hardwarePoints('h100')).toHaveLength(0);
    expect(text('label[for="checkbox-h100"]')).toBe('H100 · no power measurement');
    // Ten times the default $0.10 per kWh makes each clip cost ten times as much.
    const atDefault = plottedY('b200');
    type(get('[data-testid="results-tco-kwh"]'), '{selectall}1');
    await eventually(() => expect(searchParam('r_kwh')).toBe('1'));
    await eventually(() => expect(plottedY('b200')).toBeCloseTo(atDefault * 10, 6));
  });

  it('offers no cost tier that would leave every measured GPU without a rate', async () => {
    await mount({
      search: '',
      edit: (observation) => {
        observation.videoSecondsPerHour = 400;
        observation.hardware = 'NVIDIA A100';
      },
    });
    await eventually(() => expect(hardwarePoints('a100').length).toBeGreaterThan(0));
    click(get('[data-testid="results-cost-tier"]'));
    await eventually(() =>
      expect($$('[data-select-option]').map((option) => option.textContent)).toEqual([
        'Owning at Large Hyperscaler Volume',
        'Custom User Values',
        'Electricity Only – GPUs You Already Own',
      ]),
    );
  });

  it('plots each GPU’s best lossless engine or one engine, never two on one GPU', async () => {
    // Every deployment also ran on vLLM-Omni with identical numbers and on Sol with caching.
    await mount({
      editPage: (page) => {
        for (const entry of page.entries)
          for (const source of entry.sources)
            source.observations = source.observations.flatMap((observation) => [
              { ...observation, results: evidence(observation) },
              {
                ...observation,
                id: `${observation.id}-vllm`,
                results: { ...evidence(observation), engine: 'vllm-omni' },
              },
              {
                ...observation,
                id: `${observation.id}-sol`,
                results: {
                  ...evidence(observation),
                  engine: 'sol-engine',
                  optimizations: ['first-block-cache', 'sol-attn'],
                },
              },
            ]);
      },
    });
    // A tie keeps the engine listed first; the cached Sol run never competes.
    await eventually(() => expect(engines()).toEqual(['sglang']));
    expect(text('label[for="checkbox-b200"]')).toContain('B200 (SGLang)');
    // Best or one engine: no option draws every engine at once.
    expect(findContaining('button', /^All$/u, get('[data-testid="results-engine"]'))).toBeNull();
    chooseEngine('vLLM-Omni');
    await eventually(() => expect(searchParam('r_engine')).toBe('vllm-omni'));
    await eventually(() => expect(engines()).toEqual(['vllm-omni']));
    chooseEngine('Best');
    await eventually(() => expect(engines()).toEqual(['sglang']));
    expect($('[data-testid="results-lossy-key"]')).toBeNull();
    // The lossy Sol line would put a second engine beside SGLang, so it stays off, unasked.
    click(get('#video-results-lossy'));
    await eventually(() => expect(searchParam('r_lossy')).toBe('1'));
    expect($('[data-testid="engine-comparison-confirmation"]')).toBeNull();
    await eventually(() => expect(engines()).toEqual(['sglang']));
    expect($('[data-testid="results-lossy-key"]')).toBeNull();
    // Picking the Sol Engine draws its lossy line on its own.
    chooseEngine('NVIDIA Sol Engine');
    await eventually(() => expect(engines()).toEqual(['sol-engine']));
    expect(text('[data-testid="results-lossy-key"]')).toContain(
      'B200 (NVIDIA Sol Engine · FirstBlockCache + Sol-Attn)',
    );
    // A lossy line's pill has a dashed outline and is named by its optimisations.
    const lossyPills = $$('[data-series-pill][data-lossy="true"]');
    expect(lossyPills.length).toBeGreaterThanOrEqual(1);
    expect(lossyPills[0].textContent).toContain('B200 · ');
    const outline = get('rect', lossyPills[0]);
    expect(outline.getAttribute('stroke-dasharray')).toBe('3 2');
  });

  it('plays the config picked in the Compare row against its default pairing', async () => {
    // No run stored clips; the row and its pairing still follow the pick.
    intercept('GET', '/api/video-runs*', { status: 204 });
    await mount({
      search: '?r_y=videosPerGpuHour&r_lossy=1',
      editPage: (page) => {
        for (const entry of page.entries) {
          entry.publishedAt = '2026-11-01T00:00:00.000Z';
          for (const source of entry.sources)
            source.observations = source.observations.flatMap((observation) => [
              { ...observation, results: evidence(observation) },
              {
                ...observation,
                id: `${observation.id}-fbc`,
                results: { ...evidence(observation), optimizations: ['first-block-cache'] },
              },
            ]);
        }
      },
    });
    // The first select picks what plays, and the second follows it.
    select(await eventually(() => config()), 'H200 · 4 GPU');
    await eventually(() => expect(playing()[0]?.dataset.hardware).toBe('h200'));
    await eventually(() => expect(searchParam('r_clip')).toMatch(/^34342452354:[^-]+$/u));
    await eventually(() => expect(against().value).toBe('reference'));
    await eventually(() => expect(stagePill('b').textContent).toContain('Diffusers reference'));
    expect(text('[data-testid="video-results-compare"]')).toContain('compare');
    // A click on the playing point keeps the reader's pairing.
    select(against(), 'H100 · 4 GPU');
    click(shape(playing()[0]));
    const baseline = () => against().selectedOptions[0]?.textContent;
    await eventually(() => expect(baseline()).toBe('H100 · 4 GPU'));
    // The baseline the reader picked stays when another deployment plays.
    select(config(), 'B200 · 4 GPU');
    await eventually(() => expect(playing()[0]?.dataset.hardware).toBe('b200'));
    await eventually(() => expect(baseline()).toBe('H100 · 4 GPU'));
    expect(searchParam('r_vs')).toBe(against().value);
    // Playing the baseline itself returns to the default pairing.
    select(config(), 'H100 · 4 GPU');
    await eventually(() => expect(against().value).toBe('reference'));
    expect(searchParam('r_vs')).toBeNull();
    // A lossy config pairs with its lossless twin.
    select(config(), 'H200 · 4 GPU · FirstBlockCache');
    await eventually(() => expect(searchParam('r_clip')).toMatch(/^34342452354:.+-fbc$/u));
    await eventually(() => expect(against().value).toBe('twin'));
    await eventually(() => {
      expect(stagePill('b').textContent).toContain('H200');
      expect(stagePill('b').textContent).toContain('lossless');
    });
  });

  it('names the precision the Compare row plays when BF16 and FP8 share a GPU', async () => {
    intercept('GET', '/api/video-runs*', { status: 204 });
    await mount({
      search: '?r_y=videosPerGpuHour&r_prec=bf16,fp8',
      editPage: (page) => {
        for (const entry of page.entries) {
          entry.publishedAt = '2026-11-01T00:00:00.000Z';
          for (const source of entry.sources)
            source.observations = source.observations.flatMap((observation) => [
              { ...observation, results: evidence(observation) },
              // Twice as fast, yet BF16 still opens each GPU.
              {
                ...observation,
                id: `${observation.id}-fp8`,
                wallSeconds: observation.wallSeconds === null ? null : observation.wallSeconds / 2,
                results: { ...evidence(observation), precision: 'fp8' },
              },
              // Faster still on another engine, which never joins SGLang on one GPU.
              {
                ...observation,
                id: `${observation.id}-vllm-fp8`,
                wallSeconds: observation.wallSeconds === null ? null : observation.wallSeconds / 4,
                results: { ...evidence(observation), engine: 'vllm-omni', precision: 'fp8' },
              },
            ]);
        }
      },
    });
    await eventually(() =>
      expect([...config().options].map((option) => option.textContent)).toEqual([
        'B200 · 4 GPU',
        'B200 · 4 GPU · FP8',
        'H200 · 4 GPU',
        'H200 · 4 GPU · FP8',
        'H100 · 4 GPU',
        'H100 · 4 GPU · FP8',
      ]),
    );
    expect([...config().options].map((option) => option.textContent).join('|')).not.toContain(
      'vLLM-Omni',
    );
    // Every other drawn deployment can be the baseline, the playing GPU's other precision included.
    expect([...against().options].map((option) => option.textContent)).toEqual([
      'Diffusers reference',
      'B200 · 4 GPU · FP8',
      'H200 · 4 GPU',
      'H200 · 4 GPU · FP8',
      'H100 · 4 GPU',
      'H100 · 4 GPU · FP8',
    ]);
    // FP8 follows the GPU's BF16 engine, and the row names its precision.
    select(config(), 'B200 · 4 GPU · FP8');
    await eventually(() => expect(searchParam('r_clip')).toMatch(/^34341996789:.*-fp8$/u));
  });

  it('pairs an unofficial run with the official cell of the same deployment', async () => {
    await mount({
      search: `?unofficialrun=${NAMED_RUN}&r_y=videosPerGpuHour`,
      editPage: (page) => {
        b200Frontier(page);
        addNamedRun(page);
        // Without its lead's deployment the named run opens on another of its GPU counts.
        const named = page.entries.find((entry) => entry.runId === NAMED_RUN)!.sources[0];
        named.observations = named.observations.filter((item) => /-g\d+$/u.test(item.id));
      },
    });
    await eventually(() => expect(playing()[0]?.dataset.overlay).toBe('true'));
    // The row names which B200 plays, so it never reads "B200 compare B200 official".
    await eventually(() =>
      expect(config().selectedOptions[0]?.textContent).toBe('B200 · 2 GPU · unofficial run'),
    );
    await eventually(() =>
      expect(against().selectedOptions[0]?.textContent).toBe('B200 · 2 GPU official'),
    );
    await eventually(() =>
      expect(points('[data-clip-role="baseline"]')[0]?.dataset.overlay).toBe('false'),
    );
    const [first, second] = points('[data-clip-role]').map(gpusOf);
    // The baseline plays the same deployment.
    expect(second).toBe(first);
  });

  it('opens B200 on the middle of its frontier and reads it against another of its GPU counts', async () => {
    await mount({
      // An old link names the pair by hardware.
      search: '?r_y=videosPerGpuHour&r_vs=h100',
      edit: (observation) => {
        observation.results = { ...evidence(observation), optimizations: [], precision: 'bf16' };
      },
      editPage: (page) => {
        b200Frontier(page);
      },
    });
    await eventually(() => expect(hardwarePoints('b200')).toHaveLength(4));
    await eventually(() => {
      expect(stagePill('a').textContent).toContain('4 GPUs');
      expect(get('b', stagePill('a')).textContent).toBe('B200 · SGLang');
    });
    await eventually(() => expect(against().selectedOptions[0]?.textContent).toBe('H100 · 4 GPU'));
    // Both sides can be one hardware: B200's 8 GPUs against its 2.
    select(against(), 'B200 · 2 GPU');
    select(config(), 'B200 · 8 GPU');
    await eventually(() => {
      expect(gpusOf(playing()[0])).toBe(8);
      expect(gpusOf(points('[data-clip-role="baseline"]')[0])).toBe(2);
    });
    // The baseline the reader picked is the one the URL keeps for the new subject.
    expect(searchParam('r_vs')).toBe(against().value);
    const readout = '[data-testid="video-results-readout"]';
    // The readout follows once the held pair lets go.
    await eventually(() =>
      expect(text(`${readout} [data-metric="speed"] dt`)).toBe('Speed vs B200 · 2 GPU'),
    );
    expect(get(readout).dataset.pair).toBe('deployment');
    // The fixture's GPU counts share one wall time, so four times the GPUs is a quarter as efficient.
    expect(text(`${readout} [data-metric="speed"]`)).toContain(
      '25% scaling efficiency, 2 → 8 GPUs · 625 vs 156 GPU-s per clip',
    );
    expect(text(`${readout} [data-metric="speed"]`)).toContain('By total time: same speed');
    expect(text('[data-testid="video-results-readout-population"]')).toBe(
      '20 of 20 valid clips on each side · concurrency 1',
    );
    // Both points come from one stored cell here, so only their GPU counts differ.
    const diff = await eventually(() =>
      get<HTMLDetailsElement>('[data-testid="video-results-settings-diff"]'),
    );
    expect(diff.open).toBe(true);
    expect(text('[data-testid="video-results-settings-diff"] tbody')).toBe(
      'GPUs serving one request28',
    );
    expect(text('[data-testid="video-results-settings-diff"] [data-settings="same"]')).toContain(
      'Tensor parallel (TP) 1 · ',
    );
    expect(
      text('[data-testid="video-results-settings-diff"] [data-settings="unrecorded"]'),
    ).toContain('VAE precision');
  });

  it('says what differs between two deployments, what limits the pair and which requests failed', async () => {
    await mount({
      edit: (observation) => {
        // No precision recorded.
        observation.results = evidence(observation);
      },
      editPage: (page) => {
        b200Frontier(page);
        // H200's own artifact: another server split, and a fourth take that timed out.
        const h200 = videoPoints([page]).find((item) => item.hardwareKey === 'h200')!;
        const saved = servingArtifact(Number(h200.runId), h200.artifactId, 'NVIDIA H200');
        const [source] = saved.sources;
        source.checksums = source.checksums.map(([path, sha]) => [
          path,
          path === 'manifest.json' ? h200.id.split(':')[0] : sha,
        ]);
        const documents = new Map(source.documents) as Map<string, Record<string, never>>;
        // The matrix seals one launch for every cell.
        const argv = ['serve', '--tp-size', '2', '--quantization', 'fp8'];
        Object.assign(documents.get('serving-smoke.json')!.runtime, { argv });
        for (const [path, document] of documents)
          if (path.endsWith('/spec.json')) Object.assign(document.baseline, { argv });
        Object.assign(documents.get('gpu/c1/baseline/run.json')!.records[4], {
          status: 'failed',
          outcome: 'timed_out',
          latency_seconds: 300,
          submit_to_media_seconds: null,
        });
        intercept(
          'GET',
          `/api/video-runs?run=${h200.runId}&artifact=${h200.artifactId}&format=published`,
          { body: saved },
        );
      },
    });
    // B200's clips have no sealed reference, so the stage opens against the other GPU with clips
    // of its GPU count instead of an empty pane, and the link stays as it was.
    const baseline = () => against().selectedOptions[0]?.textContent;
    await eventually(() => expect(baseline()).toBe('H200 · 4 GPU'));
    expect(searchParam('r_vs')).toBeNull();
    // The reference is still one pick away.
    select(against(), 'Diffusers reference');
    await eventually(() => expect(searchParam('r_vs')).toBe('reference'));
    select(against(), 'H200 · 4 GPU');
    const diff = await eventually(() =>
      get<HTMLDetailsElement>('[data-testid="video-results-settings-diff"]'),
    );
    // A changed setting opens the list: the baseline's value, then the playing deployment's.
    expect(diff.open).toBe(true);
    expect($$('th', diff).map((cell) => cell.textContent)).toEqual([
      'Setting',
      'H200 · 4 GPU',
      'B200 · 4 GPU',
    ]);
    expect($$('[data-setting="tensor_parallel"] td', diff).map((cell) => cell.textContent)).toEqual(
      ['Tensor parallel (TP)', '2', '1'],
    );
    // The flag's value reads as the precision it names.
    expect($$('[data-setting="quantization"] td', diff).map((cell) => cell.textContent)).toEqual([
      'Quantization flag',
      'FP8',
      'Not recorded',
    ]);
    expect(text('[data-testid="video-results-readout-not-valid"]')).toBe(
      'Not valid (H200 · 4 GPU): drum-taps (seed 11): timed_out, 300 s',
    );
    expect(text('[data-testid="video-results-readout-limits"]')).toBe(
      'Measured in different runs, on the same day (Sep 9); Precision not recorded for H200 · 4 GPU; Precision not recorded for B200 · 4 GPU',
    );
  });

  it('names the fastest plotted deployment and plays it as a click on its point does', async () => {
    await mount({
      edit: (observation) => {
        observation.results = evidence(observation);
      },
      editPage: (page) => {
        b200Frontier(page);
      },
    });
    await eventually(() => expect(fastest().textContent).toContain('B200 (SGLang) · 8 GPU40 s'));
    click(fastest());
    await eventually(() => expect(searchParam('r_clip')).toMatch(/^34341996789:.+-g8$/u));
    await eventually(() => expect(gpusOf(playing()[0])).toBe(8));
    // The answers follow the plotted set.
    toggleHardware('b200');
    await eventually(() => expect(fastest().textContent).not.toContain('B200'));
  });

  it('shows a point’s first frame in its hover card, reading clips the pointer rests on', async () => {
    let frontier!: FrontierRead;
    await mount({
      edit: (observation) => {
        observation.results = evidence(observation);
      },
      editPage: (page) => {
        frontier = b200Frontier(page);
      },
    });
    await eventually(() =>
      expect($('[data-testid="video-results-clip"][data-hardware="b200"] video')).not.toBeNull(),
    );
    const tooltip = '[data-chart-tooltip="video-results-chart"]';
    // The playing point's clips were read with the stage, so its card needs no second read.
    let before = frontier.route.calls.length;
    enter(playing()[0]);
    await eventually(() =>
      expect(get(`${tooltip} [data-hover-image]`).getAttribute('src')).toBe(FRAME),
    );
    expect(frontier.route.calls).toHaveLength(before);
    leave(playing()[0]);
    // H100's read answered without media, so its card keeps text only.
    enter(hardwarePoints('h100')[0]);
    await eventually(() => expect(text(tooltip)).toContain('H100'));
    await eventually(() => expect($(`${tooltip} [data-hover-image]`)).toBeNull());
    leave(hardwarePoints('h100')[0]);
    before = frontier.route.calls.length;
    enter(offStage('b200')[0]);
    // The card keeps the frame's box while the point's clips are read.
    await eventually(() => expect($(`${tooltip} [data-hover-image-pending]`)).not.toBeNull());
    await eventually(() =>
      expect(get(`${tooltip} [data-hover-image]`).getAttribute('src')).toBe(FRAME),
    );
    expect(frontier.route.calls).toHaveLength(before + 1);
    // A read that fails closes the box instead of leaving the card waiting.
    leave(offStage('b200')[0]);
    const failed = intercept('GET', frontier.read, { status: 500 });
    enter(offStage('b200')[1]);
    await eventually(() => expect($(`${tooltip} [data-hover-image-pending]`)).not.toBeNull());
    await eventually(() => expect(failed.calls.length).toBeGreaterThan(0));
    await eventually(() => {
      expect(text(tooltip)).toContain('B200');
      expect($(`${tooltip} [data-hover-media]`)).toBeNull();
    });
  });

  it('gives the pointer to the nearer of two overlapping points, not the one drawn on top', async () => {
    // H100 lands half a second right of H200 at the same height: a few pixels apart, drawn later.
    await mount({
      edit: (observation) => {
        if (!observation.hardware.includes('H100') || observation.concurrency !== 1) return;
        observation.p50 = 151.1;
        observation.wallSeconds = 3013.44202613004;
      },
    });
    const [h200] = await eventually(() => {
      expect(hardwarePoints('h200')).toHaveLength(1);
      return hardwarePoints('h200');
    });
    const [h100] = hardwarePoints('h100');
    const gap = centre(h100).clientX - centre(h200).clientX;
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBeLessThan(12);
    const tooltip = '[data-chart-tooltip="video-results-chart"]';
    // Inside both hit circles the browser reports the point drawn on top, here H100.
    dispatch(h100, new MouseEvent('mousemove', centre(h200)));
    await eventually(() => expect(text(tooltip)).toContain('H200'));
    dispatch(h100, new MouseEvent('mousemove', centre(h100)));
    await eventually(() => expect(text(tooltip)).toContain('H100'));
    dispatch(h100, new MouseEvent('click', centre(h200)));
    await eventually(() => expect(text('[data-testid="point-details-panel"]')).toContain('H200'));
  });

  it('keeps every legend row in place when a GPU is hidden', async () => {
    await mount();
    const order = ['B200', 'H200', 'H100', 'MI355X · no matched run'];
    await eventually(() => expect(legendRows()).toEqual(order));
    toggleHardware('b200');
    await eventually(() => expect(hardwarePoints('b200')).toHaveLength(0));
    // B200's row stays first, so the pointer that hid it does not land on H200's.
    expect(legendRows()).toEqual(order);
  });

  it('explains precision as this page uses it, not with the LLM chart’s help', async () => {
    await mount();
    click(get('[data-testid="option-help-results-precision"]'));
    const help = await eventually(() =>
      text('[data-testid="option-help-content-results-precision"]'),
    );
    expect(help).toContain('BF16 is the default');
    expect(help).not.toContain('FP4');
  });

  it('explains TP and Ulysses in the Chip Config help', async () => {
    await mount();
    click(get('[data-testid="option-help-results-chip-config"]'));
    const help = await eventually(() =>
      text('[data-testid="option-help-content-results-chip-config"]'),
    );
    expect(help).toContain('TP is tensor parallelism');
    expect(help).toContain('Ulysses is sequence parallelism');
  });

  it('pulses playable points until the first clip is picked', async () => {
    await mount({
      editPage: (page) => {
        for (const entry of page.entries) entry.publishedAt = '2026-11-01T00:00:00.000Z';
      },
    });
    await eventually(() => expect($('[data-clip-role="playing"]')).not.toBeNull());
    await eventually(() =>
      expect(
        points('[data-clips="true"]:not([data-clip-role])').flatMap((point) =>
          $$('.video-clip-pulse', point),
        ).length,
      ).toBeGreaterThanOrEqual(1),
    );
    expect(
      points('[data-clip-role]').flatMap((point) => $$('.video-clip-pulse', point)),
    ).toHaveLength(0);
    expect(
      points('[data-clips="false"]').flatMap((point) => $$('.video-clip-pulse', point)),
    ).toHaveLength(0);
    click(
      get('[data-testid="video-results-chart"] .dot-group[data-hardware="h200"] .visible-shape'),
    );
    await eventually(() =>
      expect($('[data-testid="video-results-chart"] .video-clip-pulse')).toBeNull(),
    );
  });

  it('falls back to the overview for an unknown or hidden deployment and drops its key', async () => {
    await mount({ search: '?r_y=videosPerGpuHour&r_point=0:missing' });
    expect($('[data-testid="video-results-detail"]')).toBeNull();
    await eventually(() => expect(points()).toHaveLength(3));
    await eventually(() => expect(searchParam('r_point')).toBeNull());
    const point = datum<{ key: string }>(hardwarePoints('b200')[0]).key;
    popstate(`?r_point=${encodeURIComponent(point)}&r_y=videosPerGpuHour`);
    await eventually(() =>
      expect(text('[data-testid="video-results-detail"] h1')).toContain('B200'),
    );
    popstate(`?r_point=${encodeURIComponent(point)}&r_hidden=b200&r_y=videosPerGpuHour`);
    await eventually(() => expect($('[data-testid="video-results-detail"]')).toBeNull());
    await eventually(() => expect(hardwarePoints('b200')).toHaveLength(0));
    await eventually(() => expect(searchParam('r_point')).toBeNull());
    toggleHardware('b200');
    await eventually(() => expect(hardwarePoints('b200').length).toBeGreaterThan(0));
    expect($('[data-testid="video-results-detail"]')).toBeNull();
  });

  it('lists the plotted deployments, a named run’s included, in the Table view', async () => {
    await mount({
      search: `?unofficialrun=${NAMED_RUN}&r_y=videosPerGpuHour`,
      editPage: addNamedRun,
    });
    await eventually(() => expect(points('[data-overlay="true"]')).toHaveLength(1));
    const drawn = points().map(drawnChip).toSorted();
    const named = datum<{ key: string }>(points('[data-overlay="true"]')[0]).key;
    click(get('[data-testid="results-table-view-btn"]'));
    const rows = await eventually(() => tableRows(get('[data-testid="video-results-table"]')));
    expect($('[data-testid="video-results-chart"]')).toBeNull();
    expect(rows.map(rowChip).toSorted()).toEqual(drawn);
    click(
      get(
        '[data-testid="video-results-table-telemetry"]',
        rows.find((row) => rowChip(row) === 'b200 · unofficial'),
      ),
    );
    await eventually(() => expect(searchParam('r_point')).toBe(named));
    expect(text('[data-testid="video-results-detail"] h1')).toContain('B200');
  });

  it('ranks the Table view fastest first with each clip’s wait, cost, GPU time and energy', async () => {
    await mount({
      edit: (observation) => {
        observation.results = evidence(observation);
        observation.videoSecondsPerHour = 400;
      },
    });
    await eventually(() => expect(points()).toHaveLength(3));
    click(get('[data-testid="results-table-view-btn"]'));
    const table = await eventually(() => get('[data-testid="video-results-table"]'));
    const cells = () =>
      tableRows(table).map((row) => [...row.cells].slice(0, -1).map((cell) => cell.textContent));
    // The chart's axes are not the table's columns, so its title says what the rows are.
    expect(text('#video-results-chart-title')).toBe(
      'MiniMax H3 Deployments the chart’s points, fastest first',
    );
    // The first row is the fastest deployment, so the quick answers would repeat it.
    expect($('[data-testid="video-results-quick-answers"]')).toBeNull();
    expect($$('thead th', table).map((th) => th.textContent)).toEqual([
      '',
      'Owning at Large Hyperscaler Volume',
      'Chip',
      'Engine',
      'Precision',
      'Deployment',
      'Median s per clip · min–max',
      '$ per clip',
      '$ per video-second',
      'GPU-seconds per clip',
      'GPU Wh per clip',
      'View telemetry',
    ]);
    const layout = '4 GPU · TP2 × Ulysses 2';
    expect(cells()).toEqual([
      ['B200', 'SGLang', 'BF16', layout, '77.970–79.5', '$0.150', '$0.017', '312', '83.6'],
      ['H200', 'SGLang', 'BF16', layout, '15170–79.5', '$0.204', '$0.012', '603', '114'],
      ['H100', 'SGLang', 'BF16', layout, '16770–79.5', '$0.218', '$0.012', '670', '120'],
    ]);
    // Both costs follow the tier their shared header names.
    popstate('?r_y=videosPerGpuHour&r_tier=r');
    await eventually(() =>
      expect(get('thead th[colspan="2"]', table).textContent).toBe('Rent – 3-Year Commit'),
    );
    expect(cells()[0].slice(5, 7)).toEqual(['$0.321', '$0.037']);
  });

  it('lists one hardware’s deployments, a named run’s included, from its legend row', async () => {
    await mount({
      search: `?unofficialrun=${NAMED_RUN}&r_y=videosPerGpuHour`,
      editPage: addNamedRun,
    });
    await eventually(() => expect(points('[data-overlay="true"]')).toHaveLength(1));
    const drawn = hardwarePoints('b200').map(drawnChip).toSorted();
    click(get('[data-testid="legend-points-b200"]'));
    const dialog = await eventually(() => get('[data-testid="results-legend-points-dialog"]'));
    expect(text('[data-testid="results-legend-points-dialog"] h2')).toBe('B200');
    expect(tableRows(dialog).map(rowChip).toSorted()).toEqual(drawn);
    expect(drawn).toContain('b200 · unofficial');
    click(get('[data-testid="video-results-table-telemetry"]', dialog));
    await eventually(() => expect($('[data-testid="results-legend-points-dialog"]')).toBeNull());
    expect(text('[data-testid="video-results-detail"] h1')).toContain('B200');
  });

  it('plots the Y axis on a log scale from the legend switch', async () => {
    await mount();
    // A linear axis starts at zero.
    await eventually(() => expect(yTicks()[0].value).toBe(0));
    click(get('label[for="video-results-log-scale"]'));
    // A log axis has no zero, and the same step takes less room the higher it sits.
    await eventually(() => {
      const [first, second, third] = yTicks();
      expect(first.value).toBeGreaterThan(0);
      expect(second.value - first.value).toBe(third.value - second.value);
      expect(first.top - second.top).toBeGreaterThan(second.top - third.top);
    });
    // The switch lives in the page URL, so a shared link carries it and Back undoes it.
    expect(searchParam('r_log')).toBe('1');
    popstate('?r_y=videosPerGpuHour');
    await eventually(() => expect(yTicks()[0].value).toBe(0));
  });

  it('recolours the hardware from High Contrast under the legend’s Advanced controls', async () => {
    await mount();
    const standard = await eventually(() => fillOf('b200'));
    click(contains('button', 'Advanced'));
    click(await eventually(() => get('label[for="video-results-high-contrast"]')));
    await eventually(() => expect(fillOf('b200')).not.toBe(standard));
    expect(searchParam('r_hc')).toBe('1');
  });
});
