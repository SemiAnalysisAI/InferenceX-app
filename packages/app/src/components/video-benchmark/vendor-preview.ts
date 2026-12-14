/**
 * Vendor preview submissions: a vendor-run H3 bundle described by a `manifest.json`, validated
 * and projected into a reviewed snapshot that /vgx shows as an Official Preview. Nothing here
 * reads a database or writes History; `scripts/build-video-preview.ts` drives it from disk.
 * See docs/videogenx-previews.md.
 */

import { createHash } from 'node:crypto';

import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';

import { at, generationDuration, number, rows, text, type Json } from './bundle';
import type { VideoHistoryObservation } from './history';
import { RESULTS_HARDWARE } from './points';
import { resultsEvidence } from './results-evidence';
import { latencyValue, measurementInfo, workloadInfo } from './tradeoff';

export const PREVIEW_MANIFEST_VERSION = 1;
export const PREVIEW_SNAPSHOT_VERSION = 1;

export interface PreviewManifest {
  schema_version: 1;
  preview: true;
  id: string;
  vendor: string;
  hardware: { sku: string; interconnect?: string };
  precision: string;
  engine: { name: string; repo: string; revision: string };
  model: { id: string; revision: string };
  workload: { id: string; frozen_spec_sha256: string };
  runs: {
    chip_count: number;
    run_json: string;
    run_json_sha256: string;
    /** The complete engine launch command; checked and hashed, never published. */
    server_command: string;
    server_command_sha256: string;
  }[];
  evidence: { path: string; sha256: string }[];
  contact: string;
  submitted_at: string;
}

/** One chip count's projected observation; the snapshot holds its workload once. */
export type PreviewRun = Omit<VideoHistoryObservation, 'workload' | 'workloadKey'> & {
  observedAt: string | null;
};

/**
 * What a reviewer commits. Only History fields and public identity are kept: no contact,
 * hosts, paths or raw records. The original Ascend 950PR snapshot predates the manifest and
 * carries only `workload`, `workloadKey` and `runs`; the registry supplies the rest for it.
 */
export interface PreviewSnapshot {
  schemaVersion: typeof PREVIEW_SNAPSHOT_VERSION;
  id: string;
  vendor: string;
  hardwareKey: string;
  precision: string;
  engine: { name: string; repo: string; revision: string };
  model: { id: string; revision: string };
  workloadId: string;
  frozenSpecSha256: string;
  submittedAt: string;
  workload: string;
  workloadKey: string;
  runs: PreviewRun[];
}

/**
 * Frozen release sets a preview may run, by `workload.id`, with each set's `plan_sha256`. A
 * preview of any other set has no official cells to sit beside. Add a set here when InferenceX
 * freezes it in video-generation/specs/.
 */
export const KNOWN_WORKLOADS: Readonly<Record<string, string>> = {
  'h3.yaml/release-v1': '83d0bee3463cd6fa2ea3bdc58453ba1e4eeb85e05b4a541edc0ccfa88235d082',
  'h3-v2.yaml/release-v1': 'a5c800f14c801c74ff6902bdefcfa008d95fbcf98abe3b4920c7e525a4dba457',
  'h3-v2.yaml/release-v2': '2622ec83b24a841719992780607bf075efd31c2159df3ffb8b52f6acd85e193e',
  'wan22.yaml/release-v1': 'd1f6d1d429e123c0b717f347510d4b72bb00b2d8fc839104ad6bef5033a52016',
  'wan22-v2.yaml/release-v1': '87d8a2c9e3111ebbe404a7310c10dfcc66a9f145176fe0d91229653733e98005',
};

const MANIFEST_KEYS = [
  'schema_version',
  'preview',
  'id',
  'vendor',
  'hardware',
  'precision',
  'engine',
  'model',
  'workload',
  'runs',
  'evidence',
  'contact',
  'submitted_at',
];

/**
 * Paths of object keys repeated within one object. `JSON.parse` keeps the last value, so a
 * document with a repeated key could read differently to another parser.
 */
