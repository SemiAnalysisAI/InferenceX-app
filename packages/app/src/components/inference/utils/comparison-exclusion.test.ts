import { describe, expect, it } from 'bun:test';

import {
  buildExclusion,
  resolveExclusionGroups,
  resolveExclusionToggle,
} from '@/lib/benchmarks/exclusion';
import { Model, Scenario } from '@/lib/catalog/data-mappings';

import {
  blockedComparisonToggles,
  comparisonDefaultGroup,
  comparisonExclusion,
  overlayAwareExclusion,
  comparisonExclusionPolicy,
  isEngineGuardLifted,
} from './comparison-exclusion';

describe('isEngineGuardLifted', () => {
  it('keeps the guard for official views, feature gate or not', () => {
    expect(isEngineGuardLifted(false)).toBe(false);
  });

  it('lifts the guard only for unofficial previews', () => {
    expect(isEngineGuardLifted(true)).toBe(true);
    expect(comparisonExclusion(Model.DeepSeek_V4_Pro, Scenario.AgenticTraces, true)).toBeNull();
    expect(comparisonDefaultGroup(Scenario.AgenticTraces, true)).toBeNull();
  });

  it('reads wrapped engines as vLLM or SGLang so the guard cannot be sidestepped', () => {
    const exclusion = comparisonExclusion(Model.DeepSeek_V4_Pro, Scenario.AgenticTraces, false)!;
    expect(exclusion.familyOf('b200_vllm-disagg')).toBe('vllm');
    expect(exclusion.familyOf('b200_sglang-disagg_mtp')).toBe('sglang');
    expect(exclusion.familyOf('b200_infera-sglang_mtp')).toBe('sglang');
    expect(exclusion.groupOf('b200_vllm-disagg')).toBe(exclusion.groupOf('b200_vllm'));
  });

  it('guards vLLM against SGLang on one SKU for speculative fixed-sequence keys too', () => {
    const exclusion = comparisonExclusion(Model.Kimi_K3_1_Pro, Scenario.EightK_OneK, false)!;
    expect(exclusion.familyOf('b300_vllm_mtp')).toBe('vllm');
    expect(exclusion.familyOf('b300_dynamo-sglang_draft_model')).toBe('sglang');
    expect(exclusion.familyOf('b300_sglang')).toBe('sglang');
  });
});

