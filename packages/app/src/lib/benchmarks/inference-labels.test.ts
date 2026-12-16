import { afterEach, beforeEach, describe, expect, it, vi } from 'bun:test';
import { mocked } from '@/test/helpers';

import { getHardwareConfig } from '@/lib/catalog/constants';
import {
  getInferenceHardwareConfig,
  getInferenceRunLabel,
  getOverlayLineLabel,
  getPointHardwareConfig,
  inferenceFrameworkLabelOverride,
} from './inference-labels';

const runUrl = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/34926284365';
const historicalUrl = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/34926284364';
const hwKey = 'mi355x_mori-sglang';

describe('SMG router labels', () => {
  it.each([
    ['sglang', 'SGLang'],
    ['vllm', 'vLLM'],
  ])('labels %s from router metadata in official and overlay paths', (framework, label) => {
    const key = `mi355x_${framework}_mtp`;
    const generic = getHardwareConfig(key);
    const point = { hwKey: key, framework, router_name: 'smg' };
    const config = getInferenceHardwareConfig(key, undefined, [point]);
    expect(config.suffix).toBe(`(SMG ${label}, MTP)`);
    expect(config.gpu).toBe(generic.gpu.replace(label, `SMG ${label}`));
    expect(config.name).toBe(generic.name);
    expect(config.label).toBe(generic.label);
    expect(getHardwareConfig(key)).toBe(generic);
    expect(generic.suffix).toBe(`(${label}, MTP)`);
    expect(getInferenceRunLabel('✕ router-test', [point])).toBe(`✕ router-test (SMG ${label})`);
    expect(getPointHardwareConfig(point, generic)).toEqual(config);
    expect(inferenceFrameworkLabelOverride(framework, undefined, ' SMG ')).toBe(`SMG ${label}`);
  });

  it.each(['sglang', 'vllm'])(
    'labels the whole %s curve SMG when any point uses it',
    (framework) => {
      const key = `mi355x_${framework}`;
      const label = framework === 'sglang' ? 'SGLang' : 'vLLM';
      const smg = { hwKey: key, framework, router_name: 'smg' };
      const other = { hwKey: key, framework, router_name: undefined };
      const mixed = getInferenceHardwareConfig(key, undefined, [smg, other]);
      expect(mixed.suffix).toBe(`(SMG ${label})`);
      expect(getInferenceHardwareConfig(key, undefined, [other, smg])).toEqual(mixed);
      expect(getInferenceRunLabel('✕ mixed', [smg, other, smg])).toBe(`✕ mixed (SMG ${label})`);
      expect(getInferenceRunLabel('✕ mixed', [other, smg])).toBe(`✕ mixed (SMG ${label})`);
      expect(getPointHardwareConfig(smg, mixed).suffix).toBe(`(SMG ${label})`);
      expect(getPointHardwareConfig(other, mixed)).toBe(getHardwareConfig(key));
    },
  );

  it('keeps TokenSpeed point labels specific to their deployment', () => {
    const key = 'gb200_tokenspeed';
    const aggregate = { hwKey: key, framework: 'tokenspeed', router_name: 'smg', disagg: false };
    const pd = { ...aggregate, disagg: true };
    const curve = getInferenceHardwareConfig(key, undefined, [aggregate, pd]);

    expect(getPointHardwareConfig(pd, curve).suffix).toBe('(SMG TokenSpeed)');
    expect(getPointHardwareConfig(aggregate, curve).suffix).toBe('(TokenSpeed)');
    expect(getInferenceRunLabel('✕ agg', [aggregate])).toBe('✕ agg');
    expect(getInferenceRunLabel('✕ mixed', [aggregate, pd])).toBe('✕ mixed (SMG TokenSpeed)');
  });

  it.each([undefined, null, 'dynamo'])(
    'does not label TokenSpeed P/D as SMG when the router is %s',
    (router_name) => {
      const key = 'gb200_tokenspeed';
      const point = { hwKey: key, framework: 'tokenspeed', router_name, disagg: true };
      expect(getInferenceHardwareConfig(key, undefined, [point]).suffix).toBe('(TokenSpeed)');
      expect(getInferenceRunLabel('✕ pd', [point])).toBe('✕ pd');
    },
  );

  it.each([undefined, null, '', 'sglang-router', 'vllm-router', 'not-smg'])(
    'does not infer SMG from the run or framework when router is %s',
    (router_name) => {
      for (const framework of ['sglang', 'vllm']) {
        const key = `mi355x_${framework}`;
        const point = {
          framework,
          router_name,
          run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/41803503347',
        };
        expect(getInferenceHardwareConfig(key, undefined, [point])).toBe(getHardwareConfig(key));
        expect(getInferenceRunLabel('✕ smg-experiment', [point])).toBe('✕ smg-experiment');
      }
    },
  );

  it.each(['mori-sglang', 'sglang-disagg', 'vllm-disagg', 'dynamo-sglang', 'dynamo-vllm', 'atom'])(
    'preserves the existing %s stack name',
    (framework) => {
      const key = `mi355x_${framework}`;
      expect(getInferenceHardwareConfig(key, undefined, [{ router_name: 'smg' }])).toBe(
        getHardwareConfig(key),
      );
    },
  );
});