export function duplicateKeys(source: string): string[] {
  const found: string[] = [];
  let i = 0;
  const ws = () => {
    while (i < source.length && ' \t\n\r'.includes(source[i])) i++;
  };
  const string = () => {
    const start = i;
    i++;
    while (i < source.length && source[i] !== '"') i += source[i] === '\\' ? 2 : 1;
    i++;
    return JSON.parse(source.slice(start, i)) as string;
  };
  const value = (path: string): void => {
    ws();
    const c = source[i];
    if (c === '{') {
      i++;
      const keys = new Set<string>();
      ws();
      if (source[i] === '}') return void i++;
      for (;;) {
        ws();
        const key = string();
        const keyPath = `${path}.${key}`;
        if (keys.has(key)) found.push(keyPath);
        keys.add(key);
        ws();
        i++; // ':'
        value(keyPath);
        ws();
        if (source[i++] === '}') return;
      }
    }
    if (c === '[') {
      i++;
      ws();
      if (source[i] === ']') return void i++;
      for (let n = 0; ; n++) {
        value(`${path}[${n}]`);
        ws();
        if (source[i++] === ']') return;
      }
    }
    if (c === '"') return void string();
    while (i < source.length && !',}] \t\n\r'.includes(source[i])) i++;
  };
  value('$');
  return found;
}

const SHA256 = /^[0-9a-f]{64}$/u;
const SERVER_COMMAND_LIMIT = 64 * 1024;
const GIT_SHA = /^[0-9a-f]{40}$/u;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/u;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

/** A relative path inside the submission folder: no absolute, `..`, backslash or empty segment. */
export function relativePath(path: unknown): path is string {
  return (
    str(path) &&
    !path.startsWith('/') &&
    !path.includes('\\') &&
    path.split('/').every((part) => part !== '' && part !== '.' && part !== '..')
  );
}

