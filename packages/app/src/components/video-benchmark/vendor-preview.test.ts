import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import preview from './preview-ascend950pr.json';
import { ascend950prBundle, reader } from './vendor-preview.fixture';
import {
  duplicateKeys,
  importPreview,
  manifestErrors,
  privateFieldLeaks,
  relativePath,
  sha256Hex,
  type PreviewRun,
} from './vendor-preview';

const encoder = new TextEncoder();
const fail = (mutate: (s: ReturnType<typeof ascend950prBundle>) => void) => {
  const submission = ascend950prBundle();
  mutate(submission);
  return importPreview(submission.manifest, reader(submission.files)).then(
    () => '',
    (error: Error) => error.message,
  );
};
/** Replace one run.json and keep the manifest hash in step, so the semantic checks run. */
const rewrite = (
  s: ReturnType<typeof ascend950prBundle>,
  chips: number,
  edit: (run: Record<string, any>) => void,
) => {
  const path = `${chips}/run.json`;
  const run = JSON.parse(new TextDecoder().decode(s.files.get(path)!));
  edit(run);
  const bytes = encoder.encode(JSON.stringify(run));
  s.files.set(path, bytes);
  s.manifest.runs.find((r) => r.chip_count === chips)!.run_json_sha256 = sha256Hex(bytes);
};

