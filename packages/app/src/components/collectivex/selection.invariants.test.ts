import { expect, it } from 'bun:test';

import {
  changeEpControl,
  dashboardChoice,
  dashboardEpControls,
  parseEpModes,
  pinEpControls,
  resolveEpControls,
  type EpControl,
} from './selection';
import { asymmetric, measuredStates, selectionRuns, type EpState } from './selection-fixtures';

const order: EpControl[] = [
  'cx_workload',
  'cx_ep',
  'cx_phase',
  'cx_mode',
  'cx_precision',
  'cx_sku',
  'cx_backend',
];

function values(c: ReturnType<typeof resolveEpControls>, url: URLSearchParams): EpState {
  return {
    cx_workload: c.workload!,
    cx_ep: String(c.epSize),
    cx_phase: c.phase,
    // Even on a single-mode run, All and an explicit mode have different
    // meanings when the next edit makes more modes available.
    cx_mode: url.has('cx_mode') && url.get('cx_mode') !== 'all' ? c.modes.join(',') : 'all',
    cx_precision: c.precision,
    cx_sku: c.sku,
    cx_backend: c.backend,
  };
}

// A share can omit any subset of constraints. Equal displayed values reached
// with different pins must be tested separately, including explicit defaults.
function shares(states: EpState[]) {
  const urls = new Set<string>();
  const deepseek = states.filter((state) => state.cx_workload === 'deepseek-v4-pro');
  for (const state of states) {
    for (let mask = 0; mask < 2 ** (order.length - 1); mask++) {
      const url = new URLSearchParams({ cx_workload: state.cx_workload });
      order.slice(1).forEach((key, i) => {
        if (mask & (1 << i)) url.set(key, state[key]);
      });
      urls.add(url.toString());
      // If even one value never occurs on DeepSeek, omitting the model must
      // preserve strict defaults, pinning and edits on the default model.
      url.delete('cx_workload');
      if (
        [...url].some(([key, value]) => !deepseek.some((row) => row[key as EpControl] === value))
      ) {
        urls.add(url.toString());
      }
    }
  }
  return urls;
}

it.each(['decode', 'prefill'])('keeps the BF16-only DeepEP V2.6 backend on %s', (phase) => {
  const url = new URLSearchParams('cx_workload=kimi-k3.1-pro&cx_backend=deepep-v26');
  const edited = changeEpControl([asymmetric], url, 'cx_phase', phase);
  const reopened = dashboardEpControls([asymmetric], new URLSearchParams(edited.toString()));
  expect(reopened).toMatchObject({ phase, precision: 'bf16', backend: 'deepep-v26' });
  if (phase === 'decode') expect(edited.toString()).toBe(url.toString());
});

it.each(selectionRuns)(
  'matches the dashboard for every subset of explicit API filters (%s)',
  (_, run) => {
    const datasets = [run];
    const defaultModel = dashboardEpControls(datasets, new URLSearchParams()).workload;
    for (const search of shares(measuredStates(run))) {
      const url = new URLSearchParams(search);
      const ui = dashboardEpControls(datasets, url);
      if (!url.has('cx_workload')) expect(ui.workload, search).toBe(defaultModel);
      // Send only the pins. Passing the resolved values would mask differences in defaults.
      for (const workload of ui.workload === defaultModel ? [ui.workload, null] : [ui.workload]) {
        const api = resolveEpControls(datasets, {
          workload,
          epSize: url.has('cx_ep') ? Number(url.get('cx_ep')) : undefined,
          phase: dashboardChoice(url, 'cx_phase'),
          modes: parseEpModes(url.get('cx_mode')) ?? undefined,
          precision: dashboardChoice(url, 'cx_precision'),
          sku: url.get('cx_sku') ?? undefined,
          backend: url.get('cx_backend') ?? undefined,
        });
        expect(values(api, url), search).toEqual(values(ui, url));
        expect(new Set(api.modes), search).toEqual(new Set(ui.modes));
        expect(api.hasPairPeriod, search).toBe(ui.hasPairPeriod);
        expect(
          api.selected.map((row) => row.series_id),
          search,
        ).toEqual(ui.selected.map((row) => row.series_id));
      }
    }
  },
);

it.each(selectionRuns)(
  'preserves every compatible choice on every single edit (%s)',
  (name, dataset) => {
    const datasets = [dataset];
    const states = measuredStates(dataset);
    const urls = shares(states);
    let edits = 0;
    for (const search of urls) {
      const url = new URLSearchParams(search);
      const controls = dashboardEpControls(datasets, url);
      const before = values(controls, url);
      expect(states).toContainEqual(before);
      expect(controls.selected.length).toBeGreaterThan(0);
      const pinned = pinEpControls(datasets, url, controls);
      const reopened = dashboardEpControls(datasets, new URLSearchParams(pinned.toString()));
      expect(values(reopened, pinned)).toEqual(before);
      expect(reopened.modes).toEqual(controls.modes);
      expect(reopened.selected.map((row) => row.series_id)).toEqual(
        controls.selected.map((row) => row.series_id),
      );
      for (const [key, value] of url) expect(pinned.get(key)).toBe(value);

      const options = {
        cx_workload: controls.workloads,
        cx_ep: controls.epSizes.map(String),
        cx_phase: controls.phases,
        cx_mode: ['all', ...controls.availableModes],
        cx_precision: controls.precisions,
        cx_sku: controls.skuOptions,
        cx_backend: controls.backendOptions,
      };
      let prefix = states;
      for (const [i, key] of order.entries()) {
        const choices = new Set(prefix.map((state) => state[key]));
        expect(new Set(options[key])).toEqual(choices);
        for (const value of choices) {
          edits++;
          const edited = changeEpControl(datasets, url, key, value);
          const next = dashboardEpControls(datasets, new URLSearchParams(edited.toString()));
          const after = values(next, edited);
          expect(next.selected.length).toBeGreaterThan(0);
          const context = `${search} → ${key}=${value}`;
          if (before[key] === value) {
            expect(after, context).toEqual(before);
            expect(edited.toString(), context).toBe(search);
            continue;
          }
          expect(edited.get(key), context).toBe(value);
          // Score every valid completion independently, without invoking the
          // resolver to decide compatibility. An earlier match outweighs every
          // later one, and a pinned choice outweighs any inferred defaults.
          const possible = prefix.filter((state) => state[key] === value);
          const priority = order
            .slice(i + 1)
            .toSorted((a, b) => Number(url.has(b)) - Number(url.has(a)));
          const score = (state: EpState) =>
            priority.reduce(
              (total, other) => 2 * total + Number(state[other] === before[other]),
              0,
            );
          expect(possible, context).toContainEqual(after);
          expect(score(after), context).toBe(Math.max(...possible.map(score)));
          for (const other of order) {
            if (url.has(other) && before[other] === after[other])
              expect(edited.get(other), context).toBe(before[other]);
          }
        }
        prefix = prefix.filter((state) => state[key] === before[key]);
      }
    }
    expect({ states: states.length, urls: urls.size, edits }).toEqual(
      {
        mixed: { states: 28, urls: 738, edits: 8856 },
        'DeepSeek only': { states: 24, urls: 492, edits: 5736 },
        asymmetric: { states: 62, urls: 1698, edits: 23352 },
      }[name],
    );
  },
);
