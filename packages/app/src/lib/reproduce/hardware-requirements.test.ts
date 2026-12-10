import { describe, expect, it } from 'bun:test';

import { hardwareRequirements } from './hardware-requirements';
import type { ReproducePayload } from './reproduce-payload';

const payload = (logs: Record<string, unknown>): ReproducePayload =>
  ({
    logs: { launch: null, engine: null, config_files: [], ...logs },
  }) as unknown as ReproducePayload;

const launch = (gpus: string | null, nodes: string | null, command = 'serve') => ({
  launch: {
    container: null,
    srtctl_version: null,
    recipe: null,
    resources: { nodes, cpu: null, gpus },
    steps: [{ kind: 'worker', role: 'agg', index: 0, hosts: ['n1'], env: null, command }],
  },
});

const hicacheArgs = (on: boolean) =>
  payload({
    engine: {
      engine_args: {
        source: 'sglang-server-args',
        args: { enable_hierarchical_cache: on, hicache_ratio: 2, hicache_size: 0 },
      },
    },
  });

describe('hardwareRequirements', () => {
  it("prefers the launch record's GPU and node counts and flags a contradicting stored row", () => {
    const req = hardwareRequirements(
      payload(launch('28 backend / 32 configured (4/node, x)', '12 (hosts…)')),
      64,
    );
    expect(req).toMatchObject({ gpus: 28, storedGpus: 64, nodes: 12 });
    expect(hardwareRequirements(payload(launch('8', '1')), 8).storedGpus).toBeNull();
  });

  it('falls back to the stored chip count without a launch record', () => {
    expect(hardwareRequirements(null, 4)).toMatchObject({ gpus: 4, nodes: null });
  });

  it('quotes each recorded offload setting once and skips unset placeholders', () => {
    const req = hardwareRequirements(
      payload({
        ...launch(
          '8',
          '1',
          'python -m sglang.launch_server --hicache-size 64 --enable-hierarchical-cache',
        ),
        config_files: [
          { file: 'a.yaml', text: 'max_local_cpu_size: 0\nhicache_storage_backend: file' },
          { file: 'b.yaml', text: 'max_local_cpu_size: 40' },
        ],
      }),
      8,
    );
    expect(req.offloadSettings).toEqual([
      'hicache-size 64',
      'hicache-storage-backend file',
      'max-local-cpu-size 40',
    ]);
  });

  it('ignores HiCache defaults unless hierarchical cache is on', () => {
    expect(hardwareRequirements(hicacheArgs(false), 8).offloadSettings).toEqual([]);
    expect(hardwareRequirements(hicacheArgs(true), 8).offloadSettings).toEqual(['hicache-ratio 2']);
  });
});
