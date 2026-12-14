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
import { MANIFEST_RULES, ruleErrors } from './manifest-rules';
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
  hardware: { sku: string; interconnect: string };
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

/** Frozen release sets a preview may run, by `workload.id`, with each set's `plan_sha256`. */
export const KNOWN_WORKLOADS: Readonly<Record<string, string>> = MANIFEST_RULES.known_workloads;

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

const SERVER_COMMAND_LIMIT = MANIFEST_RULES.server_command_max_bytes;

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

/**
 * Every problem with the manifest, so a vendor sees them all in one pass: the shared shape rules
 * of `previews/manifest-rules.json`, then what only the app can check (hardware keys, distinct
 * chip counts, the frozen workload hash and, given the folder name, the id).
 */
export function manifestErrors(input: unknown, folderName?: string): string[] {
  const errors = ruleErrors(MANIFEST_RULES.manifest, input);
  if (!isObject(input)) return errors;
  const m = input;
  const hardware = isObject(m.hardware) ? m.hardware : {};
  if (typeof hardware.sku === 'string' && hardware.sku) {
    if (!Object.hasOwn(HW_REGISTRY, hardware.sku))
      errors.push(
        `manifest.hardware.sku ${JSON.stringify(hardware.sku)} is not an HW_REGISTRY key`,
      );
    else if (!(RESULTS_HARDWARE as readonly string[]).includes(hardware.sku))
      errors.push(
        `manifest.hardware.sku ${JSON.stringify(hardware.sku)} is not in RESULTS_HARDWARE, so /vgx would not chart it`,
      );
  }
  if (folderName !== undefined && m.id !== folderName)
    errors.push(`manifest.id must equal the folder name ${JSON.stringify(folderName)}`);
  const workload = isObject(m.workload) ? m.workload : {};
  const frozen = typeof workload.id === 'string' ? KNOWN_WORKLOADS[workload.id] : undefined;
  if (frozen !== undefined && workload.frozen_spec_sha256 !== frozen)
    errors.push(`manifest.workload.frozen_spec_sha256 is not the plan_sha256 of ${workload.id}`);
  if (Array.isArray(m.runs)) {
    const seen = new Set<unknown>();
    m.runs.forEach((run, i) => {
      if (!isObject(run)) return;
      if (seen.has(run.chip_count))
        errors.push(`manifest.runs[${i}].chip_count ${run.chip_count} is listed twice`);
      seen.add(run.chip_count);
    });
  }
  if (Array.isArray(m.evidence))
    m.evidence.forEach((item, i) => {
      if (isObject(item) && typeof item.path === 'string' && !relativePath(item.path))
        errors.push(`manifest.evidence[${i}].path must be a relative path inside the folder`);
    });
  if (typeof m.submitted_at === 'string' && Number.isNaN(Date.parse(m.submitted_at)))
    errors.push('manifest.submitted_at is not a real date');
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
  // Any absolute path of two or more segments; a URL's `//` and `:/` do not start one.
  ['absolute path', /(?:^|[\s"'(=,])\/[\w.-]+\/[\w.-]+/u],
  ['IPv4 address', /\b(?:\d{1,3}\.){3}\d{1,3}\b/u],
  // An SSH remote such as git@github.com:org/repo is not an address, so a trailing ':' excludes it.
  ['email address', /[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}\b(?!:)/u],
  ['internal hostname', /\b[\w-]+\.(?:internal|local|lan|corp|cluster)\b/u],
  // Any user info before the host: user:password@ or a bare token@.
  ['URL with credentials', /\/\/[^/\s@]+@/u],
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
  /** The submission folder's name, which the manifest id must equal. */
  folderName?: string,
): Promise<PreviewImport> {
  const errors = manifestErrors(manifestInput, folderName);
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
  // The contact is never written; it may still equal the public vendor name, which is.
  const contact = m.vendor.toLowerCase().includes(m.contact.toLowerCase()) ? undefined : m.contact;
  const leaks = privateFieldLeaks(snapshot, '$', contact);
  if (leaks.length > 0)
    throw new Error(`Snapshot ${m.id} would publish private data:\n- ${leaks.join('\n- ')}`);
  return { snapshot, warnings };
}
