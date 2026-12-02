// @test-environment jsdom
import { readFileSync } from 'node:fs';

import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { act } from 'react';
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
  hover,
  intercept,
  isVisible,
  observeRequests,
  render,
  searchParam,
  select,
  unhover,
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
      for (const observation of source.observations) {
        // The retained page predates decoded durations, which every board metric divides by.
        observation.videoSecondsPerHour ??=
          (observation.valid! * observation.durationSeconds! * 3600) / observation.wallSeconds!;
        edit?.(observation);
      }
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
const stagePill = (side: 'a' | 'b') =>
  get(`[data-side="${side}"] [data-testid="video-results-pill"]`);
const text = (selector: string) => get(selector).textContent ?? '';
const raceOrder = () => $$('[data-testid="results-race-row"]').map((row) => row.dataset.hardware);
const pressed = () => $('[data-testid="results-race-row"][aria-pressed="true"]');
const rings = () =>
  $$('[data-testid="video-results-chart"] [data-ring]').map((ring) => ring.dataset.ring);
const pills = () => $$('[data-series-pill]').map((pill) => pill.textContent);
const enter = (node: Element) => dispatch(node, new MouseEvent('mouseenter'));
const leave = (node: Element) => dispatch(node, new MouseEvent('mouseleave'));
const shape = (node: Element) => get('.visible-shape', node);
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
const replay = () => get('[data-testid="results-race-replay"]');
const faded = () => points('[style*="opacity: 0.14"]').map(drawnChip);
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
    expect(get('[role="status"]').textContent).toContain('Loading video results');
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
        '?unofficialrun=34341996789&r_gpus=3&r_basis=allocated&r_x=p50&r_y=videosPerGpuHour&r_optimal=0',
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
      expect(text('[data-testid="video-results-chart"] .x-axis-label')).toContain('Median latency'),
    );
    await eventually(() => expect(points(overlay)).toHaveLength(2));
    // Same latency on half the boards doubles video-seconds per GPU-hour.
    const values = points(overlay)
      .map((point) => datum<{ y: number }>(point).y)
      .toSorted((a, b) => a - b);
    expect(values[1]).toBeCloseTo(values[0] * 2, 9);
    click(get('[data-testid="results-x-metric"]'));
    const unmeasured = await eventually(() => text('[data-testid="results-x-unmeasured"]'));
    expect(unmeasured).toContain('Quality loss vs lossless (LPIPS)');
    expect(unmeasured).toContain('Peak GPU memory');
    click(contains('[data-select-option]', 'GPUs per deployment'));
    await eventually(() => expect(searchParam('r_x')).toBeNull());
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
    expect($('[data-testid="video-results-chart"] .dot-group .point-label')).toBeNull();
    expect(
      consoleError.mock.calls.some((args) => /Cannot update a component/u.test(String(args[0]))),
    ).toBe(false);
    expect(searchParam('r_optimal')).toBeNull();
    for (const key of ['r_gpus', 'r_basis']) expect(searchParam(key)).toBeNull();
    enter(points(overlay)[0]);
    await eventually(() =>
      expect(text('[data-chart-tooltip="video-results-chart"] [data-hover-notice]')).toBe(
        '✕ #34341996789',
      ),
    );
    expect(text('[data-chart-tooltip="video-results-chart"]')).toContain('Median s');
  });

  it('names the latency in the zh hover card, where the GPU axis title does not', async () => {
    await mount({ pathname: '/zh/vgx', search: '?r_x=gpus&r_y=videosPerGpuHour' });
    enter(
      await eventually(() =>
        get('[data-testid="video-results-chart"] .dot-group[data-hardware="b200"]'),
      ),
    );
    await eventually(() =>
      expect(text('[data-chart-tooltip="video-results-chart"]')).toContain('中位延迟 (s)'),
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
    // a dismissal made before then would be undone, so wait for the detail to close.
    await eventually(() => expect($('[data-testid="video-results-detail"]')).toBeNull());
    click(get('[data-testid="results-overlay-dismiss"]'));
    await eventually(() => expect(clipVideo()).not.toBeNull());
    expect(approvedMedia.calls).toHaveLength(1);
    await eventually(() => {
      expect(hardwarePoints('b200')).toHaveLength(1);
      expect(hardwarePoints('b200')[0].dataset.overlay).toBe('false');
    });
  });

  it('applies the sample floor, preserves unknown allocation and drops every planned placeholder', async () => {
    await mount({
      search: '?r_y=centsPerVideoSecond',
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
    await chooseOption('[data-testid="results-cost-tier"]', 'Rent – 3-Year Commit');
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
    click(get('[data-testid="point-details-panel"] [data-action="view-telemetry"]'));
    await eventually(() =>
      expect(text('[data-testid="video-results-detail"] h1')).toContain('B200'),
    );
    expect(searchParam('r_point')).toMatch(/^34341996789:/u);
  });

  it('plots the selected Y metric with participating GPUs and median latency', async () => {
    await mount({
      search: '?r_basis=allocated&r_x=p50&r_y=videoSecondsPerDollar',
      edit: (observation) => {
        // H100 spends the least energy per clip, so it leads the energy ranking alone, and H200
        // trails B200's 77.94 s median by 0.75%, which rounds to 1% but is under it.
        if (observation.hardware.includes('H100')) observation.energyKj! /= 5;
        if (observation.hardware === 'NVIDIA H200' && observation.cell === 'c1')
          observation.p50 = 77.94495720259147 * 1.0075;
      },
    });
    // An old per-dollar link opens on cents per video-second, under the model's logo and name.
    expect(text('#video-results-chart-title')).toBe('MiniMax H3 Cost');
    expect(get('#video-results-chart-title img').getAttribute('src')).toBe(
      '/logos/minimax-color.svg',
    );
    await eventually(() =>
      expect(text('[data-testid="video-results-chart"] .x-axis-label')).toBe(
        'Median latency per 8 s clip at 24 fps (s)',
      ),
    );
    // B200 reserves eight boards, but only the four participating boards are charged for its
    // 20 clips of 8 s in 1,561.7 s.
    const cents = (100 * 4 * 1.73 * 1561.6792716470081) / (20 * 8 * 3600);
    await eventually(() => expect(plottedY('b200')).toBeCloseTo(cents, 9));
    expect(text('[data-testid="results-race-unranked"]')).toBe(
      'Not ranked: MI355X, no matched run',
    );
    click(get('[data-testid="results-race-tab-kjPerVideoSecond"]'));
    await eventually(() => expect(raceOrder()).toEqual(['h100', 'b200', 'h200']));
    expect(searchParam('r_y')).toBe('kjPerVideoSecond');
    expect(text('#video-results-chart-title')).toContain('Energy');
    // 301.1 kJ per 8 s clip, and the chart plots what the board ranks.
    await eventually(() => expect(plottedY('b200')).toBeCloseTo(301.08754501100987 / 8, 9));
    expect(plottedY('h100')).toBeLessThan(plottedY('b200'));
    click(get('[data-testid="results-race-tab-interactivity"]'));
    await eventually(() => expect(raceOrder()).toEqual(['b200', 'h200', 'h100']));
    expect(text('[data-testid="results-race-note"]')).toBe('Level with #2');
  });

  it('crowns the official #1 in a race, and a new GPU count, metric, view or row set ends it', async () => {
    await mount({
      search: `?unofficialrun=${NAMED_RUN}`,
      editPage: (page) => {
        addNamedRun(page);
        // The unofficial B200 finishes first.
        for (const source of page.entries[0].sources)
          for (const observation of source.observations) observation.p50! /= 2;
      },
    });
    await eventually(() => expect(pills()).toEqual(['B200']));
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((frame) => frames.push(frame));
    vi.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(() => {});
    const frame = (ms: number) =>
      act(() => {
        for (const callback of frames.splice(0)) callback(ms);
      });
    click(replay());
    frame(0);
    // At 4× speed, 25 s in is 100 s of generation: both B200 rows have finished.
    frame(25_000);
    await eventually(() => expect(faded()).toEqual(['h200', 'h100']));
    expect(replay().textContent).toBe('Restart race');
    // The named run's racing row says once that it is unofficial.
    expect(
      get('[data-testid="results-race-row"][data-overlay="true"]').textContent!.match(
        /unofficial/giu,
      ),
    ).toHaveLength(1);
    frame(50_000);
    await eventually(() => expect(faded()).toEqual([]));
    expect(replay().textContent).toBe('Race again');
    // The real-time lane stops at the clip's length, printed as the heading prints it.
    const { clip } = /(?<clip>[\d.]+) s clip/u.exec(
      get('#results-race-head').textContent!,
    )!.groups!;
    expect(get('[data-testid="results-race-real-time"]').textContent).toBe(
      `Real time${clip} s of video${clip} s`,
    );
    // The official B200 wins its race though the unofficial row finished first.
    expect(
      $$('[data-testid="results-race-value"]').map((value) =>
        value.classList.contains('text-success'),
      ),
    ).toEqual([false, true, false, false]);
    // With every lane finished the chart draws its usual marks again while the rail keeps the
    // times: the leader's line is named, and a hovered row's deployment is ringed.
    const h200 = get('[data-testid="results-race-row"][data-hardware="h200"]');
    const h200Ring = [datum<{ key: string }>(hardwarePoints('h200')[0]).key];
    await eventually(() => expect(pills()).toEqual(['B200']));
    hover(h200);
    await eventually(() => expect(rings()).toEqual(h200Ring));
    unhover(h200);
    const race = async () => {
      click(replay());
      await eventually(() => expect(pills()).toEqual([]));
    };
    // A row clicked mid-race ends the race, so the ring on its deployment shows.
    await race();
    click(h200);
    await eventually(() => expect(rings()).toEqual(h200Ring));
    click(h200);
    await race();
    click(contains('button', '4', get('[data-testid="results-race-gpus"]')));
    await eventually(() => expect(pills()).toEqual(['B200']));
    await race();
    click(get('[data-testid="results-race-tab-kjPerVideoSecond"]'));
    click(get('[data-testid="results-race-tab-interactivity"]'));
    await eventually(() => expect(pills()).toEqual(['B200']));
    // The Table view has no lanes to race in, and leaving the chart ends a race.
    await race();
    click(get('[data-testid="results-table-view-btn"]'));
    await eventually(() => expect($('[data-testid="video-results-table"]')).not.toBeNull());
    expect($('[data-testid="results-race-replay"]')).toBeNull();
    expect($('[data-testid="results-race-tab-interactivity"]')).not.toBeNull();
    click(get('[data-testid="results-chart-view-btn"]'));
    await eventually(() => expect(pills()).toEqual(['B200']));
    await race();
    click(get('[data-testid="results-overlay-dismiss"]'));
    await eventually(() => expect(pills()).toEqual(['B200']));
    vi.restoreAllMocks();
  });

  it('keeps the selected race board row in the page URL, never in the API or CSV link', async () => {
    await mount({
      search: `?unofficialrun=${NAMED_RUN}&r_race_row=b200:sglang@fp8-overlay&r_race_gpus=8`,
      editPage: (page) => {
        addNamedRun(page);
        // The run served FP8 on 8 GPUs, as did the official B200 run: a tier and a GPU count the
        // board shows only once the named run brings FP8 into view.
        const [named] = page.entries.splice(0, 1);
        const official = page.entries.find((entry) => entry.runId === B200_RUN)!.sources[0];
        // One engine serves both precisions, since a GPU never draws two.
        for (const item of official.observations) item.results = evidence(item);
        const copies = official.observations.map((item) => ({ ...item, id: `${item.id}-fp8` }));
        official.observations.push(...copies);
        for (const item of [...named.sources[0].observations, ...copies])
          Object.assign(item, {
            participating: 8,
            results: { ...evidence(item), precision: 'fp8' },
          });
        // Absent from History, the run is read live, after the official rows are drawn.
        intercept('GET', `/api/video-runs?run=${NAMED_RUN}&format=live`, {
          body: { ...page, entries: [named] },
          delay: 200,
        });
      },
    });
    await eventually(() => expect(pressed()?.dataset.overlay).toBe('true'));
    // The GPU count waited for the run, and the ring marks the deployment the row ranks at.
    expect(searchParam('r_race_gpus')).toBe('8');
    expect(rings()).toEqual([datum<{ key: string }>(points('[data-overlay="true"]')[0]).key]);
    // A new metric rewrites the results keys and keeps the row, as it keeps the clip stage's keys.
    click(get('[data-testid="results-race-row"]:not([data-overlay])'));
    await eventually(() => expect(searchParam('r_race_row')).toBe('b200:sglang@fp8'));
    click(get('[data-testid="results-race-tab-kjPerVideoSecond"]'));
    await eventually(() => expect(searchParam('r_y')).toBe('kjPerVideoSecond'));
    expect(searchParam('r_race_row')).toBe('b200:sglang@fp8');
    // The overview API rejects page-only keys, so a data link carrying the row would fail.
    for (const label of ['Download CSV', 'View API'])
      expect(contains('a', label).getAttribute('href')).not.toContain('r_race_row');
    // A key no row has selects nothing and, unlike `r_point`, stays; a count no official cell has goes.
    popstate(`?unofficialrun=${NAMED_RUN}&r_race_row=gb200:na&r_race_gpus=2`);
    await eventually(() => expect(searchParam('r_race_gpus')).toBeNull());
    expect([pressed(), rings(), searchParam('r_race_row')]).toEqual([null, [], 'gb200:na']);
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
    const lossyPill = get('[data-series-pill^="b200:"][data-lossy="true"]');
    expect(lossyPill.textContent).toContain('B200 · ');
    expect(get('rect', lossyPill).getAttribute('stroke-dasharray')).toBe('3 2');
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
    select(await eventually(() => config()), 'h200');
    await eventually(() => expect(playing()[0]?.dataset.hardware).toBe('h200'));
    await eventually(() => expect(searchParam('r_clip')).toMatch(/^34342452354:[^-]+$/u));
    await eventually(() => expect(against().value).toBe('reference'));
    await eventually(() => expect(stagePill('b').textContent).toContain('Diffusers reference'));
    expect(text('[data-testid="video-results-compare"]')).toContain('compare');
    // A click on the playing point keeps the reader's pairing.
    select(against(), 'h100');
    click(shape(playing()[0]));
    await eventually(() => expect(against().value).toBe('h100'));
    // A lossy config pairs with its lossless twin.
    select(config(), get<HTMLOptionElement>('option[value^="h200+"]', config()).value);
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
      expect([...config().options].map((option) => option.textContent)).toEqual(
        expect.arrayContaining(['B200 · FP8', 'B200']),
      ),
    );
    expect([...config().options].map((option) => option.textContent).join('|')).not.toContain(
      'vLLM-Omni',
    );
    // Precisions never rank against each other, so the other GPUs open on BF16 too.
    expect([...against().options].map((option) => option.textContent)).toEqual([
      'Diffusers reference',
      'H200',
      'H100',
    ]);
    // The precision key lists the precisions in the rail's tier order, BF16 first.
    for (const list of [
      '[data-testid="results-race-tier"]',
      '[data-testid="results-precision-key"] li',
    ])
      expect($$(list).map((element) => element.dataset.precision)).toEqual(['bf16', 'fp8']);
    // FP8 follows the GPU's BF16 engine, and the row names its precision.
    select(config(), 'b200+sglang@fp8');
    await eventually(() => expect(searchParam('r_clip')).toMatch(/^34341996789:.*-fp8$/u));
    await eventually(() => expect(config().selectedOptions[0]?.textContent).toBe('B200 · FP8'));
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
      expect(config().selectedOptions[0]?.textContent).toBe('B200 · unofficial run'),
    );
    await eventually(() => expect(against().value).toBe('b200'));
    await eventually(() =>
      expect(points('[data-clip-role="baseline"]')[0]?.dataset.overlay).toBe('false'),
    );
    const [first, second] = points('[data-clip-role]').map(gpusOf);
    // The baseline plays the same deployment.
    expect(second).toBe(first);
  });

  it('opens and pairs B200 on the middle of its frontier, not its most efficient end', async () => {
    await mount({
      edit: (observation) => {
        observation.results = evidence(observation);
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
    // Compared with another GPU, B200 plays the deployment the first select plays for it.
    select(config(), 'h100');
    await eventually(() =>
      expect([...against().options].some((option) => option.value === 'b200')).toBe(true),
    );
    select(against(), 'b200');
    await eventually(() => expect(gpusOf(points('[data-clip-role="baseline"]')[0])).toBe(4));
  });

  it('shows a point’s first frame in its hover card, reading clips the pointer rests on', async () => {
    let frontier!: FrontierRead;
    await mount({
      search: '?r_y=videosPerGpuHour&r_x=p50',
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
    // No fixture cell records an engine, so this engine hides every deployment.
    popstate(`?r_point=${encodeURIComponent(point)}&r_engine=sglang&r_y=videosPerGpuHour`);
    await eventually(() => expect($('[data-testid="video-results-detail"]')).toBeNull());
    await eventually(() => expect(hardwarePoints('b200')).toHaveLength(0));
    await eventually(() => expect(searchParam('r_point')).toBeNull());
    popstate('?r_y=videosPerGpuHour');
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
    // Interactivity's axis is always log and always reaches real time, so it has no switch.
    popstate('?r_y=interactivity');
    await eventually(() =>
      expect(text('[data-testid="video-results-chart"] .y-axis')).toContain('1×'),
    );
    expect($('label[for="video-results-log-scale"]')).toBeNull();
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
