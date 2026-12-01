import { describe, expect, it } from 'bun:test';
import { clipsPerSecond, perGpuHour, type VideoPoint } from './metrics';

// H200, H100 and B200 C1 cells from the retained 2026-09-09 serving-smoke artifacts
// (cypress/fixtures/api/video-history.json).
const h200: VideoPoint = {
  id: '34342452354.10107476604:c1',
  runId: '34342452354',
  artifactId: 10107476604,
  cell: 'c1',
  hardwareKey: 'h200',
  hardwareName: 'NVIDIA H200',
  runtime: '71de97b264b04dcd514cf904003028aefe9775c8',
  model: 'MiniMaxAI/MiniMax-H3',
  workload: '1344 × 768 · 8 s · 24 fps · 50 steps · MiniMaxAI/MiniMax-H3 @ 42ed227ee7df',
  concurrency: 1,
  participating: 4,
  allocated: 4,
  replicas: null,
  valid: 20,
  completed: 20,
  scheduled: 20,
  failed: 0,
  samples: 20,
  p50: 150.61379817902343,
  p90: 151.10486977093387,
  wallSeconds: 3013.44202613004,
  durationSeconds: 8,
  frameCount: 192,
  energyKj: 410.954300515549,
  avgPowerW: 2727.484797810607,
  enforcedLimitW: 2800,
  server: { tp: 2, ulysses: 2, attention: 'auto' },
  status: 'complete',
  observedAt: '2026-09-09T10:00:00Z',
};
// H100 and B200 reserved eight boards and generated on four.
const h100: VideoPoint = {
  ...h200,
  id: 'x',
  hardwareKey: 'h100',
  hardwareName: 'NVIDIA H100 80GB HBM3',
  p50: 167.33339739358053,
  p90: 168.11354550393298,
  wallSeconds: 3349.37367718108,
  allocated: 8,
  energyKj: 431.14963489170344,
  avgPowerW: 2574.550733165641,
};
const b200: VideoPoint = {
  ...h200,
  id: 'y',
  hardwareKey: 'b200',
  hardwareName: 'NVIDIA B200',
  p50: 77.94495720259147,
  p90: 78.31597462110221,
  wallSeconds: 1561.6792716470081,
  allocated: 8,
  energyKj: 301.08754501100987,
  avgPowerW: 3856.016973742528,
  enforcedLimitW: 4000,
};

describe('video metrics', () => {
  it('derives videos per GPU-hour from valid clips, wall time and GPUs', () => {
    // 20 clips × 3600 s / (wall s × 4 boards).
    expect(perGpuHour(h200.valid, h200.wallSeconds, 4)).toBeCloseTo(5.9732, 3);
    expect(perGpuHour(h100.valid, h100.wallSeconds, 4)).toBeCloseTo(5.3741, 3);
    expect(perGpuHour(b200.valid, b200.wallSeconds, 4)).toBeCloseTo(11.526, 3);
    expect(perGpuHour(h100.valid, h100.wallSeconds, 8)).toBeCloseTo(2.687, 3);
  });
  it('returns null instead of zero for missing inputs', () => {
    expect(clipsPerSecond({ valid: 0, wallSeconds: h200.wallSeconds })).toBeNull();
    expect(clipsPerSecond({ valid: 20, wallSeconds: null })).toBeNull();
    for (const gpus of [null, 0, 2.5]) expect(perGpuHour(20, h200.wallSeconds, gpus)).toBeNull();
    expect(perGpuHour(0, h200.wallSeconds, 4)).toBeNull();
    expect(perGpuHour(20, null, 4)).toBeNull();
  });
});