describe('comparisonExclusion', () => {
  it('defaults official DeepSeek V4 Pro Agentic charts to vLLM', () => {
    const exclusion = comparisonExclusion(Model.DeepSeek_V4_Pro, Scenario.AgenticTraces, false)!;
    const fallbackGroup = comparisonDefaultGroup(Scenario.AgenticTraces, false);
    const resolved = resolveExclusionGroups(
      new Set(['b200_sglang', 'b200_vllm']),
      new Set(),
      exclusion,
      'keep-sticky',
      fallbackGroup,
    );

    expect(fallbackGroup).toBe('vllm');
    expect(resolved.result).toEqual(new Set(['b200_vllm']));
    expect(resolved.droppedGroups).toEqual(['sglang']);
  });

  it('keeps the vLLM default when arriving from an unrestricted chart', () => {
    const fixedSeqSelection = new Set([
      'b200_sglang',
      'b200_vllm',
      'b300_sglang',
      'b300_vllm',
      'gb300_dynamo-sglang',
      'gb300_dynamo-vllm',
    ]);
    const exclusion = comparisonExclusion(Model.DeepSeek_V4_Pro, Scenario.AgenticTraces, false)!;
    const resolved = resolveExclusionGroups(
      new Set([
        'b200_sglang',
        'b200_vllm',
        'b200_vllm_mtp',
        'b300_sglang',
        'b300_vllm',
        'b300_vllm_mtp',
        'gb300_dynamo-sglang_mtp',
        'gb300_dynamo-vllm_mtp',
      ]),
      fixedSeqSelection,
      exclusion,
      'keep-sticky',
      comparisonDefaultGroup(Scenario.AgenticTraces, false),
    );

    expect([...resolved.result].toSorted()).toEqual([
      'b200_vllm',
      'b200_vllm_mtp',
      'b300_vllm',
      'b300_vllm_mtp',
      'gb300_dynamo-vllm_mtp',
    ]);
    expect(resolved.droppedGroups).toEqual(['sglang']);
  });

  it('still honors an SGLang-only selection carried into the Agentic chart', () => {
    const exclusion = comparisonExclusion(Model.DeepSeek_V4_Pro, Scenario.AgenticTraces, false)!;
    const resolved = resolveExclusionGroups(
      new Set(['b200_sglang', 'b200_vllm', 'b200_vllm_mtp']),
      new Set(['b200_sglang']),
      exclusion,
      'keep-sticky',
      comparisonDefaultGroup(Scenario.AgenticTraces, false),
    );

    expect([...resolved.result]).toEqual(['b200_sglang']);
    expect(resolved.droppedGroups).toEqual(['vllm']);
  });

  it.each([
    { name: 'the 8K/1K chart', sequence: Scenario.EightK_OneK, isUnofficialRun: false },
    { name: 'the Agentic chart', sequence: Scenario.AgenticTraces, isUnofficialRun: false },
  ])('defaults $name to vLLM', ({ sequence: scenario, isUnofficialRun }) => {
    expect(comparisonDefaultGroup(scenario, isUnofficialRun)).toBe('vllm');
    expect(comparisonExclusionPolicy(scenario)).toBe('keep-sticky');
  });

  it.each([
    {
      name: 'a deprecated fixed sequence',
      sequence: Scenario.OneK_OneK,
      isUnofficialRun: false,
    },
    {
      name: 'an unofficial 8K/1K preview',
      sequence: Scenario.EightK_OneK,
      isUnofficialRun: true,
    },
    {
      name: 'an unofficial Agentic preview',
      sequence: Scenario.AgenticTraces,
      isUnofficialRun: true,
    },
  ])('does not impose the vLLM default on $name', ({ sequence: scenario, isUnofficialRun }) => {
    expect(comparisonDefaultGroup(scenario, isUnofficialRun)).toBeNull();
  });

  it('leaves deprecated fixed sequences on the clear-all policy', () => {
    expect(comparisonExclusionPolicy(Scenario.OneK_OneK)).toBe('clear-all');
    expect(comparisonExclusionPolicy(Scenario.OneK_EightK)).toBe('clear-all');
  });

  it('defaults an official 8K/1K chart to vLLM per hardware SKU', () => {
    const exclusion = comparisonExclusion(Model.DeepSeek_V4_Pro, Scenario.EightK_OneK, false)!;
    const resolved = resolveExclusionGroups(
      new Set([
        'b200_sglang',
        'b200_vllm',
        'b200_trt',
        'b200_trt_mtp',
        'mi355x_atom',
        'mi355x_atom_mtp',
        'mi355x_sglang',
        'mi355x_vllm',
        'mi355x_vllm_mtp',
      ]),
      new Set(),
      exclusion,
      comparisonExclusionPolicy(Scenario.EightK_OneK),
      comparisonDefaultGroup(Scenario.EightK_OneK, false),
    );

    expect([...resolved.result].toSorted()).toEqual([
      'b200_trt',
      'b200_trt_mtp',
      'b200_vllm',
      'mi355x_atom',
      'mi355x_atom_mtp',
      'mi355x_vllm',
      'mi355x_vllm_mtp',
    ]);
    expect(resolved.droppedGroups).toEqual(['sglang']);
  });

  it('keeps a per-SKU SGLang choice on the 8K/1K chart', () => {
    const exclusion = comparisonExclusion(Model.DeepSeek_V4_Pro, Scenario.EightK_OneK, false)!;
    const resolved = resolveExclusionGroups(
      new Set(['b200_sglang', 'b200_vllm', 'mi355x_sglang', 'mi355x_vllm']),
      new Set(['b200_sglang', 'mi355x_vllm']),
      exclusion,
      comparisonExclusionPolicy(Scenario.EightK_OneK),
      comparisonDefaultGroup(Scenario.EightK_OneK, false),
    );

    expect([...resolved.result].toSorted()).toEqual(['b200_sglang', 'mi355x_vllm']);
  });

  it.each([
    'b200_trt',
    'b200_trt_mtp',
    'gb300_dynamo-trt',
    'gb300_dynamo-trt_mtp',
    'mi355x_atom',
    'mi355x_atom_mtp',
    'mi355x_mooncake-atom',
    'mi355x_mooncake-atom_mtp',
  ])('leaves %s unguarded on the 8K/1K chart', (key) => {
    const exclusion = comparisonExclusion(Model.DeepSeek_V4_Pro, Scenario.EightK_OneK, false)!;

    expect(exclusion.familyOf(key)).toBeNull();
    expect(exclusion.groupOf(key)).toBeNull();
    expect(exclusion.scopesOf(key)).toEqual([]);
  });

  it.each([Scenario.AgenticTraces, Scenario.EightK_OneK])(
    'leaves ATOM and TRTLLM unguarded on %s',
    (scenario) => {
      const exclusion = comparisonExclusion(Model.DeepSeek_V4_Pro, scenario, false)!;

      expect(exclusion.groupOf('mi355x_atom')).toBeNull();
      expect(exclusion.groupOf('mi355x_atom_mtp')).toBeNull();
      expect(exclusion.groupOf('b200_trt')).toBeNull();
      expect(exclusion.groupOf('b200_trt_mtp')).toBeNull();
    },
  );

  it.each([Scenario.AgenticTraces, Scenario.EightK_OneK])(
    'guards only the literal vLLM and SGLang families on %s',
    (scenario) => {
      const exclusion = comparisonExclusion(Model.DeepSeek_V4_Pro, scenario, false)!;

      expect(exclusion.groupOf('b200_vllm')).toBe('vllm');
      expect(exclusion.groupOf('gb300_dynamo-vllm')).toBe('vllm');
      expect(exclusion.groupOf('gb200_llmd-vllm')).toBe('vllm');
      expect(exclusion.groupOf('b200_sglang')).toBe('sglang');
      expect(exclusion.groupOf('gb300_dynamo-sglang')).toBe('sglang');
      expect(exclusion.groupOf('mi355x_mori-sglang')).toBe('sglang');
    },
  );

  it.each([Scenario.AgenticTraces, Scenario.EightK_OneK, Scenario.OneK_OneK])(
    'scopes both standard-token and MTP guards to a single SKU on %s',
    (scenario) => {
      const exclusion = comparisonExclusion(Model.DeepSeek_V4_Pro, scenario, false)!;

      for (const key of ['b200_vllm', 'b200_vllm_mtp', 'b200_sglang', 'b200_sglang_mtp']) {
        const scopes = exclusion.scopesOf(key);
        if (scopes.length === 0) continue;
        expect(scopes).toEqual(['b200']);
      }
    },
  );

  it('keeps the engine-family guard for official Agentic Traces charts', () => {
    const exclusion = comparisonExclusion(Model.DeepSeek_V4_Pro, Scenario.AgenticTraces, false);

    expect(exclusion?.familyOf('b200_vllm')).toBe('vllm');
    expect(exclusion?.familyOf('b200_sglang')).toBe('sglang');
  });

  it('allows the exact Overview history pair without changing normal dashboard guards', () => {
    expect(
      comparisonExclusion(Model.DeepSeek_V4_Pro, Scenario.EightK_OneK, false, true),
    ).toBeNull();
    expect(
      comparisonExclusion(Model.DeepSeek_V4_Pro, Scenario.EightK_OneK, false, false),
    ).not.toBeNull();
  });

  it.each([
    {
      name: 'blocks Agentic STP engines on the same SKU',
      sequence: Scenario.AgenticTraces,
      active: 'b200_sglang',
      candidate: 'b200_vllm',
      expected: 'block',
    },
    {
      name: 'allows Agentic STP engines on different SKUs while the selection is mixed',
      sequence: Scenario.AgenticTraces,
      active: 'b200_sglang',
      candidate: 'mi355x_vllm',
      mixedWith: 'h100_vllm',
      expected: 'fallthrough',
    },
    {
      name: 'blocks Agentic MTP added to cross-engine STP on the same SKU',
      sequence: Scenario.AgenticTraces,
      active: 'b200_sglang',
      candidate: 'b200_vllm_mtp',
      expected: 'block',
    },
    {
      name: 'blocks Agentic STP added to cross-engine MTP on the same SKU',
      sequence: Scenario.AgenticTraces,
      active: 'b200_vllm_mtp',
      candidate: 'b200_sglang',
      expected: 'block',
    },
    {
      name: 'allows Agentic STP and MTP engines on different SKUs while the selection is mixed',
      sequence: Scenario.AgenticTraces,
      active: 'b200_sglang',
      candidate: 'mi355x_vllm_mtp',
      mixedWith: 'h100_vllm_mtp',
      expected: 'fallthrough',
    },
    {
      name: 'allows Agentic STP and MTP from the same engine',
      sequence: Scenario.AgenticTraces,
      active: 'b200_vllm',
      candidate: 'b200_vllm_mtp',
      expected: 'fallthrough',
    },
    {
      name: 'blocks Agentic cross-engine MTP on the same SKU',
      sequence: Scenario.AgenticTraces,
      active: 'b200_sglang_mtp',
      candidate: 'b200_vllm_mtp',
      expected: 'block',
    },
    {
      name: 'blocks 8K/1K STP engines on the same SKU',
      sequence: Scenario.EightK_OneK,
      active: 'b200_sglang',
      candidate: 'b200_vllm',
      expected: 'block',
    },
    {
      name: 'blocks 8K/1K STP engines behind a deployment prefix on the same SKU',
      sequence: Scenario.EightK_OneK,
      active: 'gb300_dynamo-sglang',
      candidate: 'gb300_dynamo-vllm',
      expected: 'block',
    },
    {
      name: 'allows 8K/1K ATOM next to vLLM on the same SKU',
      sequence: Scenario.EightK_OneK,
      active: 'mi355x_atom',
      candidate: 'mi355x_vllm',
      expected: 'fallthrough',
    },
    {
      name: 'allows 8K/1K vLLM next to ATOM on the same SKU',
      sequence: Scenario.EightK_OneK,
      active: 'mi355x_vllm',
      candidate: 'mi355x_atom',
      expected: 'fallthrough',
    },
    {
      name: 'allows 8K/1K ATOM next to SGLang on the same SKU',
      sequence: Scenario.EightK_OneK,
      active: 'mi355x_sglang',
      candidate: 'mi355x_atom',
      expected: 'fallthrough',
    },
    {
      name: 'allows 8K/1K Mooncake ATOMesh next to vLLM on the same SKU',
      sequence: Scenario.EightK_OneK,
      active: 'mi355x_vllm',
      candidate: 'mi355x_mooncake-atom',
      expected: 'fallthrough',
    },
    {
      name: 'blocks 8K/1K MoRI SGLang against vLLM on the same SKU',
      sequence: Scenario.EightK_OneK,
      active: 'mi355x_mori-sglang',
      candidate: 'mi355x_vllm',
      expected: 'block',
    },
    {
      name: 'allows 8K/1K ATOM MTP next to vLLM MTP',
      sequence: Scenario.EightK_OneK,
      active: 'mi355x_atom_mtp',
      candidate: 'mi355x_vllm_mtp',
      expected: 'fallthrough',
    },
    {
      name: 'allows 8K/1K vLLM MTP next to ATOM MTP',
      sequence: Scenario.EightK_OneK,
      active: 'mi355x_vllm_mtp',
      candidate: 'mi355x_atom_mtp',
      expected: 'fallthrough',
    },
    {
      name: 'allows 8K/1K ATOM MTP next to SGLang MTP',
      sequence: Scenario.EightK_OneK,
      active: 'mi355x_sglang_mtp',
      candidate: 'mi355x_atom_mtp',
      expected: 'fallthrough',
    },
    {
      name: 'allows 8K/1K ATOM MTP next to vLLM STP on the same SKU',
      sequence: Scenario.EightK_OneK,
      active: 'mi355x_vllm',
      candidate: 'mi355x_atom_mtp',
      expected: 'fallthrough',
    },
    {
      name: 'allows 8K/1K cross-engine MTP on different SKUs while the selection is mixed',
      sequence: Scenario.EightK_OneK,
      active: 'b200_sglang_mtp',
      candidate: 'mi355x_vllm_mtp',
      mixedWith: 'h100_vllm_mtp',
      expected: 'fallthrough',
    },
    {
      name: 'still blocks 8K/1K cross-engine MTP on the same SKU',
      sequence: Scenario.EightK_OneK,
      active: 'b200_sglang_mtp',
      candidate: 'b200_vllm_mtp',
      expected: 'block',
    },
    {
      name: 'allows 8K/1K TRTLLM MTP next to vLLM MTP',
      sequence: Scenario.EightK_OneK,
      active: 'b200_trt_mtp',
      candidate: 'b200_vllm_mtp',
      expected: 'fallthrough',
    },
    {
      name: 'allows 8K/1K TRTLLM MTP next to SGLang MTP',
      sequence: Scenario.EightK_OneK,
      active: 'b200_sglang_mtp',
      candidate: 'b200_trt_mtp',
      expected: 'fallthrough',
    },
    {
      name: 'allows 8K/1K TRTLLM MTP next to ATOM MTP',
      sequence: Scenario.EightK_OneK,
      active: 'mi355x_atom_mtp',
      candidate: 'gb300_dynamo-trt_mtp',
      expected: 'fallthrough',
    },
    {
      name: 'allows 8K/1K TRTLLM next to ATOM',
      sequence: Scenario.EightK_OneK,
      active: 'mi355x_atom',
      candidate: 'b200_trt',
      expected: 'fallthrough',
    },
    {
      name: 'allows Agentic ATOM MTP next to vLLM MTP on the same SKU',
      sequence: Scenario.AgenticTraces,
      active: 'mi355x_atom_mtp',
      candidate: 'mi355x_vllm_mtp',
      expected: 'fallthrough',
    },
    {
      name: 'allows Agentic TRTLLM next to vLLM on the same SKU',
      sequence: Scenario.AgenticTraces,
      active: 'b200_trt',
      candidate: 'b200_vllm',
      expected: 'fallthrough',
    },
    {
      name: 'allows Agentic TRTLLM next to SGLang on the same SKU',
      sequence: Scenario.AgenticTraces,
      active: 'b200_sglang',
      candidate: 'b200_trt',
      expected: 'fallthrough',
    },
    {
      name: 'allows Agentic TRTLLM MTP next to ATOM MTP on the same SKU',
      sequence: Scenario.AgenticTraces,
      active: 'mi355x_atom_mtp',
      candidate: 'mi355x_trt_mtp',
      expected: 'fallthrough',
    },
    {
      name: 'still blocks Agentic vLLM against SGLang on the same SKU',
      sequence: Scenario.AgenticTraces,
      active: 'b200_sglang',
      candidate: 'b200_vllm',
      expected: 'block',
    },
    {
      name: 'still blocks Agentic cross-engine MTP on the same SKU',
      sequence: Scenario.AgenticTraces,
      active: 'b200_sglang_mtp',
      candidate: 'b200_vllm_mtp',
      expected: 'block',
    },
    {
      name: 'allows Agentic cross-engine MTP on different SKUs while the selection is mixed',
      sequence: Scenario.AgenticTraces,
      active: 'b200_sglang_mtp',
      candidate: 'mi355x_vllm_mtp',
      mixedWith: 'h100_vllm_mtp',
      expected: 'fallthrough',
    },
    {
      name: 'allows Agentic vLLM and SGLang on different SKUs while the selection is mixed',
      sequence: Scenario.AgenticTraces,
      active: 'b200_sglang',
      candidate: 'mi355x_vllm',
      mixedWith: 'h100_vllm',
      expected: 'fallthrough',
    },
    {
      name: 'allows 8K/1K STP engines on different SKUs while the selection is mixed',
      sequence: Scenario.EightK_OneK,
      active: 'b200_sglang',
      candidate: 'mi355x_vllm',
      mixedWith: 'h100_vllm',
      expected: 'fallthrough',
    },
    {
      name: 'allows 8K/1K TRTLLM next to vLLM on the same SKU',
      sequence: Scenario.EightK_OneK,
      active: 'b200_vllm',
      candidate: 'b200_trt',
      expected: 'fallthrough',
    },
    {
      name: 'allows 8K/1K TRTLLM next to SGLang on the same SKU',
      sequence: Scenario.EightK_OneK,
      active: 'b200_sglang',
      candidate: 'b200_trt',
      expected: 'fallthrough',
    },
    {
      name: 'allows 8K/1K STP and MTP from the same engine',
      sequence: Scenario.EightK_OneK,
      active: 'b200_vllm',
      candidate: 'b200_vllm_mtp',
      expected: 'fallthrough',
    },
    {
      name: 'blocks 8K/1K MTP added to cross-engine STP on the same SKU',
      sequence: Scenario.EightK_OneK,
      active: 'b200_sglang',
      candidate: 'b200_vllm_mtp',
      expected: 'block',
    },
    {
      name: 'allows fixed-sequence STP engines on the same SKU',
      sequence: Scenario.OneK_OneK,
      active: 'b200_sglang',
      candidate: 'b200_vllm',
      expected: 'fallthrough',
    },
    {
      name: 'blocks fixed-sequence cross-engine MTP on the same SKU',
      sequence: Scenario.OneK_OneK,
      active: 'b200_sglang_mtp',
      candidate: 'b200_vllm_mtp',
      expected: 'block',
    },
    {
      name: 'allows fixed-sequence cross-engine MTP on different SKUs while the selection is mixed',
      sequence: Scenario.OneK_OneK,
      active: 'b200_sglang_mtp',
      candidate: 'mi355x_vllm_mtp',
      mixedWith: 'h100_vllm_mtp',
      expected: 'fallthrough',
    },
    {
      name: 'blocks Agentic vLLM on another SKU once only SGLang is selected',
      sequence: Scenario.AgenticTraces,
      active: 'b200_sglang',
      candidate: 'mi355x_vllm',
      expected: 'block',
    },
  ] as {
    name: string;
    sequence: Scenario;
    active: string;
    candidate: string;
    mixedWith?: string;
    expected: string;
  }[])('$name', ({ sequence: scenario, active, candidate, mixedWith, expected }) => {
    const exclusion = comparisonExclusion(Model.DeepSeek_V4_Pro, scenario, false)!;
    const prev = mixedWith ? [active, mixedWith] : [active];
    const decision = resolveExclusionToggle(
      new Set(prev),
      candidate,
      new Set([...prev, candidate]),
      exclusion,
      'keep-sticky',
    );

    expect(decision.kind).toBe(expected);
  });

  it('does not create a guard outside configured models and scenarios', () => {
    expect(comparisonExclusion(Model.Llama3_3_70B, Scenario.OneK_OneK, false)).toBeNull();
  });

  it('disables the engine-family guard for unofficial previews', () => {
    expect(comparisonExclusion(Model.DeepSeek_V4_Pro, Scenario.AgenticTraces, true)).toBeNull();
  });
});

