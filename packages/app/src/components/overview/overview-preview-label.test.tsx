// @test-environment jsdom

import { describe, expect, it, vi, mock } from 'bun:test';

import { Model } from '@/lib/catalog/data-mappings';
import type { OverviewModelSummary, OverviewPlatformResult } from '@/lib/overview/overview-data';
import { render } from '@/test/dom';

mock.module('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
mock.module('@/lib/analytics/analytics', () => ({ track: vi.fn() }));

import { DesktopOverviewMatrix, overviewFormatters } from './overview-scorecard';
import { OVERVIEW_STRINGS } from './overview-strings';

function platform(hwKey: string, frameworkLabel: string): OverviewPlatformResult {
  const [hardware, framework] = hwKey.split('_');
  return {
    hardware,
    hardwareLabel: hardware.toUpperCase(),
    precision: 'fp4',
    read: {
      tier: 100,
      value: 200_000,
      boundary: null,
      estimated: false,
      evidenceDate: { from: '2026-12-28', to: '2026-12-28' },
      evidenceTopologies: ['aggregated'],
      config: {
        key: hwKey,
        dbModel: 'test',
        hardware,
        hwKey,
        framework,
        frameworkLabel,
        specMethod: 'mtp',
        specLabel: 'MTP',
        disagg: false,
        isMultinode: false,
        precision: 'fp4',
        sourceRunUrls: [],
        latestDate: '2026-12-28',
      },
    },
    missingReason: null,
    costPerMtok: 0.0037,
    costVsReferencePct: null,
    historicalComparison: null,
  };
}

const summary = (model: Model, ...platforms: OverviewPlatformResult[]): OverviewModelSummary => ({
  model,
  modelLabel: model,
  category: 'default',
  scenario: 'agentx',
  platforms,
});

const models = [
  summary(Model.MiniMax_M4, platform('gb300_sglang', 'SGLang')),
  summary(Model.Kimi_K3_1_Pro, platform('gb300_dynamo-gpt-ada', 'GPT-Ada')),
  summary(Model.GLM_5_4, platform('gb300_dynamo-sglang', 'Dynamo SGLang')),
];

describe('engine labels in the overview', () => {
  it.each([
    ['en', ['SGLang · FP4 · Preview', 'GPT-Ada · FP4 · Preview', 'Dynamo SGLang · FP4']],
    ['zh', ['SGLang · FP4 · 预览', 'GPT-Ada · FP4 · 预览', 'Dynamo SGLang · FP4']],
  ] as const)('marks preview results (%s)', (locale, labels) => {
    const { container, unmount } = render(
      <DesktopOverviewMatrix
        models={models}
        locale={locale}
        formatters={overviewFormatters(locale)}
        strings={OVERVIEW_STRINGS[locale]}
        comparisonMode="30d"
        referenceHardware="b200"
      />,
    );
    const shown = [...container.querySelectorAll('[data-testid="overview-pair-stack"]')];
    expect(shown.map((label) => label.textContent)).toEqual([...labels]);
    unmount();
  });
});
