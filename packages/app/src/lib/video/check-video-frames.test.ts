import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'bun:test';
import { sampleOriginal, scanFrameSignals } from '../../../scripts/check-video-frames';

function inspect(frames: Buffer[], scanOnly: boolean) {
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
  return sampleOriginal(data, createHash('sha256').update(data).digest('hex'), scanOnly);
}

function frame(y: number) {
  return Buffer.alloc(32 * 16 * 1.5, 128).fill(y, 0, 32 * 16);
}

describe.skipIf(['ffmpeg', 'ffprobe'].some((tool) => spawnSync(tool, ['-version']).error))(
  'original media',
  () => {
    it('counts dark frames between 11 identical samples', async () => {
      const frames = Array.from({ length: 21 }, (_, i) => {
        const pixels = frame(16);
        if (i !== 1 && i !== 5) pixels[0] = 17;
        return pixels;
      });
      const check = await inspect(frames, false);
      expect(check.darkFrames).toEqual({ count: 2, first: 1 / 16 });
      expect(check.frames.map((f) => f.seconds)).toEqual(
        Array.from({ length: 11 }, (_, i) => i / 8),
      );
      expect(new Set(check.frames.map((f) => f.jpeg)).size).toBe(1);
    });

    it('separates rapid changes from a single cut into a half-second hold', async () => {
      const burst = Array.from({ length: 21 }, (_, i) => frame(i % 2 ? 180 : 40));
      const ramp = Array.from({ length: 13 }, (_, i) => frame(41 + i));
      const hold = Array.from({ length: 8 }, () => frame(180));
      const check = await inspect([...burst, ...ramp, ...hold], true);
      expect(check).toEqual({
        frameCount: 42,
        frames: [],
        darkFrames: null,
        brightnessAlternation: { count: 1, first: 1 / 16 },
        stillSpans: { count: 1, first: 34 / 16 },
      });
    });
  },
);

it('rejects metadata that omits a decoded frame', () => {
  const fields = ['YMAX', 'YAVG', 'YDIF', 'UDIF', 'VDIF'];
  const oneFrame = [
    'frame:0 pts:0 pts_time:0',
    ...fields.map((k) => `lavfi.signalstats.${k}=0`),
  ].join('\n');
  expect(() => scanFrameSignals(oneFrame, [0, 1 / 16], 2 / 16)).toThrow('Incomplete frame scan');
});
