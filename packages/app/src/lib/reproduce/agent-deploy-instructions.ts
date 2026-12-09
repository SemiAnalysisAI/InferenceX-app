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

export interface AgentDeployTemplateVars {
  benchmark_id: string;
  is_unofficial: boolean;
  date: string | null;
  model: string | null;
  hardware: string | null;
  gpu_model: string | null;
  framework: string | null;
  framework_version: string | null;
  precision: string | null;
  workload: string | null;
  concurrency: string;
  deployment_mode: string;
  physical_chips: string | null;
  parallelism_config: string | null;
  speculative_decoding: string | null;
  kv_offloading: string | null;
  router: string | null;
  container_image: string | null;
  driver_version: string | null;
  cuda_version: string | null;
  nccl_version: string | null;
  os_and_python: string | null;
  nodes_and_gpus: string | null;
  srtctl_recipe: string | null;
  inferencex_commit: string | null;
  workflow_run_url: string | null;
  reproduce_api_url: string | null;
  stored_config_json: string;
}

/**
 * Standard template structure used for every benchmark point. Named `{{...}}` placeholders
 * substitute per-point values; conditional blocks omit unrecorded fields and empty sections
 * rather than printing "Not recorded" placeholders.
 */
export const AGENT_DEPLOY_TEMPLATE = `# Deploy InferenceX Benchmark Configuration

Deploy the inference serving stack matching this SemiAnalysis InferenceX benchmark configuration.{{unofficial_note}}

## Target Configuration
{{target_config_lines}}{{runtime_section}}{{launch_section}}{{config_files_section}}

## Stored Configuration (JSON)
\`\`\`json
{{stored_config_json}}
\`\`\`

## Agent Instructions
{{agent_steps}}`;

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

function workloadLabel(point: InferenceData): string | null {
  if (point.benchmark_type === 'agentic_traces') return 'AgentX (agentic traces)';
  if (point.isl && point.osl) return `ISL ${point.isl} / OSL ${point.osl}`;
  return point.benchmark_type ?? null;
}

function formatRoleTopology(role: ReproduceRoleTopology): string | null {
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
  return parts.length > 0 ? parts.join(', ') : null;
}

function formatAggregateTopology(topology: ReproduceAggregateTopology): string | null {
  const parts: string[] = [];
  if (topology.tp !== undefined) parts.push(`TP=${topology.tp}`);
  if (topology.ep !== undefined) parts.push(`EP=${topology.ep}`);
  if (topology.pp !== undefined) parts.push(`PP=${topology.pp}`);
  if (topology.dp !== undefined) parts.push(`DP=${topology.dp}`);
  if (topology.dp_attention !== undefined) parts.push(`DP Attention=${topology.dp_attention}`);
  if (topology.dcp_size !== undefined) parts.push(`DCP=${topology.dcp_size}`);
  if (topology.pcp_size !== undefined) parts.push(`PCP=${topology.pcp_size}`);
  return parts.length > 0 ? parts.join(', ') : null;
}

function formatParallelismConfig(
  topology: ReturnType<typeof buildReproduceConfig>['topology'],
): string | null {
  if ('prefill' in topology && 'decode' in topology) {
    const prefill = formatRoleTopology(topology.prefill);
    const decode = formatRoleTopology(topology.decode);
    const parts = [
      prefill ? `Prefill: ${prefill}` : null,
      decode ? `Decode: ${decode}` : null,
    ].filter(Boolean);
    return parts.length > 0 ? parts.join(' | ') : null;
  }
  return formatAggregateTopology(topology);
}

function formatSpeculativeDecoding(point: InferenceData): string | null {
  if (!point.spec_decoding || point.spec_decoding === 'none') return null;
  const extras = [
    point.spec_algorithm ? `algorithm: ${point.spec_algorithm}` : null,
    point.spec_draft_model ? `draft: ${point.spec_draft_model}` : null,
  ].filter(Boolean);
  return extras.length > 0 ? `${point.spec_decoding} (${extras.join(', ')})` : point.spec_decoding;
}

