// @test-environment jsdom

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi, mock } from 'bun:test';

import { Model } from '@/lib/catalog/data-mappings';
import type {
  OverviewConfigView,
  OverviewModelSummary,
  OverviewPlatformResult,
} from '@/lib/overview/overview-data';

const track = vi.fn();
mock.module('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
mock.module('@/lib/analytics/analytics', () => ({ track }));

import {
  DesktopOverviewMatrix,
  MobileOverviewList,
  overviewFormatters,
} from './overview-scorecard';
import { OVERVIEW_STRINGS } from './overview-strings';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function config(date: string, framework: string): OverviewConfigView {
  return {
    key: `mi355x-${framework}-${date}`,
    dbModel: 'kimik3.1',
    hardware: 'mi355x',
    hwKey: 'mi355x_sglang',
    framework,
    frameworkLabel: framework === 'sglang' ? 'SGLang' : 'vLLM',
    specMethod: 'none',
    specLabel: '',
    disagg: false,
    isMultinode: false,
    precision: 'fp4',
    sourceRunUrls: [],
    latestDate: date,
  };
}

function platform(
  hardware: string,
  costPerMtok: number,
  history: OverviewPlatformResult['historicalComparison'],
): OverviewPlatformResult {
  return {
    hardware,
    hardwareLabel: hardware.toUpperCase(),
    precision: 'fp4',
    read: {
      tier: 100,
      value: 1,
      boundary: null,
      estimated: false,
      evidenceDate: null,
      evidenceTopologies: [],
      config: config('2026-12-10', 'sglang'),
    },
    missingReason: null,
    costPerMtok,
    costVsReferencePct: null,
    historicalComparison: history,
  };
}

const MODELS: OverviewModelSummary[] = [
  {
    model: Model.Kimi_K3_1_Pro,
    modelLabel: 'Kimi K3.1',
    category: 'default',
    scenario: 'agentx',
    platforms: [
      platform('mi355x', 0.5, {
        status: 'comparable',
        baselineCostPerMtok: 1,
        costDeltaPct: -50,
        baselineDate: '2026-11-11',
        baselineConfig: config('2026-11-11', 'vllm'),
      }),
      platform('b200', 0.4, {
        status: 'no_newer_result',
        baselineCostPerMtok: 0.4,
        costDeltaPct: null,
        baselineDate: '2026-11-11',
        baselineConfig: null,
      }),
    ],
  },
];

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  track.mockClear();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const props = {
  models: MODELS,
  locale: 'en' as const,
  formatters: overviewFormatters('en'),
  strings: OVERVIEW_STRINGS.en,
  comparisonMode: '30d' as const,
  referenceHardware: 'b200' as const,
};

describe.each([
  ['desktop matrix', DesktopOverviewMatrix],
  ['mobile list', MobileOverviewList],
] as const)('history change badge in the %s', (_name, Surface) => {
  it('is the only compare link, and its accessible name starts with the visible change', () => {
    act(() => root.render(<Surface {...props} />));
    const links = [
      ...container.querySelectorAll<HTMLAnchorElement>(
        '[data-testid="overview-history-detail-link"]',
      ),
    ];
    // One comparable platform -> one link; the non-comparable one gets none.
    expect(links).toHaveLength(1);
    const link = links[0];
    const badge = link.querySelector<HTMLElement>('[data-testid="overview-cost-delta"]');
    expect(badge?.dataset.historyStatus).toBe('comparable');
    const visible = badge!.querySelector('[aria-hidden="true"]')!.textContent!;
    expect(visible).toBe(overviewFormatters('en').percent.format(-50));
    const name = link.getAttribute('aria-label')!;
    expect(name.startsWith(`${visible}:`)).toBe(true);
    expect(name).toContain(OVERVIEW_STRINGS.en.compareCurvesAria('Kimi K3.1', 'MI355X'));
    expect(link.getAttribute('href')).toContain('i_dates=');
    expect(container.textContent).not.toContain(OVERVIEW_STRINGS.en.compareCurvesLink);
  });

  it('reports the click to analytics', () => {
    act(() => root.render(<Surface {...props} />));
    const link = container.querySelector<HTMLAnchorElement>(
      '[data-testid="overview-history-detail-link"]',
    )!;
    link.addEventListener('click', (e) => e.preventDefault());
    act(() => link.click());
    expect(track).toHaveBeenCalledWith('overview_history_detail_clicked', expect.anything());
  });
});
