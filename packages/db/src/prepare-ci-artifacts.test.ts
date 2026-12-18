import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from 'bun:test';

import { stubEnv, unstubAllEnvs } from './lib/test-helpers';
import { selectAgentxAttempt } from './lib/agentx-attempts';
import { buildArtifactPlan, POINT_BUNDLE, pointDownloadPlan } from './lib/ci-artifact-preparation';

const upload = (id: number, name: string, day: number) => ({
  id,
  name,
  created_at: `2026-08-0${day}T00:00:00Z`,
  archive_download_url: 'unused',
});

const mocks = {
  metadata: mock(),
  artifacts: mock(),
  download: mock(),
  sleep: mock((_ms: number) => Promise.resolve()),
};
mock.module('node:child_process', () => ({ execFile: mock(), execFileSync: mocks.metadata }));
mock.module('./lib/github-artifacts.js', () => ({
  listRunArtifacts: mocks.artifacts,
  downloadArtifact: mocks.download,
}));
mock.module('node:timers/promises', () => ({ setTimeout: mocks.sleep }));

// The script runs main() on import. bun:test has no vi.resetModules(), so a unique query string
// evaluates a fresh copy for every run.
let generation = 0;
const runScript = () => import(`./prepare-ci-artifacts?run=${++generation}`);

afterEach(() => {
  unstubAllEnvs();
  mock.restore();
});

