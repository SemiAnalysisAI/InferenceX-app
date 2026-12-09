import type { InferenceData } from '@/components/inference/types';
import { isPersistedBenchmarkId } from '@/lib/benchmarks/benchmark-id';
import { getInferenceHardwareConfig } from '@/lib/benchmarks/inference-labels';
import { getDisplayLabel } from '@/lib/shared/utils';

import { buildLaunchCommand } from './launch-command';
import {
  buildReproduceConfig,
  type ReproduceAggregateTopology,
  type ReproduceRoleTopology,
} from './reproduce-config';
import { buildReproduceEnvironment, type EnvironmentKey } from './reproduce-environment';
import type { ReproducePayload } from './reproduce-payload';

const NOT_RECORDED = 'Not recorded';

export interface AgentDeployTemplateVars {
  benchmark_id: string;
  date: string;
  model: string;
  hardware: string;
  gpu_model: string;
  framework: string;
  framework_version: string;
  precision: string;
  workload: string;
  concurrency: string;
  deployment_mode: string;
  physical_chips: string;
  parallelism_config: string;
  speculative_decoding: string;
  kv_offloading: string;
  router: string;
  container_image: string;
  driver_version: string;
  cuda_version: string;
  nccl_version: string;
  os_and_python: string;
  nodes_and_gpus: string;
  srtctl_recipe: string;
  inferencex_commit: string;
  workflow_run_url: string;
  reproduce_api_url: string;
  launch_command: string;
  saved_config_files: string;
  stored_config_json: string;
}

/**
 * Standard template used for every benchmark point; only the `{{...}}` variables change
 * per configuration.
 */
export const AGENT_DEPLOY_TEMPLATE = `# Deploy InferenceX Benchmark Configuration

Deploy the inference serving stack matching this SemiAnalysis InferenceX benchmark configuration.

## Target Configuration
- Benchmark ID: {{benchmark_id}}
- Date: {{date}}
- Model: {{model}}
- Hardware: {{hardware}} ({{gpu_model}})
- Framework: {{framework}} ({{framework_version}})
- Precision: {{precision}}
- Workload: {{workload}}
- Target Concurrency: {{concurrency}}
- Deployment Mode: {{deployment_mode}}
- Physical Chips: {{physical_chips}}
- Target Parallelism Config: {{parallelism_config}}
- Speculative Decoding: {{speculative_decoding}}
- KV Offloading: {{kv_offloading}}
- Router: {{router}}

## Runtime & Provenance
- Container Image: {{container_image}}
- Driver Version: {{driver_version}}
- CUDA Version: {{cuda_version}}
- NCCL Version: {{nccl_version}}
- OS / Python: {{os_and_python}}
- Cluster Resources: {{nodes_and_gpus}}
- srtctl Recipe: {{srtctl_recipe}}
- InferenceX Commit: {{inferencex_commit}}
- Workflow Run: {{workflow_run_url}}
- Reproduce API: {{reproduce_api_url}}

## Launch Command / Engine Arguments
\`\`\`
{{launch_command}}
\`\`\`

## Saved Config Files
{{saved_config_files}}

## Stored Configuration (JSON)
\`\`\`json
{{stored_config_json}}
\`\`\`

## Agent Instructions
1. Inspect the target environment (GPU SKU, chip count, interconnect/node topology, driver version {{driver_version}}, CUDA version {{cuda_version}}, and container runtime) and confirm it satisfies {{hardware}} with {{physical_chips}} chips; flag any mismatch before deploying.
2. Pull container image \`{{container_image}}\` (matching {{framework}} {{framework_version}}) and verify model weights for \`{{model}}\` are available locally or via Hugging Face.
3. Deploy the serving stack with precision \`{{precision}}\`, deployment mode \`{{deployment_mode}}\`, and target parallelism \`{{parallelism_config}}\` using the launch command, engine arguments, and config files above. Adapt only cluster-specific paths, hostnames/IPs, ports, and scheduler wrappers (Docker/Slurm/Kubernetes) while keeping parallelism, precision, speculative decoding (\`{{speculative_decoding}}\`), KV offloading (\`{{kv_offloading}}\`), and router (\`{{router}}\`) settings identical.
4. Wait for server readiness/health checks to pass and run a smoke-test completion request matching workload \`{{workload}}\` at concurrency \`{{concurrency}}\` to confirm the deployment serves normally.`;

export interface BuildAgentDeployInstructionsInput {
  point: InferenceData;
  payload?: ReproducePayload | null;
  origin?: string;
}

function deploymentMode(point: InferenceData): string {
  const multinode = Boolean(point.is_multinode);
  if (point.disagg) {
    return multinode ? 'Multi-node disaggregated' : 'Single-node disaggregated';
  }
  return multinode ? 'Multi-node aggregate' : 'Single-node aggregate';
}