describe('Infera router labels', () => {
  it.each([
    ['sglang', 'SGLang', 'infera-router'],
    ['vllm', 'vLLM', 'infera'],
  ])('labels %s from router metadata', (framework, label, router_name) => {
    const key = `mi355x_${framework}_mtp`;
    const generic = getHardwareConfig(key);
    const point = { hwKey: key, framework, router_name };
    const config = getInferenceHardwareConfig(key, undefined, [point]);
    expect(config.suffix).toBe(`(Infera ${label}, MTP)`);
    expect(config.gpu).toBe(generic.gpu.replace(label, `Infera ${label}`));
    expect(getInferenceRunLabel('✕ router-test', [point])).toBe(`✕ router-test (Infera ${label})`);
    expect(getPointHardwareConfig(point, generic)).toEqual(config);
    expect(inferenceFrameworkLabelOverride(framework, undefined, ' Infera-Router ')).toBe(
      `Infera ${label}`,
    );
  });

  it('names a curve of aggregate SGLang and Infera P/D points Infera SGLang', () => {
    const key = 'mi355x_sglang';
    const pd = { hwKey: key, framework: 'sglang', router_name: 'infera-router', disagg: true };
    const aggregate = { hwKey: key, framework: 'sglang', router_name: undefined, disagg: false };
    const curve = getInferenceHardwareConfig(key, undefined, [aggregate, pd]);
    expect(curve.suffix).toBe('(Infera SGLang)');
    expect(getInferenceHardwareConfig(key, undefined, [pd, aggregate])).toEqual(curve);
    expect(getInferenceRunLabel('✕ mixed', [aggregate, pd])).toBe('✕ mixed (Infera SGLang)');
    expect(getPointHardwareConfig(pd, curve).suffix).toBe('(Infera SGLang)');
    expect(getPointHardwareConfig(aggregate, curve)).toBe(getHardwareConfig(key));
  });

  it('leaves the framework-keyed infera-sglang curve and other engines unchanged', () => {
    const generic = getHardwareConfig('mi355x_infera-sglang');
    expect(generic.suffix).toBe('(Infera SGLang)');
    expect(inferenceFrameworkLabelOverride('infera-sglang', undefined, 'infera-router')).toBe(
      undefined,
    );
    expect(inferenceFrameworkLabelOverride('atom', undefined, 'infera-router')).toBe(undefined);
    expect(inferenceFrameworkLabelOverride('sglang', undefined, 'dynamo')).toBe(undefined);
  });
});

