import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { expect, it } from 'bun:test';
import { sampleOriginal } from '../../../scripts/check-video-frames';

it.skipIf(['ffmpeg', 'ffprobe'].some((tool) => spawnSync(tool, ['-version']).error))(
  'counts wholly dark frames between samples, even if every JPEG is the same',
  async () => {
    // Only frames 1 and 5 are uniformly Y=16. A single pixel at 17 excludes every other frame.
    const frames = Array.from({ length: 21 }, (_, i) => {
      const frame = Buffer.alloc(32 * 16 * 1.5, 128);
      frame.fill(16, 0, 32 * 16);
      if (i !== 1 && i !== 5) frame[0] = 17;
      return frame;
    });
    const data = execFileSync(
      'ffmpeg',
      [
        '-v',
        'error',
        '-f',
        'rawvideo',
        '-pix_fmt',
        'yuv420p',
        '-s',
        '32x16',
        '-r',
        '16',
        '-i',
        'pipe:0',
        '-c:v',
        'libx264',
        '-qp',
        '0',
        '-g',
        '1',
        '-movflags',
        'frag_keyframe+empty_moov',
        '-f',
        'mp4',
        'pipe:1',
      ],
      { input: Buffer.concat(frames) },
    );
    const check = await sampleOriginal(data, createHash('sha256').update(data).digest('hex'));
    expect(check.darkFrames).toEqual({ count: 2, first: 1 / 16 });
    expect(check.frames.map((f) => f.seconds)).toEqual(Array.from({ length: 11 }, (_, i) => i / 8));
    expect(new Set(check.frames.map((f) => f.jpeg)).size).toBe(1);
  },
);