function workloadLabel(point: InferenceData): string {
  if (point.benchmark_type === 'agentic_traces') return 'AgentX (agentic traces)';
  if (point.isl && point.osl) return `ISL ${point.isl} / OSL ${point.osl}`;
  return point.benchmark_type ?? NOT_RECORDED;
}

function formatRoleTopology(role: ReproduceRoleTopology): string {
  const parts: string[] = [];
  if (role.gpus !== undefined) parts.push(`${role.gpus} GPUs`);
  if (role.workers !== undefined) {
    parts.push(`${role.workers} ${role.workers === 1 ? 'worker' : 'workers'}`);
  }
  if (role.tp !== undefined) parts.push(`TP=${role.tp}`);
  if (role.ep !== undefined) parts.push(`EP=${role.ep}`);
  if (role.pp !== undefined) parts.push(`PP=${role.pp}`);
  if (role.dp_attention !== undefined) parts.push(`DP Attention=${role.dp_attention}`);
  if (role.dcp_size !== undefined) parts.push(`DCP=${role.dcp_size}`);
  if (role.pcp_size !== undefined) parts.push(`PCP=${role.pcp_size}`);
  if (role.dwdp_size !== undefined) parts.push(`DWDP=${role.dwdp_size}`);
  return parts.length > 0 ? parts.join(', ') : NOT_RECORDED;
}

function formatAggregateTopology(topology: ReproduceAggregateTopology): string {
  const parts: string[] = [];
  if (topology.tp !== undefined) parts.push(`TP=${topology.tp}`);
  if (topology.ep !== undefined) parts.push(`EP=${topology.ep}`);
  if (topology.pp !== undefined) parts.push(`PP=${topology.pp}`);
  if (topology.dp !== undefined) parts.push(`DP=${topology.dp}`);
  if (topology.dp_attention !== undefined) parts.push(`DP Attention=${topology.dp_attention}`);
  if (topology.dcp_size !== undefined) parts.push(`DCP=${topology.dcp_size}`);
  if (topology.pcp_size !== undefined) parts.push(`PCP=${topology.pcp_size}`);
  return parts.length > 0 ? parts.join(', ') : NOT_RECORDED;
}

function formatParallelismConfig(
  topology: ReturnType<typeof buildReproduceConfig>['topology'],
): string {
  if ('prefill' in topology && 'decode' in topology) {
    return `Prefill: ${formatRoleTopology(topology.prefill)} | Decode: ${formatRoleTopology(topology.decode)}`;
  }
  return formatAggregateTopology(topology);
}

function formatSpeculativeDecoding(point: InferenceData): string {
  if (!point.spec_decoding || point.spec_decoding === 'none') return 'None';
  const extras = [
    point.spec_algorithm ? `algorithm: ${point.spec_algorithm}` : null,
    point.spec_draft_model ? `draft: ${point.spec_draft_model}` : null,
  ].filter(Boolean);
  return extras.length > 0 ? `${point.spec_decoding} (${extras.join(', ')})` : point.spec_decoding;
}

function formatKvOffloading(point: InferenceData): string {
  const hasOffload =
    (point.kv_offloading && point.kv_offloading !== 'none') ||
    (point.offload_mode && point.offload_mode !== 'off') ||
    Boolean(point.kv_offload_backend);
  if (!hasOffload) return 'None';
  const parts: string[] = [];
  if (point.kv_offloading && point.kv_offloading !== 'none') parts.push(point.kv_offloading);
  if (point.kv_offload_backend) {
    parts.push(
      point.kv_offload_backend_version
        ? `backend: ${point.kv_offload_backend} ${point.kv_offload_backend_version}`
        : `backend: ${point.kv_offload_backend}`,
    );
  }
  if (point.offload_mode && point.offload_mode !== 'off') parts.push(`mode: ${point.offload_mode}`);
  if (point.kv_p2p_transfer) parts.push(`p2p: ${point.kv_p2p_transfer}`);
  return parts.join(', ');
}

function configFenceLang(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.yaml') || lower.endsWith('.yml')) return 'yaml';
  if (lower.endsWith('.toml')) return 'toml';
  if (lower.endsWith('.sh') || lower.endsWith('.bash')) return 'bash';
  return '';
}

function formatLaunchCommand(payload: ReproducePayload | null, persistedId: number | null): string {
  const command = payload ? buildLaunchCommand(payload.logs) : null;
  if (command?.kind === 'recorded') {
    return `# Source: ${command.file}\n${command.script}`;
  }
  if (command?.kind === 'engine-args') {
    return `# Source: ${command.engine} startup args (${command.file})\n${command.text}`;
  }
  if (persistedId === null) {
    return '# Not recorded (unofficial run overlay) — construct launch command from the stored configuration JSON below.';
  }
  return '# Not recorded — construct launch command from the stored configuration JSON and Reproduce API above.';
}