describe('temporary UMBP MoRI SGLang label for run 35879254139', () => {
  const targetUrl = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/35879254139';
  const expiresAt = Date.parse('2026-10-10T00:00:00-04:00');

  beforeEach(() => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-09-24T22:39:00-04:00'));
  });
  afterEach(() => vi.restoreAllMocks());

  it.each([targetUrl, `${targetUrl}/attempts/1`, `${targetUrl}/attempts/5`])(
    'uses the requested wording in official and overlay display paths: %s',
    (url) => {
      for (const framework of ['mori-sglang', 'sglang-disagg']) {
        expect(inferenceFrameworkLabelOverride(framework, url)).toBe('UMBP MoRI SGLang');
      }
      const key = `${hwKey}_mtp`;
      const generic = getHardwareConfig(key);
      const point = { hwKey: key, framework: 'mori-sglang', run_url: url };
      const config = getInferenceHardwareConfig(key, undefined, [point]);
      expect(config.suffix).toBe('(UMBP MoRI SGLang, MTP)');
      expect(config.gpu).toContain('UMBP MoRI SGLang');
      expect(config.name).toBe(generic.name);
      expect(getHardwareConfig(key).suffix).toBe('(MoRI SGLang, MTP)');
      expect(getPointHardwareConfig(point, generic)).toEqual(config);
      expect(getInferenceRunLabel('✕ gamma6', [point, point])).toBe('✕ gamma6 (UMBP MoRI SGLang)');
    },
  );

  it('does not relabel other runs, missing provenance, or other frameworks', () => {
    for (const id of ['35879254138', '35879254140', '358792541390']) {
      expect(
        inferenceFrameworkLabelOverride('mori-sglang', targetUrl.replace('35879254139', id)),
      ).toBeUndefined();
    }
    for (const framework of ['sglang', 'vllm']) {
      expect(inferenceFrameworkLabelOverride(framework, targetUrl)).toBeUndefined();
    }
    for (const url of [undefined, null, '']) {
      expect(inferenceFrameworkLabelOverride('mori-sglang', url)).toBeUndefined();
    }
    expect(inferenceFrameworkLabelOverride('mori-sglang', runUrl)).toBe('MoRI UMBP SGLang');
  });

  it('keeps mixed-run curve labels deterministic and point labels run-specific', () => {
    const points = [targetUrl, historicalUrl, runUrl, targetUrl].map((run_url) => ({
      hwKey,
      framework: 'mori-sglang',
      run_url,
    }));
    const config = getInferenceHardwareConfig(hwKey, undefined, points);
    expect(config.suffix).toBe('(MoRI SGLang / MoRI UMBP SGLang / UMBP MoRI SGLang)');
    expect(getInferenceHardwareConfig(hwKey, undefined, points.toReversed())).toEqual(config);
    expect(getPointHardwareConfig(points[0], config).suffix).toBe('(UMBP MoRI SGLang)');
    expect(getPointHardwareConfig(points[1], config).suffix).toBe('(MoRI SGLang)');
    expect(getPointHardwareConfig(points[2], config).suffix).toBe('(MoRI UMBP SGLang)');
    expect(getInferenceRunLabel('✕ mixed', points)).toBe(
      '✕ mixed (MoRI UMBP SGLang / UMBP MoRI SGLang)',
    );
    expect(getInferenceRunLabel('✕ mixed', points.toReversed())).toBe(
      getInferenceRunLabel('✕ mixed', points),
    );
  });

  it('keeps the label through October 9 Eastern and expires at midnight October 10', () => {
    const point = { hwKey, framework: 'mori-sglang', run_url: targetUrl };
    const generic = getHardwareConfig(hwKey);
    for (const now of [Date.parse('2026-10-09T12:00:00-04:00'), expiresAt - 1]) {
      mocked(Date.now).mockReturnValue(now);
      expect(getInferenceHardwareConfig(hwKey, undefined, [point]).suffix).toBe(
        '(UMBP MoRI SGLang)',
      );
      expect(getInferenceRunLabel('✕ gamma6', [point])).toBe('✕ gamma6 (UMBP MoRI SGLang)');
    }
    for (const now of [expiresAt, expiresAt + 1, expiresAt + 86_400_000]) {
      mocked(Date.now).mockReturnValue(now);
      expect(inferenceFrameworkLabelOverride('mori-sglang', targetUrl)).toBeUndefined();
      expect(getInferenceHardwareConfig(hwKey, undefined, [point])).toBe(generic);
      expect(getPointHardwareConfig(point, generic)).toBe(generic);
      expect(getInferenceRunLabel('✕ gamma6', [point])).toBe('✕ gamma6');
    }
  });
});

