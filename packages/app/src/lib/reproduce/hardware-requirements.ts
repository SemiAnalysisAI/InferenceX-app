import type { ReproducePayload } from './reproduce-payload';

/** GPUs, nodes, host memory, and local SSD a point's run needed, as far as its logs record them. */
export interface HardwareRequirements {
  /** GPUs the run used: the logs' count when they record one, else the stored row's. */
  gpus: number | null;
  /** The stored row's chip count, kept only when the logs contradict it. */
  storedGpus: number | null;
  nodes: number | null;
  gpusPerNode: number | null;
  /** Host-memory needs, one line per offload tier or store. */
  hostMemory: string[];
  /** Local-disk (SSD) needs, one line per disk-backed tier. */
  ssd: string[];
}

function leadingInt(text: string | null | undefined, pattern: RegExp): number | null {
  const value = text ? pattern.exec(text)?.groups?.n : undefined;
  return value === undefined ? null : Number(value);
}

function engineArgs(payload: ReproducePayload | null): Record<string, unknown> | null {
  const args = payload?.logs?.engine?.engine_args;
  return args?.args && typeof args.args === 'object' && !Array.isArray(args.args)
    ? (args.args as Record<string, unknown>)
    : null;
}

function positive(value: unknown, fallback: number): number {
  return typeof value === 'number' && value > 0 ? value : fallback;
}

/**
 * GPUs a single engine's printed args occupy. vLLM prints only non-default args, so a missing
 * size is 1; SGLang prints every arg, and its `dp_size` adds GPUs only without DP attention.
 */
function engineGpus(payload: ReproducePayload | null): number | null {
  const args = engineArgs(payload);
  const source = payload?.logs?.engine?.engine_args?.source;
  if (!args) return null;
  if (source === 'vllm-non-default-args') {
    return (
      positive(args.tensor_parallel_size, 1) *
      positive(args.pipeline_parallel_size, 1) *
      positive(args.data_parallel_size, 1)
    );
  }
  if (typeof args.tp_size !== 'number') return null;
  // SGLang's DP attention splits the TP group; plain data parallelism adds replicas.
  const replicas = args.enable_dp_attention === true ? 1 : positive(args.dp_size, 1);
  return positive(args.tp_size, 1) * positive(args.pp_size, 1) * replicas;
}

/** Every recorded launch command, env, saved config file, and engine arg, for flag lookups. */
function recordedText(payload: ReproducePayload | null): string {
  const logs = payload?.logs;
  if (!logs) return '';
  return [
    ...(logs.launch?.steps ?? []).flatMap((step) => [step.env ?? '', step.command]),
    ...logs.config_files.map((file) => file.text),
    JSON.stringify(engineArgs(payload) ?? {}),
  ].join('\n');
}

/** A `name value`, `name=value`, `name: value`, or `"name": value` setting, `-`/`_` alike. */
function setting(text: string, name: string): string | null {
  const key = name.replaceAll(/[-_]/gu, '[-_]');
  const pattern = new RegExp(String.raw`${key}["']?\s*[:=\s]\s*["']?(?<value>[\w.]+)`, 'gu');
  // The text joins every command, config, and arg dump: skip unset placeholders for a real value.
  for (const match of text.matchAll(pattern)) {
    const value = match.groups?.value;
    if (value && !/^(?:null|none|false|0)$/iu.test(value)) return value;
  }
  return null;
}

function hierarchicalCacheOn(text: string, args: Record<string, unknown> | null): boolean {
  if (args?.enable_hierarchical_cache === true) return true;
  return /--enable-hierarchical-cache\b|enable[-_]hierarchical[-_]cache["']?\s*:\s*true/u.test(
    text,
  );
}