function formatSavedConfigFiles(payload: ReproducePayload | null): string {
  const configFiles = payload?.logs?.config_files ?? [];
  if (configFiles.length === 0) return 'None recorded.';
  return configFiles
    .map((file) => {
      const lang = configFenceLang(file.file);
      return [`### ${file.file}`, '', `\`\`\`${lang}`, file.text, '```'].join('\n');
    })
    .join('\n\n');
}

export function extractAgentDeployTemplateVars({
  point,
  payload = null,
  origin,
}: BuildAgentDeployInstructionsInput): AgentDeployTemplateVars {
  const persistedId = isPersistedBenchmarkId(point.id) ? point.id : null;
  const hardwareLabel = getDisplayLabel(
    getInferenceHardwareConfig(String(point.hwKey), point.model, [point]),
  );
  const config = buildReproduceConfig(point);
  const envMap = new Map<EnvironmentKey, string>();
  for (const row of buildReproduceEnvironment(point, payload)) {
    if (row.value !== null) envMap.set(row.key, row.value);
  }

  const chips = point.physicalChips ?? point.tp;
  const frameworkVersion =
    envMap.get('framework_build') ??
    envMap.get('tensorrt_llm_version') ??
    envMap.get('framework_commit') ??
    NOT_RECORDED;
  const osAndPython =
    [
      envMap.get('os'),
      envMap.get('python_version') ? `Python ${envMap.get('python_version')}` : null,
    ]
      .filter(Boolean)
      .join(' / ') || NOT_RECORDED;
  const nodesAndGpus =
    [
      envMap.get('nodes') ? `${envMap.get('nodes')} nodes` : null,
      envMap.get('gpus') ? `${envMap.get('gpus')} GPUs` : null,
    ]
      .filter(Boolean)
      .join(', ') || NOT_RECORDED;
  const recipe = envMap.get('recipe');
  const srtctlVersion = envMap.get('srtctl_version');
  const srtctlRecipe =
    recipe && srtctlVersion
      ? `${recipe} (srtctl ${srtctlVersion})`
      : (recipe ?? (srtctlVersion ? `srtctl ${srtctlVersion}` : NOT_RECORDED));

  return {
    benchmark_id: persistedId === null ? 'Unofficial run' : `#${persistedId}`,
    date: point.actualDate ?? point.date ?? NOT_RECORDED,
    model: point.model ?? NOT_RECORDED,
    hardware: hardwareLabel || point.hw || NOT_RECORDED,
    gpu_model: envMap.get('gpu_model') ?? envMap.get('gpu_sku') ?? NOT_RECORDED,
    framework: point.framework ?? NOT_RECORDED,
    framework_version: frameworkVersion,
    precision: point.precision ? point.precision.toUpperCase() : NOT_RECORDED,
    workload: workloadLabel(point),
    concurrency: String(point.conc),
    deployment_mode: deploymentMode(point),
    physical_chips: chips === undefined ? NOT_RECORDED : String(chips),
    parallelism_config: formatParallelismConfig(config.topology),
    speculative_decoding: formatSpeculativeDecoding(point),
    kv_offloading: formatKvOffloading(point),
    router: envMap.get('router') ?? 'None',
    container_image:
      envMap.get('launched_container') ?? envMap.get('container_image') ?? NOT_RECORDED,
    driver_version: envMap.get('driver_version') ?? NOT_RECORDED,
    cuda_version: envMap.get('cuda_version') ?? NOT_RECORDED,
    nccl_version: envMap.get('nccl_version') ?? NOT_RECORDED,
    os_and_python: osAndPython,
    nodes_and_gpus: nodesAndGpus,
    srtctl_recipe: srtctlRecipe,
    inferencex_commit: envMap.get('inferencex_commit') ?? NOT_RECORDED,
    workflow_run_url: envMap.get('workflow_run') ?? NOT_RECORDED,
    reproduce_api_url:
      persistedId !== null && origin
        ? `${origin.replace(/\/+$/u, '')}/api/v1/reproduce?id=${persistedId}`
        : persistedId === null
          ? 'Unavailable (unofficial run)'
          : `/api/v1/reproduce?id=${persistedId}`,
    launch_command: formatLaunchCommand(payload, persistedId),
    saved_config_files: formatSavedConfigFiles(payload),
    stored_config_json: JSON.stringify(config, null, 2),
  };
}

/**
 * Render the standard agent deployment template with variables populated for one
 * InferenceX benchmark point. Works for both official persisted results and unofficial
 * run overlays.
 */
export function buildAgentDeployInstructions(input: BuildAgentDeployInstructionsInput): string {
  const vars = extractAgentDeployTemplateVars(input);
  return AGENT_DEPLOY_TEMPLATE.replaceAll(
    /\{\{(?<key>\w+)\}\}/gu,
    (_match, key: string) => vars[key as keyof AgentDeployTemplateVars] ?? NOT_RECORDED,
  );
}