describe('temporary DSpark UMBP run label', () => {
  const dsparkUrl = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/35166686551';
  const expiresAt = Date.parse('2026-10-09T01:32:00Z');

  beforeEach(() => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-09-18T01:32:00Z'));
  });
  afterEach(() => vi.restoreAllMocks());

  it.each([dsparkUrl, `${dsparkUrl}/attempts/1`, `${dsparkUrl}/attempts/5`])(
    'labels the new run without changing identity: %s',
    (url) => {
      expect(inferenceFrameworkLabelOverride('mori-sglang', url)).toBe('MoRI UMBP SGLang');
      expect(inferenceFrameworkLabelOverride('sglang-disagg', url)).toBe('MoRI UMBP SGLang');
      expect(inferenceFrameworkLabelOverride('sglang', url)).toBeUndefined();
      const config = getInferenceHardwareConfig(hwKey, undefined, [{ run_url: url }]);
      expect(config.suffix).toBe('(MoRI UMBP SGLang)');
      expect(config.name).toBe(getHardwareConfig(hwKey).name);
      expect(getPointHardwareConfig({ hwKey, run_url: url }, config)).toEqual(config);
      expect(getInferenceRunLabel('✕ dspark', [{ framework: 'mori-sglang', run_url: url }])).toBe(
        '✕ dspark (MoRI UMBP SGLang)',
      );
    },
  );

  it('leaves neighboring run IDs and mixed historical points correctly labeled', () => {
    for (const id of ['35166686550', '35166686552', '351666865510']) {
      expect(
        inferenceFrameworkLabelOverride('mori-sglang', dsparkUrl.replace('35166686551', id)),
      ).toBeUndefined();
    }
    expect(
      getInferenceHardwareConfig(hwKey, undefined, [
        { run_url: dsparkUrl },
        { run_url: historicalUrl },
      ]).suffix,
    ).toBe('(MoRI SGLang / MoRI UMBP SGLang)');
  });

  it('returns to the standard label at the exact cutoff in all shared display paths', () => {
    mocked(Date.now).mockReturnValue(expiresAt - 1);
    expect(inferenceFrameworkLabelOverride('mori-sglang', dsparkUrl)).toBe('MoRI UMBP SGLang');
    for (const now of [expiresAt, expiresAt + 1, expiresAt + 86_400_000]) {
      mocked(Date.now).mockReturnValue(now);
      expect(inferenceFrameworkLabelOverride('mori-sglang', dsparkUrl)).toBeUndefined();
      const point = { hwKey, framework: 'mori-sglang', run_url: dsparkUrl };
      const generic = getHardwareConfig(hwKey);
      expect(getInferenceHardwareConfig(hwKey, undefined, [point])).toBe(generic);
      expect(getPointHardwareConfig(point, generic)).toBe(generic);
      expect(getInferenceRunLabel('✕ dspark', [point])).toBe('✕ dspark');
      expect(inferenceFrameworkLabelOverride('mori-sglang', runUrl)).toBe('MoRI UMBP SGLang');
    }
  });
});

