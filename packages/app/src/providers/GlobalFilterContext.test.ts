import { describe, expect, it } from 'bun:test';

import { resolveDrafterVariant } from '@semianalysisai/inferencex-constants';

import { compactAvailability } from '@/lib/benchmarks/compact-availability';
import { indexAvailability, linesForModels } from '@/lib/benchmarks/availability-index';
import { Model, Scenario } from '@/lib/catalog/data-mappings';
import {
  applyFilterChange,
  buildRunInfo,
  drafterLines,
  resolveFilterSelection,
  overlayEnginesKey,
  overlayOnlyDrafter,
  resolveMountedFilterRequest,
  getRequestedRunUrlParams,
  latestRunId,
  resolveEffectiveRunDate,
  resolveEffectiveRunId,
} from '@/providers/GlobalFilterContext';
import workflowFixture from '../../cypress/fixtures/api/workflow-info.json';
import type { WorkflowInfoResponse } from '@/lib/api/api';
import type { RunInfo } from '@/components/inference/types';

function run(runId: string, runDate = '2026-08-20T00:00:00Z'): RunInfo {
  return {
    runId,
    runDate,
    runUrl: `https://example.test/${runId}`,
    conclusion: 'success',
  };
}

describe('buildRunInfo', () => {
  it('matches the workflow fixture while preserving run and changelog order', () => {
    const fixture = workflowFixture as unknown as WorkflowInfoResponse;
    const result = buildRunInfo(fixture);

    expect(Object.keys(result)).toEqual(
      fixture.runs.map((fixtureRun) => String(fixtureRun.github_run_id)),
    );
    for (const fixtureRun of fixture.runs) {
      const runId = String(fixtureRun.github_run_id);
      const fixtureChangelogs = fixture.changelogs.filter(
        (changelog) => String(changelog.workflow_run_id) === runId,
      );
      expect(result[runId]).toEqual({
        runId,
        runDate: fixtureRun.created_at,
        runUrl: fixtureRun.html_url
          ? `${fixtureRun.html_url}/attempts/${fixtureRun.run_attempt}`
          : '',
        conclusion: fixtureRun.conclusion,
        changelog: {
          entries: fixtureChangelogs.map((changelog) => ({
            config_keys: changelog.config_keys,
            description: changelog.description,
            pr_link: changelog.pr_link,
            head_ref: changelog.head_ref,
            append_only: changelog.append_only,
          })),
        },
      });
    }
  });

  it('keeps changelog order and the empty-URL/no-changelog fallbacks', () => {
    const data = {
      runs: [
        {
          github_run_id: 7,
          name: 'run seven',
          conclusion: null,
          run_attempt: 2,
          html_url: null,
          created_at: '2026-08-20T00:00:00Z',
          date: '2026-08-20',
        },
        {
          github_run_id: 8,
          name: 'run eight',
          conclusion: 'success',
          run_attempt: 1,
          html_url: null,
          created_at: '2026-08-20T01:00:00Z',
          date: '2026-08-20',
        },
      ],
      changelogs: [
        {
          workflow_run_id: 7,
          date: '2026-08-20',
          base_ref: 'base',
          head_ref: 'first',
          config_keys: ['first-config'],
          description: 'first',
          pr_link: null,
        },
        {
          workflow_run_id: 7,
          date: '2026-08-20',
          base_ref: 'first',
          head_ref: 'second',
          config_keys: ['second-config'],
          description: 'second',
          pr_link: 'https://example.test/pull/2',
          append_only: true,
        },
      ],
      configs: [],
      runConfigs: [],
    } satisfies WorkflowInfoResponse;

    const result = buildRunInfo(data);
    expect(result['7']).toMatchObject({
      runUrl: '',
      changelog: {
        entries: [
          { description: 'first', head_ref: 'first' },
          { description: 'second', head_ref: 'second', append_only: true },
        ],
      },
    });
    expect(result['8']).toEqual({
      runId: '8',
      runDate: '2026-08-20T01:00:00Z',
      runUrl: '',
      conclusion: 'success',
    });
  });
});