function formatKvOffloading(point: InferenceData): string | null {
  const hasOffload =
    (point.kv_offloading && point.kv_offloading !== 'none') ||
    (point.offload_mode && point.offload_mode !== 'off') ||
    Boolean(point.kv_offload_backend);
  if (!hasOffload) return null;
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

function formatBullets(rows: [string, string | null | undefined][]): string {
  return rows
    .filter((row): row is [string, string] => Boolean(row[1]))
    .map(([label, value]) => `- ${label}: ${value}`)
    .join('\n');
}

function renderLaunchSection(
  point: InferenceData,
  payload: ReproducePayload | null,
  vars: AgentDeployTemplateVars,
): string {
  const command = payload ? buildLaunchCommand(payload.logs) : null;
  if (command?.kind === 'recorded') {
    return [
      '',
      '',
      '## Recorded Launch Command',
      `Exact environment and process commands recorded by srtctl in \`${command.file}\`:`,
      '',
      '```bash',
      command.script,
      '```',
    ].join('\n');
  }
  if (command?.kind === 'engine-args') {
    return [
      '',
      '',
      '## Recorded Engine Startup Arguments',
      `Startup arguments printed by ${command.engine} in \`${command.file}\`:`,
      '',
      '```json',
      command.text,
      '```',
    ].join('\n');
  }
  if (!vars.is_unofficial) {
    const fetchHint = vars.reproduce_api_url
      ? ` You can also query \`${vars.reproduce_api_url}\` for any stored launch artifacts or config files.`
      : '';
    return [
      '',
      '',
      '## Launch Command',
      `No recorded launch command was attached when these instructions were generated.${fetchHint} Construct the \`${point.framework ?? 'serving engine'}\` launch command from the stored configuration JSON below.`,
    ].join('\n');
  }
  return '';
}

function renderConfigFilesSection(payload: ReproducePayload | null): string {
  const configFiles = payload?.logs?.config_files ?? [];
  if (configFiles.length === 0) return '';
  const blocks = configFiles.map((file) => {
    const lang = configFenceLang(file.file);
    return [`### ${file.file}`, '', `\`\`\`${lang}`, file.text, '```'].join('\n');
  });
  return `\n\n## Saved Config Files\n\n${blocks.join('\n\n')}`;
}

function renderAgentSteps(vars: AgentDeployTemplateVars): string {
  const envChecks = [
    'GPU SKU',
    'chip count',
    'interconnect/node topology',
    vars.driver_version ? `driver version ${vars.driver_version}` : 'driver version',
    vars.cuda_version ? `CUDA version ${vars.cuda_version}` : 'CUDA version',
    'container runtime',
  ].join(', ');
  const hardwareTarget = [
    vars.hardware,
    vars.physical_chips ? `with ${vars.physical_chips} chips` : null,
  ]
    .filter(Boolean)
    .join(' ');
  const step1 = `1. Inspect the target environment (${envChecks}) and confirm it satisfies ${hardwareTarget || 'the hardware and chip count above'}; flag any mismatch before deploying.`;

  const frameworkRef = [vars.framework, vars.framework_version].filter(Boolean).join(' ');
  const pullTarget = vars.container_image
    ? `Pull container image \`${vars.container_image}\`${frameworkRef ? ` (matching ${frameworkRef})` : ''}`
    : `Pull the container image${frameworkRef ? ` matching ${frameworkRef}` : ' for the target framework'}`;
  const modelRef = vars.model ? ` for \`${vars.model}\`` : '';
  const step2 = `2. ${pullTarget} and verify model weights${modelRef} are available locally or via Hugging Face.`;

  const deployQualifiers = [
    vars.precision ? `precision \`${vars.precision}\`` : null,
    `deployment mode \`${vars.deployment_mode}\``,
    vars.parallelism_config ? `target parallelism \`${vars.parallelism_config}\`` : null,
  ].filter(Boolean);
  const preserveExtras = [
    vars.speculative_decoding ? `speculative decoding (\`${vars.speculative_decoding}\`)` : null,
    vars.kv_offloading ? `KV offloading (\`${vars.kv_offloading}\`)` : null,
    vars.router ? `router (\`${vars.router}\`)` : null,
  ].filter(Boolean);
  const preserveSuffix = preserveExtras.length > 0 ? `, ${preserveExtras.join(', ')},` : '';
  const step3 = `3. Deploy the serving stack with ${deployQualifiers.join(', ')} using the launch command, engine arguments, and config files above. Adapt only cluster-specific paths, hostnames/IPs, ports, and scheduler wrappers (Docker/Slurm/Kubernetes) while keeping parallelism, precision${preserveSuffix} and serving flags identical.`;

  const workloadSuffix = vars.workload ? ` matching workload \`${vars.workload}\`` : '';
  const step4 = `4. Wait for server readiness/health checks to pass and run a smoke-test completion request${workloadSuffix} at concurrency \`${vars.concurrency}\` to confirm the deployment serves normally.`;

  return [step1, step2, step3, step4].join('\n');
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
    null;
  const osAndPython =
    [
      envMap.get('os'),
      envMap.get('python_version') ? `Python ${envMap.get('python_version')}` : null,
    ]
      .filter(Boolean)
      .join(' / ') || null;
  const nodesAndGpus =
    [
      envMap.get('nodes') ? `${envMap.get('nodes')} nodes` : null,
      envMap.get('gpus') ? `${envMap.get('gpus')} GPUs` : null,
    ]
      .filter(Boolean)
      .join(', ') || null;
  const recipe = envMap.get('recipe');
  const srtctlVersion = envMap.get('srtctl_version');
  const srtctlRecipe =
    recipe && srtctlVersion
      ? `${recipe} (srtctl ${srtctlVersion})`
      : (recipe ?? (srtctlVersion ? `srtctl ${srtctlVersion}` : null));

  return {
    benchmark_id: persistedId === null ? 'Unofficial run' : `#${persistedId}`,
    is_unofficial: persistedId === null,
    date: point.actualDate ?? point.date ?? null,
    model: point.model ?? null,
    hardware: hardwareLabel || point.hw || null,
    gpu_model: envMap.get('gpu_model') ?? envMap.get('gpu_sku') ?? null,
    framework: point.framework ?? null,
    framework_version: frameworkVersion,
    precision: point.precision ? point.precision.toUpperCase() : null,
    workload: workloadLabel(point),
    concurrency: String(point.conc),
    deployment_mode: deploymentMode(point),
    physical_chips: chips === undefined ? null : String(chips),
    parallelism_config: formatParallelismConfig(config.topology),
    speculative_decoding: formatSpeculativeDecoding(point),
    kv_offloading: formatKvOffloading(point),
    router: envMap.get('router') ?? null,
    container_image: envMap.get('launched_container') ?? envMap.get('container_image') ?? null,
    driver_version: envMap.get('driver_version') ?? null,
    cuda_version: envMap.get('cuda_version') ?? null,
    nccl_version: envMap.get('nccl_version') ?? null,
    os_and_python: osAndPython,
    nodes_and_gpus: nodesAndGpus,
    srtctl_recipe: srtctlRecipe,
    inferencex_commit: envMap.get('inferencex_commit') ?? null,
    workflow_run_url: envMap.get('workflow_run') ?? null,
    reproduce_api_url:
      persistedId !== null && origin
        ? `${origin.replace(/\/+$/u, '')}/api/v1/reproduce?id=${persistedId}`
        : null,
    stored_config_json: JSON.stringify(config, null, 2),
  };
}

/**
 * Render the standard agent deployment template with per-point variables substituted and
 * conditional sections/rows included only when recorded. Works for both official persisted
 * results and unofficial run overlays.
 */
export function buildAgentDeployInstructions(input: BuildAgentDeployInstructionsInput): string {
  const vars = extractAgentDeployTemplateVars(input);
  const hardwareDisplay =
    vars.hardware && vars.gpu_model && vars.gpu_model !== vars.hardware
      ? `${vars.hardware} (${vars.gpu_model})`
      : (vars.hardware ?? vars.gpu_model);
  const frameworkDisplay =
    vars.framework && vars.framework_version
      ? `${vars.framework} (${vars.framework_version})`
      : (vars.framework ?? vars.framework_version);

  const targetConfigLines = formatBullets([
    ['Benchmark ID', vars.benchmark_id],
    ['Date', vars.date],
    ['Model', vars.model],
    ['Hardware', hardwareDisplay],
    ['Framework', frameworkDisplay],
    ['Precision', vars.precision],
    ['Workload', vars.workload],
    ['Target Concurrency', vars.concurrency],
    ['Deployment Mode', vars.deployment_mode],
    ['Physical Chips', vars.physical_chips],
    ['Target Parallelism Config', vars.parallelism_config],
    ['Speculative Decoding', vars.speculative_decoding],
    ['KV Offloading', vars.kv_offloading],
    ['Router', vars.router],
  ]);

  const runtimeLines = formatBullets([
    ['Container Image', vars.container_image],
    ['Driver Version', vars.driver_version],
    ['CUDA Version', vars.cuda_version],
    ['NCCL Version', vars.nccl_version],
    ['OS / Python', vars.os_and_python],
    ['Cluster Resources', vars.nodes_and_gpus],
    ['srtctl Recipe', vars.srtctl_recipe],
    ['InferenceX Commit', vars.inferencex_commit],
    ['Workflow Run', vars.workflow_run_url],
    ['Reproduce API', vars.reproduce_api_url],
  ]);

  const slots: Record<string, string> = {
    unofficial_note: vars.is_unofficial
      ? '\n\n> Note: This point is from an unofficial run overlay (no launch logs are stored in InferenceX). Use the configuration and workflow run details below to construct the launch command.'
      : '',
    target_config_lines: targetConfigLines,
    runtime_section: runtimeLines ? `\n\n## Runtime & Provenance\n${runtimeLines}` : '',
    launch_section: renderLaunchSection(input.point, input.payload ?? null, vars),
    config_files_section: renderConfigFilesSection(input.payload ?? null),
    stored_config_json: vars.stored_config_json,
    agent_steps: renderAgentSteps(vars),
  };

  return AGENT_DEPLOY_TEMPLATE.replaceAll(
    /\{\{(?<key>\w+)\}\}/gu,
    (_match, key: string) => slots[key] ?? '',
  );
}
