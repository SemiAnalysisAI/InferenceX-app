// @test-environment jsdom
import { readFileSync } from 'node:fs';

import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'bun:test';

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
  get,
  intercept,
  isVisible,
  observeRequests,
  render,
  searchParam,
  type,
  type FetchRoute,
  type InterceptedRequest,
} from '@/test/dom';
import { COARSE_POINTER_QUERY } from '@/hooks/useMediaQuery';
import { stubMatchMedia } from '@/test/match-media-stub';
import { withProviders } from '@/test/mock-providers';

import retainedHistory from '../../../cypress/fixtures/api/video-history.json';
import { servingArtifact } from '../../../cypress/support/video-artifacts';
import { artifactClips } from './artifact-clips';
import type { VideoHistoryObservation, VideoHistoryPage } from './history';
import type { VideoPoint } from './metrics';
import { namedRunPoints, videoPoints } from './points';
import { parseResultsState, resultProjection } from './results';
import { costTierName, resultsPointKey } from './results-chart';
import type { ResultsEvidence } from './results-evidence';
import VideoDashboard from './VideoDashboard';

// jsdom has no 2D canvas for measuring line labels. Cypress checks the rendered widths.
const originalCanvas = globalThis.OffscreenCanvas;
beforeAll(() => {
  globalThis.OffscreenCanvas = class {
    getContext() {
      return { font: '', measureText: (text: string) => ({ width: text.length * 7 }) };
    }
  } as unknown as typeof OffscreenCanvas;
});
afterAll(() => {
  globalThis.OffscreenCanvas = originalCanvas;
});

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
const seriesPills = () => $$('[data-series-pill]');
const legendReset = () => get<HTMLButtonElement>('[data-testid="video-results-legend-reset"]');
const offStage = (hardware: string) =>
  hardwarePoints(hardware).filter((point) => !Object.hasOwn(point.dataset, 'clipRole'));
const playing = () => points('[data-clip-role="playing"]');
const playingBadgeWidth = () =>
  Number(get('[data-clip-badge="playing"] rect').getAttribute('width'));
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
const config = () => get<HTMLButtonElement>('[data-testid="video-results-config"]');
const against = () => get<HTMLButtonElement>('[data-testid="video-results-against"]');
/** A Compare-row picker's value and the label its trigger shows. */
const valueOf = (picker: HTMLElement) => picker.dataset.value;
const labelOf = (picker: HTMLElement) => picker.textContent;
const optionLabel = (item: HTMLElement) =>
  item.querySelector('[data-option-metrics]')?.previousElementSibling?.textContent ??
  item.textContent;
/** Opens a Compare-row picker and picks the option labelled exactly `label`. */
const pick = async (picker: HTMLElement, label: string) => {
  click(picker);
  const option = await eventually(() => {
    const found = $$('[data-select-option]').find((item) => optionLabel(item) === label);
    if (!found) throw new Error(`Expected an option labelled ${label}`);
    return found;
  });
  click(option);
  // The row re-renders with the pick before the next one.
  const testId = picker.dataset.testid;
  await eventually(() => expect(labelOf(get(`[data-testid="${testId}"]`))).toBe(label));
};
/** The labels a Compare-row picker lists; it closes again after. */
const optionsOf = async (picker: HTMLElement) => {
  click(picker);
  const labels = await eventually(() => {
    const found = $$('[data-select-option]').map(optionLabel);
    expect(found.length).toBeGreaterThan(0);
    return found;
  });
  click(picker);
  return labels;
};
const stagePill = (side: 'a' | 'b') =>
  get(`[data-side="${side}"] [data-testid="video-results-pill"]`);
const toggleNames = () =>
  $$('[data-testid^="video-results-toggle-"]').map((button) => button.textContent);
const text = (selector: string) => get(selector).textContent ?? '';
/** Moves an entry's observations to Wan2.2 at the given resolution. */
const wan = (width: number, height: number) => (entry: VideoHistoryPage['entries'][number]) => {
  for (const source of entry.sources)
    for (const observation of source.observations) {
      const workload = JSON.parse(observation.workloadKey!);
      workload.plan.model_id = 'Wan-AI/Wan2.2-T2V-A14B-Diffusers';
      Object.assign(workload.plan.generation, { width, height });
      observation.workloadKey = JSON.stringify(workload);
    }
};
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
const toggleHardware = (hardware: string) => click(get(`label[for="checkbox-${hardware}"]`));
/** The legend row's remove button, which hides only that GPU. */
const removeHardware = (hardware: string) =>
  click(get(`label[for="checkbox-${hardware}"] ~ button[data-legend-remove]`));
const drawnChip = (point: HTMLElement) =>
  `${point.dataset.hardware} ×${gpusOf(point)}${point.dataset.overlay === 'true' ? ' unofficial' : ''}`;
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
const plottedY = (hardware: string) =>
  datum<{ y: number }>(points(`[data-hardware="${hardware}"][data-overlay="false"]`)[0]).y;
const chooseOption = async (selector: string, option: string) => {
  click(get(selector));
  click(await eventually(() => contains('[data-select-option]', option)));
};
const chooseEngine = (label: string) => chooseOption('#results-engine', label);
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
      workload.plan.generation.num_inference_steps += 1;
      observation.workloadKey = JSON.stringify(workload);
      if (observation.concurrency === 1) namedWorkload = observation.id;
    }
  return namedWorkload;
};

const readOf = (point: VideoPoint, format: 'published' | 'clips') =>
  `/api/video-runs?run=${point.runId}&artifact=${point.artifactId}&format=${format}`;

/**
 * Adds 1-, 2- and 8-GPU points to the B200 run, drawn and playable but neither its lead nor where
 * the stage opens: 1 and 2 GPUs are slower but more efficient, 8 GPUs is the fastest, costliest
 * end. Serves the run's stored documents, and its clips with first frames, whose route and URL
 * it returns.
 */