describe('blockedComparisonToggles', () => {
  const exclusion = buildExclusion([
    {
      suffix: '_mtp',
      stripPrefixes: ['dynamo-', 'mori-'],
      groupAliases: { atom: 'sglang' },
    },
    {
      suffix: null,
      stripPrefixes: ['dynamo-', 'mori-'],
      groupAliases: { atom: 'sglang' },
      scope: 'hardware',
    },
  ]);

  it('reports the conflict for an inactive config on the same SKU as another engine', () => {
    const blocked = blockedComparisonToggles(
      new Set(['b300_sglang']),
      new Set(['b300_sglang', 'b300_vllm', 'b200_vllm']),
      exclusion,
      false,
    );
    expect([...blocked]).toEqual([['b300_vllm', { attempted: 'vllm', existing: 'sglang' }]]);
  });

  it('leaves vLLM/SGLang pairs unblocked where the consent dialog handles the click', () => {
    expect(
      blockedComparisonToggles(
        new Set(['b300_sglang']),
        new Set(['b300_sglang', 'b300_vllm']),
        exclusion,
        true,
      ).size,
    ).toBe(0);
  });

  it('still blocks conflicts the consent dialog does not cover', () => {
    const blocked = blockedComparisonToggles(
      new Set(['mi355x_atom_mtp']),
      new Set(['mi355x_atom_mtp', 'mi355x_vllm_mtp']),
      exclusion,
      true,
    );
    expect(blocked.get('mi355x_vllm_mtp')).toEqual({ attempted: 'vllm', existing: 'atom' });
  });

  it('never marks active configs and reports nothing without an exclusion', () => {
    const candidates = new Set(['b300_sglang', 'b300_vllm']);
    expect(blockedComparisonToggles(candidates, candidates, exclusion, false).size).toBe(0);
    expect(blockedComparisonToggles(new Set(['b300_sglang']), candidates, null, false).size).toBe(
      0,
    );
  });
});

