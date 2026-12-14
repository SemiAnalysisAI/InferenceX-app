/**
 * Synthetic vendor submissions for tests. `ascend950prBundle` rebuilds, from the committed
 * Ascend 950PR snapshot, the run.json fields that snapshot was projected from, so the importer
 * can be checked against the original output field by field.
 */

import type { Json } from './bundle';
import preview from './preview-ascend950pr.json';
import { sha256Hex, type PreviewManifest, type PreviewRun } from './vendor-preview';

const encoder = new TextEncoder();

export function runJson(run: PreviewRun, plan: Json, hardwareLabel: string): Json {
  const results = run.results!;
  const latencies = results.latencies ?? [];
  const clipSeconds = (run.videoSecondsPerHour! * run.wallSeconds!) / 3600 / latencies.length;
  return {
    status: run.status,
    started_at: run.observedAt,
    plan_sha256: results.workloadHash,
    plan,
    configuration: {
      hardware_label: hardwareLabel,
      runtime: results.engine,
      runtime_revision: run.runtime,
      optimizations: results.optimizations ?? [],
    },
    serving: {
      mode: 'closed_loop',
      client_ready_latency_seconds: { p50: results.clientP50 ?? null },
    },
    measurement: {
      concurrency: run.concurrency,
      boundary: 'submit_to_downloaded_media',
      wall_seconds: run.wallSeconds,
    },
    summary: {
      valid: run.valid,
      scheduled: run.scheduled,
      completed: run.completed,
      failed: run.failed,
      not_started: results.notStarted,
    },
    records: [
      {
        phase: 'warmup',
        status: 'succeeded',
        attempted: true,
        submit_to_media_seconds: results.warmupSeconds,
      },
      ...latencies.map((seconds) => ({
        phase: 'measurement',
        status: 'succeeded',
        attempted: true,
        submit_to_media_seconds: seconds,
        media: { valid: true, video: { duration_seconds: clipSeconds } },
      })),
    ],
  };
}

export interface Submission {
  manifest: PreviewManifest;
  files: Map<string, Uint8Array>;
}

/** The 950PR results as a manifest submission, one `<chips>/run.json` per chip count. */
export function ascend950prBundle(): Submission {
  const plan = (JSON.parse(preview.workloadKey) as { plan: Json }).plan;
  const files = new Map<string, Uint8Array>();
  const runs = (preview.runs as PreviewRun[]).map((run) => {
    const path = `${run.participating}/run.json`;
    const bytes = encoder.encode(
      JSON.stringify(runJson(run, plan, `Ascend 950PR x${run.participating} / BF16`)),
    );
    files.set(path, bytes);
    const commandPath = `${run.participating}/server_command.txt`;
    const command = encoder.encode(
      `vllm serve MiniMaxAI/MiniMax-H3 --omni --tensor-parallel-size ${run.participating}\n`,
    );
    files.set(commandPath, command);
    return {
      chip_count: run.participating!,
      run_json: path,
      run_json_sha256: sha256Hex(bytes),
      server_command: commandPath,
      server_command_sha256: sha256Hex(command),
    };
  });
  const evidence = encoder.encode('vendor log excerpt\n');
  files.set('evidence/notes.txt', evidence);
  return {
    files,
    manifest: {
      schema_version: 1,
      preview: true,
      id: 'huawei-ascend950pr-20261208',
      vendor: 'Huawei',
      hardware: { sku: 'ascend950pr', interconnect: 'UB' },
      precision: 'bf16',
      engine: {
        name: 'vllm-omni',
        repo: 'https://github.com/vllm-project/vllm-omni',
        revision: preview.runs[0].runtime,
      },
      model: {
        id: 'MiniMaxAI/MiniMax-H3',
        revision: (plan as { model_revision: string }).model_revision,
      },
      workload: {
        id: 'h3-v2.yaml/release-v2',
        frozen_spec_sha256: preview.runs[0].results.workloadHash,
      },
      runs,
      evidence: [{ path: 'evidence/notes.txt', sha256: sha256Hex(evidence) }],
      contact: 'Vendor performance team',
      submitted_at: '2026-12-08T18:00:00Z',
    },
  };
}

export const reader = (files: Map<string, Uint8Array>) => (path: string) =>
  Promise.resolve(files.get(path) ?? null);