interface FrontierRead {
  route: FetchRoute;
  read: string;
  saved: ReturnType<typeof servingArtifact>;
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
  const clips = artifactClips(saved);
  for (const gpus of [1, 2, 8]) clips.sides[`${lead.id}-g${gpus}`] = clips.sides[lead.id];
  intercept('GET', readOf(point, 'published'), { body: saved });
  const read = readOf(point, 'clips');
  return { route: intercept('GET', read, { body: clips }), read, saved };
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

/** Same hardware and GPU count. The faster median has more slow clips but reserves fewer GPUs. */
const competingEngines = (page: VideoHistoryPage) => {
  for (const entry of page.entries)
    for (const source of entry.sources) {
      const row = source.observations.find((o) => o.concurrency === 1 && o.valid === 20);
      if (!row || row.hardware.includes('H100')) continue;
      row.results = evidence(row);
      if (entry.runId !== B200_RUN) continue;
      source.observations.push({
        ...row,
        id: `${row.id}-vllm`,
        p50: 30,
        wallSeconds: 601,
        results: {
          ...row.results,
          engine: 'vllm-omni',
          clientP50: 30,
          latencies: [...Array.from({ length: 19 }, () => 30), 30.97],
        },
      });
      row.allocated = 4;
      row.p50 = 20;
      row.results.clientP50 = 20;
      row.results.latencies = Array.from({ length: 20 }, (_, i) => (i < 11 ? 20 : 50));
      row.wallSeconds = 670;
    }
};

const finder = (id: string) => get(`[data-testid="results-find-${id}"]`);
const choices = () => $$('[data-choice]', finder('dialog')).map((card) => card.dataset.choice!);
const selectedClips = () => [valueOf(config()), valueOf(against())];

/** The detail view's pressed deployment button. */
const pressedDeployment = () =>
  $$('[data-testid="results-detail-deployments"] button').find(
    (button) => button.getAttribute('aria-pressed') === 'true',
  )!;

/** The receipt of the page's approved C1 point on `hardware`, bound to that point, and its URL. */
function receiptOf(page: VideoHistoryPage, hardware: 'B200' | 'H200') {
  const point = videoPoints([page]).find(
    (item) => item.hardwareKey === hardware.toLowerCase() && item.concurrency === 1,
  )!;
  const saved = servingArtifact(Number(point.runId), point.artifactId, `NVIDIA ${hardware}`);
  saved.sources[0].checksums = saved.sources[0].checksums.map(([path, sha]) => [
    path,
    path === 'manifest.json' ? point.id.split(':')[0] : sha,
  ]);
  return { saved, point };
}

/** Mounts with the approved B200 C1 point's receipt stored, where its detail view reads it. */
async function mountWithReceipt() {
  let receipt!: ReturnType<typeof receiptOf>;
  const restore = () =>
    intercept('GET', readOf(receipt.point, 'published'), { body: receipt.saved });
  await mount({
    editPage: (page) => {
      receipt = receiptOf(page, 'B200');
      restore();
    },
  });
  const document = (path: string) =>
    receipt.saved.sources[0].documents.find(([name]) => name === path)![1] as unknown;
  return { document, restore };
}

describe('VideoGenX Results', () => {
  it('shows the loading state without reading History while the server streams the cohort', async () => {
    readOnlyVideoRequests();
    const history = intercept('GET', '/api/video-runs?format=history&page=*', {
      body: { schemaVersion: 1, entries: [], nextPage: null },
    });
    const seed = {
      state: parseResultsState('?r_tier=r'),
      workloadKeys: [],
      history: null,
      sides: {},
    };
    render(
      withProviders(
        <PathnameContext.Provider value="/vgx">
          <VideoDashboard seed={seed} pending />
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
          <VideoDashboard seed={seed} />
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
    // The chart, not the table, is the default view.
    expect($('[data-testid="video-results-table"]')).toBeNull();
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
    await eventually(() => expect(searchParam('i_vx')).toBe('gpus'));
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
    expect(searchParam('i_optimal')).toBeNull();
    for (const key of ['r_gpus', 'r_basis']) expect(searchParam(key)).toBeNull();
    enter(points(overlay)[0]);
    await eventually(() =>
      expect(text('[data-chart-tooltip="video-results-chart"] [data-hover-notice]')).toBe(
        '✕ #34341996789',
      ),
    );
    expect(text('[data-chart-tooltip="video-results-chart"]')).toContain('Median s');
    leave(points(overlay)[0]);
    removeHardware('b200');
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

  it('lays the hover card out as the inference scatter does, ending on its pin hint', async () => {
    await mount({
      edit: (observation) => {
        observation.results = evidence(observation);
      },
    });
    enter(
      await eventually(() =>
        get('[data-testid="video-results-chart"] .dot-group[data-hardware="b200"]'),
      ),
    );
    const card = '[data-chart-tooltip="video-results-chart"] [data-hover-tooltip]';
    await eventually(() => expect($(card)).not.toBeNull());
    expect(text(card)).toMatch(/B200 \(.+\)/);
    expect(text(card)).toContain('Conc 1');
    expect(text(`${card} [data-hover-hint]`)).toBe('Click for full details');
    expect($(`${card} [data-clip-sample]`)).not.toBeNull();
  });

  it('says what a median summarises in the hover card and the pinned panel', async () => {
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
    expect(searchParam('v_view')).toBe('side');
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
    await eventually(() => expect(searchParam('i_vwork')).toMatch(/:c1$/u));
    click(get('[data-testid="results-overlay-dismiss"]'));
    await eventually(() => {
      expect(hardwarePoints('h200').length).toBeGreaterThan(0);
      for (const point of hardwarePoints('h200')) expect(point.dataset.overlay).toBe('false');
    });
    expect(window.location.search).not.toContain('i_vwork=');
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
    params.set('i_vwork', sourceId);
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
    expect(window.location.search).not.toContain('i_vwork=');
    expect(window.location.search).not.toContain('unofficialrun');
  });

  it('keeps an unavailable link intact until the reader chooses current results', async () => {
    const notice = '[data-testid="video-results-unavailable"]';
    const missing = '48685622540:old:c1';
    await mount({
      search: `?r_y=videosPerGpuHour&r_clip=${missing}&r_view=side`,
      editPage: (page) => {
        b200Frontier(page);
      },
    });
    await eventually(() => expect(text(notice)).toContain('deployment'));
    expect(searchParam('v_clip')).toBe(missing);
    expect($('[data-testid="video-results-pair"]')).toBeNull();
    click(get(`${notice} button`));
    await eventually(() => expect(clipVideo()).not.toBeNull());
    const selected = valueOf(config())!;
    expect(searchParam('v_clip')).toBeNull();
    expect(searchParam('v_view')).toBe('side');
    click(get('[data-testid="share-button"]'));
    await eventually(() => {
      const link = new URL(get<HTMLInputElement>('[data-testid="share-url-input"]').value);
      expect(link.searchParams.get('v_clip')).toBe(selected);
      expect(link.searchParams.get('v_vs')).toBe(valueOf(against()));
      expect(link.searchParams.get('v_prompt')).toBe('drum-taps');
    });
    click(get('[data-testid="share-button"]'));
    expect(searchParam('v_clip')).toBeNull();

    // A history traversal must drop the held pair and its comparison, even when the subject still exists.
    const params = new URLSearchParams({
      v_clip: selected,
      v_vs: missing,
      v_prompt: 'drum-taps~2',
      v_swap: '1',
    });
    popstate(`?${params}`);
    await eventually(() => expect(text(notice)).toContain('baseline'));
    expect(searchParam('v_vs')).toBe(missing);
    expect($('[data-testid="video-results-headline"], [data-clip-role]')).toBeNull();
    click(get(`${notice} button`));
    await eventually(() => expect(valueOf(config())).toBe(selected));
    expect(searchParam('v_vs')).toBeNull();
    expect(searchParam('v_prompt')).toBe('drum-taps~2');
    expect(searchParam('v_swap')).toBe('1');

    params.set('v_vs', 'reference');
    params.set('v_prompt', 'drum-taps~99');
    popstate(`?${params}`);
    await eventually(() => expect(text(notice)).toContain('prompt'));
    expect(clipVideo()).toBeNull();
    click(get(`${notice} button`));
    await eventually(() => expect(selectedClips()).toEqual([selected, 'reference']));
    expect(searchParam('v_prompt')).toBeNull();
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
    const edit = get('[data-testid="results-workload-edit"]');
    expect(isVisible(get('#results-workload'))).toBe(false);
    click(edit);
    expect(isVisible(get('[data-testid="results-benchmark-config"]'))).toBe(true);
    expect(text('#results-workload')).toContain('MiniMax H3');
    const pair = '[data-testid="video-results-pair"]';
    const readout = '[data-testid="video-results-price-summary"]';
    const before = await eventually(() => get(pair).textContent);
    const priced = text(readout);
    expect(priced).toMatch(/\$\d/);
    const reads = Promise.withResolvers<void>();
    intercept('GET', '/api/video-runs?run=*', async () => {
      await reads.promise;
      return { status: 204 };
    });
    click(get('#results-workload'));
    const wanOption = await eventually(() => contains('[role="option"]', 'Wan2.2 T2V A14B'));
    expect(get('img', wanOption).getAttribute('src')).toBe('/logos/wan-mark.webp');
    click(wanOption);
    await eventually(() => {
      expect(hardwarePoints('b200').length).toBeGreaterThan(0);
      expect(hardwarePoints('h200')).toHaveLength(0);
    });
    // Until the next workload's clips are read, the stage keeps the last pair, dimmed, instead of
    // collapsing into the first load's skeleton.
    expect(get(pair).dataset.stale).toBe('true');
    expect(get(pair).textContent).toBe(before);
    // The new workload does not price the held points, so the readout keeps the costs it showed.
    expect(text(readout)).toBe(priced);
    expect($('[data-testid="video-results-readout-telemetry"]')).toBeNull();
    expect($('[data-testid="video-results-clips"] [data-slot="skeleton"]')).toBeNull();
    reads.resolve();
    await eventually(() => expect(get(pair).dataset.stale).toBeUndefined());
    await eventually(() => expect(text('#video-results-chart-title')).toContain('Wan2.2 T2V A14B'));
    expect(searchParam('i_vwork')).toBe('wan2.2-t2v-a14b-diffusers');
    expect(searchParam('v_steps')).toBeNull();
    click(edit);
    expect(edit.getAttribute('aria-expanded')).toBe('false');
    expect(edit.textContent).toContain('Wan2.2 T2V A14B');
    expect(get('img', edit).getAttribute('src')).toBe('/logos/wan-mark.webp');
    expect(get('[data-testid="video-results"] h1').classList.contains('sr-only')).toBe(true);
  });

  it('lists a model once and picks its resolution under Video workload', async () => {
    await mount({
      editPage: (page) => {
        const entry = page.entries.find((item) => item.runId === B200_RUN)!;
        const small = structuredClone(entry);
        small.runId = '90000000005';
        small.artifact.id = 99995;
        for (const source of small.sources)
          for (const observation of source.observations) observation.id = `small-${observation.id}`;
        wan(1280, 720)(entry);
        wan(832, 480)(small);
        page.entries.unshift(small);
      },
    });
    await eventually(() => expect(hardwarePoints('h200').length).toBeGreaterThan(0));
    click(get('[data-testid="results-workload-edit"]'));
    click(get('#results-workload'));
    await eventually(() =>
      expect(
        $$('[role="option"]')
          .map((option) => option.textContent)
          .sort(),
      ).toEqual(['MiniMax H3', 'Wan2.2 T2V A14B']),
    );
    click(contains('[role="option"]', 'Wan2.2 T2V A14B'));
    await eventually(() => expect(hardwarePoints('b200').length).toBeGreaterThan(0));
    const chosen = text('#results-video-workload');
    const link = searchParam('i_vwork');
    click(get('#results-video-workload'));
    const resolutions = $$('[data-select-option]').map((option) => option.textContent);
    expect([...resolutions].sort()).toEqual(['1280×720', '832×480']);
    const other = resolutions.find((resolution) => resolution !== chosen)!;
    click(contains('[data-select-option]', other));
    await eventually(() => expect(text('#results-video-workload')).toBe(other));
    expect(searchParam('i_vwork')).not.toBe(link);
    expect(text('#results-workload')).toContain('Wan2.2 T2V A14B');
  });

  it('opens the named re-export, not the official cell, when both share an observation ID', async () => {
    const namedRun = '90000000001';
    let approvedMedia!: FetchRoute;
    let approvedDetail!: FetchRoute;
    let namedMedia!: FetchRoute;
    await mount({
      editPage: (page) => {
        const original = page.entries.find((entry) => entry.runId === '34341996789')!;
        const reexport = structuredClone(original);
        reexport.runId = namedRun;
        reexport.artifact.id = 99991;
        reexport.approved = false;
        // Reuse the observation ID with half the wall time and hence half the cost.
        const lead = reexport.sources[0].observations.find((o) => o.concurrency === 1)!;
        lead.wallSeconds! /= 2;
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
        approvedMedia = intercept('GET', readOf(point, 'clips'), { body: artifactClips(saved) });
        approvedDetail = intercept('GET', readOf(point, 'published'), { body: saved });
        namedMedia = intercept(
          'GET',
          readOf({ ...point, runId: namedRun, artifactId: 99991 }, 'clips'),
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
    await eventually(() => {
      expect(text('[data-metric="cost"] [data-side-value="a"]')).toBe('$0.075');
      expect(text('[data-metric="cost"] [data-side-value="b"]')).toBe('$0.150');
    });
    click(config());
    await eventually(() => {
      expect(text(`[data-value^="${namedRun}:"] [data-option-metrics]`)).toContain('$0.075');
      expect(text(`[data-value^="${B200_RUN}:"] [data-option-metrics]`)).toContain('$0.150');
    });
    click(config());
    await openPoint('b200', true);
    await eventually(() =>
      expect(searchParam('v_point')).toMatch(new RegExp(`^${namedRun}:`, 'u')),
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
    removeHardware('b200');
    await eventually(() => expect(hardwarePoints('b200')).toHaveLength(0));
    toggleHardware('b200');
    await eventually(() => expect(hardwarePoints('b200')).toHaveLength(2));
    click(get('[data-testid="results-overlay-dismiss"]'));
    await eventually(() => expect(clipVideo()).not.toBeNull());
    // One read for the stage and one for the approved cell's detail; dismissing adds none.
    expect(approvedMedia.calls).toHaveLength(1);
    expect(approvedDetail.calls).toHaveLength(1);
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

  it('keeps the last artifact read, dimmed, while another deployment of the GPU is read', async () => {
    let frontier!: FrontierRead;
    await mount({
      search: '?r_y=videosPerGpuHour',
      editPage: (page) => {
        frontier = b200Frontier(page);
        for (const [path, spec] of frontier.saved.sources[0].documents)
          if (path.endsWith('spec.json'))
            Object.assign(spec as object, {
              deployment: { gpu_factors: { cfg_parallel_size: 2 } },
            });
      },
    });
    await eventually(() => expect(hardwarePoints('b200')).toHaveLength(4));
    await openPoint('b200');
    await eventually(() => expect(pressedDeployment().textContent).toContain('CFG 2'));
    const memory = '[data-testid="results-detail-memory"]';
    const panel = () => get(memory).closest('section')!;
    const shown = await eventually(() => text(memory));
    const reads = Promise.withResolvers<void>();
    intercept('GET', '/api/video-runs?run=*', async () => {
      await reads.promise;
      return { status: 204 };
    });
    click(
      $$('[data-testid="results-detail-deployments"] button').find(
        (button) => button.getAttribute('aria-pressed') === 'false',
      )!,
    );
    await eventually(() => expect(panel().dataset.stale).toBe('true'));
    expect(text(memory)).toBe(shown);
    // The previous read's CFG factor belongs to the previous deployment.
    expect(pressedDeployment().textContent).not.toContain('CFG');
    reads.resolve();
    await eventually(() => expect(panel().dataset.stale).toBeUndefined());
  });

  it('shows the first clip and where the time goes, with engine stages only for a run that recorded them', async () => {
    const { document, restore } = await mountWithReceipt();
    const time = '[data-testid="results-detail-time"]';
    await openPoint('b200');
    // The fixture's receipt: a 120 s warmup, 120 s clips, no accepted or terminal boundary, no block.
    await eventually(() =>
      expect(text(time)).toBe(
        '120 sfirst clip after load0%against the steady median of 120 s' +
          'Steady median clip · measured by the client: Not recorded' +
          'Stage timing not recorded for this run',
      ),
    );
    click(get('[data-testid="results-detail-back"]'));
    await eventually(() => expect($('[data-testid="video-results-detail"]')).toBeNull());
    // The block a future bundle carries, with Wan2.2 on SGLang's figures (run 44198185716), and
    // that run's median clip in the records, which the steady median is read from.
    for (const record of (
      document('gpu/c1/baseline/run.json') as { records: { submit_to_media_seconds: number }[] }
    ).records)
      record.submit_to_media_seconds = 28.274;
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

  it('applies the sample floor and preserves unknown allocation', async () => {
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
    await eventually(() => expect(searchParam('v_tier')).toBe('r'));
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
    expect(searchParam('g_runid')).toBe('34341996789');
    await eventually(() => expect(points('[data-hardware="h200"]')).toHaveLength(0));
    expect(points()).toHaveLength(2);
    click(get('[data-testid="results-run-context"] button[aria-label="Next run"]'));
    await eventually(() => expect(text('#run-select')).toContain('Run 3/3'));
    await eventually(() => expect(points()).toHaveLength(3));
    click(get('[data-testid="results-chip-config"]'));
    click(await eventually(() => contains('[role="option"]', 'B200 · 4 GPU · TP2 × Ulysses 2')));
    await eventually(() => expect(searchParam('i_gpus')).toBe('b200:na:4g:tp2:u2'));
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
    await eventually(() => expect(searchParam('v_clip')).toMatch(/^34341996789:/u));
    await eventually(() =>
      expect(text('[data-metric="cost"] [data-side-value="a"]')).toMatch(/^\$\d/u),
    );
    // Against the reference the readout still says how many requests stand behind the subject.
    expect(text('[data-testid="video-results-readout-population"]')).toBe(
      '20 of 20 valid clips · concurrency 1',
    );
    click(get('[data-testid="point-details-panel"] [data-action="view-telemetry"]'));
    await eventually(() =>
      expect(text('[data-testid="video-results-detail"] h1')).toContain('B200'),
    );
    expect(searchParam('v_point')).toMatch(/^34341996789:/u);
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
    await eventually(() => expect(searchParam('i_metric')).toBe('y_videoSecondsPerDollar'));
    await eventually(() =>
      expect(Math.abs(plottedY('b200') - 400 / (4 * 1.73))).toBeLessThan(1e-9),
    );
    await chooseOption('[data-testid="results-y-metric"]', 'GPU energy per valid clip (kJ)');
    await eventually(() => expect(searchParam('i_metric')).toBe('y_kjPerClip'));
    await eventually(() =>
      expect(text('#video-results-chart-title')).toContain('GPU energy per valid clip'),
    );
    await eventually(() => expect(Math.abs(plottedY('b200') - 301.1)).toBeLessThanOrEqual(0.1));
  });

  it('isolates, restores and removes legend rows the way the inference legend does', async () => {
    await mount({});
    await eventually(() => {
      expect(hardwarePoints('b200').length).toBeGreaterThan(0);
      expect(hardwarePoints('h100').length).toBeGreaterThan(0);
    });
    // Only hardware with data has a row, in the catalog's hardware order.
    expect($$('[data-testid="chart-legend"] input[type="checkbox"]').map((box) => box.id)).toEqual([
      'checkbox-b200',
      'checkbox-h200',
      'checkbox-h100',
    ]);
    // Clicking a shown GPU isolates it.
    toggleHardware('b200');
    await eventually(() => expect(hardwarePoints('h100')).toHaveLength(0));
    expect(hardwarePoints('b200').length).toBeGreaterThan(0);
    expect(hardwarePoints('h200')).toHaveLength(0);
    expect(parseResultsState(window.location.search).hidden.toSorted()).toEqual(['h100', 'h200']);
    // Clicking the only shown GPU shows every GPU again.
    toggleHardware('b200');
    await eventually(() => expect(hardwarePoints('h100').length).toBeGreaterThan(0));
    expect(searchParam('i_active')).toBeNull();
    // The remove button hides just its own GPU.
    removeHardware('h100');
    await eventually(() => expect(hardwarePoints('h100')).toHaveLength(0));
    expect(hardwarePoints('b200').length).toBeGreaterThan(0);
    // A hidden GPU keeps its row, unchecked, and a click adds it back.
    expect(($('#checkbox-h100') as HTMLInputElement).checked).toBe(false);
    toggleHardware('h100');
    await eventually(() => expect(hardwarePoints('h100').length).toBeGreaterThan(0));
    expect(hardwarePoints('b200').length).toBeGreaterThan(0);
  });

  it('opens an old r_ link and swaps its keys for the site’s names in the address bar', async () => {
    await mount({
      search:
        '?r_y=videosPerGpuHour&r_hidden=h100&r_hc=1&r_view=side&r_gpus=4&unofficialrun=34341996789',
    });
    await eventually(() => expect(searchParam('i_metric')).toBe('y_videosPerGpuHour'));
    expect(hardwarePoints('h100')).toHaveLength(0);
    expect(hardwarePoints('h200').length).toBeGreaterThan(0);
    expect(parseResultsState(window.location.search).hidden).toEqual(['h100']);
    expect(searchParam('i_hc')).toBe('1');
    expect(searchParam('v_view')).toBe('side');
    expect(searchParam('unofficialruns')).toBe('34341996789');
    expect(
      [...new URLSearchParams(window.location.search).keys()].filter((key) => key.startsWith('r_')),
    ).toEqual([]);
  });

  it('resets the legend the way the inference legend does', async () => {
    // A link may hide hardware this chart does not list; with every listed GPU shown, Reset is off.
    await mount({ search: '?r_hidden=b300' });
    await eventually(() => expect(hardwarePoints('b200').length).toBeGreaterThan(0));
    expect(legendReset().disabled).toBe(true);
    toggleHardware('b200');
    await eventually(() => expect(hardwarePoints('h100')).toHaveLength(0));
    expect(legendReset().disabled).toBe(false);
    // Reset shows every GPU again and drops every hidden key, listed or not.
    click(legendReset());
    await eventually(() => expect(hardwarePoints('h100').length).toBeGreaterThan(0));
    expect(searchParam('i_active')).toBeNull();
    expect(legendReset().disabled).toBe(true);
  });

  it('names the rented dollar and a GPU without a rental rate in the chart notices', async () => {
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
    // As on the inference chart, the legend lists only hardware the chart can place; the price
    // table says the tier publishes no rate for it.
    expect($('#checkbox-a100')).toBeNull();
    expect(text('[data-testid="results-cost-context"]')).toMatch(/A100.*n\/a/);
    // As the inference chart's notices do, the chart says which points the missing rate left out.
    expect(get('[data-testid="video-unplotted-note"] [data-reason="rate"]').textContent).toMatch(
      /^No published rate: A100 \(\d+\)$/,
    );
    // Owning has a rate for it, so its line and its legend row return.
    await chooseOption('[data-testid="results-cost-tier"]', 'Owning at Large Hyperscaler Volume');
    await eventually(() => expect(hardwarePoints('a100').length).toBeGreaterThan(0));
    expect($('#checkbox-a100')).not.toBeNull();
    expect($('[data-testid="video-unplotted-note"]')).toBeNull();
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
    expect($('#checkbox-h100')).toBeNull();
    expect(text('[data-testid="video-unplotted-note"]')).toContain(
      'no valid GPU power measurement.',
    );
    expect(get('[data-testid="video-unplotted-note"] [data-reason="power"]').textContent).toMatch(
      /^No GPU power measurement: H100 \(\d+\)$/,
    );
    // Ten times the default $0.10 per kWh makes each clip cost ten times as much.
    const atDefault = plottedY('b200');
    type(get('[data-testid="results-tco-kwh"]'), '{selectall}1');
    await eventually(() => expect(searchParam('v_kwh')).toBe('1'));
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
    // Best by default, or one engine: no option draws every engine at once.
    expect(text('#results-engine')).toBe('Best');
    click(get('#results-engine'));
    expect($$('[data-select-option]').map((option) => option.textContent)).toEqual([
      'Best',
      'SGLang',
      'vLLM-Omni',
      'NVIDIA Sol Engine',
    ]);
    click(get('#results-engine'));
    await chooseEngine('vLLM-Omni');
    await eventually(() => expect(searchParam('i_fw')).toBe('vllm-omni'));
    await eventually(() => expect(engines()).toEqual(['vllm-omni']));
    await chooseEngine('Best');
    await eventually(() => expect(engines()).toEqual(['sglang']));
    expect($('[data-testid="results-lossy-key"]')).toBeNull();
    // The lossy Sol line would put a second engine beside SGLang, so it stays off, unasked.
    click(get('#video-results-lossy'));
    await eventually(() => expect(searchParam('v_lossy')).toBe('1'));
    expect($('[data-testid="engine-comparison-confirmation"]')).toBeNull();
    await eventually(() => expect(engines()).toEqual(['sglang']));
    expect($('[data-testid="results-lossy-key"]')).toBeNull();
    // Picking the Sol Engine draws its lossy line on its own.
    await chooseEngine('NVIDIA Sol Engine');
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
    await pick(await eventually(() => config()), 'H200 · 4 GPU');
    await eventually(() => expect(playing()[0]?.dataset.hardware).toBe('h200'));
    await eventually(() => expect(searchParam('v_clip')).toMatch(/^34342452354:[^-]+$/u));
    await eventually(() => expect(valueOf(against())).toBe('reference'));
    await eventually(() => expect(stagePill('b').textContent).toContain('Diffusers reference'));
    expect(config().getAttribute('aria-label')).toContain('H200');
    // A click on the playing point keeps the reader's pairing.
    await pick(against(), 'H100 · 4 GPU');
    click(shape(playing()[0]));
    const baseline = () => labelOf(against());
    await eventually(() => expect(baseline()).toBe('H100 · 4 GPU'));
    // The baseline the reader picked stays when another deployment plays.
    await pick(config(), 'B200 · 4 GPU');
    await eventually(() => expect(playing()[0]?.dataset.hardware).toBe('b200'));
    await eventually(() => expect(baseline()).toBe('H100 · 4 GPU'));
    expect(searchParam('v_vs')).toBe(valueOf(against()));
    // Playing the baseline itself returns to the default pairing.
    await pick(config(), 'H100 · 4 GPU');
    await eventually(() => expect(valueOf(against())).toBe('reference'));
    expect(searchParam('v_vs')).toBeNull();
    // A lossy config pairs with its lossless twin.
    await pick(config(), 'H200 · 4 GPU · FirstBlockCache');
    await eventually(() => expect(searchParam('v_clip')).toMatch(/^34342452354:.+-fbc$/u));
    await eventually(() => expect(valueOf(against())).toBe('twin'));
    await eventually(() => {
      expect(stagePill('b').textContent).toContain('H200');
      expect(stagePill('b').textContent).toContain('lossless');
    });
  });

  it('adds timing and pricing to deployment choices but leaves the reference unpriced', async () => {
    await mount({ pathname: '/zh/vgx' });
    click(await eventually(against));
    const h100 = await eventually(() => contains('[data-select-option]', 'H100'));
    expect(text('[data-slot="select-label"]')).toContain('每条有效视频');
    expect(get('[data-option-metrics]', h100).textContent).toMatch(/167 s.*\$0\.218/u);
    expect(labelOf(against())).not.toContain('$');
    expect($('[data-value="reference"] [data-option-metrics]')).toBeNull();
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
    await eventually(() => expect(labelOf(config())).toBe('B200 · 4 GPU'));
    const configs = await optionsOf(config());
    expect(configs).toEqual([
      'B200 · 4 GPU',
      'B200 · 4 GPU · FP8',
      'H200 · 4 GPU',
      'H200 · 4 GPU · FP8',
      'H100 · 4 GPU',
      'H100 · 4 GPU · FP8',
    ]);
    expect(configs.join('|')).not.toContain('vLLM-Omni');
    // Every other drawn deployment can be the baseline, the playing GPU's other precision included.
    expect(await optionsOf(against())).toEqual([
      'Diffusers reference',
      'B200 · 4 GPU · FP8',
      'H200 · 4 GPU',
      'H200 · 4 GPU · FP8',
      'H100 · 4 GPU',
      'H100 · 4 GPU · FP8',
    ]);
    // FP8 follows the GPU's BF16 engine, and the row names its precision.
    await pick(config(), 'B200 · 4 GPU · FP8');
    await eventually(() => expect(searchParam('v_clip')).toMatch(/^34341996789:.*-fp8$/u));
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
    await eventually(() => expect(labelOf(config())).toBe('B200 · 2 GPU · unofficial run'));
    await eventually(() => expect(labelOf(against())).toBe('B200 · 2 GPU official'));
    await eventually(() =>
      expect(points('[data-clip-role="baseline"]')[0]?.dataset.overlay).toBe('false'),
    );
    const [first, second] = points('[data-clip-role]').map(gpusOf);
    // The baseline plays the same deployment.
    expect(second).toBe(first);
    click(get('[data-testid="video-results-view-toggle"]'));
    const labels = [against(), config()].map((picker) => text(`label[for="${picker.id}"]`));
    await eventually(() => expect(toggleNames()).toEqual(labels));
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
    await eventually(() => expect(labelOf(against())).toBe('H100 · 4 GPU'));
    // Both sides can be one hardware: B200's 8 GPUs against its 2.
    await pick(against(), 'B200 · 2 GPU');
    await pick(config(), 'B200 · 8 GPU');
    await eventually(() => {
      expect(gpusOf(playing()[0])).toBe(8);
      expect(gpusOf(points('[data-clip-role="baseline"]')[0])).toBe(2);
    });
    // The baseline the reader picked is the one the URL keeps for the new subject.
    expect(searchParam('v_vs')).toBe(valueOf(against()));
    const readout = '[data-testid="video-results-readout"]';
    // The readout follows once the held pair lets go.
    await eventually(() =>
      expect(text(`${readout} [data-testid="video-results-headline"]`)).toContain('B200 ×2'),
    );
    expect(get(readout).dataset.pair).toBe('deployment');
    click(get('[data-testid="video-results-view-toggle"]'));
    await eventually(() => expect(toggleNames()).toEqual(['B200 ×2', 'B200 ×8']));
    click(get('[data-testid="video-results-swap"]'));
    await eventually(() => expect(toggleNames()).toEqual(['B200 ×8', 'B200 ×2']));
    for (const role of ['a', 'b'] as const) {
      const name = text(`[data-testid="video-results-toggle-${role}"]`);
      expect(get('b', stagePill(role)).textContent).toContain(name);
      expect(get(`[data-side="${role}"] video`).getAttribute('aria-label')).toBe(name);
      expect(get('button', stagePill(role)).getAttribute('aria-label')).toContain(name);
    }
    // The fixture's GPU counts share one wall time, so four times the GPUs is a quarter as efficient.
    click(get('[data-testid="video-results-speed-help"]'));
    const speedDetails = await eventually(() =>
      text('[data-testid="option-help-content-readout-speed"]'),
    );
    expect(speedDetails).toContain('25% scaling efficiency, 2 → 8 GPUs · 156 → 625 GPU-s per clip');
    expect(speedDetails).toContain('By total time: same speed');
    expect(text('[data-testid="video-results-readout-population"]')).toBe(
      '20 of 20 valid clips on each side · concurrency 1',
    );
  });

  it('opens the exact deployment under either picker and restores the swapped pair on Back', async () => {
    await mount({
      search: `?unofficialrun=${NAMED_RUN}&v_view=side&r_y=videosPerGpuHour`,
      editPage: addNamedRun,
    });
    const telemetry = '[data-testid="video-results-readout-telemetry"]';
    await eventually(() => expect($$(telemetry)).toHaveLength(2));
    const pair = selectedClips();
    expect(pair[0]).toStartWith(`${NAMED_RUN}:`);
    expect(pair[1]).toStartWith(`${B200_RUN}:`);
    click(get('[data-testid="video-results-swap"]'));
    await eventually(() =>
      expect(get(telemetry).getAttribute('aria-label')).toContain('Unofficial'),
    );
    const href = window.location.href;
    for (const [index, key] of pair.entries()) {
      click($$(telemetry)[index]);
      const back = await eventually(() => get('[data-testid="results-detail-back"]'));
      expect(searchParam('v_point')).toBe(key);
      click(back);
      await eventually(() => expect(window.location.href).toBe(href));
      expect(selectedClips()).toEqual(pair);
    }
  });

  it('says what limits a pair of deployments and which requests failed', async () => {
    await mount({
      edit: (observation) => {
        // No precision recorded.
        observation.results = evidence(observation);
      },
      editPage: (page) => {
        b200Frontier(page);
        // H200's own artifact: a fourth take that timed out.
        const { saved, point } = receiptOf(page, 'H200');
        const documents = new Map(saved.sources[0].documents) as Map<string, Record<string, never>>;
        Object.assign(documents.get('gpu/c1/baseline/run.json')!.records[4], {
          status: 'failed',
          outcome: 'timed_out',
          latency_seconds: 300,
          submit_to_media_seconds: null,
        });
        intercept('GET', readOf(point, 'clips'), { body: artifactClips(saved) });
      },
    });
    // B200's clips have no sealed reference, so the stage opens against the other GPU with clips
    // of its GPU count instead of an empty pane, and the link stays as it was.
    const baseline = () => labelOf(against());
    await eventually(() => expect(baseline()).toBe('H200 · 4 GPU'));
    expect(searchParam('v_vs')).toBeNull();
    // The reference is still one pick away.
    await pick(against(), 'Diffusers reference');
    await eventually(() => expect(searchParam('v_vs')).toBe('reference'));
    await eventually(() =>
      expect(get('[data-readout-side="reference"]').querySelector('button')).toBeNull(),
    );
    await pick(against(), 'H200 · 4 GPU');
    await eventually(() =>
      expect(text('[data-testid="video-results-readout-not-valid"]')).toBe(
        'Not valid (H200 · 4 GPU): drum-taps (seed 11): timed_out, 300 s',
      ),
    );
    expect(text('[data-testid="video-results-readout-limits"]')).toBe(
      'Measured in different runs, on the same day (Sep 9); Precision not recorded for H200 · 4 GPU; Precision not recorded for B200 · 4 GPU',
    );
  });

  it('plays a pinned point’s clip in the shared panel on a touch screen, and stages it from Compare above', async () => {
    const { matchMedia } = window;
    stubMatchMedia({ [COARSE_POINTER_QUERY]: true });
    try {
      await mount({
        edit: (observation) => {
          observation.results = evidence(observation);
        },
        editPage: (page) => {
          b200Frontier(page);
        },
      });
      await eventually(() =>
        expect($('[data-testid="video-results-clip"][data-hardware="b200"] video')).not.toBeNull(),
      );
      const staged = searchParam('v_clip');
      click(shape(offStage('b200')[0]));
      const panel = '[data-testid="point-details-panel"]';
      await eventually(() =>
        expect($(`${panel} [data-testid="video-point-clip-video"]`)).not.toBeNull(),
      );
      // A tap pins the point without moving the stage, which is off screen on a phone.
      expect(searchParam('v_clip')).toBe(staged);
      click(get(`${panel} [data-action="compare-above"]`));
      await eventually(() => expect(searchParam('v_clip')).not.toBe(staged));
      await eventually(() => expect($(panel)).toBeNull());
    } finally {
      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        writable: true,
        value: matchMedia,
      });
    }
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
    await eventually(() => expect(searchParam('v_point')).toBeNull());
    const point = datum<{ key: string }>(hardwarePoints('b200')[0]).key;
    popstate(`?r_point=${encodeURIComponent(point)}&r_y=videosPerGpuHour`);
    await eventually(() =>
      expect(text('[data-testid="video-results-detail"] h1')).toContain('B200'),
    );
    popstate(`?r_point=${encodeURIComponent(point)}&r_hidden=b200&r_y=videosPerGpuHour`);
    await eventually(() => expect($('[data-testid="video-results-detail"]')).toBeNull());
    await eventually(() => expect(hardwarePoints('b200')).toHaveLength(0));
    await eventually(() => expect(searchParam('v_point')).toBeNull());
    toggleHardware('b200');
    await eventually(() => expect(hardwarePoints('b200').length).toBeGreaterThan(0));
    expect($('[data-testid="video-results-detail"]')).toBeNull();
  });

  it('keeps a link to a named run’s deployment while that run is read live', async () => {
    const live = resultHistory();
    addNamedRun(live);
    live.entries = live.entries.filter((entry) => entry.runId === NAMED_RUN);
    const search = `unofficialrun=${NAMED_RUN}&r_y=videosPerGpuHour`;
    const [cell] = resultProjection(
      videoPoints([resultHistory()]),
      parseResultsState(search),
      namedRunPoints([live], NAMED_RUN),
    ).overlayCells;
    const point = resultsPointKey(cell);
    const reads = Promise.withResolvers<void>();
    await mount({
      search: `?${search}&r_point=${encodeURIComponent(point)}`,
      // Registered after mount's own 204 for every run, so this read answers.
      editPage: () =>
        intercept('GET', `/api/video-runs?run=${NAMED_RUN}&format=live`, async () => {
          await reads.promise;
          return { body: live };
        }),
    });
    await eventually(() => expect(hardwarePoints('b200').length).toBeGreaterThan(0));
    expect(searchParam('v_point')).toBe(point);
    reads.resolve();
    await eventually(() =>
      expect(text('[data-testid="video-results-detail"] h1')).toContain('B200'),
    );
    expect(searchParam('v_point')).toBe(point);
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
    const layout = '4 GPU · TP2 × Ulysses 2';
    expect(cells()).toEqual([
      ['B200 ×4', '77.970–79.5', '$0.150', '$0.017', 'SGLang', 'BF16', layout, '312', '83.6'],
      ['H200 ×4', '15170–79.5', '$0.204', '$0.012', 'SGLang', 'BF16', layout, '603', '114'],
      ['H100 ×4', '16770–79.5', '$0.218', '$0.012', 'SGLang', 'BF16', layout, '670', '120'],
    ]);
    // Both costs follow the tier named above the rows.
    popstate('?r_y=videosPerGpuHour&r_tier=r');
    await eventually(() =>
      expect(text('[data-testid="video-results-table-basis"]')).toContain('Rent – 3-Year Commit'),
    );
    expect(cells()[0].slice(2, 4)).toEqual(['$0.321', '$0.037']);
  });

  it('previews time limits, both GPU bases and shared prices before picking clips', async () => {
    await mount({ search: '?v_view=side', editPage: competingEngines });
    const pair = await eventually(selectedClips);
    const href = window.location.href;
    click(get('[data-testid="results-find"]'));
    const input = await eventually(() => get<HTMLInputElement>('#results-find-deadline'));
    expect(text(`#${input.getAttribute('aria-describedby')}`)).toContain('downloaded');
    const [cheap, fast] = choices();
    expect(cheap).toEndWith('-vllm');
    expect(fast).toStartWith(`${B200_RUN}:`);
    expect(finder('count').textContent).toContain('3 of 3');
    click(finder('30'));
    expect(choices()).toEqual([]);
    click(finder('next'));
    expect(input.valueAsNumber).toBe(31);
    expect(choices()).toEqual([cheap]);
    type(input, '{selectall}0');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect($('[data-testid="results-find-compare"]')).toBeNull();
    click(finder('120'));
    click(finder('allocated'));
    expect(choices()).toEqual([fast]);
    click(finder('participating'));
    expect(choices()).toEqual([cheap, fast]);
    expect(window.location.href).toBe(href);
    click(finder('price'));
    await chooseOption('#results-find-cost-tier', costTierName('u', 'en'));
    type(await eventually(() => get('#results-dialog-tco-b200')), '{selectall}9');
    await eventually(() => expect(searchParam('v_rates')).toBe('b200:9'));
    expect(get<HTMLInputElement>('#results-tco-b200').valueAsNumber).toBe(9);
    const h200 = datum<{ key: string }>(hardwarePoints('h200')[0]).key;
    expect(choices()).toEqual([h200, fast]);
    expect(selectedClips()).toEqual(pair);
    expect(searchParam('v_view')).toBe('side');
    click(get('[data-testid="results-dialog-tco-reset"]'));
    await eventually(() => expect(choices()).toEqual([cheap, fast]));
    expect(searchParam('v_rates')).toBeNull();
    click(finder('allocated'));
    const alternate = get(`[data-match="${cheap}"]`, finder('dialog'));
    click(get('summary', alternate.closest('details')!));
    click(alternate);
    await eventually(() => expect(selectedClips()).toEqual([cheap, fast]));
    expect(searchParam('v_view')).toBeNull();
    // Paying for eight GPUs reverses the cost comparison. Electricity has no allocation cost.
    const reversal = '[data-testid="video-results-cost-reversal"]';
    await eventually(() => expect(text(reversal)).toContain('79% higher'));
    click(get('#video-results-edit-cost'));
    await chooseOption('#results-dialog-cost-tier', costTierName('e', 'en'));
    await eventually(() => expect(searchParam('v_tier')).toBe('e'));
    expect($(reversal)).toBeNull();
    expect($('[data-metric="allocated"]')).toBeNull();
  });

  it('restores either engine by its exact clip key even off the chart, until its GPU is hidden', async () => {
    await mount({ search: '?v_deadline=30.97', editPage: competingEngines });
    await eventually(() => expect(hardwarePoints('b200')).toHaveLength(1));
    click(get('[data-testid="results-find"]'));
    await eventually(() => expect(choices()).toHaveLength(1));
    expect(text('[data-choice] dd:last-of-type')).toContain('30.97');
    type(finder('deadline'), '{selectall}51');
    const [cheap, fast] = choices();
    expect([cheap, fast]).toContain(datum<{ key: string }>(hardwarePoints('b200')[0]).key);
    click(finder('compare'));
    await eventually(() =>
      expect(document.activeElement).toBe(get('[data-testid="video-results-stage"]')),
    );
    expect(searchParam('v_deadline')).toBe('51');
    expect(searchParam('v_clip')).toBe(fast);
    expect(searchParam('v_vs')).toBe(cheap);
    expect(selectedClips()).toEqual([fast, cheap]);
    expect(text('[data-testid="video-results-cost-reversal"]')).toContain('44% lower');
    expect(labelOf(config())).not.toBe(labelOf(against()));
    // A shared link can play the same deployments in the opposite roles.
    popstate(`?${new URLSearchParams({ v_clip: cheap, v_vs: fast })}`);
    await eventually(() => expect(selectedClips()).toEqual([cheap, fast]));
    expect(hardwarePoints('b200')).toHaveLength(1);
    removeHardware('b200');
    await eventually(() => expect(hardwarePoints('b200')).toHaveLength(0));
    await eventually(() => expect(labelOf(config())).not.toContain('B200'));
    expect(valueOf(against())).toBe('reference');
    click(get('[data-testid="results-find"]'));
    const h200 = datum<{ key: string }>(hardwarePoints('h200')[0]).key;
    await eventually(() => expect(choices()).toEqual([h200]));
    expect($('[data-match]', finder('dialog'))).toBeNull();
    // The explicit reference pairing must survive a shared link, even on phones.
    click(finder('compare'));
    await eventually(() => expect(searchParam('v_clip')).toBe(h200));
    expect(searchParam('v_vs')).toBe('reference');
    expect(valueOf(against())).toBe('reference');
  });

  it('offers no deadline recommendation without verified per-clip delivery times', async () => {
    await mount();
    await eventually(() => expect(points()).toHaveLength(3));
    click(get('[data-testid="results-find"]'));
    await eventually(() => expect(choices()).toEqual([]));
    expect(finder('count').textContent).toContain('verified');
    expect($('[data-testid="results-find-compare"]')).toBeNull();
    expect($('[data-testid="results-find-next"]')).toBeNull();
  });

  it('offers no engine comparison view when two engines ran the same deployments', async () => {
    // Every deployment also ran on vLLM-Omni.
    await mount({
      editPage: (page) => {
        for (const entry of page.entries)
          for (const source of entry.sources)
            source.observations = source.observations.flatMap((observation) => [
              { ...observation, results: evidence(observation) },
              {
                ...observation,
                id: `${observation.id}-vllm`,
                wallSeconds: observation.wallSeconds! * 2,
                results: { ...evidence(observation), engine: 'vllm-omni' },
              },
            ]);
      },
    });
    await eventually(() => get('[data-testid="results-table-view-btn"]'));
    expect($('[data-testid="results-engines-view-btn"]')).toBeNull();
    expect($('[data-testid="video-results-engines"]')).toBeNull();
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
    // The table and the detail page are their own chunks, so a first open waits for each.
    await eventually(() => expect(tableRows(dialog).map(rowChip).toSorted()).toEqual(drawn));
    expect(drawn).toContain('b200 ×4 unofficial');
    click(get('[data-testid="video-results-table-telemetry"]', dialog));
    await eventually(() => expect($('[data-testid="results-legend-points-dialog"]')).toBeNull());
    await eventually(() =>
      expect(text('[data-testid="video-results-detail"] h1')).toContain('B200'),
    );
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
    expect(searchParam('i_log')).toBe('1');
    popstate('?r_y=videosPerGpuHour');
    await eventually(() => expect(yTicks()[0].value).toBe(0));
  });

  it('recolours the hardware from High Contrast under the legend’s Advanced controls', async () => {
    await mount();
    const standard = await eventually(() => fillOf('b200'));
    click(contains('button', 'Advanced'));
    click(await eventually(() => get('label[for="video-results-high-contrast"]')));
    await eventually(() => expect(fillOf('b200')).not.toBe(standard));
    expect(searchParam('i_hc')).toBe('1');
  });

  it('takes a double click on the detail’s Back to the overview, not past it', async () => {
    await mount();
    const traversals = vi.spyOn(window.history, 'back');
    const overview = window.location.href;
    for (const _visit of [1, 2]) {
      await openPoint('b200');
      const back = await eventually(() => get('[data-testid="results-detail-back"]'));
      // Both clicks land before the first traversal's popstate, as when they queue behind a long task.
      click(back);
      click(back);
      await eventually(() => expect($('[data-testid="video-results-detail"]')).toBeNull());
      expect(window.location.href).toBe(overview);
    }
    expect(traversals).toHaveBeenCalledTimes(2);
    traversals.mockRestore();
  });

  it('closes the detail again after a back/forward cache restore', async () => {
    await mount();
    await openPoint('b200');
    // After a reload Back leaves the document, so no popstate comes back to this page.
    const traversals = vi.spyOn(window.history, 'back').mockImplementation(() => {});
    const back = await eventually(() => get('[data-testid="results-detail-back"]'));
    click(back);
    // Forward restores the page from the back/forward cache, which fires pageshow, not popstate.
    dispatch(window, new PageTransitionEvent('pageshow', { persisted: true }));
    click(back);
    expect(traversals).toHaveBeenCalledTimes(2);
    traversals.mockRestore();
  });

  it('sizes the Playing badge to its label measured under the current theme', async () => {
    // A theme can set its own font. Here labels measure wider under the dark theme's root class.
    const measure = vi
      .spyOn(
        SVGElement.prototype as unknown as { getComputedTextLength: () => number },
        'getComputedTextLength',
      )
      .mockImplementation(function (this: SVGElement) {
        const glyph = document.documentElement.classList.contains('dark') ? 9 : 7;
        return (this.textContent?.length ?? 0) * glyph;
      });
    await mount({ theme: 'light' });
    // "Playing" is 7 glyphs, plus 8 px of play icon and 12 px of padding.
    await eventually(() => expect(playingBadgeWidth()).toBe(7 * 7 + 20));
    dispatch(window, new StorageEvent('storage', { key: 'theme', newValue: 'dark' }));
    await eventually(() => expect(document.documentElement.classList.contains('dark')).toBe(true));
    await eventually(() => expect(playingBadgeWidth()).toBe(7 * 9 + 20));
    measure.mockRestore();
    localStorage.removeItem('theme');
    document.documentElement.classList.remove('dark');
  });

  it('hides every pill from the inference Line Labels switch', async () => {
    await mount();
    await eventually(() => expect(seriesPills().length).toBeGreaterThan(0));
    click(contains('button', 'Advanced'));
    click(await eventually(() => get('label[for="video-results-line-labels"]')));
    await eventually(() => expect(seriesPills()).toHaveLength(0));
    expect(searchParam('i_linelabel')).toBe('0');
  });
});