describe('importPreview', () => {
  it('reproduces the committed Ascend 950PR snapshot from its manifest submission', async () => {
    const { manifest, files } = ascend950prBundle();
    const { snapshot, warnings } = await importPreview(manifest, reader(files));
    expect(warnings).toEqual([]);
    expect(snapshot.workload).toBe(preview.workload);
    expect(snapshot.workloadKey).toBe(preview.workloadKey);
    expect(snapshot.runs).toHaveLength(preview.runs.length);
    snapshot.runs.forEach((run, i) => {
      const original = preview.runs[i] as PreviewRun;
      // The id names the run.json bytes, which the synthetic bundle cannot reproduce.
      const { id, videoSecondsPerHour, ...rest } = run;
      const { id: originalId, videoSecondsPerHour: originalRate, ...expected } = original;
      expect(id).toMatch(/^[0-9a-f]{64}:c1$/u);
      expect(originalId).toMatch(/^[0-9a-f]{64}:c1$/u);
      expect(rest).toEqual(expected);
      expect(videoSecondsPerHour!).toBeCloseTo(originalRate!, 9);
    });
    expect(snapshot).toMatchObject({
      schemaVersion: 1,
      id: 'huawei-ascend950pr-20261208',
      hardwareKey: 'ascend950pr',
      precision: 'bf16',
      submittedAt: '2026-12-08T18:00:00Z',
    });
  });

  it('never writes the contact, file paths or raw records', async () => {
    const { manifest, files } = ascend950prBundle();
    const { snapshot } = await importPreview(manifest, reader(files));
    const written = JSON.stringify(snapshot);
    expect(written).not.toContain(manifest.contact);
    expect(written).not.toContain('run.json');
    expect(written).not.toContain('evidence/');
    expect(written).not.toContain('"records"');
    expect(Object.keys(snapshot)).not.toContain('contact');
  });

  it('rejects a run.json whose bytes differ from the manifest hash', async () => {
    expect(
      await fail((s) => s.files.set('2/run.json', encoder.encode('{"status":"complete"}'))),
    ).toContain('2/run.json sha256 does not match the manifest');
  });

  it('rejects missing runs and evidence', async () => {
    const message = await fail((s) => {
      s.files.delete('4/run.json');
      s.files.delete('evidence/notes.txt');
    });
    expect(message).toContain('4/run.json is missing');
    expect(message).toContain('evidence evidence/notes.txt is missing');
  });

  it('rejects a chip count the hardware label contradicts', async () => {
    expect(
      await fail((s) =>
        rewrite(s, 8, (run) => {
          run.configuration.hardware_label = 'Ascend 950PR x4 / BF16';
        }),
      ),
    ).toContain('8-chip run.json declares "4" chips');
  });

  it('rejects a precision the manifest does not declare', async () => {
    expect(
      await fail((s) =>
        rewrite(s, 1, (run) => {
          run.configuration.hardware_label = 'Ascend 950PR x1 / FP8';
        }),
      ),
    ).toContain('1-chip run.json is fp8, the manifest says bf16');
  });

  it('rejects incomplete, open-loop or wrong-boundary runs', async () => {
    const message = await fail((s) => {
      rewrite(s, 1, (run) => {
        run.status = 'partial';
      });
      rewrite(s, 2, (run) => {
        run.serving.mode = 'open_loop';
      });
      rewrite(s, 4, (run) => {
        run.measurement.boundary = 'submit_to_first_frame';
      });
    });
    expect(message).toContain('1-chip run.json status is "partial"');
    expect(message).toContain('2-chip run.json serving.mode is not closed_loop');
    expect(message).toContain('4-chip run.json measurement.boundary');
  });

  it('rejects runs of two workloads', async () => {
    expect(
      await fail((s) =>
        rewrite(s, 8, (run) => {
          run.plan.generation.num_inference_steps = 30;
        }),
      ),
    ).toContain('runs span 2 workloads');
  });

  it('rejects a model or engine revision the manifest does not name', async () => {
    const message = await fail((s) => {
      s.manifest.model.revision = 'abc';
      s.manifest.engine.revision = 'f'.repeat(40);
    });
    expect(message).toContain('model revision does not match');
    expect(message).toContain('runtime_revision does not match engine.revision');
  });

  it('refuses a snapshot that would carry a host or path', async () => {
    expect(
      await fail((s) =>
        rewrite(s, 1, (run) => {
          run.configuration.runtime = 'vllm-omni@10.0.0.12';
        }),
      ),
    ).toContain('IPv4 address at $.runs[0].results.engine');
  });

  it('rejects a run with any invalid or untimed clip', async () => {
    expect(
      await fail((s) =>
        rewrite(s, 1, (run) => {
          run.records = run.records.slice(0, 20);
          run.summary.valid = 19;
        }),
      ),
    ).toContain(
      '1/run.json has 19 valid clip records (19 timed) of 20 scheduled, summary.valid 19',
    );
  });

  it('counts clip records, not the summary, when one clip is invalid', async () => {
    expect(
      await fail((s) =>
        rewrite(s, 2, (run) => {
          run.records[3].media.valid = false;
        }),
      ),
    ).toContain(
      '2/run.json has 19 valid clip records (19 timed) of 20 scheduled, summary.valid 20',
    );
  });

  it('rejects concurrency other than 1 and a plan hash off the frozen spec', async () => {
    const message = await fail((s) => {
      rewrite(s, 2, (run) => {
        run.measurement.concurrency = 4;
      });
      rewrite(s, 4, (run) => {
        run.plan_sha256 = 'e'.repeat(64);
      });
    });
    expect(message).toContain('2/run.json ran at concurrency 4, not 1');
    expect(message).toContain('4/run.json plan_sha256 does not match workload.frozen_spec_sha256');
  });

  it('rejects a configured model the manifest does not name', async () => {
    expect(
      await fail((s) =>
        rewrite(s, 8, (run) => {
          run.configuration.model = 'Wan-AI/Wan2.2';
        }),
      ),
    ).toContain('8/run.json configured model Wan-AI/Wan2.2 is not MiniMaxAI/MiniMax-H3');
  });

  it('rejects a run without clip durations, which leaves no throughput', async () => {
    expect(
      await fail((s) =>
        rewrite(s, 2, (run) => {
          for (const record of run.records) delete record.media;
          for (const record of run.records)
            if (record.phase === 'measurement') record.media = { valid: true };
        }),
      ),
    ).toContain('2/run.json has no throughput');
  });

  it('rejects succeeded clips that carry an error or a non-completed outcome', async () => {
    expect(
      await fail((s) =>
        rewrite(s, 4, (run) => {
          run.records[1].outcome = 'timeout';
          run.records[2].error = 'engine restarted';
        }),
      ),
    ).toContain(
      '4/run.json has 2 succeeded clips with an error or an outcome other than completed',
    );
  });

  it('copies no record error, provider status, artifact path, job id or endpoint', async () => {
    const submission = ascend950prBundle();
    rewrite(submission, 1, (run) => {
      run.configuration.endpoint = 'http://gateway.vendor.internal:30000';
      for (const record of run.records)
        Object.assign(record, {
          provider_status: 'secret-status',
          artifact_path: 'artifacts/secret-clip.mp4',
          job_id: 'job-secret-42',
        });
    });
    const { snapshot } = await importPreview(submission.manifest, reader(submission.files));
    expect(JSON.stringify(snapshot)).not.toMatch(
      /secret-status|secret-clip|job-secret-42|gateway\.vendor/u,
    );
  });

  it('rejects a run.json that repeats a key', async () => {
    expect(
      await fail((s) => {
        const path = '2/run.json';
        const text = new TextDecoder().decode(s.files.get(path)!);
        const bytes = encoder.encode(
          text.replace('{"status":"complete",', '{"status":"failed","status":"complete",'),
        );
        s.files.set(path, bytes);
        s.manifest.runs.find((r) => r.chip_count === 2)!.run_json_sha256 = sha256Hex(bytes);
      }),
    ).toContain('2/run.json repeats keys: $.status');
  });

  it('requires each run server command, hash-checked, nonempty UTF-8 and at most 64 KiB', async () => {
    const message = await fail((s) => {
      s.files.delete('1/server_command.txt');
      s.files.set('2/server_command.txt', encoder.encode('vllm serve --changed'));
      for (const [chips, bytes] of [
        [4, encoder.encode('  \n')],
        [8, new Uint8Array([0xFF, 0xFE])],
      ] as const) {
        s.files.set(`${chips}/server_command.txt`, bytes);
        s.manifest.runs.find((r) => r.chip_count === chips)!.server_command_sha256 =
          sha256Hex(bytes);
      }
    });
    expect(message).toContain('1/server_command.txt is missing');
    expect(message).toContain('2/server_command.txt sha256 does not match the manifest');
    expect(message).toContain('4/server_command.txt is empty');
    expect(message).toContain('8/server_command.txt is not UTF-8 text');
    const big = await fail((s) => {
      const bytes = encoder.encode('x'.repeat(64 * 1024 + 1));
      s.files.set('1/server_command.txt', bytes);
      s.manifest.runs[0].server_command_sha256 = sha256Hex(bytes);
    });
    expect(big).toContain('1/server_command.txt is over 64 KiB');
  });

  it('warns about private hosts and addresses in a server command', async () => {
    const submission = ascend950prBundle();
    const bytes = encoder.encode(
      'vllm serve x --host 0.0.0.0 --api 127.0.0.1 --master npu-17.internal.huawei.com --dist-init-addr 10.12.0.5:5000\n',
    );
    submission.files.set('1/server_command.txt', bytes);
    submission.manifest.runs[0].server_command_sha256 = sha256Hex(bytes);
    const { warnings } = await importPreview(submission.manifest, reader(submission.files));
    expect(warnings).toEqual([
      'IPv4 address in 1/server_command.txt; keep the raw bundle private',
      'internal hostname in 1/server_command.txt; keep the raw bundle private',
    ]);
  });

  it('never copies the server command into the snapshot', async () => {
    const { manifest, files } = ascend950prBundle();
    const { snapshot } = await importPreview(manifest, reader(files));
    expect(JSON.stringify(snapshot)).not.toMatch(/server_command|vllm serve|--omni/u);
  });

  it('rejects files the manifest does not list', async () => {
    const { manifest, files } = ascend950prBundle();
    const present = ['manifest.json', ...files.keys(), 'server.log'];
    const message = await importPreview(manifest, reader(files), present).then(
      () => '',
      (error: Error) => error.message,
    );
    expect(message).toContain('server.log is not listed in the manifest');
    await importPreview(manifest, reader(files), ['manifest.json', ...files.keys()]);
  });
});

