/**
 * Rebuild src/components/video-benchmark/preview-ascend950pr.json from a vendor-run H3 bundle:
 * one folder per chip count, each holding the `run.json` the InferenceX video client wrote (no
 * new benchmark and no publication). Only the fields History projects are written, so the
 * vendor's hosts, paths and endpoints stay out of the repository.
 *
 * Usage, from packages/app (the formatter then folds the latency arrays):
 *   bun scripts/build-video-preview.ts <bundle-dir>
 *   bunx oxfmt --write src/components/video-benchmark/preview-ascend950pr.json
 */

import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';

import {
  at,
  generationDuration,
  number,
  text,
  type Json,
} from '../src/components/video-benchmark/bundle';
import type { VideoHistoryObservation } from '../src/components/video-benchmark/history';
import { resultsEvidence } from '../src/components/video-benchmark/results-evidence';
import {
  latencyValue,
  measurementInfo,
  workloadInfo,
} from '../src/components/video-benchmark/tradeoff';

const source = process.argv[2];
if (!source) throw new Error('Pass the bundle directory holding <chips>/run.json');
const output = resolve(
  import.meta.dirname,
  '..',
  'src',
  'components',
  'video-benchmark',
  'preview-ascend950pr.json',
);

const folders = await readdir(source);
const chipCounts = folders
  .filter((name) => /^[1-9]\d*$/u.test(name))
  .map(Number)
  .toSorted((a, b) => a - b);
type Run = Omit<VideoHistoryObservation, 'workload' | 'workloadKey'> & {
  observedAt: string | null;
};
const runs: Run[] = [];
// The four runs share one plan, so its 20 prompts are written once.
const workloads = new Map<string | null, string>();
for (const chips of chipCounts) {
  const raw = await readFile(resolve(source, String(chips), 'run.json'));
  // The point names the run document as received, so a reader holding the bundle can match it.
  const sha256 = createHash('sha256').update(raw).digest('hex');
  const run = JSON.parse(raw.toString('utf8')) as Json;
  const label = /^(?<name>.+) x(?<chips>\d+) \/ (?<precision>\w+)$/u.exec(
    text(at(run, 'configuration', 'hardware_label')),
  )?.groups;
  if (Number(label?.chips) !== chips)
    throw new Error(`${chips}/run.json declares "${label?.chips ?? 'no'}" chips`);
  const measurement = at(run, 'measurement');
  const boundary = at(measurement, 'boundary');
  const mode = at(run, 'serving', 'mode');
  const complete = at(run, 'status') === 'complete';
  const metrics = measurementInfo(at(run, 'records'), at(run, 'summary'), measurement, complete);
  const info = workloadInfo(at(run, 'plan'), sha256, { boundary, mode, server: {} });
  workloads.set(
    info.completeWorkload &&
      complete &&
      mode === 'closed_loop' &&
      boundary === 'submit_to_downloaded_media'
      ? info.group
      : null,
    info.workloadLabel,
  );
  const point = { latencies: complete ? metrics.latencies : [], medianSeconds: null };
  const evidence = resultsEvidence(
    { manifestSha256: sha256, documents: new Map() },
    // The client records are projected as a sealed cell's are.
    {
      id: 'c1',
      concurrency: 1,
      cell: { verified: true },
      run,
      job: null,
      power: null,
      spec: null,
      runPath: '',
    },
  );
  runs.push({
    observedAt: text(at(run, 'started_at')) || null,
    // No InferenceX CI run sealed this cell, so it has no manifest either.
    results: {
      ...evidence,
      verified: false,
      manifestHash: '',
      precision: label!.precision.toLowerCase(),
    },
    id: `${sha256}:c1`,
    cell: 'c1',
    hardware: HW_REGISTRY.ascend950pr.label,
    concurrency: number(at(measurement, 'concurrency')),
    runtime: text(at(run, 'configuration', 'runtime_revision')),
    model: info.model,
    status: text(at(run, 'status')),
    valid: metrics.valid,
    completed: metrics.completed,
    scheduled: metrics.scheduled,
    failed: metrics.failed,
    samples: point.latencies.length,
    p50: latencyValue(point, 'median'),
    p90: latencyValue(point, 'p90'),
    energyKj: null,
    participating: chips,
    allocated: null,
    replicas: null,
    wallSeconds: metrics.wall,
    videoSecondsPerHour: metrics.secondsRate,
    durationSeconds: generationDuration(at(run, 'plan', 'generation')),
    frameCount: number(at(run, 'plan', 'generation', 'frame_count')),
    avgPowerW: null,
    enforcedLimitW: null,
    // The client records no server launch, so the parallel split stays unrecorded.
    server: null,
  });
}
const [[workloadKey, workload] = [null, ''], ...others] = workloads;
if (workloadKey === null || others.length > 0)
  throw new Error(`Expected one complete workload under ${source}`);
await writeFile(output, `${JSON.stringify({ workload, workloadKey, runs }, null, 2)}\n`);
console.log(`Wrote ${runs.length} preview runs to ${output}`);
