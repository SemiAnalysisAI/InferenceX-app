import { at, entries, rows, text, type Bundle, type Json } from './bundle';
import { nativeHardware } from './hardware';
import { isNativeH3, type ServingCell } from './serving';
import { isFlag, launchArgv } from './settings';

const REPO = 'https://github.com/SemiAnalysisAI/InferenceX';

export const VIDEO_ENVIRONMENT_KEYS = [
  'container_image',
  'engine',
  'engine_revision',
  'model',
  'model_revision',
  'gpus',
  'cluster',
  'slurm_allocation',
  'launcher',
  'client_environment',
  'client_build',
  'inferencex_commit',
  'workflow',
  'workflow_run',
] as const;
export type VideoEnvironmentKey = (typeof VIDEO_ENVIRONMENT_KEYS)[number];

export interface VideoReproduce {
  /** The server launch as recorded, environment first; null when the artifact records none. */
  command: string | null;
  /** The artifact file the command was read from. */
  commandFile: string | null;
  /** The stored files the run was configured from, in the order a reader needs them. */
  configs: { file: string; text: string }[];
  environment: { key: VideoEnvironmentKey; value: string | null; href: string | null }[];
}

/** A token as bash and zsh read it back unchanged; zsh expands a leading `=`. */
const quote = (token: string) =>
  /^[\w@%+:,./-][\w@%+=:,./-]*$/u.test(token) ? token : `'${token.replaceAll("'", `'\\''`)}'`;

/** An export line; a name no shell accepts is quoted whole, so pasting it fails instead of expanding. */
const exportLine = (name: string, value: string) =>
  /^[A-Za-z_]\w*$/u.test(name)
    ? `export ${name}=${quote(value)}`
    : `export ${quote(`${name}=${value}`)}`;

/** One line per flag with its values, continued with backslashes. */
function commandLines(argv: readonly string[]): string {
  const lines: string[][] = [[]];
  for (const token of argv) {
    if (isFlag(token) && lines.at(-1)!.length > 0) lines.push([]);
    lines.at(-1)!.push(quote(token));
  }
  return lines.map((line) => line.join(' ')).join(' \\\n  ');
}

const recordedText = (value: Json) => text(value) || null;

const CLIENT_PACKAGES = { python: 'Python', numpy: 'NumPy', av: 'PyAV' } as const;

/** The recorded parts joined, or null when none was recorded. */
const joined = (parts: string[], separator: string) =>
  parts.filter(Boolean).join(separator) || null;

/**
 * How one published serving cell was produced, from its artifact alone: the server command and
 * environment the GPU job launched, the spec, plan and client configuration it ran, and where
 * and with what it ran. Nothing is filled from a default; an absent record stays null.
 */
export function videoReproduce(
  bundle: Pick<Bundle, 'ci' | 'manifest' | 'documents'>,
  cell: Pick<ServingCell, 'id' | 'job' | 'spec' | 'run' | 'runPath'>,
): VideoReproduce {
  const root = `gpu/${cell.id}`;
  const runDir = cell.runPath.slice(0, cell.runPath.lastIndexOf('/'));
  const aggregate = bundle.documents.get(`${root}/aggregate.json`) ?? null;
  // The run's own configuration; native runs also store a copy as configuration.json.
  const configuration = at(cell.run, 'configuration');
  const server = at(cell.job, 'server');

  // The GPU job's own record of its launch; older artifacts keep only the spec's argv.
  const jobArgv = rows(at(server, 'argv')).map(text);
  const specArgv = launchArgv(cell.spec);
  const argv = jobArgv.length > 0 ? jobArgv : specArgv;
  const exports = jobArgv.length > 0 ? entries(at(server, 'environment')) : [];
  const command =
    argv.length > 0
      ? [
          ...exports.map(([name, value]) => exportLine(name, String(value ?? ''))),
          commandLines(argv),
        ].join('\n')
      : null;

  const configs = [`${root}/spec.json`, `${runDir}/plan.json`, `${runDir}/configuration.json`]
    .map((file) => ({ file, document: bundle.documents.get(file) }))
    .filter((entry) => entry.document !== undefined)
    .map(({ file, document }) => ({ file, text: JSON.stringify(document, null, 2) }));

  const client = at(configuration, 'client_environment');
  const jobGpus = rows(at(server, 'gpu_uuids'));
  const gpuCount = (jobGpus.length > 0 ? jobGpus : rows(at(cell.spec, 'gpu_uuids'))).length;
  const slurm = at(bundle.ci, 'slurm_job');
  const sourceSha = recordedText(at(bundle.ci, 'source_sha'));
  const values: Record<VideoEnvironmentKey, string | null> = {
    container_image: recordedText(at(aggregate, 'image')),
    engine:
      recordedText(at(bundle.manifest, 'engine', 'name')) ??
      recordedText(at(server, 'runtime')) ??
      recordedText(at(configuration, 'runtime')),
    engine_revision:
      recordedText(at(bundle.manifest, 'engine', 'revision')) ??
      recordedText(at(server, 'runtime_revision')) ??
      recordedText(at(configuration, 'runtime_revision')),
    model:
      recordedText(at(server, 'model_id')) ??
      recordedText(at(configuration, 'model_id')) ??
      recordedText(at(cell.spec, 'plan', 'model_id')),
    model_revision:
      recordedText(at(server, 'model_revision')) ??
      recordedText(at(configuration, 'model_revision')),
    gpus:
      gpuCount > 0
        ? joined(
            [
              String(gpuCount),
              isNativeH3(bundle.manifest)
                ? nativeHardware(bundle.ci, text(at(aggregate, 'cluster')))
                : text(at(bundle.ci, 'site', 'gpu_model')),
            ],
            ' × ',
          )
        : null,
    cluster: recordedText(at(aggregate, 'cluster')),
    slurm_allocation: text(at(slurm, 'AllocTRES'))
      ? joined(
          [
            text(at(slurm, 'job_id')) && `job ${text(at(slurm, 'job_id'))}`,
            text(at(slurm, 'AllocTRES')),
          ],
          ' · ',
        )
      : null,
    launcher: recordedText(at(bundle.ci, 'launcher')),
    client_environment: joined(
      [
        ...(['python', 'numpy', 'av'] as const).map((key) =>
          text(at(client, key)) ? `${CLIENT_PACKAGES[key]} ${text(at(client, key))}` : '',
        ),
        joined([text(at(client, 'system')), text(at(client, 'machine'))], ' ') ?? '',
      ],
      ' · ',
    ),
    client_build: recordedText(at(configuration, 'client_source_sha256')),
    inferencex_commit: sourceSha,
    workflow: recordedText(at(bundle.ci, 'ci', 'workflow_ref')),
    workflow_run: recordedText(at(bundle.ci, 'ci', 'run_url')),
  };
  const hrefs: Partial<Record<VideoEnvironmentKey, string | null>> = {
    inferencex_commit: sourceSha && `${REPO}/commit/${sourceSha}`,
    workflow_run: values.workflow_run,
  };
  return {
    command,
    commandFile:
      command === null ? null : jobArgv.length > 0 ? `${root}/gpu-job.json` : `${root}/spec.json`,
    configs,
    environment: VIDEO_ENVIRONMENT_KEYS.map((key) => ({
      key,
      value: values[key],
      href: hrefs[key] ?? null,
    })),
  };
}