const legendExclusion = () =>
  overlayAwareExclusion(comparisonExclusion(Model.DeepSeek_V4_Pro, Scenario.AgenticTraces, false))!;

describe('overlayAwareExclusion — the legend path', () => {
  it('carries the single-engine lock, so narrowing to SGLang blocks vLLM on another SKU', () => {
    const active = new Set(['b200_sglang']);
    const items = new Set(['b200_sglang', 'mi355x_vllm', 'overlay:mi355x_vllm']);
    expect(
      resolveExclusionToggle(active, 'mi355x_vllm', items, legendExclusion(), 'keep-sticky'),
    ).toMatchObject({ kind: 'block', attempted: 'vllm', existing: 'sglang' });
    expect(
      resolveExclusionToggle(active, 'overlay:mi355x_vllm', items, legendExclusion()).kind,
    ).toBe('block');
  });

  it('greys the other engine on every SKU once one engine is left', () => {
    const blocked = blockedComparisonToggles(
      new Set(['b200_sglang']),
      new Set(['b200_sglang', 'mi355x_vllm', 'h100_vllm', 'h100_sglang']),
      legendExclusion(),
      false,
    );
    expect([...blocked.keys()].toSorted()).toEqual(['h100_vllm', 'mi355x_vllm']);
  });

  it('does not grey across SKUs while the selection is mixed', () => {
    const blocked = blockedComparisonToggles(
      new Set(['b200_sglang', 'h100_vllm']),
      new Set(['b200_sglang', 'h100_vllm', 'mi355x_vllm', 'b200_vllm']),
      legendExclusion(),
      false,
    );
    expect([...blocked.keys()]).toEqual(['b200_vllm']);
  });

  it('returns null without an exclusion', () => {
    expect(overlayAwareExclusion(null)).toBeNull();
  });
});