describe.each([
  ['UMBP linker gamma-6', '35879254139'],
  ['MegaMoE UMBP retune', '37181045340'],
])('temporary %s run %s label', (_name, runId) => {
  const linkerUrl = `https://github.com/SemiAnalysisAI/InferenceX/actions/runs/${runId}`;
  const dsparkUrl = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/35166686551';
  const expiresAt = Date.parse('2026-10-10T04:00:00Z');

  beforeEach(() => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-09-25T02:00:00Z'));
  });
  afterEach(() => vi.restoreAllMocks());

  it.each([linkerUrl, `${linkerUrl}/attempts/1`, `${linkerUrl}/attempts/3`])(
    'labels the new run without changing identity: %s',
    (url) => {
      expect(inferenceFrameworkLabelOverride('mori-sglang', url)).toBe('UMBP MoRI SGLang');
      expect(inferenceFrameworkLabelOverride('sglang-disagg', url)).toBe('UMBP MoRI SGLang');
      expect(inferenceFrameworkLabelOverride('sglang', url)).toBeUndefined();
      const config = getInferenceHardwareConfig(hwKey, undefined, [{ run_url: url }]);
      expect(config.suffix).toBe('(UMBP MoRI SGLang)');
      expect(config.name).toBe(getHardwareConfig(hwKey).name);
      expect(getPointHardwareConfig({ hwKey, run_url: url }, config)).toEqual(config);
      expect(
        getInferenceRunLabel('✕ amd/agentx-v1.0-th-dspark-gamma6-lowcon', [
          { framework: 'mori-sglang', run_url: url },
        ]),
      ).toBe('✕ amd/agentx-v1.0-th-dspark-gamma6-lowcon (UMBP MoRI SGLang)');
    },
  );

  it('leaves neighboring run IDs and mixed historical points correctly labeled', () => {
    for (const id of [String(Number(runId) - 1), String(Number(runId) + 1), `${runId}0`]) {
      expect(
        inferenceFrameworkLabelOverride('mori-sglang', linkerUrl.replace(runId, id)),
      ).toBeUndefined();
    }
    expect(
      getInferenceHardwareConfig(hwKey, undefined, [
        { run_url: linkerUrl },
        { run_url: historicalUrl },
      ]).suffix,
    ).toBe('(MoRI SGLang / UMBP MoRI SGLang)');
  });

  it('preserves both display names when mixing the new run with earlier UMBP runs', () => {
    expect(
      getInferenceHardwareConfig(hwKey, undefined, [
        { run_url: linkerUrl },
        { run_url: dsparkUrl },
        { run_url: runUrl },
      ]).suffix,
    ).toBe('(MoRI UMBP SGLang / UMBP MoRI SGLang)');
  });

  it('returns to the standard label at the exact cutoff in all shared display paths', () => {
    mocked(Date.now).mockReturnValue(expiresAt - 1);
    expect(inferenceFrameworkLabelOverride('mori-sglang', linkerUrl)).toBe('UMBP MoRI SGLang');
    for (const now of [expiresAt, expiresAt + 1, expiresAt + 86_400_000]) {
      mocked(Date.now).mockReturnValue(now);
      expect(inferenceFrameworkLabelOverride('mori-sglang', linkerUrl)).toBeUndefined();
      const point = { hwKey, framework: 'mori-sglang', run_url: linkerUrl };
      const generic = getHardwareConfig(hwKey);
      expect(getInferenceHardwareConfig(hwKey, undefined, [point])).toBe(generic);
      expect(getPointHardwareConfig(point, generic)).toBe(generic);
      expect(getInferenceRunLabel('✕ gamma6', [point])).toBe('✕ gamma6');
      expect(inferenceFrameworkLabelOverride('mori-sglang', runUrl)).toBe('MoRI UMBP SGLang');
    }
  });

  it('keeps the earlier DSpark window independent of the new cutoff', () => {
    mocked(Date.now).mockReturnValue(Date.parse('2026-10-09T01:32:00Z'));
    expect(inferenceFrameworkLabelOverride('mori-sglang', dsparkUrl)).toBeUndefined();
    expect(inferenceFrameworkLabelOverride('mori-sglang', linkerUrl)).toBe('UMBP MoRI SGLang');
  });
});

