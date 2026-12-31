import { describe, expect, it, vi } from 'bun:test';
import { publishVideoResults, type VideoPublicationRequest } from './video-publication';

const republish = { mergeRunId: null, selectionArtifactId: null };

describe('explicit video publication job', () => {
  it('submits only unique artifacts from the selected source run, including an existing index', async () => {
    const get = vi.fn().mockResolvedValue({
      artifacts: [
        { id: 20, name: 'h3-video-10-1', stored: true },
        { id: 20, name: 'h3-video-10-1' },
        { id: 21, expired: true },
        { id: 22, name: 'h3-video-10-2' },
      ],
    });
    const post = vi.fn((body: VideoPublicationRequest) =>
      Promise.resolve({
        version: 1,
        runId: body.runId,
        artifactId: Number(body.artifactId),
        artifactName: `h3-video-10-${body.artifactId === '20' ? '1' : '2'}`,
        mergeRunId: '99',
        sources: [{}, {}],
        quality: body.artifactId === '20' ? 20 : null,
        selectedArtifactIds: [20, 22],
      }),
    );
    const onStored = vi.fn();
    const merge = { mergeRunId: '99', selectionArtifactId: '7' };
    await publishVideoResults({ get, post, runId: '10', merge, onStored });
    expect(get).toHaveBeenCalledExactlyOnceWith('?run=10');
    expect(post.mock.calls.map(([body]) => body)).toEqual([
      { runId: '10', artifactId: '20', ...merge },
      { runId: '10', artifactId: '22', ...merge },
    ]);
    expect(onStored.mock.calls).toEqual([
      ['10', '20', 2, 20],
      ['10', '22', 2, null],
    ]);
  });

  it('fails a merge publication that leaves a selected artifact unpublished', async () => {
    // The run listing misses artifact 22, which the merge selection names beside artifact 20.
    const get = vi.fn().mockResolvedValue({ artifacts: [{ id: 20, name: 'h3-video-10-1' }] });
    const post = vi.fn().mockResolvedValue({ sources: [{}], selectedArtifactIds: [20, 22] });
    const merge = { mergeRunId: '99', selectionArtifactId: '7' };
    await expect(
      publishVideoResults({ get, post, runId: '10', merge, onStored: vi.fn() }),
    ).rejects.toThrow('did not publish selected H3 artifact 22');
  });

  it('never approves without a merge run', async () => {
    const artifacts = [
      { id: 20, name: 'h3-video-10-1', stored: true },
      { id: 21, name: 'h3-video-10-2' },
    ];
    const get = vi.fn().mockResolvedValue({ artifacts });
    // Null is the App's answer for an artifact it never approved: nothing is published.
    const post = vi.fn().mockResolvedValue(null);
    const input = { get, post, runId: '10', onStored: vi.fn() };
    await expect(publishVideoResults({ ...input, merge: republish })).rejects.toThrow(
      'The App published no H3 artifact of the source run',
    );
    expect(post.mock.calls.map(([body]) => body)).toEqual([
      { runId: '10', artifactId: '20', ...republish },
      { runId: '10', artifactId: '21', ...republish },
    ]);
    expect(input.onStored).not.toHaveBeenCalled();
  });

  it('reports one failed artifact while still publishing the later exact artifact', async () => {
    const get = vi.fn().mockResolvedValue({
      artifacts: [
        { id: 20, name: 'h3-video-10-1' },
        { id: 21, name: 'h3-video-10-2' },
      ],
    });
    const post = vi
      .fn()
      .mockRejectedValueOnce(new Error('checksum mismatch'))
      .mockResolvedValueOnce({
        version: 1,
        runId: '10',
        artifactId: 21,
        artifactName: 'h3-video-10-2',
        // A manual republish returns the approval recorded by the original dispatch.
        mergeRunId: '99',
        sources: [{}],
        quality: 'failed',
      });
    const onStored = vi.fn();
    await expect(
      publishVideoResults({ get, post, runId: '10', merge: republish, onStored }),
    ).rejects.toThrow('1 video publications failed');
    expect(onStored).toHaveBeenCalledExactlyOnceWith('10', '21', 1, 'failed');
  });

  it('rejects an empty artifact list', async () => {
    const get = vi.fn().mockResolvedValue({ artifacts: [] });
    const post = vi.fn();
    await expect(
      publishVideoResults({ get, post, runId: '10', merge: republish, onStored: vi.fn() }),
    ).rejects.toThrow('No H3 artifact');
    expect(post).not.toHaveBeenCalled();
  });

  it('republishes just the requested results in a mixed run and requires every approval', async () => {
    const get = vi.fn().mockResolvedValue({ artifacts: [{ id: 10 }, { id: 11 }, { id: 12 }] });
    const post = vi.fn((body: VideoPublicationRequest) =>
      Promise.resolve(body.artifactId === '12' ? null : { sources: [{}], quality: 20 }),
    );
    const input = { get, post, runId: '9', merge: republish, onStored: vi.fn() };
    await expect(publishVideoResults({ ...input, artifactIds: '11, 12' })).rejects.toThrow(
      'did not publish selected H3 artifact 12',
    );
    expect(post.mock.calls.map(([body]) => body)).toEqual([
      { runId: '9', artifactId: '11', ...republish },
      { runId: '9', artifactId: '12', ...republish },
    ]);
  });

  it('checks the full selection before writing and never narrows a merge', async () => {
    const get = vi.fn().mockResolvedValue({ artifacts: [{ id: 10 }, { id: 11, expired: true }] });
    const post = vi.fn();
    const input = { get, post, runId: '9', merge: republish, onStored: vi.fn() };
    for (const artifactIds of ['10,11', '10,', ' ']) {
      await expect(publishVideoResults({ ...input, artifactIds })).rejects.toThrow('artifact ID');
    }
    const merge = { mergeRunId: '8', selectionArtifactId: '7' };
    await expect(publishVideoResults({ ...input, merge, artifactIds: '10' })).rejects.toThrow(
      'manual',
    );
    expect(post).not.toHaveBeenCalled();
  });

  it('does not count an HTTP success without scores as a completed quality backfill', async () => {
    const get = vi.fn().mockResolvedValue({ artifacts: [{ id: 10 }] });
    const post = vi.fn().mockResolvedValue({ sources: [{}], quality: null });
    const input = { get, post, runId: '9', merge: republish, onStored: vi.fn() };
    await expect(publishVideoResults({ ...input, artifactIds: '10' })).rejects.toThrow(
      '1 video publications failed',
    );
  });
});
