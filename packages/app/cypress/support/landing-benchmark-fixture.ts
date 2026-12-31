import { getGpuSpecs } from '@/lib/catalog/constants';

import { b300Rows } from './overlay-fixtures';

// The default benchmark snapshot only contains fixed-length R1 runs. Supply the same
// AgentX measurements to both endpoints, independent of changes to published chip rates.
export function landingBenchmarkFixture() {
  const date = '2026-12-21';
  const hardware = ['b200', 'mi355x'];
  const rows = hardware.flatMap((gpu, index) => {
    const rate = getGpuSpecs(gpu).costh;
    return b300Rows(null, gpu, [
      [8, 300, (5000 - index * 1000) * rate, 24],
      [4, 400, (3500 - index * 1000) * rate, 18],
    ]).map((row) => ({ ...row, model: 'dsv41flash', date }));
  });
  const series = hardware.map((gpu) => ({
    hwKey: `${gpu}_sglang`,
    bestPerSku: true,
    points: rows
      .filter((row) => row.hardware === gpu)
      .map(({ metrics, precision }) => ({
        x: 1 / metrics.p90_itl,
        y: (metrics.tput_per_gpu * 3600) / getGpuSpecs(gpu).costh,
        precision,
        date,
        frontier: true,
        preview: false,
      })),
  }));
  return { rows, view: { params: { model: 'DeepSeek-V4.1-Flash', date: null }, series } };
}