describe('run-specific MoRI UMBP labels', () => {
  it('retains the unofficial marker and branch while labeling only the target overlay', () => {
    expect(
      getInferenceRunLabel('✕ mori-test', [{ framework: 'mori-sglang', run_url: runUrl }]),
    ).toBe('✕ mori-test (MoRI UMBP SGLang)');
    expect(
      getInferenceRunLabel('✕ historical', [{ framework: 'mori-sglang', run_url: historicalUrl }]),
    ).toBe('✕ historical');
    expect(getInferenceRunLabel('✕ sglang-test', [{ framework: 'sglang', run_url: runUrl }])).toBe(
      '✕ sglang-test',
    );
  });

  it.each([runUrl, `${runUrl}/attempts/2`])(
    'labels target run %s and legacy framework aliases',
    (url) => {
      expect(inferenceFrameworkLabelOverride('mori-sglang', url)).toBe('MoRI UMBP SGLang');
      expect(inferenceFrameworkLabelOverride('sglang-disagg', url)).toBe('MoRI UMBP SGLang');
      expect(inferenceFrameworkLabelOverride('sglang', url)).toBeUndefined();
      expect(inferenceFrameworkLabelOverride('vllm', url)).toBeUndefined();
    },
  );

  it.each([undefined, null, '', historicalUrl, `${runUrl}0`])(
    'leaves other or unknown runs unchanged: %s',
    (url) => {
      expect(inferenceFrameworkLabelOverride('mori-sglang', url)).toBeUndefined();
      expect(getInferenceHardwareConfig(hwKey, undefined, [{ run_url: url }])).toBe(
        getHardwareConfig(hwKey),
      );
    },
  );

  it('preserves hardware identity, spec suffixes and generic cached metadata', () => {
    const key = `${hwKey}_mtp`;
    const generic = getHardwareConfig(key);
    const config = getInferenceHardwareConfig(key, undefined, [{ run_url: runUrl }]);
    expect(config.name).toBe(generic.name);
    expect(config.label).toBe('MI355X');
    expect(config.suffix).toBe('(MoRI UMBP SGLang, MTP)');
    expect(config.gpu).toContain('MoRI UMBP SGLang');
    expect(getHardwareConfig(key).suffix).toBe('(MoRI SGLang, MTP)');
  });

  it('names mixed-run curves deterministically without mislabeling historical points', () => {
    const points = [{ run_url: runUrl }, { run_url: historicalUrl }];
    const config = getInferenceHardwareConfig(hwKey, undefined, points);
    expect(config.suffix).toBe('(MoRI SGLang / MoRI UMBP SGLang)');
    expect(getInferenceHardwareConfig(hwKey, undefined, points.toReversed())).toEqual(config);
    expect(getPointHardwareConfig({ hwKey, ...points[0] }, config).suffix).toBe(
      '(MoRI UMBP SGLang)',
    );
    expect(getPointHardwareConfig({ hwKey, ...points[1] }, config).suffix).toBe('(MoRI SGLang)');
    expect(getInferenceHardwareConfig(hwKey, undefined, []).suffix).toBe('(MoRI SGLang)');
  });
});

describe('getOverlayLineLabel', () => {
  const run = { id: 42, branch: 'feat/faster-decode' };

  it('omits the ✕ marker so in-plot pills do not read as data points', () => {
    expect(getOverlayLineLabel('B300 FP4 (SGLang)', run, false)).toBe('B300 FP4 (SGLang)');
  });

  it('appends the run tag only when runs share hardware', () => {
    expect(getOverlayLineLabel('B300 FP4', run, true)).toBe('B300 FP4 · feat/faster-decode');
  });
});
