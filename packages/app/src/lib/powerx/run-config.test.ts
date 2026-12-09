import { describe, expect, it } from 'bun:test';

import {
  buildRunConfig,
  decodeRunConfig,
  encodeRunConfig,
  normalizeRunConfig,
  RUN_PLATFORMS,
  RUN_STRICTNESS,
  RUN_TOPOLOGIES,
  RUN_WORKLOADS,
  type RunConfigSelection,
  strictnessBlock,
  workloadBlock,
} from './run-config';

const every: RunConfigSelection[] = RUN_PLATFORMS.flatMap((platform) =>
  RUN_TOPOLOGIES.flatMap((topology) =>
    RUN_WORKLOADS.flatMap((workload) =>
      RUN_STRICTNESS.map((strictness) => ({ platform, topology, workload, strictness })),
    ),
  ),
);

const powerLines = (yaml: string) =>
  yaml
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^(?:- )?(?:power|cpu-power): true$/u.test(line));

describe('run-config', () => {
  it('builds a snippet for every selection, and never for a blocked one', () => {
    for (const selection of every) {
      const normalized = normalizeRunConfig(selection);
      expect(workloadBlock(normalized, normalized.workload)).toBeNull();
      expect(strictnessBlock(normalized, normalized.strictness)).toBeNull();
      const config = buildRunConfig(selection);
      expect(config.yaml.startsWith(`${config.entry}:\n`)).toBe(true);
    }
  });

  it('measures AMD multi-node power with no field, and requires it with power: true', () => {
    const base = { platform: 'amd', topology: 'multi', workload: 'fixed' } as const;
    const best = buildRunConfig({ ...base, strictness: 'best-effort' });
    expect(best.file).toBe('configs/amd-master.yaml');
    expect(best.yaml).toContain('runner: cluster:mi355x-amds');
    expect(best.yaml).toContain('multinode: true');
    expect(powerLines(best.yaml)).toEqual([]);
    expect(best.notes).toContain('multi-default');
    expect(best.notes).toContain('amd-exporter');
    expect(powerLines(buildRunConfig({ ...base, strictness: 'require' }).yaml)).toEqual([
      'power: true',
    ]);
    expect(powerLines(buildRunConfig({ ...base, strictness: 'require-cpu' }).yaml)).toEqual([
      'power: true',
      'cpu-power: true',
    ]);
  });

  it('puts power fields inside the search-space row, ahead of the worker blocks', () => {
    const lines = buildRunConfig({
      platform: 'nvl72',
      topology: 'multi',
      workload: 'agentx',
      strictness: 'require-cpu',
    }).yaml.split('\n');
    const power = lines.indexOf('        power: true');
    expect(power).toBeGreaterThan(lines.indexOf('    - search-space:'));
    expect(lines[power + 1]).toBe('        cpu-power: true');
    expect(lines[power + 2]).toStartWith('        worker:');
  });

  it('keeps single-node rows off power: true; only fixed-sequence cpu-power stands alone', () => {
    for (const selection of every.filter((s) => s.topology === 'single')) {
      expect(powerLines(buildRunConfig(selection).yaml)).not.toContain('power: true');
    }
    expect(
      powerLines(
        buildRunConfig({
          platform: 'amd',
          topology: 'single',
          workload: 'fixed',
          strictness: 'require-cpu',
        }).yaml,
      ),
    ).toEqual(['cpu-power: true']);
  });

  it('blocks options the matrix or the clusters reject', () => {
    const single = { platform: 'amd', topology: 'single', workload: 'fixed' } as const;
    expect(strictnessBlock(single, 'require')).toBe('single-require');
    expect(strictnessBlock({ ...single, workload: 'agentx' }, 'require-cpu')).toBe(
      'single-agentx-cpu',
    );
    expect(
      strictnessBlock({ platform: 'hgx', topology: 'multi', workload: 'fixed' }, 'require-cpu'),
    ).toBe('hgx-cpu');
    expect(workloadBlock({ platform: 'nvl72', topology: 'single' }, 'fixed')).toBe(
      'nvl72-single-fixed',
    );
    expect(
      strictnessBlock({ platform: 'amd', topology: 'multi', workload: 'agentx' }, 'require-cpu'),
    ).toBeNull();
  });

  it('moves a blocked pick to the nearest valid one', () => {
    expect(
      normalizeRunConfig({
        platform: 'hgx',
        topology: 'multi',
        workload: 'agentx',
        strictness: 'require-cpu',
      }).strictness,
    ).toBe('require');
    expect(
      normalizeRunConfig({
        platform: 'nvl72',
        topology: 'single',
        workload: 'fixed',
        strictness: 'require',
      }),
    ).toEqual({
      platform: 'nvl72',
      topology: 'single',
      workload: 'agentx',
      strictness: 'best-effort',
    });
  });

  it('round-trips the hash and opens old share links', () => {
    for (const selection of every) {
      const encoded = encodeRunConfig(selection);
      expect(encodeRunConfig(decodeRunConfig(encoded))).toBe(encoded);
    }
    expect(decodeRunConfig('amd_single_fixed_best-effort')).toEqual({
      platform: 'amd',
      topology: 'single',
      workload: 'fixed',
      strictness: 'best-effort',
    });
    expect(decodeRunConfig('amd_multi_agentx_require').topology).toBe('multi');
    expect(decodeRunConfig(null)).toEqual({
      platform: 'hgx',
      topology: 'multi',
      workload: 'fixed',
      strictness: 'best-effort',
    });
  });
});
