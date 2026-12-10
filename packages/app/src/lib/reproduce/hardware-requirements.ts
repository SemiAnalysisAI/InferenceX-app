import type { ReproducePayload } from './reproduce-payload';

/** GPUs, nodes, and the offload settings that size host memory or local disk, as recorded. */
export interface HardwareRequirements {
  /** The GPUs the run's launch used, else the stored row's chip count. */
  gpus: number | null;
  /** The stored chip count, kept only when the launch record contradicts it. */
  storedGpus: number | null;
  nodes: number | null;
  /** Recorded `name value` offload settings (host RAM or local SSD), e.g. `hicache-size 64`. */
  offloadSettings: string[];
}

const OFFLOAD_SETTING =
  /(?<name>cpu_bytes_to_use|hicache[-_](?:size|ratio|storage[-_]backend)|max_local_(?:cpu|disk)_size|global_segment_size|local_buffer_size)["']?\s*[:=\s]\s*["']?(?<value>[\w.]+)/gu;

const HICACHE_ON =
  /--enable-hierarchical-cache\b|enable[-_]hierarchical[-_]cache["']?\s*[:=]\s*["']?true/iu;

function leadingInt(text: string | null | undefined, pattern: RegExp): number | null {
  const value = text ? pattern.exec(text)?.groups?.n : undefined;
  return value === undefined ? null : Number(value);
}

export function hardwareRequirements(
  payload: ReproducePayload | null,
  storedGpus: number | null,
): HardwareRequirements {
  const logs = payload?.logs;
  const resources = logs?.launch?.resources;
  const observed = leadingInt(resources?.gpus, /^(?<n>\d+)/u);
  const text = [
    ...(logs?.launch?.steps ?? []).flatMap((step) => [step.env ?? '', step.command]),
    ...(logs?.config_files ?? []).map((file) => file.text),
    JSON.stringify(logs?.engine?.engine_args?.args ?? {}),
  ].join('\n');
  // SGLang prints its HiCache defaults even when hierarchical cache is off.
  const hicacheOn = HICACHE_ON.test(text);
  // Every non-placeholder value, once: per-node configs repeat the same setting.
  const offloadSettings = [
    ...new Set(
      [...text.matchAll(OFFLOAD_SETTING)]
        .filter((match) => !/^(?:null|none|false|0)$/iu.test(match.groups!.value!))
        .filter((match) => hicacheOn || !match.groups!.name!.startsWith('hicache'))
        .map((match) => `${match.groups!.name!.replaceAll('_', '-')} ${match.groups!.value}`),
    ),
  ];
  return {
    gpus: observed ?? storedGpus,
    storedGpus:
      observed !== null && storedGpus !== null && observed !== storedGpus ? storedGpus : null,
    nodes: leadingInt(resources?.nodes, /^(?<n>\d+)/u),
    offloadSettings,
  };
}
