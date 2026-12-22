import { describe, expect, it, mock, vi } from 'bun:test';
import { mocked } from '@/test/helpers';

mock.module('@semianalysisai/inferencex-db/connection', () => ({ getVideoGenXDb: () => ({}) }));
mock.module('@semianalysisai/inferencex-db/queries/videogenx', () => ({
  videoHistoryRows: vi.fn(),
  videoIndexDocuments: vi.fn(),
  videoPublishedDocuments: vi.fn(),
}));

const { videoHistoryRows, videoIndexDocuments, videoPublishedDocuments } =
  await import('@semianalysisai/inferencex-db/queries/videogenx');
const { VIDEO_HISTORY_PROJECTION } = await import('./video-history-store');
const { databasePublishedArtifact, databaseVideoHistory } = await import('./video-db-read');

const index = (id: number) => ({
  storageVersion: 1 as const,
  runId: '10',
  artifact: { id, name: `h3-results-10-1-c${id}`, expired: false, size_in_bytes: 0 },
  sources: [],
});

describe('VideoGenX database reads', () => {
  it('projects again a row an older projection wrote, and stamps every entry approved', async () => {
    mocked(videoHistoryRows).mockResolvedValue([
      {
        id: '2',
        history: { id: 'current', sources: [] },
        historyProjection: VIDEO_HISTORY_PROJECTION,
        publishedAt: '2026-12-08T10:00:00.000Z',
      },
      {
        id: '1',
        history: { id: 'stale', sources: [] },
        historyProjection: VIDEO_HISTORY_PROJECTION - 1,
        publishedAt: '2026-12-07T10:00:00.000Z',
      },
    ]);
    mocked(videoIndexDocuments).mockResolvedValue(new Map([['1', index(20)]]));
    const { page } = await databaseVideoHistory(1);
    expect(videoIndexDocuments).toHaveBeenCalledWith({}, ['1']);
    expect(
      page.entries.map(({ id, publishedAt, approved }) => [id, publishedAt, approved]),
    ).toEqual([
      ['current', '2026-12-08T10:00:00.000Z', true],
      ['10.20', '2026-12-07T10:00:00.000Z', true],
    ]);
  });

  it('serves an artifact in the shape the Blob read serves, with its quality', async () => {
    const stored = index(20);
    const source = { id: 's', documents: [], checksums: [], assets: [] };
    mocked(videoPublishedDocuments).mockResolvedValue({
      index: {
        ...stored,
        sources: [
          {
            ...source,
            texts: [
              ['report/index.html', 'r'],
              ['logs/run.txt', 'x'],
            ],
          },
        ],
      },
      quality: { version: 1, runId: '10', artifactId: 20, pairs: [], unscored: [] },
    });
    expect(await databasePublishedArtifact('10', '20')).toEqual({
      ...stored,
      sources: [{ ...source, texts: [['report/index.html', 'r']] }],
      quality: [],
      unscored: [],
    });
  });
});