describe('manifestErrors', () => {
  it('accepts the sample manifest', () => {
    expect(manifestErrors(ascend950prBundle().manifest)).toEqual([]);
  });

  it('lists every shape problem at once', () => {
    const { manifest } = ascend950prBundle();
    const errors = manifestErrors({
      ...manifest,
      schema_version: 2,
      preview: false,
      id: 'Huawei 950PR',
      hardware: { sku: 'h999' },
      engine: { ...manifest.engine, revision: 'main' },
      runs: [
        {
          chip_count: 1,
          run_json: '../1/run.json',
          run_json_sha256: 'x',
          server_command: '1/server_command.txt',
          server_command_sha256: 'c'.repeat(64),
        },
        { chip_count: 1, run_json: '/abs/run.json', run_json_sha256: 'a'.repeat(64) },
        {
          chip_count: 2,
          run_json: 'two/run.json',
          run_json_sha256: 'a'.repeat(64),
          server_command: '2/server_command.txt',
          server_command_sha256: 'c'.repeat(64),
        },
      ],
      workload: { ...manifest.workload, id: 'release-v2' },
      submitted_at: '2026-12-08T18:00:00',
      contact: 'ops@vendor.com',
    });
    expect(errors).toEqual([
      'schema_version must be 1',
      'preview must be true',
      'id must be a lowercase slug such as huawei-ascend950pr-20261208',
      'hardware.sku must be an HW_REGISTRY key (got "h999")',
      'hardware.sku "h999" is not in RESULTS_HARDWARE, so /vgx would not chart it',
      'engine.revision must be a 40-hex commit',
      'workload.id must be "<spec file>/<release set>", e.g. h3-v2.yaml/release-v2',
      'runs[0].run_json must be a relative path inside the folder',
      'runs[0].run_json_sha256 must be a sha256',
      'runs[1].chip_count 1 is listed twice',
      'runs[1].run_json must be a relative path inside the folder',
      'runs[1].server_command must be "1/server_command.txt"',
      'runs[1].server_command_sha256 must be a sha256',
      'runs[2].run_json must be "2/run.json"',
      'contact must be a team or GitHub handle, not an email address',
      'submitted_at must be ISO 8601 with a UTC offset',
    ]);
  });

  it('rejects unknown keys and release sets that are not frozen', () => {
    const { manifest } = ascend950prBundle();
    expect(
      manifestErrors({
        ...manifest,
        notes: 'x',
        workload: { ...manifest.workload, id: 'h3-v2.yaml/release-v9' },
      }),
    ).toEqual([
      'unknown manifest key "notes"',
      'workload.id h3-v2.yaml/release-v9 is not a frozen release set (h3.yaml/release-v1, h3-v2.yaml/release-v1, h3-v2.yaml/release-v2, wan22.yaml/release-v1, wan22-v2.yaml/release-v1)',
    ]);
    expect(
      manifestErrors({
        ...manifest,
        workload: { ...manifest.workload, frozen_spec_sha256: 'b'.repeat(64) },
      }),
    ).toEqual(['workload.frozen_spec_sha256 is not the plan_sha256 of h3-v2.yaml/release-v2']);
  });

  it('rejects a non-object', () => {
    expect(manifestErrors([])).toEqual(['manifest.json must be a JSON object']);
  });
});

