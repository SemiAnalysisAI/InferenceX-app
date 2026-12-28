import type { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi, mock } from 'bun:test';
import { artifactClips } from '@/components/video-benchmark/artifact-clips';
import { videoHistoryEntry } from '@/components/video-benchmark/history';
import { verifiedQuality } from '@/components/video-benchmark/reference-quality';
import { referenceQualityFixture } from '@/components/video-benchmark/reference-quality.fixture';
import type { StoredArtifact } from '@/components/video-benchmark/stored';

// Mocked before anything imports it, so the real route module (and its storage and cache
// clients) never loads in this file.
const GET = vi.fn<(request: NextRequest) => Promise<Response>>();
mock.module('@/app/api/video-runs/route', () => ({ GET }));
const { loadReferencePsnrEvidence, REFERENCE_PSNR_CELLS: PIN } =
  await import('./reference-psnr-evidence');
afterEach(() => vi.resetAllMocks());

/** One published artifact of the pinned run whose single clip scores `psnrDb`. */
function published(artifactId: number, hardware: string, manifestSha256: string, psnrDb = 25) {
  const f = referenceQualityFixture(4, PIN.runId, artifactId, manifestSha256, hardware);
  f.attachment.pairs[0].comparison.metrics.video_psnr_db = psnrDb;
  f.stored.quality = verifiedQuality(f.attachment, f.descriptor, f.stored, '9'.repeat(64)).pairs;
  return f.stored;
}

const B200 = published(7, 'NVIDIA B200', 'a'.repeat(64));
const H100 = published(8, 'NVIDIA H100', 'b'.repeat(64));
/** A pinned H100 cell published but never approved for the dashboard, scoring 12 dB and sorting first. */
const UNAPPROVED = published(9, 'NVIDIA H100', '4'.repeat(64), 12);

interface Cell {
  engine?: string;
  gpus?: number;
  model?: string;
}

/**
 * Cells of the same run outside the guide's comparison, one differing field each. Each scores
 * 12 dB and sorts before the pinned B200 cell, so a missed filter shows up as a 12 dB score.
 */
const OUTSIDE: [StoredArtifact, Cell][] = [
  [published(10, 'NVIDIA B200', '0'.repeat(64), 12), { engine: 'vllm-omni' }],
  [published(11, 'NVIDIA B200', '1'.repeat(64), 12), { gpus: 8 }],
  [published(12, 'NVIDIA B200', '2'.repeat(64), 12), { model: 'Wan-AI/Wan2.2-T2V-A14B-Diffusers' }],
  [published(13, 'NVIDIA A100', '3'.repeat(64), 12), {}],
];

/**
 * `saved`'s History entry, its cell served as the guide pins it apart from `cell`. B200 also
 * carries a second cell, which must not draw a second B200 row.
 */
function entry(saved: StoredArtifact, cell: Cell = {}) {
  const history = { ...videoHistoryEntry(saved, null), approved: saved !== UNAPPROVED };
  const [source] = history.sources;
  const [observation] = source.observations;
  const served = {
    ...observation,
    model: cell.model ?? PIN.model,
    participating: cell.gpus ?? PIN.gpus,
    results: observation.results && {
      ...observation.results,
      engine: cell.engine ?? PIN.engine,
    },
  };
  source.observations =
    saved === B200 ? [served, { ...served, id: 'second-cell', concurrency: 2 }] : [served];
  return history;
}

/** History newest first: the pinned run's B200 artifact has aged past the first window. */
function respond(query: URLSearchParams, failing?: number) {
  if (query.get('format') === 'history')
    return Response.json(
      query.get('page') === '1'
        ? {
            schemaVersion: 1,
            nextPage: 6,
            entries: [
              ...[H100, UNAPPROVED].map((saved) => entry(saved)),
              ...OUTSIDE.map(([saved, cell]) => entry(saved, cell)),
            ],
          }
        : { schemaVersion: 1, nextPage: null, entries: [entry(B200)] },
    );
  const id = Number(query.get('artifact'));
  if (query.get('format') !== 'clips' || id === failing) return new Response(null, { status: 503 });
  return Response.json(
    artifactClips(
      [B200, H100, UNAPPROVED, ...OUTSIDE.map(([saved]) => saved)].find(
        (saved) => saved.artifact.id === id,
      )!,
    ),
  );
}

function serve({ failing }: { failing?: number } = {}) {
  GET.mockImplementation((request) =>
    Promise.resolve(respond(request.nextUrl.searchParams, failing)),
  );
}

const drum = { caseId: 'drum-taps', prompt: 'A drummer taps a snare drum.', psnrDb: 25 };

describe('reference PSNR evidence', () => {
  it('reads only the pinned cells’ approved published scores from every History page, one entry per GPU', async () => {
    serve();
    expect(await loadReferencePsnrEvidence()).toEqual({
      runId: PIN.runId,
      hardware: [
        { hardwareKey: 'b200', scores: [drum] },
        { hardwareKey: 'h100', scores: [drum] },
      ],
    });
  });

  it('shows no scores, instead of failing the page, when one published read fails', async () => {
    serve({ failing: 8 });
    expect(await loadReferencePsnrEvidence()).toEqual({
      runId: PIN.runId,
      hardware: null,
    });
  });
});
