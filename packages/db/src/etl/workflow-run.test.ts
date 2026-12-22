import { afterEach, describe, expect, it, mock, type Mock, spyOn } from 'bun:test';

import { stubEnv, unstubAllEnvs } from '../lib/test-helpers';
import { migratedPglite, pgliteDriverSql } from '../lib/test-pglite';
import { createWorkflowRunServices } from './workflow-run';

const RUN_ID = 12_345_678_901;

function runResponse(repo: string): Response {
  return Response.json({
    name: 'Run Sweep',
    status: 'completed',
    conclusion: 'success',
    html_url: `https://github.com/${repo}/actions/runs/${RUN_ID}`,
    created_at: '2026-08-01T12:00:00Z',
    run_started_at: '2026-08-01T12:00:30Z',
    head_sha: '0123456789abcdef0123456789abcdef01234567',
    head_branch: 'sweep-updates',
    head_commit: { message: 'Add sweep' },
    run_attempt: 2,
    pull_requests: [{ number: 12 }],
    repository: { html_url: `https://github.com/${repo}` },
  });
}

function stubFetch(...responses: Response[]): Mock<(...args: unknown[]) => unknown> {
  const fetchMock = mock();
  for (const response of responses) fetchMock.mockResolvedValueOnce(response);
  spyOn(globalThis, 'fetch').mockImplementation(fetchMock);
  return fetchMock;
}

afterEach(() => {
  mock.restore();
  unstubAllEnvs();
});

describe('fetchGithubRun', () => {
  it('searches the primary and then the legacy repository by default', async () => {
    stubEnv('INFERENCEX_SOURCE_REPOS', undefined);
    const fetchMock = stubFetch(
      new Response(null, { status: 404 }),
      runResponse('InferenceMAX/InferenceMAX'),
    );

    const { fetchGithubRun } = createWorkflowRunServices({} as never, 'test-token');
    const run = await fetchGithubRun(RUN_ID);

    expect(run).toEqual({
      name: 'Run Sweep',
      status: 'completed',
      conclusion: 'success',
      htmlUrl: `https://github.com/InferenceMAX/InferenceMAX/actions/runs/${RUN_ID}`,
      createdAt: '2026-08-01T12:00:00Z',
      runStartedAt: '2026-08-01T12:00:30Z',
      headSha: '0123456789abcdef0123456789abcdef01234567',
      headBranch: 'sweep-updates',
      headCommitMessage: 'Add sweep',
      runAttempt: 2,
      pullRequests: [
        { number: 12, htmlUrl: 'https://github.com/InferenceMAX/InferenceMAX/pull/12' },
      ],
    });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      `https://api.github.com/repos/SemiAnalysisAI/InferenceX/actions/runs/${RUN_ID}`,
      `https://api.github.com/repos/InferenceMAX/InferenceMAX/actions/runs/${RUN_ID}`,
    ]);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer test-token' }),
      }),
    );
  });

  it('resolves runs from configured source repositories before the legacy repository', async () => {
    stubEnv('INFERENCEX_SOURCE_REPOS', 'example-org/bench-a,example-org/bench-b');
    const fetchMock = stubFetch(
      new Response(null, { status: 404 }),
      new Response(null, { status: 404 }),
      runResponse('example-org/bench-b'),
    );

    const { fetchGithubRun } = createWorkflowRunServices({} as never, 'test-token');
    const run = await fetchGithubRun(RUN_ID);

    expect(run).toMatchObject({
      htmlUrl: `https://github.com/example-org/bench-b/actions/runs/${RUN_ID}`,
      runAttempt: 2,
    });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      `https://api.github.com/repos/SemiAnalysisAI/InferenceX/actions/runs/${RUN_ID}`,
      `https://api.github.com/repos/example-org/bench-a/actions/runs/${RUN_ID}`,
      `https://api.github.com/repos/example-org/bench-b/actions/runs/${RUN_ID}`,
    ]);
  });

  it('caches a run that no repository has', async () => {
    stubEnv('INFERENCEX_SOURCE_REPOS', 'example-org/bench-a');
    const fetchMock = stubFetch(
      new Response(null, { status: 404 }),
      new Response(null, { status: 404 }),
      new Response(null, { status: 404 }),
    );

    const { fetchGithubRun } = createWorkflowRunServices({} as never, 'test-token');

    await expect(fetchGithubRun(RUN_ID)).resolves.toBeNull();
    await expect(fetchGithubRun(RUN_ID)).resolves.toBeNull();
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      `https://api.github.com/repos/SemiAnalysisAI/InferenceX/actions/runs/${RUN_ID}`,
      `https://api.github.com/repos/example-org/bench-a/actions/runs/${RUN_ID}`,
      `https://api.github.com/repos/InferenceMAX/InferenceMAX/actions/runs/${RUN_ID}`,
    ]);
  });

  it('searches only an explicitly passed repository list', async () => {
    stubEnv('INFERENCEX_SOURCE_REPOS', 'example-org/bench-a');
    const fetchMock = stubFetch(runResponse('example-org/single'));

    const { fetchGithubRun } = createWorkflowRunServices({} as never, 'test-token', [
      'example-org/single',
    ]);

    await expect(fetchGithubRun(RUN_ID)).resolves.toMatchObject({ runAttempt: 2 });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      `https://api.github.com/repos/example-org/single/actions/runs/${RUN_ID}`,
    ]);
  });
});

describe('getOrCreateWorkflowRun', () => {
  it.each([
    ['the GitHub lookup failed', null],
    ['the run is still in progress', { status: 'in_progress', conclusion: null }],
  ])('rejects a run without a conclusion when %s', async (_case, ghInfo) => {
    const sqlMock = mock(() => Promise.resolve([{ id: 7 }]));
    const { getOrCreateWorkflowRun } = createWorkflowRunServices(sqlMock as never, 'test-token');

    await expect(
      getOrCreateWorkflowRun({
        githubRunId: RUN_ID,
        runAttempt: 1,
        name: `CI Run ${RUN_ID}`,
        date: '2026-08-01',
        createdAt: '2026-08-01T12:00:00Z',
        requireConclusion: true,
        ghInfo: ghInfo && {
          name: 'Run Sweep',
          htmlUrl: '',
          createdAt: '2026-08-01T12:00:00Z',
          runStartedAt: null,
          headSha: null,
          headBranch: null,
          headCommitMessage: null,
          runAttempt: 1,
          pullRequests: [],
          ...ghInfo,
        },
      }),
    ).rejects.toThrow(`run ${RUN_ID} attempt 1 has no conclusion`);
    expect(sqlMock).not.toHaveBeenCalled();
  });

  it('stores a run whose GitHub lookup failed when a conclusion is not required', async () => {
    const db = await migratedPglite();
    const sql = await pgliteDriverSql(db);
    try {
      const { getOrCreateWorkflowRun } = createWorkflowRunServices(sql, 'test-token');

      const id = await getOrCreateWorkflowRun({
        githubRunId: RUN_ID,
        name: 'Run Sweep',
        date: '2026-08-01',
        createdAt: '2026-08-01T12:00:00Z',
        ghInfo: null,
      });

      const { rows } = await db.query(
        'SELECT id::text AS id, run_attempt, conclusion FROM workflow_runs',
      );
      expect(rows).toEqual([{ id: String(id), run_attempt: 0, conclusion: null }]);
    } finally {
      await sql.end();
      await db.close();
    }
  });
});