/** Every problem with the manifest's shape, so a vendor sees them all in one pass. */
export function manifestErrors(input: unknown): string[] {
  const errors: string[] = [];
  const need = (ok: boolean, message: string) => {
    if (!ok) errors.push(message);
  };
  if (!isObject(input)) return ['manifest.json must be a JSON object'];
  const m = input;
  for (const key of Object.keys(m).filter((k) => !MANIFEST_KEYS.includes(k)))
    errors.push(`unknown manifest key ${JSON.stringify(key)}`);
  need(m.schema_version === PREVIEW_MANIFEST_VERSION, 'schema_version must be 1');
  need(m.preview === true, 'preview must be true');
  need(
    str(m.id) && SLUG.test(m.id),
    'id must be a lowercase slug such as huawei-ascend950pr-20261208',
  );
  need(str(m.vendor), 'vendor is required');
  const hardware = isObject(m.hardware) ? m.hardware : {};
  need(
    str(hardware.sku) && Object.hasOwn(HW_REGISTRY, hardware.sku),
    `hardware.sku must be an HW_REGISTRY key (got ${JSON.stringify(hardware.sku)})`,
  );
  need(
    str(hardware.sku) && (RESULTS_HARDWARE as readonly string[]).includes(hardware.sku),
    `hardware.sku ${JSON.stringify(hardware.sku)} is not in RESULTS_HARDWARE, so /vgx would not chart it`,
  );
  need(
    hardware.interconnect === undefined || str(hardware.interconnect),
    'hardware.interconnect must be a string when present',
  );
  need(
    str(m.precision) && /^[a-z0-9_]+$/u.test(m.precision),
    'precision must be lowercase, e.g. bf16',
  );
  const engine = isObject(m.engine) ? m.engine : {};
  need(str(engine.name), 'engine.name is required');
  need(str(engine.repo), 'engine.repo is required');
  need(
    str(engine.revision) && GIT_SHA.test(engine.revision),
    'engine.revision must be a 40-hex commit',
  );
  const model = isObject(m.model) ? m.model : {};
  need(str(model.id), 'model.id is required');
  need(str(model.revision), 'model.revision is required');
  const workload = isObject(m.workload) ? m.workload : {};
  need(
    str(workload.id) && /^[\w.-]+\.ya?ml\/[\w.-]+$/u.test(workload.id),
    'workload.id must be "<spec file>/<release set>", e.g. h3-v2.yaml/release-v2',
  );
  need(
    str(workload.frozen_spec_sha256) && SHA256.test(workload.frozen_spec_sha256),
    'workload.frozen_spec_sha256 must be a sha256',
  );
  if (str(workload.id) && /^[\w.-]+\.ya?ml\/[\w.-]+$/u.test(workload.id)) {
    const frozen = KNOWN_WORKLOADS[workload.id];
    if (frozen === undefined)
      errors.push(
        `workload.id ${workload.id} is not a frozen release set (${Object.keys(KNOWN_WORKLOADS).join(', ')})`,
      );
    else if (workload.frozen_spec_sha256 !== frozen)
      errors.push(`workload.frozen_spec_sha256 is not the plan_sha256 of ${workload.id}`);
  }
  if (!Array.isArray(m.runs) || m.runs.length === 0) errors.push('runs must list at least one run');
  else {
    const chips = new Set<number>();
    m.runs.forEach((run, i) => {
      if (!isObject(run)) return errors.push(`runs[${i}] must be an object`);
      const count = run.chip_count;
      need(
        Number.isSafeInteger(count) && (count as number) >= 1,
        `runs[${i}].chip_count must be a whole number ≥ 1`,
      );
      need(!chips.has(count as number), `runs[${i}].chip_count ${count} is listed twice`);
      chips.add(count as number);
      need(
        relativePath(run.run_json),
        `runs[${i}].run_json must be a relative path inside the folder`,
      );
      need(
        !relativePath(run.run_json) || run.run_json === `${count}/run.json`,
        `runs[${i}].run_json must be "${count}/run.json"`,
      );
      need(
        run.server_command === `${count}/server_command.txt`,
        `runs[${i}].server_command must be "${count}/server_command.txt"`,
      );
      need(
        str(run.server_command_sha256) && SHA256.test(run.server_command_sha256),
        `runs[${i}].server_command_sha256 must be a sha256`,
      );
      need(
        str(run.run_json_sha256) && SHA256.test(run.run_json_sha256),
        `runs[${i}].run_json_sha256 must be a sha256`,
      );
    });
  }
  if (Array.isArray(m.evidence))
    m.evidence.forEach((item, i) => {
      need(
        isObject(item) && relativePath(item.path),
        `evidence[${i}].path must be a relative path`,
      );
      need(
        isObject(item) && str(item.sha256) && SHA256.test(item.sha256),
        `evidence[${i}].sha256 must be a sha256`,
      );
    });
  else errors.push('evidence must be an array (it may be empty)');
  need(str(m.contact), 'contact is required (it is never published)');
  need(
    !str(m.contact) || !/[^@\s]+@[^@\s]+\.[A-Za-z]{2,}/u.test(m.contact),
    'contact must be a team or GitHub handle, not an email address',
  );
  need(
    str(m.submitted_at) && ISO.test(m.submitted_at) && !Number.isNaN(Date.parse(m.submitted_at)),
    'submitted_at must be ISO 8601 with a UTC offset',
  );
  return errors;
}

export const sha256Hex = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

/**
 * Project one vendor `run.json` exactly as the Ascend 950PR import always did: the client
 * records are read as a sealed cell's would be, then marked unverified because no InferenceX
 * CI run sealed them. Throws with the reason a run cannot be a preview point.
 */