describe('reuse metadata', () => {
  beforeEach(() => {
    mock.clearAllMocks();
  });

  it('exits when INGEST_REPO is unset', async () => {
    const originalExitCode = process.exitCode;
    try {
      stubEnv('SOURCE_RUN_ID', '35855544139');
      stubEnv('MERGE_RUN_ID', '99999999999');
      stubEnv('INGEST_REPO', '');
      spyOn(console, 'log').mockImplementation(() => {});
      const error = spyOn(console, 'error').mockImplementation(() => {});
      const exit = spyOn(process, 'exit').mockImplementation(() => {
        throw new Error('process.exit');
      });
      process.exitCode = 0;

      await runScript();

      expect(exit).toHaveBeenCalledWith(1);
      expect(error).toHaveBeenCalledWith('INGEST_REPO is not set');
      expect(process.exitCode).toBe(1);
      expect(mocks.metadata).not.toHaveBeenCalled();
      expect(mocks.artifacts).not.toHaveBeenCalled();
    } finally {
      process.exitCode = originalExitCode ?? 0;
    }
  });

  it.each([
    { ingestRepo: 'SemiAnalysisAI/InferenceX', repo: 'SemiAnalysisAI/InferenceX' },
    { ingestRepo: 'example-org/bench', repo: 'example-org/bench' },
  ])('links runs without an html_url to $repo', async ({ ingestRepo, repo }) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prepare-reuse-'));
    const originalExitCode = process.exitCode;
    try {
      stubEnv('SOURCE_RUN_ID', '35855544139');
      stubEnv('MERGE_RUN_ID', '99999999999');
      stubEnv('ARTIFACTS_PATH', dir);
      stubEnv('INGEST_REPO', ingestRepo);
      stubEnv('GITHUB_OUTPUT', '');
      mocks.metadata.mockReturnValue(JSON.stringify({ run_attempt: 2 }));
      mocks.artifacts.mockReturnValue([
        { name: 'changelog-metadata', created_at: '2026-10-01', archive_download_url: 'unused' },
        { name: 'bmk_example', created_at: '2026-10-01', archive_download_url: 'unused' },
      ]);
      mocks.download.mockImplementation(() => {});
      spyOn(console, 'log').mockImplementation(() => {});
      const error = spyOn(console, 'error').mockImplementation(() => {});
      process.exitCode = 0;

      // The script runs main() on import, so it must load after the environment is stubbed.
      await runScript();

      expect(error).not.toHaveBeenCalled();
      expect(process.exitCode).toBe(0);
      expect(mocks.metadata.mock.calls.map(([, args]) => args)).toEqual([
        ['api', `repos/${repo}/actions/runs/35855544139`],
        ['api', `repos/${repo}/actions/runs/99999999999`],
      ]);
      expect(mocks.artifacts.mock.calls).toEqual([
        [repo, '35855544139'],
        [repo, '99999999999'],
      ]);
      const metadata = JSON.parse(
        fs.readFileSync(path.join(dir, 'reused-ingest-metadata/reuse_source_run.json'), 'utf8'),
      );
      expect(metadata).toMatchObject({
        source_run_url: `https://github.com/${repo}/actions/runs/35855544139`,
        ingest_run_url: `https://github.com/${repo}/actions/runs/99999999999`,
      });
    } finally {
      process.exitCode = originalExitCode ?? 0;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('artifact downloads', () => {
  const names = Array.from({ length: 20 }, (_, i) => `bmk_${String(i).padStart(2, '0')}`);

  async function prepare(download: (name: string, root: string) => Promise<void>) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prepare-pool-'));
    stubEnv('SOURCE_RUN_ID', '35855544139');
    stubEnv('MERGE_RUN_ID', '35855544139');
    stubEnv('ARTIFACTS_PATH', dir);
    stubEnv('INGEST_REPO', 'SemiAnalysisAI/InferenceX');
    stubEnv('GITHUB_OUTPUT', '');
    mocks.metadata.mockReturnValue(JSON.stringify({ run_attempt: 1 }));
    mocks.artifacts.mockReturnValue(
      names.toReversed().map((name) => ({
        name,
        created_at: '2026-10-01',
        archive_download_url: name,
      })),
    );
    mocks.download.mockImplementation(({ name }: { name: string }, root: string) =>
      download(name, root),
    );
    const log = spyOn(console, 'log').mockImplementation(() => {});
    spyOn(console, 'warn').mockImplementation(() => {});
    const error = spyOn(console, 'error').mockImplementation(() => {});
    process.exitCode = 0;
    await runScript();
    const started = log.mock.calls
      .map(([line]) => String(line))
      .filter((line) => line.startsWith('Downloading artifact: '))
      .map((line) => line.slice('Downloading artifact: '.length));
    return { dir, started, error };
  }

  beforeEach(() => {
    mock.clearAllMocks();
  });

  const completed = { repo: 'org/repo', runId: '11', attempt: 2, status: 'completed' };

  it('downloads points once, pairing logs and selecting the merge changelog before transport', () => {
    const { artifacts } = buildArtifactPlan(
      '11',
      '22',
      [
        upload(1, 'bmk_one', 1),
        upload(2, 'bmk_one', 1),
        upload(3, 'eval_two', 1),
        upload(4, 'server_logs_one', 1),
        upload(5, 'server_logs_missing', 1),
        upload(6, 'eval_server_logs_two', 1),
        upload(7, 'eval_results_all', 1),
        upload(8, 'results_bmk', 1),
        { ...upload(9, 'bmk_expired', 1), expired: true },
        upload(10, POINT_BUNDLE, 2),
      ],
      [upload(11, 'changelog-metadata', 3), upload(12, POINT_BUNDLE, 3)],
    );
    const { downloads, pointNames } = pointDownloadPlan(artifacts, completed);
    expect(pointNames).toEqual(['bmk_one', 'eval_two']);
    expect(downloads.map((a) => a.id)).toEqual([10, 11, 6, 4]);
    expect(artifacts.find((a) => a.name === 'bmk_one')?.id).toBe(2);
    expect(mocks.metadata).not.toHaveBeenCalled();
  });

  it('fails closed on a missing completed bundle unless this attempt predates bundle-points', () => {
    const points = [upload(1, 'bmk_job', 1)];
    mocks.metadata.mockReturnValueOnce('bench\nbundle-points / bundle-points\n');
    expect(() => pointDownloadPlan(points, completed)).toThrow('Missing benchmark-points-v1');
    expect(mocks.metadata.mock.calls[0][1]).toContain(
      'repos/org/repo/actions/runs/11/attempts/2/jobs?per_page=100',
    );
    mocks.metadata.mockReturnValueOnce('bench\n');
    expect(pointDownloadPlan(points, completed).downloads).toEqual(points);
  });

  it('rejects stale completed bundles but ignores them during a live rerun', () => {
    const point = upload(3, 'bmk_job', 2);
    for (const day of [1, 2]) {
      const artifacts = [upload(2, POINT_BUNDLE, day), point];
      expect(() => pointDownloadPlan(artifacts, completed)).toThrow('Stale benchmark-points-v1');
      expect(
        pointDownloadPlan(artifacts, { ...completed, status: 'in_progress' }).downloads,
      ).toEqual([point]);
    }
    expect(mocks.metadata).not.toHaveBeenCalled();
  });

  it.each([
    { requested: '1', expected: [8983562945, 8983565236], attempt: 1 },
    { requested: '', expected: [8983565236, 9012457399, 9012457400], attempt: 3 },
  ])(
    'scopes AgentX downloads and outputs to attempt $attempt',
    async ({ requested, expected, attempt }) => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prepare-agentx-'));
      const originalExitCode = process.exitCode;
      try {
        stubEnv('SOURCE_RUN_ID', '31141585420');
        stubEnv('MERGE_RUN_ID', '31141585420');
        stubEnv('MERGE_RUN_ATTEMPT', requested);
        stubEnv('SOURCE_RUN_ATTEMPT', '');
        stubEnv('ARTIFACTS_PATH', path.join(dir, 'uploads'));
        stubEnv('INGEST_REPO', 'example/bench');
        stubEnv('GITHUB_OUTPUT', path.join(dir, 'outputs'));
        mocks.metadata.mockImplementation((_, args) => {
          const n = Number(args[1].split('/attempts/')[1] ?? 3);
          if (args[1].includes('/jobs?')) return 'bundle-points / bundle-points\n';
          return JSON.stringify({
            status: 'completed',
            run_attempt: n,
            run_started_at: `2026-08-0${n}T00:00:00Z`,
          });
        });
        mocks.artifacts.mockReturnValue([
          // The workflow overwrites earlier bundles. Never read attempt 3 on a pinned attempt 1.
          upload(9012457400, POINT_BUNDLE, 3),
          upload(9012457399, 'agentic_hicache_b200-dgxc_05', 3),
          upload(9012455535, 'bmk_agentic_hicache_b200-dgxc_05', 3),
          upload(8983562945, 'bmk_agentic_hicache_b200-dgxc_04', 1),
          upload(8983565236, 'agentic_hicache_b200-dgxc_04', 1),
          upload(9000000000, 'agentic_hicache_b200-dgxc_04', 2),
        ]);
        mocks.download.mockImplementation(() => {});
        spyOn(console, 'log').mockImplementation(() => {});
        const error = spyOn(console, 'error').mockImplementation(() => {});
        process.exitCode = 0;
        await runScript();
        expect(error).not.toHaveBeenCalled();
        expect(mocks.download.mock.calls.map(([a]) => a.id).toSorted()).toEqual(expected);
        if (attempt === 3) {
          expect(mocks.download.mock.calls.find(([a]) => a.name === POINT_BUNDLE)?.[2]).toEqual([
            'bmk_agentic_hicache_b200-dgxc_04',
            'bmk_agentic_hicache_b200-dgxc_05',
          ]);
        }
        const outputs = fs.readFileSync(path.join(dir, 'outputs'), 'utf8');
        expect(outputs).toContain(`source-run-attempt=${attempt}`);
        expect(outputs).toContain(`merge-run-attempt=${attempt}`);
      } finally {
        process.exitCode = originalExitCode ?? 0;
        fs.rmSync(dir, { recursive: true, force: true });
      }
    },
  );

  it('does not borrow an older trace or multinode archive for a newer same-name benchmark', () => {
    mocks.metadata.mockReturnValue(
      JSON.stringify({ run_attempt: 2, run_started_at: '2026-08-02T00:00:00Z' }),
    );
    const uploads = [
      upload(1, 'bmk_agentic_job', 1),
      upload(2, 'agentic_job', 1),
      upload(3, 'multinode_server_logs_job', 1),
      upload(4, 'bmk_agentic_job', 2),
    ];
    const { artifacts } = selectAgentxAttempt('owner/repo', '11', uploads, 2);
    expect(buildArtifactPlan('11', '11', artifacts).artifacts.map((a) => a.id)).toEqual([4]);
    expect(() => selectAgentxAttempt('owner/repo', '11', uploads, 2, '3')).toThrow(
      'Invalid AgentX attempt',
    );
    mocks.metadata.mockReturnValue('{}');
    expect(() => selectAgentxAttempt('owner/repo', '11', uploads, 2)).toThrow(
      'Invalid attempt boundary',
    );
  });

  it.each([
    [
      '31192602558',
      'vllm-simple_02',
      'mooncake_00',
      9007809680,
      9007816169,
      9011448038,
      9011452742,
    ],
    ['31765309673', 'lmcache_08', 'lmcache_00', 9210205002, 9210205845, 9211895828, 9211896755],
  ] as const)(
    'limits run %s to its historical benchmark and trace',
    (run, oldKey, newKey, bmk, trace, newBmk, newTrace) => {
      mocks.metadata.mockReturnValue(
        JSON.stringify({ run_attempt: 2, run_started_at: '2026-08-02T00:00:00Z' }),
      );
      const uploads = [
        upload(newTrace, `agentic_${newKey}`, 2),
        upload(newBmk, `bmk_agentic_${newKey}`, 2),
        upload(bmk, `bmk_agentic_${oldKey}`, 1),
        upload(trace, `agentic_${oldKey}`, 1),
      ];
      const { artifacts } = selectAgentxAttempt('owner/repo', run, uploads, 2, '1');
      expect(artifacts.map((a) => a.id)).toEqual([bmk, trace]);
    },
  );

  it('downloads eight at a time in plan order', async () => {
    const originalExitCode = process.exitCode;
    const gates: (() => void)[] = [];
    let peak = 0;
    const { dir, started } = await prepare(async (name, root) => {
      const { promise, resolve } = Promise.withResolvers<void>();
      gates.push(resolve);
      peak = Math.max(peak, gates.length);
      setImmediate(() => gates.pop()?.());
      await promise;
      fs.mkdirSync(path.join(root, name));
    });
    try {
      expect(process.exitCode).toBe(0);
      expect(peak).toBe(8);
      expect(started).toEqual(names);
      expect(fs.readdirSync(dir).toSorted()).toEqual(names);
    } finally {
      process.exitCode = originalExitCode ?? 0;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('starts nothing new after a download exhausts its retries', async () => {
    const originalExitCode = process.exitCode;
    const { dir, started, error } = await prepare(async (name, root) => {
      if (name === 'bmk_02') throw new Error('network');
      const { promise, resolve } = Promise.withResolvers<void>();
      setImmediate(resolve);
      await promise;
      fs.mkdirSync(path.join(root, name));
    });
    try {
      expect(process.exitCode).toBe(1);
      expect(error).toHaveBeenCalledWith('Failed to download artifact bmk_02 after 3 attempts');
      expect(mocks.download.mock.calls.filter(([{ name }]) => name === 'bmk_02')).toHaveLength(3);
      expect(started).toEqual(names.slice(0, 8));
      expect(fs.readdirSync(dir).toSorted()).toEqual(
        names.slice(0, 8).filter((n) => n !== 'bmk_02'),
      );
    } finally {
      process.exitCode = originalExitCode ?? 0;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('waits 1 s, then 2 s, before each retry of a failed download', async () => {
    const originalExitCode = process.exitCode;
    const events: string[] = [];
    for (let i = 0; i < 2; i++) {
      mocks.sleep.mockImplementationOnce((ms: number) => {
        events.push(`sleep ${ms}`);
        const { promise, resolve } = Promise.withResolvers<void>();
        setImmediate(() => {
          events.push(`woke ${ms}`);
          resolve();
        });
        return promise;
      });
    }
    let failures = 2;
    const { dir } = await prepare((name, root) => {
      if (name === 'bmk_05') {
        events.push('download');
        if (failures-- > 0) return Promise.reject(new Error('network'));
      }
      fs.mkdirSync(path.join(root, name));
      return Promise.resolve();
    });
    try {
      expect(process.exitCode).toBe(0);
      expect(events).toEqual([
        'download',
        'sleep 1000',
        'woke 1000',
        'download',
        'sleep 2000',
        'woke 2000',
        'download',
      ]);
      expect(fs.readdirSync(dir).toSorted()).toEqual(names);
    } finally {
      process.exitCode = originalExitCode ?? 0;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
