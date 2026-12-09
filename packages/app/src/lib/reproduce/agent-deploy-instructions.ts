import type { InferenceData } from '@/components/inference/types';
import { isPersistedBenchmarkId } from '@/lib/benchmarks/benchmark-id';
import { getInferenceHardwareConfig } from '@/lib/benchmarks/inference-labels';
import { getDisplayLabel } from '@/lib/shared/utils';

import { buildLaunchCommand } from './launch-command';
import { buildReproduceConfig } from './reproduce-config';
import { buildReproduceEnvironment, type EnvironmentKey } from './reproduce-environment';
import type { ReproducePayload } from './reproduce-payload';

const ENV_LABELS: Record<EnvironmentKey, string> = {
  gpu_sku: 'GPU SKU',
  gpu_model: 'GPU model',
  container_image: 'Container image',
  launched_container: 'Launched container',
  framework: 'Framework',
  framework_build: 'Framework build',
  framework_commit: 'Framework commit (from image tag)',
  tensorrt_llm_version: 'TensorRT-LLM version',
  nccl_version: 'NCCL version',
  cuda_version: 'CUDA version',
  driver_version: 'Driver version',
  python_version: 'Python version',
  os: 'OS',
  router: 'Router',
  kv_offload_backend: 'KV offload backend',
  nodes: 'Nodes',
  gpus: 'GPUs',
  cpu: 'CPU',
  srtctl_version: 'srtctl version',
  recipe: 'srtctl recipe',
  inferencex_commit: 'InferenceX commit',
  workflow_run: 'Workflow Run',
};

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

function configFenceLang(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.yaml') || lower.endsWith('.yml')) return 'yaml';
  if (lower.endsWith('.toml')) return 'toml';
  if (lower.endsWith('.sh') || lower.endsWith('.bash')) return 'bash';
  return '';
}

/**
 * Build a self-contained Markdown prompt an AI coding or infrastructure agent can follow
 * to deploy the serving stack matching a clicked InferenceX benchmark point. Works for
 * both official persisted results (enriched with `/api/v1/reproduce` logs when loaded)
 * and unofficial run overlays.
 */
export function buildAgentDeployInstructions({
  point,
  payload = null,
  origin,
}: BuildAgentDeployInstructionsInput): string {
  const persistedId = isPersistedBenchmarkId(point.id) ? point.id : null;
  const hardwareLabel = getDisplayLabel(
    getInferenceHardwareConfig(String(point.hwKey), point.model, [point]),
  );
  const config = buildReproduceConfig(point);
  const environment = buildReproduceEnvironment(point, payload).filter(
    (row): row is typeof row & { value: string } => row.value !== null,
  );
  const command = payload ? buildLaunchCommand(payload.logs) : null;
  const workload = workloadLabel(point);
  const chips = point.physicalChips ?? point.tp;
  const reproduceApiUrl =
    persistedId !== null && origin
      ? `${origin.replace(/\/+$/u, '')}/api/v1/reproduce?id=${persistedId}`
      : null;

  const sections: string[] = [];

  const introLines = [
    '# Deploy InferenceX Benchmark Configuration',
    '',
    'Deploy the inference serving stack matching this SemiAnalysis InferenceX benchmark data point.',
  ];
  if (persistedId === null) {
    introLines.push(
      '',
      '> Note: This point is from an unofficial run overlay (no launch logs are stored in InferenceX). Use the configuration and workflow run details below to construct the launch command.',
    );
  }
  sections.push(introLines.join('\n'));

  const summaryRows: [string, string | number | undefined | null][] = [
    ['Benchmark ID', persistedId === null ? 'Unofficial run' : `#${persistedId}`],
    ['Date', point.actualDate ?? point.date],
    ['Model', point.model],
    ['Hardware', hardwareLabel || point.hw],
    ['Framework', point.framework],
    ['Precision', point.precision ? point.precision.toUpperCase() : undefined],
    ['Workload', workload],
    ['Concurrency', point.conc],
    ['Deployment', chips ? `${deploymentMode(point)} (${chips} chips)` : deploymentMode(point)],
    ['Speculative decoding', point.spec_decoding],
    ['Speculative algorithm', point.spec_algorithm],
    ['Speculative draft model', point.spec_draft_model],
    ['KV offloading', point.kv_offloading],
    ['Offload mode', point.offload_mode],
    ['KV P2P transfer', point.kv_p2p_transfer],
    ['Reproduce API', reproduceApiUrl],
  ];

  sections.push(
    [
      '## Target Configuration',
      ...summaryRows
        .filter(([, value]) => value !== undefined && value !== null && value !== '')
        .map(([label, value]) => `- ${label}: ${value}`),
    ].join('\n'),
  );

  if (environment.length > 0) {
    sections.push(
      [
        '## Environment & Provenance',
        ...environment.map((row) => `- ${ENV_LABELS[row.key]}: ${row.value}`),
      ].join('\n'),
    );
  }

  if (command?.kind === 'recorded') {
    sections.push(
      [
        '## Recorded Launch Command',
        `Exact environment and process commands recorded by srtctl in \`${command.file}\`:`,
        '',
        '```bash',
        command.script,
        '```',
      ].join('\n'),
    );
  } else if (command?.kind === 'engine-args') {
    sections.push(
      [
        '## Recorded Engine Startup Arguments',
        `Startup arguments printed by ${command.engine} in \`${command.file}\`:`,
        '',
        '```json',
        command.text,
        '```',
      ].join('\n'),
    );
  } else if (persistedId !== null) {
    const fetchHint = reproduceApiUrl
      ? ` You can also query \`${reproduceApiUrl}\` for any stored launch artifacts or config files.`
      : '';
    sections.push(
      [
        '## Launch Command',
        `No recorded launch command was attached when these instructions were generated.${fetchHint} Construct the \`${point.framework ?? 'serving engine'}\` launch command from the stored configuration JSON below.`,
      ].join('\n'),
    );
  }

  const configFiles = payload?.logs?.config_files ?? [];
  if (configFiles.length > 0) {
    const fileBlocks = configFiles.map((file) => {
      const lang = configFenceLang(file.file);
      return [`### ${file.file}`, '', `\`\`\`${lang}`, file.text, '```'].join('\n');
    });
    sections.push(['## Saved Config Files', ...fileBlocks].join('\n\n'));
  }

  sections.push(
    ['## Stored Configuration (JSON)', '```json', JSON.stringify(config, null, 2), '```'].join(
      '\n',
    ),
    [
      '## Agent Instructions',
      '1. Inspect the target environment (GPU SKU, GPU count, interconnect/node topology, driver/CUDA version, and container runtime) and verify it matches the hardware and chip count above; flag any mismatch before deploying.',
      '2. Pull the container image above (or match the exact framework version/commit) and confirm the model weights are available locally or accessible via Hugging Face.',
      '3. Deploy the serving stack using the recorded launch command, engine arguments, and config files above. Adapt only cluster-specific paths, hostnames/IPs, ports, and scheduler wrappers (Docker/Slurm/Kubernetes) while keeping parallelism (TP/EP/PP/DP/disaggregation), precision, speculative decoding, router, and KV-offload settings identical.',
      '4. Wait for server readiness/health checks to pass and run a smoke-test completion request to verify the endpoint responds normally.',
    ].join('\n'),
  );

  return sections.join('\n\n');
}