export function projectPreviewRun(
  raw: Uint8Array,
  chips: number,
  hardwareKey: string,
  expectedPrecision?: string,
): { run: PreviewRun; workload: string; workloadKey: string; sha256: string } {
  // The point names the run document as received, so a reader holding the bundle can match it.
  const sha256 = sha256Hex(raw);
  const run = JSON.parse(new TextDecoder().decode(raw)) as Json;
  const label = /^(?<name>.+) x(?<chips>\d+) \/ (?<precision>\w+)$/u.exec(
    text(at(run, 'configuration', 'hardware_label')),
  )?.groups;
  if (Number(label?.chips) !== chips)
    throw new Error(`${chips}-chip run.json declares "${label?.chips ?? 'no'}" chips`);
  const precision = label!.precision.toLowerCase();
  if (expectedPrecision !== undefined && precision !== expectedPrecision)
    throw new Error(
      `${chips}-chip run.json is ${precision}, the manifest says ${expectedPrecision}`,
    );
  const measurement = at(run, 'measurement');
  const boundary = at(measurement, 'boundary');
  const mode = at(run, 'serving', 'mode');
  const complete = at(run, 'status') === 'complete';
  const metrics = measurementInfo(at(run, 'records'), at(run, 'summary'), measurement, complete);
  const info = workloadInfo(at(run, 'plan'), sha256, { boundary, mode, server: {} });
  if (!complete)
    throw new Error(`${chips}-chip run.json status is "${text(at(run, 'status'))}", not complete`);
  if (mode !== 'closed_loop')
    throw new Error(`${chips}-chip run.json serving.mode is not closed_loop`);
  if (boundary !== 'submit_to_downloaded_media')
    throw new Error(
      `${chips}-chip run.json measurement.boundary is not submit_to_downloaded_media`,
    );
  if (!info.completeWorkload)
    throw new Error(`${chips}-chip run.json plan is not a complete workload`);
  const point = { latencies: metrics.latencies, medianSeconds: null };
  const evidence = resultsEvidence(
    { manifestSha256: sha256, documents: new Map() },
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
  return {
    sha256,
    workload: info.workloadLabel,
    workloadKey: info.group,
    run: {
      observedAt: text(at(run, 'started_at')) || null,
      // No InferenceX CI run sealed this cell, so it has no manifest either.
      results: { ...evidence, verified: false, manifestHash: '', precision },
      id: `${sha256}:c1`,
      cell: 'c1',
      hardware: HW_REGISTRY[hardwareKey].label,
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
    },
  };
}

/** Strings that must never reach a committed snapshot. Prompts and hashes are allowed. */
const PRIVATE_PATTERNS: [string, RegExp][] = [
  [
    'absolute path',
    /(?:^|[\s"'(])\/(?:home|root|mnt|data|scratch|tmp|opt|var|nfs|lustre|Users)\//u,
  ],
  ['IPv4 address', /\b(?:\d{1,3}\.){3}\d{1,3}\b/u],
  ['email address', /[\w.+-]+@[\w-]+\.[\w.-]+/u],
  ['internal hostname', /\b[\w-]+\.(?:internal|local|lan|corp|cluster)\b/u],
  ['URL with credentials', /\/\/[^/\s:@]+:[^/\s@]+@/u],
];

/** Each leak found in the snapshot as `<pattern> at <json path>`. */
export function privateFieldLeaks(value: unknown, path = '$', contact?: string): string[] {
  if (typeof value === 'string') {
    const leaks = PRIVATE_PATTERNS.filter(([, re]) => re.test(value)).map(
      ([name]) => `${name} at ${path}`,
    );
    if (contact && value.includes(contact)) leaks.push(`submitter contact at ${path}`);
    return leaks;
  }
  if (Array.isArray(value))
    return value.flatMap((item, i) => privateFieldLeaks(item, `${path}[${i}]`, contact));
  if (isObject(value))
    return Object.entries(value).flatMap(([key, item]) =>
      privateFieldLeaks(item, `${path}.${key}`, contact),
    );
  return [];
}

export interface PreviewImport {
  snapshot: PreviewSnapshot;
  warnings: string[];
}

/**
 * Validate a submission folder and build its snapshot. `read` returns a file's bytes by its
 * manifest-relative path, or null when it is missing. Throws one error listing every problem.
 */
export async function importPreview(
  manifestInput: unknown,
  read: (path: string) => Promise<Uint8Array | null>,
  /** Every file in the folder, relative; when given, any file the manifest does not list fails. */
  present?: string[],
): Promise<PreviewImport> {
  const errors = manifestErrors(manifestInput);
  if (errors.length > 0) throw new Error(`Invalid manifest:\n- ${errors.join('\n- ')}`);
  const m = manifestInput as PreviewManifest;
  const warnings: string[] = [];
  const problems: string[] = [];
  for (const item of m.evidence) {
    const bytes = await read(item.path);
    if (bytes === null) problems.push(`evidence ${item.path} is missing`);
    else if (sha256Hex(bytes) !== item.sha256)
      problems.push(`evidence ${item.path} sha256 does not match`);
  }
  if (present) {
    const listed = new Set([
      'manifest.json',
      ...m.runs.map((r) => r.run_json),
      ...m.runs.map((r) => r.server_command),
      ...m.evidence.map((e) => e.path),
    ]);
    for (const path of present.toSorted())
      if (!listed.has(path)) problems.push(`${path} is not listed in the manifest`);
  }
  const runs: PreviewRun[] = [];
  const workloads = new Map<string, string>();
  for (const entry of m.runs.toSorted((a, b) => a.chip_count - b.chip_count)) {
    const command = await read(entry.server_command);
    if (command === null) problems.push(`${entry.server_command} is missing`);
    else if (sha256Hex(command) !== entry.server_command_sha256)
      problems.push(`${entry.server_command} sha256 does not match the manifest`);
    else if (command.byteLength > SERVER_COMMAND_LIMIT)
      problems.push(`${entry.server_command} is over 64 KiB`);
    else {
      let decoded: string | null = null;
      try {
        decoded = new TextDecoder('utf-8', { fatal: true }).decode(command);
      } catch {
        problems.push(`${entry.server_command} is not UTF-8 text`);
      }
      if (decoded !== null && decoded.trim() === '')
        problems.push(`${entry.server_command} is empty`);
      // Never published, so private values only warn: the raw bundle must stay private.
      else if (decoded !== null)
        for (const leak of privateFieldLeaks(
          // Loopback and bind-all addresses name no machine.
          decoded.replaceAll(/\b(?:127(?:\.\d{1,3}){3}|0\.0\.0\.0)\b/gu, ''),
          entry.server_command,
        ))
          warnings.push(
            `${leak.replace(/ at .*$/u, '')} in ${entry.server_command}; keep the raw bundle private`,
          );
    }
    const raw = await read(entry.run_json);
    if (raw === null) {
      problems.push(`${entry.run_json} is missing`);
      continue;
    }
    if (sha256Hex(raw) !== entry.run_json_sha256) {
      problems.push(`${entry.run_json} sha256 does not match the manifest`);
      continue;
    }
    const repeated = duplicateKeys(new TextDecoder().decode(raw));
    if (repeated.length > 0) {
      problems.push(`${entry.run_json} repeats keys: ${repeated.join(', ')}`);
      continue;
    }
    try {
      const projected = projectPreviewRun(raw, entry.chip_count, m.hardware.sku, m.precision);
      const runJson = JSON.parse(new TextDecoder().decode(raw)) as Json;
      if (text(at(runJson, 'plan', 'model_id')) !== m.model.id)
        problems.push(
          `${entry.run_json} model ${text(at(runJson, 'plan', 'model_id'))} is not ${m.model.id}`,
        );
      if (text(at(runJson, 'plan', 'model_revision')) !== m.model.revision)
        problems.push(`${entry.run_json} model revision does not match the manifest`);
      const configuredModel =
        text(at(runJson, 'configuration', 'model_id')) ||
        text(at(runJson, 'configuration', 'model'));
      if (configuredModel && configuredModel !== m.model.id)
        problems.push(`${entry.run_json} configured model ${configuredModel} is not ${m.model.id}`);
      if (text(at(runJson, 'plan_sha256')) !== m.workload.frozen_spec_sha256)
        problems.push(`${entry.run_json} plan_sha256 does not match workload.frozen_spec_sha256`);
      if (projected.run.concurrency !== 1)
        problems.push(`${entry.run_json} ran at concurrency ${projected.run.concurrency}, not 1`);
      if (
        projected.run.valid !== projected.run.scheduled ||
        projected.run.samples !== projected.run.valid
      ) {
        const measured = rows(at(runJson, 'records')).filter(
          (r) => at(r, 'phase') === 'measurement',
        );
        const valid = measured.filter(
          (r) => at(r, 'status') === 'succeeded' && at(r, 'media', 'valid') === true,
        );
        const timed = valid.filter((r) => (number(at(r, 'submit_to_media_seconds')) ?? 0) > 0);
        problems.push(
          `${entry.run_json} has ${valid.length} valid clip records (${timed.length} timed) of ${projected.run.scheduled} scheduled, summary.valid ${projected.run.valid}; every clip must be valid and timed`,
        );
      }
      const contradicted = rows(at(runJson, 'records')).filter(
        (r) =>
          at(r, 'phase') === 'measurement' &&
          at(r, 'status') === 'succeeded' &&
          ((at(r, 'outcome') !== null && at(r, 'outcome') !== 'completed') ||
            at(r, 'error') !== null),
      ).length;
      if (contradicted > 0)
        problems.push(
          `${entry.run_json} has ${contradicted} succeeded clips with an error or an outcome other than completed`,
        );
      const configuredRevision = text(at(runJson, 'configuration', 'model_revision'));
      if (configuredRevision && configuredRevision !== m.model.revision)
        problems.push(`${entry.run_json} configuration.model_revision does not match the manifest`);
      if (projected.run.videoSecondsPerHour === null)
        problems.push(
          `${entry.run_json} has no throughput: each valid clip needs media.video.duration_seconds and the run measurement.wall_seconds`,
        );
      if (projected.run.runtime !== m.engine.revision)
        problems.push(`${entry.run_json} runtime_revision does not match engine.revision`);
      if (projected.run.results?.engine && projected.run.results.engine !== m.engine.name)
        warnings.push(
          `${entry.run_json} runtime "${projected.run.results.engine}" differs from engine.name "${m.engine.name}"`,
        );
      if (projected.run.samples < 10)
        warnings.push(
          `${entry.run_json} has ${projected.run.samples} timed clips, under the dashboard floor of 10`,
        );
      workloads.set(projected.workloadKey, projected.workload);
      runs.push(projected.run);
    } catch (error) {
      problems.push((error as Error).message);
    }
  }
  if (workloads.size > 1)
    problems.push(`runs span ${workloads.size} workloads; a preview holds one`);
  if (problems.length > 0)
    throw new Error(`Invalid submission ${m.id}:\n- ${problems.join('\n- ')}`);
  const [[workloadKey, workload]] = workloads;
  const snapshot: PreviewSnapshot = {
    schemaVersion: PREVIEW_SNAPSHOT_VERSION,
    id: m.id,
    vendor: m.vendor,
    hardwareKey: m.hardware.sku,
    precision: m.precision,
    engine: { name: m.engine.name, repo: m.engine.repo, revision: m.engine.revision },
    model: { id: m.model.id, revision: m.model.revision },
    workloadId: m.workload.id,
    frozenSpecSha256: m.workload.frozen_spec_sha256,
    submittedAt: m.submitted_at,
    workload,
    workloadKey,
    runs,
  };
  const leaks = privateFieldLeaks(snapshot, '$', m.contact);
  if (leaks.length > 0)
    throw new Error(`Snapshot ${m.id} would publish private data:\n- ${leaks.join('\n- ')}`);
  return { snapshot, warnings };
}