describe('global filter requested and effective selectors', () => {
  it('keeps an explicit available date', () => {
    expect(
      resolveEffectiveRunDate('2026-08-19', ['2026-08-18', '2026-08-19', '2026-08-20'], true),
    ).toBe('2026-08-19');
  });

  it('uses latest for implicit or stale date intent', () => {
    const dates = ['2026-08-18', '2026-08-20'];
    expect(resolveEffectiveRunDate('', dates, false)).toBe('2026-08-20');
    expect(resolveEffectiveRunDate('2026-08-19', dates, true)).toBe('2026-08-20');
  });

  it('preserves a requested date while availability is unresolved or empty', () => {
    expect(resolveEffectiveRunDate('2026-08-19', [], true)).toBe('2026-08-19');
  });

  it('keeps a valid run ID and otherwise selects the newest available run', () => {
    const runs = {
      '100': run('100', '2026-08-20T01:00:00Z'),
      '102': run('102', '2026-08-20T03:00:00Z'),
      '101': run('101', '2026-08-20T02:00:00Z'),
    };
    expect(resolveEffectiveRunId('101', runs)).toBe('101');
    expect(resolveEffectiveRunId('missing', runs)).toBe('102');
    expect(resolveEffectiveRunId('', runs)).toBe('102');
  });

  it('picks the newest run by start time, not by the greatest GitHub run id', () => {
    const runs = {
      '33145139961': run('33145139961', '2026-09-01T17:04:07Z'),
      '33447526958': run('33447526958', '2026-09-01T17:10:19Z'),
      '33418433573': run('33418433573', '2026-09-01T21:35:56Z'),
    };
    expect(latestRunId(runs)).toBe('33418433573');
    expect(resolveEffectiveRunId('', runs)).toBe('33418433573');
    expect(resolveEffectiveRunId('33447526958', runs)).toBe('33447526958');
  });

  it('falls back to API order (created_at ASC) when start times tie or are missing', () => {
    const tied = {
      '33447526958': run('33447526958', '2026-09-01T17:10:19Z'),
      '33418433573': run('33418433573', '2026-09-01T17:10:19Z'),
    };
    expect(latestRunId(tied)).toBe('33418433573');
    const missing = {
      '33447526958': run('33447526958', ''),
      '33418433573': run('33418433573', ''),
    };
    expect(latestRunId(missing)).toBe('33418433573');
    expect(latestRunId({})).toBe('');
  });

  it('clears the effective run ID for a settled empty run map', () => {
    expect(resolveEffectiveRunId('101', {})).toBe('');
  });

  it('serializes requested run state instead of availability fallbacks', () => {
    const requestedDate = '2026-08-19';
    const requestedRunId = 'missing';
    const dates = ['2026-08-18', '2026-08-20'];
    const runs = { '100': run('100'), '102': run('102') };

    expect(resolveEffectiveRunDate(requestedDate, dates, true)).toBe('2026-08-20');
    expect(resolveEffectiveRunId(requestedRunId, runs)).toBe('102');
    expect(getRequestedRunUrlParams(requestedDate, requestedRunId)).toEqual({
      g_rundate: requestedDate,
      g_runid: requestedRunId,
    });
  });
});

const availabilityRow = (
  framework: string,
  spec_method: string,
  precision: string,
  hardware: string,
  date: string,
) => ({
  model: 'kimik3.1',
  isl: null,
  osl: null,
  precision,
  hardware,
  framework,
  spec_method,
  disagg: false,
  benchmark_type: 'agentic_traces',
  date,
});

const filterRequest = (drafter: string | null) => ({
  model: Model.Kimi_K3_1_Pro,
  drafter,
  selectedScenario: Scenario.AgenticTraces,
  scenarioExplicit: true,
  selectedPrecisions: [],
  precisionExplicit: false,
  requestedRunDate: '',
  requestedRunDateExplicit: false,
  requestedRunId: '',
});

describe('engine-scoped availability', () => {
  const availability = indexAvailability(
    compactAvailability([
      availabilityRow('vllm', 'mtp', 'fp4', 'b300', '2026-11-20'),
      availabilityRow('dynamo-sglang', 'draft_model', 'fp8', 'mi355x', '2026-11-25'),
      availabilityRow('vllm', 'none', 'fp4', 'h200', '2026-11-22'),
      availabilityRow('atom', 'mtp', 'fp8', 'mi355x', '2026-11-26'),
      availabilityRow('tokenspeed', 'draft_model', 'fp8', 'mi355x', '2026-11-27'),
    ]),
  );

  it('keeps the engine’s lines plus other engines’ lines', () => {
    const lines = linesForModels(availability, ['kimik3.1']);
    const sglang = resolveDrafterVariant(Model.Kimi_K3_1_Pro, 'sglang');
    const vllm = resolveDrafterVariant(Model.Kimi_K3_1_Pro, 'vllm');
    expect(drafterLines(lines, sglang).map((line) => line.framework)).toEqual([
      'dynamo-sglang',
      'atom',
      'tokenspeed',
    ]);
    expect(drafterLines(lines, vllm).map((line) => line.framework)).toEqual([
      'vllm',
      'vllm',
      'atom',
    ]);
    expect(drafterLines(lines, null)).toHaveLength(5);
  });

  it('resolves precisions and dates from the selected engine’s graph only', () => {
    const sglang = resolveFilterSelection(availability, filterRequest(null));
    expect(sglang.effectivePrecisions).toEqual(['fp8']);
    expect(sglang.availableDates).toEqual(['2026-11-25', '2026-11-26', '2026-11-27']);
    const vllm = resolveFilterSelection(availability, filterRequest('vllm'));
    expect(vllm.availableDates).toEqual(['2026-11-20', '2026-11-22', '2026-11-26']);
  });
});

