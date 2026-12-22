// @test-environment jsdom
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { describe, expect, it } from 'bun:test';

import type { InferenceData } from '@/components/inference/types';
import {
  frontierActiveTokenRow,
  frontierQuerySplitRow,
} from '@/components/inference/utils/frontier-points';
import { globalParetoFrontier } from '@/components/inference/utils/global-pareto';
import { $$, get, render } from '@/test/dom';
import { createMockInferenceData, withProviders } from '@/test/mock-providers';

import FrontierPointsPanel from './FrontierPointsPanel';

const RUN = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs';
const OVERLAY_RUN_URL = `${RUN}/33348766792/attempts/2`;
const point = (overrides: Partial<InferenceData>) =>
  createMockInferenceData({
    hwKey: 'b200_sglang',
    framework: 'sglang',
    precision: 'fp8',
    physicalChips: 4,
    tp: 4,
    decode_tp: 4,
    date: '2026-09-18',
    run_url: `${RUN}/35317697106/attempts/1`,
    image: 'lmsysorg/sglang:nightly-dev-cu13-20260918-20518d85',
    ...overrides,
  });
const gb300 = (overrides: Partial<InferenceData>) =>
  point({
    hwKey: 'gb300_dynamo-sglang',
    framework: 'dynamo-sglang',
    disagg: true,
    physicalChips: 8,
    num_prefill_gpu: 4,
    num_decode_gpu: 4,
    run_url: `${RUN}/35319969159/attempts/1`,
    ...overrides,
  });
const official = [
  point({ id: 1, conc: 128, x: 31.6, y: 0.824 }),
  point({ id: 2, conc: 1, x: 186.9, y: 9.065 }),
  gb300({ id: 3, conc: 1, x: 206.3, y: 12.275 }),
  gb300({ id: 4, conc: 4, x: 172.2, y: 4.634 }),
  gb300({ id: 5, conc: 64, x: 72.2, y: 1.311 }),
];
const overlay = [
  point({
    id: 0,
    hwKey: 'mi355x_sglang',
    conc: 1,
    x: 215,
    y: 11,
    run_url: OVERLAY_RUN_URL,
    image: 'lmsysorg/sglang-rocm:v0.5.18-rocm720-mi35x-20260828',
  }),
];
const eligible = [...official, ...overlay];
const frontier = globalParetoFrontier(eligible, true, false);

describe('FrontierPointsPanel', () => {
  it('lists each frontier point with its run and marks the ?unofficialrun= point', () => {
    render(
      withProviders(
        <PathnameContext.Provider value="/infx/inference">
          <div style={{ width: '100%', maxWidth: 1120, padding: 12, boxSizing: 'border-box' }}>
            <FrontierPointsPanel
              chartId="frontier-test"
              eligible={eligible}
              frontier={frontier}
              xLabel="Interactivity (tok/s/user)"
              yLabel="J/output token"
              overlayPoints={overlay}
              hardwareLabel={(entry) => entry.hwKey.split('_')[0].toUpperCase()}
              hardwareColor={() => 'rgb(200, 0, 0)'}
            />
          </div>
        </PathnameContext.Provider>,
        { unofficial: { runIndexByUrl: { [OVERLAY_RUN_URL]: 0 } } },
      ),
    );
    const rows = $$('[data-testid="frontier-points-row"]');
    expect(rows).toHaveLength(5);
    const mi355x = rows.filter((row) => row.textContent?.includes('MI355X'));
    expect(mi355x.length).toBeGreaterThan(0);
    for (const row of mi355x) {
      expect(row.textContent).toContain('unofficial');
      expect(row.textContent).toContain('attempt 2');
    }
    const links = mi355x.flatMap((row) => $$('a', row));
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(link.getAttribute('href')).toBe(OVERLAY_RUN_URL);
      expect(link.textContent).toBe('run 33348766792');
    }
    expect(get('th > span', mi355x[0]).getAttribute('style')).toContain('var(--overlay-run-0)');
    expect(get('[data-testid="frontier-points-table"]').textContent).not.toContain('206.3');
  });

  it('lists and exports J per total token and the cached share beside J per active token', () => {
    const active = point({
      id: 9,
      conc: 1,
      x: 120,
      y: 2.44,
      active_token_energy: {
        joulesPerToken: 2.44,
        joulesPerTotalToken: 0.0546,
        cachedShare: 0.973,
        cachedShareSource: 'assumed',
      },
    });
    render(
      withProviders(
        <PathnameContext.Provider value="/pwx">
          <FrontierPointsPanel
            chartId="frontier-active"
            eligible={[active]}
            frontier={[active]}
            xLabel="Interactivity (tok/s/user)"
            yLabel="Measured J per Active Token (J/tok)"
            overlayPoints={[]}
            hardwareLabel={() => 'B200'}
            hardwareColor={() => 'rgb(200, 0, 0)'}
            cachedShare
          />
        </PathnameContext.Provider>,
        { unofficial: { runIndexByUrl: {} } },
      ),
    );
    // J per total token and the cached share get their own columns beside the Y value.
    const headers = [...document.querySelectorAll('th')].map((th) => th.textContent);
    expect(headers).toEqual(expect.arrayContaining(['J/total token', 'Cached prompt share']));
    const cells = [...get('[data-testid="frontier-points-row"]').querySelectorAll('td')].map(
      (td) => td.textContent,
    );
    expect(cells).toEqual(expect.arrayContaining(['0.0546', '97.3% (Assumed)']));
    expect(frontierActiveTokenRow(active)).toEqual([0.0546, 0.973, 'Assumed']);
  });

  it('lists and exports the split source and request count beside a P90 per query', () => {
    const p90 = point({
      id: 10,
      conc: 1,
      x: 120,
      y: 2,
      query_energy: { medianJ: 1800, p90J: 7200, requestCount: 40, weightSource: 'total_tokens' },
    });
    render(
      withProviders(
        <PathnameContext.Provider value="/pwx">
          <FrontierPointsPanel
            chartId="frontier-query"
            eligible={[p90]}
            frontier={[p90]}
            xLabel="Interactivity (tok/s/user)"
            yLabel="Measured P90 Wh per Query (Wh/query)"
            overlayPoints={[]}
            hardwareLabel={() => 'B200'}
            hardwareColor={() => 'rgb(200, 0, 0)'}
            querySplit
          />
        </PathnameContext.Provider>,
        { unofficial: { runIndexByUrl: {} } },
      ),
    );
    const headers = [...document.querySelectorAll('th')].map((th) => th.textContent);
    expect(headers).toEqual(expect.arrayContaining(['Split by', 'Queries']));
    const cells = [...get('[data-testid="frontier-points-row"]').querySelectorAll('td')].map(
      (td) => td.textContent,
    );
    expect(cells).toEqual(expect.arrayContaining(['all tokens (Assumed)', '40']));
    expect(frontierQuerySplitRow(p90)).toEqual(['all tokens (Assumed)', 40]);
  });
});
