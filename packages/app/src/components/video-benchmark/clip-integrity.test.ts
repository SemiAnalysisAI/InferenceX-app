import { describe, expect, it } from 'bun:test';
import type { Json } from './bundle';
import { clipIntegrity } from './clip-integrity';

const passed = (name: string, observed: Json, expected: Json): Json => ({
  name,
  status: 'passed',
  observed,
  expected,
});

// Trimmed from run 42410043203 (MiniMax-H3, B200): ceramic-wheel, then station-clock's metrics.
const media = (changes: Record<string, Json> = {}): Json => ({
  valid: true,
  decode_ok: true,
  checks: [
    passed('media.decode', true, true),
    passed('video.corrupt_frames', 0, 0),
    passed('video.width', 1344, 1344),
    passed('video.height', 768, 768),
    passed('video.frame_count', 124, 124),
    passed('video.fps', 24, { absolute_tolerance: 0.024, value: 24 }),
    { name: 'audio.required', status: 'not_applicable', observed: false, expected: false },
  ],
  metrics: {
    video_blank_fraction: 0,
    video_duplicate_fraction: 0,
    video_frozen_fraction: 0,
    video_mean_adjacent_frame_mae: 0.016263508794580394,
  },
  video: {
    frame_count: 124,
    width: 1344,
    height: 768,
    fps: 24,
    duration_seconds: 5.166666666666667,
  },
  ...changes,
});

describe('clipIntegrity', () => {
  it('reads a clean clip as its receipt records it', () => {
    expect(clipIntegrity(media())).toEqual({
      frames: 124,
      width: 1344,
      height: 768,
      fps: 24,
      asRequested: true,
      blank: 0,
      frozen: 0,
      duplicate: 0,
      passed: 6,
      failed: [],
    });
  });

  it('keeps a frozen share that no check gates', () => {
    const clock = clipIntegrity(
      media({
        metrics: {
          video_blank_fraction: 0,
          video_duplicate_fraction: 0,
          video_frozen_fraction: 0.35772357723577236,
        },
      }),
    );
    expect(clock).toMatchObject({
      frozen: 0.35772357723577236,
      blank: 0,
      duplicate: 0,
      failed: [],
    });
  });

  it('records nothing where the receipt has no metrics block', () => {
    expect(clipIntegrity(media({ metrics: null }))).toMatchObject({
      frames: 124,
      blank: null,
      frozen: null,
      duplicate: null,
    });
  });

  it('names a failed check with what was observed and expected', () => {
    const short = clipIntegrity(
      media({
        checks: [
          passed('video.width', 1344, 1344),
          passed('video.height', 768, 768),
          { name: 'video.frame_count', status: 'failed', observed: 120, expected: 124 },
          {
            name: 'video.fps',
            status: 'failed',
            observed: 23.2,
            expected: { absolute_tolerance: 0.024, value: 24 },
          },
        ],
      }),
    );
    expect(short).toMatchObject({
      asRequested: false,
      passed: 2,
      failed: [
        { name: 'video.frame_count', observed: '120', expected: '124' },
        {
          name: 'video.fps',
          observed: '23.2',
          expected: '{"absolute_tolerance":0.024,"value":24}',
        },
      ],
    });
  });
});