describe('default scenario of a model with one AgentX chip', () => {
  const fixedSequence = { isl: 8192, osl: 1024, benchmark_type: 'single_turn', model: 'glm5.1' };
  const availability = indexAvailability(
    compactAvailability([
      { ...availabilityRow('tilert', 'none', 'fp8', 'b200', '2026-08-27'), model: 'glm5.1' },
      { ...availabilityRow('sglang', 'mtp', 'fp8', 'b200', '2026-05-25'), ...fixedSequence },
      { ...availabilityRow('sglang', 'mtp', 'fp8', 'mi355x', '2026-07-16'), ...fixedSequence },
    ]),
  );
  const request = {
    ...filterRequest(null),
    model: Model.GLM_5,
    selectedScenario: Scenario.EightK_OneK,
    scenarioExplicit: false,
  };

  it('opens 8K/1K, where there are chips to compare', () => {
    const selection = resolveFilterSelection(availability, request);
    expect(selection.effectiveScenario).toBe(Scenario.EightK_OneK);
    expect(selection.availableDates).toEqual(['2026-05-25', '2026-07-16']);
  });

  it('opens AgentX when a loaded run adds to it', () => {
    const loaded = { model: Model.GLM_5, sequence: Scenario.AgenticTraces, precisions: ['fp8'] };
    expect(resolveFilterSelection(availability, request, [loaded]).effectiveScenario).toBe(
      Scenario.AgenticTraces,
    );
  });
});

const mounted = (params: Record<string, string>) =>
  resolveMountedFilterRequest({
    pathname: '/infx/inference',
    initialModel: Model.Kimi_K3_1_Pro,
    getUrlParam: (key) => params[key],
    hasExplicitUrlParam: (key) => key in params,
    featureGateUnlocked: false,
  });

describe('mounted filter request engine', () => {
  it('carries a shared g_engine so SSR and warming resolve the same graph', () => {
    const request = mounted({ g_engine: 'vllm' });
    expect(request.drafter).toBe('vllm');
    expect(resolveDrafterVariant(request.model, request.drafter)?.id).toBe('vllm');
  });

  it('leaves the engine to the model default without g_engine', () => {
    expect(mounted({}).drafter).toBeNull();
  });

  it.each([
    [Model.Kimi_K3_1_Pro, { i_gpus: 'mi355x_gpt-ada,gb300_dynamo-gpt-ada' }, 'vllm'],
    [Model.Kimi_K3_1_Pro, { i_active: 'b300_dynamo-sglang,b300_vllm,gb300_llmd-vllm' }, 'vllm'],
    [Model.Kimi_K3_1_Pro, { i_gpus: 'gb200_vllm,gb200_dynamo-sglang' }, 'sglang'],
    // TokenSpeed serves both drafters, and ATOM rows plot on every graph.
    [Model.Kimi_K3_1_Pro, { i_gpus: 'mi355x_tokenspeed' }, 'sglang'],
    [Model.Kimi_K3_1_Pro, { i_gpus: 'mi355x_atom' }, 'sglang'],
    [Model.Kimi_K3_1_Pro, { i_gpus: 'b300_vllm', g_engine: 'sglang' }, 'sglang'],
    [Model.MiniMax_M4, { i_gpus: 'gb300_vllm' }, 'vllm'],
  ])('opens %s with %j on the %s graph', (model, link, graph) => {
    const request = mounted({ g_model: model, ...link });
    expect(resolveDrafterVariant(request.model, request.drafter)?.id).toBe(graph);
  });
});

const powerx = (
  pathname: string,
  params: Record<string, string> = {},
  remembered: Record<string, string> = {},
) =>
  resolveMountedFilterRequest({
    pathname,
    getUrlParam: (key) => params[key] ?? remembered[key],
    hasExplicitUrlParam: (key) => key in params,
    featureGateUnlocked: false,
  }).model;

