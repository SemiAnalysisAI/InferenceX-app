import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { expect, it } from 'bun:test';
import { sampleOriginal, scanFrameSignals } from '../../../scripts/check-video-frames';

function encodeFrames(frames: Buffer[]) {
  return execFileSync(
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
}

function lumaFrames(values: number[]) {
  return values.map((value) => {
    const frame = Buffer.alloc(32 * 16 * 1.5, 128);
    frame.fill(value, 0, 32 * 16);
    return frame;
  });
}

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
    const data = encodeFrames(frames);
    const check = await sampleOriginal(data, createHash('sha256').update(data).digest('hex'));
    expect(check.darkFrames).toEqual({ count: 2, first: 1 / 16 });
    expect(check.frames.map((f) => f.seconds)).toEqual(Array.from({ length: 11 }, (_, i) => i / 8));
    expect(new Set(check.frames.map((f) => f.jpeg)).size).toBe(1);
  },
);

it.skipIf(['ffmpeg', 'ffprobe'].some((tool) => spawnSync(tool, ['-version']).error))(
  'counts a half-second still span through the last frame without making JPEGs',
  async () => {
    const values = Array.from({ length: 21 }, (_, i) => (i < 13 ? 32 + i : 128));
    const data = encodeFrames(lumaFrames(values));
    const result = await sampleOriginal(
      data,
      createHash('sha256').update(data).digest('hex'),
      true,
    );
    expect(result.frameCount).toBe(21);
    expect(result.frames).toEqual([]);
    expect(result.stillSpans).toEqual({ count: 1, first: 13 / 16 });
    expect(result.brightnessAlternation).toBeNull();
  },
);

it.skipIf(['ffmpeg', 'ffprobe'].some((tool) => spawnSync(tool, ['-version']).error))(
  'counts sustained full-frame brightness alternation in scan-only mode',
  async () => {
    const values = Array.from({ length: 21 }, (_, i) => (i % 2 ? 180 : 40));
    const data = encodeFrames(lumaFrames(values));
    const result = await sampleOriginal(
      data,
      createHash('sha256').update(data).digest('hex'),
      true,
    );
    expect(result.frameCount).toBe(21);
    expect(result.frames).toEqual([]);
    expect(result.stillSpans).toBeNull();
    expect(result.brightnessAlternation).toEqual({ count: 1, first: 1 / 16 });
  },
);

it.skipIf(['ffmpeg', 'ffprobe'].some((tool) => spawnSync(tool, ['-version']).error))(
  'does not call one full-frame scene cut brightness alternation',
  async () => {
    const values = Array.from({ length: 21 }, (_, i) => (i < 10 ? 40 : 180));
    const data = encodeFrames(lumaFrames(values));
    const result = await sampleOriginal(
      data,
      createHash('sha256').update(data).digest('hex'),
      true,
    );
    expect(result.brightnessAlternation).toBeNull();
  },
);

it('rejects metadata that omits a decoded frame', () => {
  const oneFrame = 'frame:0    pts:0       pts_time:0\nlavfi.signalstats.YAVG=80\n';
  expect(() => scanFrameSignals(oneFrame, [0, 1 / 16], 2 / 16)).toThrow('Incomplete frame scan');
});
