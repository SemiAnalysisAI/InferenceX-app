import { describe, expect, it } from 'bun:test';

import { classify, distribution, documentParts } from '../../../scripts/measure-video-documents';
import { approvalPath } from './video-storage';

const root = 'h3-video-media/v1';

describe('measure-video-documents', () => {
  it('joins an index, its receipt and its quality file, and skips History snapshots', () => {
    const key = '123/h3-results-123-1-wan22_9';
    const index = classify(`${root}/runs/${key}.json`);
    expect(index).toMatchObject({ kind: 'index', key, runId: '123' });
    // History's receipt check resolves the receipt from the parsed artifact.
    if (index.kind !== 'index') throw new Error('not an index');
    expect(approvalPath(index.runId, index.artifact)).toBe(`${root}/approvals/${key}.json`);
    expect(classify(`${root}/approvals/${key}.json`)).toMatchObject({ kind: 'approval', key });
    expect(classify(`${root}/quality/${key}.json`)).toMatchObject({ kind: 'quality', key });
    expect(classify(`${root}/runs/history/v10/1765000000000.json`)).toEqual({ kind: 'history' });
    expect(classify(`${root}/renditions/${'a'.repeat(64)}/web/${'b'.repeat(64)}.json`)).toEqual({
      kind: 'rendition',
    });
    expect(classify(`${root}/objects/${'a'.repeat(64)}/clip.mp4`)).toEqual({ kind: 'other' });
  });

  it('reports nearest-rank percentiles', () => {
    const sizes = Array.from({ length: 20 }, (_, index) => 20 - index);
    expect(distribution(sizes)).toEqual({
      count: 20,
      min: 1,
      median: 10,
      p95: 19,
      max: 20,
      total: 210,
    });
    expect(distribution([7])).toMatchObject({ median: 7, p95: 7, max: 7 });
  });

  it('splits an index into its bundle documents and texts by path', () => {
    const index = {
      storageVersion: 1,
      sources: [
        {
          id: '123',
          documents: [
            ['result.json', { cells: 'x'.repeat(100) }],
            ['manifest.json', { a: 1 }],
          ],
          texts: [['report/index.html', 'y'.repeat(50)]],
        },
      ],
    };
    const parts = documentParts(index, 'index');
    expect(parts[0]).toEqual(['sources[0].documents[result.json]', 112]);
    expect(parts.map(([name]) => name)).toContain('sources[0].texts[report/index.html]');
    expect(parts.map(([name]) => name)).toContain('sources[0].documents[manifest.json]');
    expect(documentParts({ pairs: [1, 2], version: 1 }, 'quality')).toEqual([
      ['pairs', 5],
      ['version', 1],
    ]);
  });
});