describe('duplicateKeys', () => {
  it('finds keys repeated within one object at any depth', () => {
    expect(
      duplicateKeys(String.raw`{"a":1,"b":{"c":[{"d":1,"d":2}],"e":"}\"","e":3},"a":2}`),
    ).toEqual(['$.b.c[0].d', '$.b.e', '$.a']);
    expect(duplicateKeys('{"a":{"x":1},"b":{"x":1},"c":[]}')).toEqual([]);
  });
});

describe('relativePath', () => {
  it('keeps paths inside the submission folder', () => {
    expect(['8/run.json', 'evidence/a.log'].every(relativePath)).toBe(true);
    expect(
      ['', '/etc/passwd', '../x', 'a/../b', 'a//b', String.raw`a\b`, './a'].some(relativePath),
    ).toBe(false);
  });
});

describe('privateFieldLeaks', () => {
  it('passes the committed Ascend 950PR snapshot', () => {
    expect(privateFieldLeaks(preview)).toEqual([]);
  });

  it('names each leak and where it is', () => {
    expect(
      privateFieldLeaks(
        {
          a: '/home/vendor/run',
          b: ['node7.cluster'],
          c: 'ops@vendor.com',
          d: 'https://u:p@host/x',
          e: 'reach Jane Doe',
        },
        '$',
        'Jane Doe',
      ),
    ).toEqual([
      'absolute path at $.a',
      'internal hostname at $.b[0]',
      'email address at $.c',
      'URL with credentials at $.d',
      'submitter contact at $.e',
    ]);
  });
});

describe('example-h100-20261213', () => {
  // A copy of the synthetic example in InferenceX video-generation/previews/, the bundle its
  // `vgbench preview-check` validates; byte-identical so both checks read the same submission.
  const folder = join(import.meta.dirname, 'fixtures', 'example-h100-20261213');
  const files = new Map(
    ['1/run.json', '2/run.json', '1/server_command.txt', '2/server_command.txt'].map((path) => [
      path,
      new Uint8Array(readFileSync(join(folder, path))),
    ]),
  );
  const manifest = JSON.parse(readFileSync(join(folder, 'manifest.json'), 'utf8'));

  it('imports the InferenceX example submission', async () => {
    const { snapshot, warnings } = await importPreview(manifest, reader(files), [
      'manifest.json',
      ...files.keys(),
    ]);
    expect(warnings).toEqual([]);
    expect(snapshot.workloadKey).toBe(preview.workloadKey);
    expect(snapshot.runs.map((run) => [run.hardware, run.participating, run.samples])).toEqual([
      ['H100', 1, 20],
      ['H100', 2, 20],
    ]);
    expect(snapshot.runs.every((run) => run.videoSecondsPerHour! > 0)).toBe(true);
    expect(JSON.stringify(snapshot)).not.toMatch(/127\.0\.0\.1|artifacts\/|@SemiAnalysisAI/u);
  });
});