describe('PowerX default model', () => {
  it.each(['/pwx', '/zh/pwx'])('opens %s on Kimi K3.1 Pro', (pathname) => {
    expect(powerx(pathname)).toBe(Model.Kimi_K3_1_Pro);
  });

  it('lets an explicit g_model win on PowerX', () => {
    expect(powerx('/pwx', { g_model: Model.DeepSeek_V4_Pro })).toBe(Model.DeepSeek_V4_Pro);
  });

  it('ignores a model remembered from another page on PowerX', () => {
    expect(powerx('/pwx', {}, { g_model: Model.DeepSeek_V4_Pro })).toBe(Model.Kimi_K3_1_Pro);
  });

  it('keeps the global default on tabs without their own', () => {
    expect(powerx('/infx/historical')).toBe(Model.DeepSeek_V4_1_Flash);
  });
});

it('opens the trend page on the model its address names, not on a remembered one', () => {
  expect(powerx('/infx/historical/kimi-k3', {}, { g_model: Model.GLM_5_2 })).toBe(Model.Kimi_K3);
  expect(powerx('/infx/historical', {}, { g_model: Model.GLM_5_2 })).toBe(Model.GLM_5_2);
});

const overlayEntry = (engines: string[], model = Model.Kimi_K3_1_Pro) => ({
  model,
  sequence: Scenario.AgenticTraces,
  precisions: ['fp4'],
  engines: engines.map((engine) => {
    const [framework = '', specMethod = ''] = engine.split(':');
    return { framework, specMethod };
  }),
});

describe('overlayOnlyDrafter', () => {
  it('opens the engine graph of an overlay that ran only that engine', () => {
    const kimi = Model.Kimi_K3_1_Pro;
    expect(overlayOnlyDrafter([overlayEntry(['vllm:mtp'])], kimi)).toBe('vllm');
    expect(overlayOnlyDrafter([overlayEntry(['infera-sglang:none', 'atom:mtp'])], kimi)).toBe(
      'sglang',
    );
    expect(overlayOnlyDrafter([overlayEntry(['tokenspeed:mtp'])], kimi)).toBe('vllm');
    expect(overlayOnlyDrafter([overlayEntry(['tokenspeed:draft_model'])], kimi)).toBe('sglang');
  });

  it('leaves the default when the overlay ran both engines, neither, or another model', () => {
    const kimi = Model.Kimi_K3_1_Pro;
    expect(
      overlayOnlyDrafter([overlayEntry(['vllm:mtp', 'dynamo-sglang:draft_model'])], kimi),
    ).toBeNull();
    expect(
      overlayOnlyDrafter([overlayEntry(['infera-sglang:draft_model', 'tokenspeed:mtp'])], kimi),
    ).toBeNull();
    expect(
      overlayOnlyDrafter([overlayEntry(['tokenspeed:mtp', 'tokenspeed:draft_model'])], kimi),
    ).toBeNull();
    expect(overlayOnlyDrafter([overlayEntry(['atom:mtp', 'tokenspeed:none'])], kimi)).toBeNull();
    expect(overlayOnlyDrafter([overlayEntry(['vllm:mtp'], Model.Kimi_K3)], kimi)).toBeNull();
    expect(
      overlayOnlyDrafter([overlayEntry(['vllm:mtp'], Model.Kimi_K3)], Model.Kimi_K3),
    ).toBeNull();
  });
});

const overlayKey = (engines: string[]) =>
  overlayEnginesKey([overlayEntry(engines)], Model.Kimi_K3_1_Pro);

describe('overlayEnginesKey', () => {
  it('changes when a different overlay is loaded, so the engine pick re-runs', () => {
    expect(overlayKey(['vllm:mtp'])).not.toBe(overlayKey(['dynamo-sglang:draft_model']));
    expect(overlayKey(['tokenspeed:mtp'])).not.toBe(overlayKey(['tokenspeed:draft_model']));
    expect(overlayKey(['vllm:mtp', 'tokenspeed:mtp'])).toBe(
      overlayKey(['tokenspeed:mtp', 'vllm:mtp']),
    );
  });
});

describe('filter previews carry the engine', () => {
  const base = filterRequest(null);
  const options = { featureGateUnlocked: false, initialPrecisions: [] };

  it('applies an engine from the change itself', () => {
    expect(applyFilterChange(base, { drafter: 'vllm' }, options)?.drafter).toBe('vllm');
  });

  it('applies g_engine from the navigation search', () => {
    const next = applyFilterChange(
      base,
      { navigation: { pathname: '/infx/inference/kimi-k31-pro', search: 'g_engine=vllm' } },
      options,
    );
    expect(next?.drafter).toBe('vllm');
  });

  it.each(['g_engine=vllm', 'i_gpus=b300_vllm'])(
    'keeps the picked engine over %s in the address',
    (search) => {
      const navigation = { pathname: '/infx/inference/kimi-k31-pro', search };
      const next = applyFilterChange(base, { drafter: 'sglang', navigation }, options);
      expect(next?.drafter).toBe('sglang');
    },
  );
});
