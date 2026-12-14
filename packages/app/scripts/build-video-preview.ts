/**
 * Validate a vendor VideoGenX preview submission and write its reviewed snapshot.
 *
 * The folder, at any local path, holds `manifest.json`, one `<chips>/run.json` per chip count and
 * the evidence files it lists, nothing else (see docs/videogenx-previews.md). Raw vendor bundles
 * carry hosts and paths, so they are handed in privately and never committed. Every file is re-hashed against the manifest, each run is
 * projected the way the Ascend 950PR import always was, and only History fields are written:
 * no contact, hosts, paths or raw records.
 *
 * Usage, from packages/app:
 *   bun run vgx:preview <submission-dir> --dry-run   # validate and print the report only
 *   bun run vgx:preview <submission-dir>             # also write previews/<id>.json
 *   bunx oxfmt --write src/components/video-benchmark/previews/<id>.json
 *
 * Writing a snapshot never publishes it. A reviewer adds the registry entry in
 * src/components/video-benchmark/previews/registry.ts, and only an InferenceX core member records its `approval` after an
 * owner approves display.
 */

import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { importPreviewFolder } from '../src/components/video-benchmark/vendor-preview-folder';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const source = args.find((arg) => !arg.startsWith('--'));
if (!source) throw new Error('Pass the submission directory holding manifest.json');

const { snapshot, warnings } = await importPreviewFolder(source).catch((error: Error) => {
  console.error(error.message);
  process.exit(1);
});
const output = resolve(
  import.meta.dirname,
  '..',
  'src',
  'components',
  'video-benchmark',
  'previews',
  `${snapshot.id}.json`,
);

console.log(
  `Preview ${snapshot.id}: ${snapshot.vendor} ${snapshot.hardwareKey} ${snapshot.precision}`,
);
console.log(`Workload: ${snapshot.workload}`);
for (const run of snapshot.runs)
  console.log(
    `  x${run.participating}: ${run.valid}/${run.scheduled} valid, p50 ${run.p50?.toFixed(1)} s, p90 ${run.p90?.toFixed(1) ?? 'n/a'} s, ${run.videoSecondsPerHour?.toFixed(1)} video-s/h`,
  );
for (const warning of warnings) console.warn(`warning: ${warning}`);

if (dryRun) {
  console.log(`Dry run: nothing written. Without --dry-run this writes ${output}`);
} else {
  await writeFile(output, `${JSON.stringify(snapshot, null, 2)}\n`);
  console.log(`Wrote ${snapshot.runs.length} preview runs to ${output}`);
  console.log(
    `Not published. To review, add fromSnapshot(${snapshot.id.replaceAll('-', '_')} as PreviewSnapshot, null) to previews/registry.ts`,
  );
}
