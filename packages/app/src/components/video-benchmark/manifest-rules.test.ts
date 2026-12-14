import { describe, expect, it } from 'bun:test';
import { createHash } from 'node:crypto';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { MANIFEST_RULES, ruleErrors, type ConformanceCase } from './manifest-rules';
import { importPreviewFolder } from './vendor-preview-folder';

const here = import.meta.dirname;
const example = join(here, 'fixtures', 'example-h100-20261213');

/** Follow `a.b[0].c` to the parent object and final key, creating nothing. */
function locate(root: Record<string, any>, path: string): [Record<string, any>, string | number] {
  const parts = path
    .split(/\.|(?=\[)/u)
    .map((p) => (p.startsWith('[') ? Number(p.slice(1, -1)) : p));
  let node: any = root;
  for (const part of parts.slice(0, -1)) node = node[part];
  return [node, parts.at(-1)!];
}

/** Lay the example out in a temporary folder and apply one conformance case to it. */
function bundle(c: ConformanceCase): { dir: string; cleanup: () => void } {
  const root = mkdtempSync(join(tmpdir(), 'vgx-conformance-'));
  const dir = join(root, 'example-h100-20261213');
  cpSync(example, dir, { recursive: true });
  const manifestPath = join(dir, 'manifest.json');
  let text = readFileSync(manifestPath, 'utf8');
  if (c.manifest_set || c.manifest_delete) {
    const manifest = JSON.parse(text);
    for (const [path, value] of Object.entries(c.manifest_set ?? {})) {
      const [parent, key] = locate(manifest, path);
      parent[key] = value;
    }
    for (const path of c.manifest_delete ?? []) {
      const [parent, key] = locate(manifest, path);
      delete parent[key];
    }
    text = `${JSON.stringify(manifest, null, 2)}\n`;
  }
  const raw = (c as { manifest_raw_replace?: [string, string] }).manifest_raw_replace;
  if (raw) text = text.replace(raw[0], raw[1]);
  writeFileSync(manifestPath, text);
  for (const [path, content] of Object.entries(c.file_write ?? {})) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  for (const path of c.file_delete ?? []) rmSync(join(dir, path));
  for (const [path, target] of Object.entries(c.file_symlink ?? {})) {
    rmSync(join(dir, path));
    symlinkSync(join(dir, target), join(dir, path));
  }
  return { dir, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

describe('manifest-rules.json', () => {
  it('is the byte-identical copy of InferenceX video-generation/previews/manifest-rules.json', () => {
    // Update together with InferenceX: copy the file, then this digest.
    const bytes = readFileSync(join(here, 'previews', 'manifest-rules.json'));
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(
      '077339867780cd8d46739bad599a9418fe2cae7de3a9b58b0125bc00538f50e9',
    );
  });

  it('lists the workload enum as exactly the known workloads', () => {
    const workload = (MANIFEST_RULES.manifest as any).keys.workload.keys.id;
    expect([...workload.enum].toSorted()).toEqual(
      Object.keys(MANIFEST_RULES.known_workloads).toSorted(),
    );
  });

  for (const c of MANIFEST_RULES.conformance)
    it(`conformance: ${c.name} is ${c.expect}`, async () => {
      const { dir, cleanup } = bundle(c);
      try {
        const outcome = await importPreviewFolder(dir).then(
          () => 'valid',
          (error: Error) => `invalid: ${error.message}`,
        );
        if (c.expect === 'valid') expect(outcome).toBe('valid');
        else expect(outcome).toStartWith('invalid');
        if (process.env.VGX_CONFORMANCE_LOG)
          console.log(c.name, '=>', outcome.split('\n').slice(0, 3).join(' | '));
      } finally {
        cleanup();
      }
    });
});

const exampleManifest = () => JSON.parse(readFileSync(join(example, 'manifest.json'), 'utf8'));

describe('ruleErrors', () => {
  const rule = MANIFEST_RULES.manifest;
  const manifest = exampleManifest;

  it('passes the example', () => {
    expect(ruleErrors(rule, manifest())).toEqual([]);
  });

  it('reports each rule by path with its description', () => {
    const m = manifest();
    delete m.hardware.interconnect;
    m.extra = 1;
    m.runs[0].chip_count = true;
    m.runs[1].server_command = '2/launch.sh';
    m.contact = 'someone@example.com';
    expect(ruleErrors(rule, m)).toEqual([
      'manifest.extra is not an allowed key',
      'manifest.hardware.interconnect is required',
      'manifest.runs[0].chip_count must be an integer of at least 1',
      'manifest.runs[0].run_json must be "true/run.json"',
      'manifest.runs[0].server_command must be "true/server_command.txt"',
      'manifest.runs[1].server_command must be "2/server_command.txt"',
      'manifest.contact must be a GitHub handle or team name; send emails privately',
    ]);
  });
});