function hostMemoryNeeds(
  text: string,
  args: Record<string, unknown> | null,
  perNode: number | null,
): string[] {
  const lines: string[] = [];
  const cpuBytes = /"cpu_bytes_to_use"\s*:\s*(?<bytes>\d+)/u.exec(text)?.groups?.bytes;
  if (cpuBytes) {
    lines.push(
      `about ${Math.round(Number(cpuBytes) / 1e9)} GB of host RAM per engine process for vLLM's CPU KV-offload buffer (\`cpu_bytes_to_use\`)`,
    );
  }
  if (hierarchicalCacheOn(text, args)) {
    const size = setting(text, 'hicache_size');
    const ratio = setting(text, 'hicache_ratio');
    const ranks = perNode
      ? ` × ${perNode} GPU ranks per node ≈ ${Number(size) * perNode} GB per node`
      : '';
    if (size) {
      lines.push(
        `${size} GB of host RAM per GPU rank for SGLang HiCache (\`hicache-size ${size}\`)${ranks}`,
      );
    } else if (ratio) {
      lines.push(
        `SGLang HiCache sized at ${ratio}× each GPU's KV-cache pool (\`hicache-ratio ${ratio}\`): budget about ${ratio} × (GPU memory × \`mem-fraction-static\`) of host RAM per GPU rank${perNode ? `, for ${perNode} ranks per node` : ''}`,
      );
    }
  }
  const segment = /global_segment_size["']?\s*[:=]\s*["']?(?<size>\d+\s*[GMT]B)/iu.exec(text)
    ?.groups?.size;
  if (segment) {
    const buffer = /local_buffer_size["']?\s*[:=]\s*["']?(?<size>\d+\s*[GMT]B)/iu.exec(text)?.groups
      ?.size;
    lines.push(
      `${segment} of host RAM per node contributed to the Mooncake store (\`global_segment_size\`)${buffer ? `, plus a ${buffer} local buffer` : ''}`,
    );
  }
  const lmcacheCpu = setting(text, 'max_local_cpu_size');
  if (lmcacheCpu) {
    lines.push(
      `${lmcacheCpu} GB of host RAM per engine process for LMCache (\`max_local_cpu_size\`)`,
    );
  }
  return lines;
}

function ssdNeeds(text: string): string[] {
  const lines: string[] = [];
  const backend = setting(text, 'hicache_storage_backend');
  if (backend) {
    lines.push(
      backend === 'file'
        ? 'SGLang HiCache writes KV pages to local disk (`hicache-storage-backend file`): provision fast local SSD and point `SGLANG_HICACHE_FILE_BACKEND_STORAGE_DIR` at it'
        : `SGLang HiCache uses the \`${backend}\` storage backend (\`hicache-storage-backend\`); provision what that backend needs`,
    );
  }
  const disk = setting(text, 'max_local_disk_size');
  if (disk || /local_disk["']?\s*[:=]/u.test(text)) {
    lines.push(
      `LMCache offloads KV to local disk${disk ? ` (\`max_local_disk_size\` ${disk} GB)` : ''}: provision fast local SSD`,
    );
  }
  return lines;
}

export function hardwareRequirements(
  payload: ReproducePayload | null,
  storedGpus: number | null,
  disagg: boolean,
): HardwareRequirements {
  const resources = payload?.logs?.launch?.resources;
  const nodes = leadingInt(resources?.nodes, /^(?<n>\d+)/u);
  const gpusPerNode = leadingInt(resources?.gpus, /\((?<n>\d+)\/node/u);
  // A disaggregated point sums several engines, so one engine's args cannot check it.
  const observed =
    leadingInt(resources?.gpus, /^(?<n>\d+) backend/u) ?? (disagg ? null : engineGpus(payload));
  const contradicts = observed !== null && storedGpus !== null && observed !== storedGpus;
  const text = recordedText(payload);
  const args = engineArgs(payload);
  return {
    gpus: observed ?? storedGpus,
    storedGpus: contradicts ? storedGpus : null,
    nodes,
    gpusPerNode,
    // Ranks per node that ran engines: a run can use fewer GPUs than its nodes hold.
    hostMemory: hostMemoryNeeds(
      text,
      args,
      (observed ?? storedGpus) !== null && nodes
        ? Math.ceil((observed ?? storedGpus)! / nodes)
        : gpusPerNode,
    ),
    ssd: ssdNeeds(text),
  };
}
