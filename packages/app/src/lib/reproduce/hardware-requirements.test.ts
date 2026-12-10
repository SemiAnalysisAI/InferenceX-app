import { describe, expect, it } from 'bun:test';

import { hardwareRequirements } from './hardware-requirements';
import type { ReproducePayload } from './reproduce-payload';

const payload = (logs: Record<string, unknown>): ReproducePayload =>
  ({
    logs: { launch: null, engine: null, config_files: [], ...logs },
  }) as unknown as ReproducePayload;

const step = (command: string, env: string | null = null) => ({
  kind: 'worker',
  role: 'agg',
  index: 0,
  hosts: ['n1'],
  env,
  command,
});

const launch = (gpus: string | null, nodes: string | null, steps: unknown[] = []) => ({
  launch: {
    container: null,
    srtctl_version: null,
    recipe: null,
    resources: { nodes, cpu: null, gpus },
    steps,
  },
});

const sglang = (args: Record<string, unknown>) => ({
  engine: { engine_args: { source: 'sglang-server-args', args }, versions: {} },
});

describe('hardwareRequirements', () => {
  it("trusts the logs' GPU count over a stored row that contradicts it", () => {
    const req = hardwareRequirements(payload(sglang({ tp_size: 8, pp_size: 1 })), 64, false);
    expect(req).toMatchObject({ gpus: 8, storedGpus: 64 });
    expect(hardwareRequirements(payload(sglang({ tp_size: 8 })), 8, false).storedGpus).toBeNull();
  });

  it('reads nodes and GPUs per node from the srtctl resources, and never checks disagg sums with one engine', () => {
    expect(
      hardwareRequirements(
        payload(launch('28 backend / 32 configured (4/node, vr200)', '8 (a, b)')),
        28,
        true,
      ),
    ).toMatchObject({ gpus: 28, storedGpus: null, nodes: 8, gpusPerNode: 4 });
    expect(hardwareRequirements(payload(sglang({ tp_size: 8 })), 48, true).gpus).toBe(48);
    // Plain data parallelism adds replicas; DP attention splits the TP group instead.
    expect(hardwareRequirements(payload(sglang({ tp_size: 4, dp_size: 2 })), 8, false).gpus).toBe(
      8,
    );
    expect(
      hardwareRequirements(
        payload(sglang({ tp_size: 8, dp_size: 8, enable_dp_attention: true })),
        8,
        false,
      ).storedGpus,
    ).toBeNull();
  });

  it('sizes HiCache by the ranks that ran, and ignores HiCache defaults while it is off', () => {
    const on = hardwareRequirements(
      payload(
        launch('4 backend / 8 configured (8/node, b300)', '1 (h)', [
          step('serve --enable-hierarchical-cache --hicache-size 298'),
        ]),
      ),
      4,
      true,
    );
    expect(on.hostMemory).toEqual([
      '298 GB of host RAM per GPU rank for SGLang HiCache (`hicache-size 298`) × 4 GPU ranks per node ≈ 1192 GB per node',
    ]);
    const off = hardwareRequirements(
      payload(
        sglang({
          tp_size: 8,
          enable_hierarchical_cache: false,
          hicache_ratio: 2,
          hicache_size: 0,
        }),
      ),
      8,
      false,
    );
    expect(off.hostMemory).toEqual([]);
    const ratio = hardwareRequirements(
      payload(
        sglang({
          tp_size: 8,
          enable_hierarchical_cache: true,
          hicache_ratio: 0.75,
          hicache_size: 0,
        }),
      ),
      8,
      false,
    );
    expect(ratio.hostMemory[0]).toContain('`hicache-ratio 0.75`');
  });

  it('reports vLLM CPU offload, the Mooncake store, and disk-backed tiers', () => {
    const req = hardwareRequirements(
      payload({
        launch: launch(null, null, [
          step(
            `vllm serve m --kv-transfer-config '{"kv_connector_extra_config":{"cpu_bytes_to_use":200000000000}}'`,
          ),
        ]).launch,
        config_files: [
          {
            file: 'mooncake_store_config.json',
            text: '{"global_segment_size": "160GB", "local_buffer_size": "4GB"}',
          },
          {
            file: 'config.yaml',
            text: 'hicache-storage-backend: file\nmax_local_disk_size: 500',
          },
        ],
      }),
      8,
      false,
    );
    expect(req.hostMemory).toEqual([
      "about 200 GB of host RAM per engine process for vLLM's CPU KV-offload buffer (`cpu_bytes_to_use`)",
      '160GB of host RAM per node contributed to the Mooncake store (`global_segment_size`), plus a 4GB local buffer',
    ]);
    expect(req.ssd).toHaveLength(2);
    expect(req.ssd[0]).toContain('`hicache-storage-backend file`');
    expect(req.ssd[1]).toContain('`max_local_disk_size` 500 GB');
  });

  it('skips unset placeholders for a later real offload size', () => {
    const req = hardwareRequirements(
      payload({
        config_files: [
          { file: 'a.yaml', text: 'max_local_cpu_size: 0' },
          { file: 'b.yaml', text: 'max_local_cpu_size: 40' },
        ],
      }),
      8,
      false,
    );
    expect(req.hostMemory.join('\n')).toContain('40 GB');
  });
});
