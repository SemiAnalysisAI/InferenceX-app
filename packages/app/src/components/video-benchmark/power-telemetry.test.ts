import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'bun:test';

import { computeGpuStats } from '@/components/gpu-power/types';

import { at, loadBundle, number, rows, text, type Json } from './bundle';
import { videoPowerSeries, videoPowerTelemetry } from './power-telemetry';
import { servingCells } from './serving';

const fixture = join(import.meta.dirname, 'fixtures/native-serving-bundle');
const read = () => loadBundle(async (path) => new Blob([await readFile(join(fixture, path))]));
const record = (value: Json) => value as Record<string, Json>;

async function firstCell() {
  const bundle = await read();
  return { bundle, cell: servingCells(bundle)[0] };
}

describe('videoPowerTelemetry', () => {
  it('turns the measurement window into one telemetry row per GPU per valid sample', async () => {
    const { bundle, cell } = await firstCell();
    const telemetry = videoPowerTelemetry(bundle, cell)!;
    const uuids = rows(at(cell.power, 'gpu_uuids')) as string[];
    const start = number(at(cell.power, 'window', 'start_unix'))!;
    const end = number(at(cell.power, 'window', 'end_unix'))!;
    const inWindow = rows(at(cell.power, 'sample_series')).filter((sample) => {
      const time = number(at(sample, 'unix_seconds'))!;
      return at(sample, 'valid') === true && time >= start && time <= end;
    });

    expect(telemetry.gpuCount).toBe(uuids.length);
    expect(telemetry.data).toHaveLength(inWindow.length * uuids.length);
    expect(telemetry.sampleCount).toBe(telemetry.data.length);
    const times = telemetry.data.map((row) => Date.parse(row.timestamp) / 1000);
    expect(Math.min(...times)).toBe(start);
    expect(Math.max(...times)).toBe(end);
    expect(Date.parse(telemetry.startedAt) / 1000).toBe(start);
    expect(Date.parse(telemetry.endedAt) / 1000).toBe(end);
    expect(telemetry.sampleIntervalS).toBe(1);
    // Each GPU's line is its own per_gpu_watts, never the aggregate.
    for (const [index, uuid] of uuids.entries()) {
      const watts = telemetry.data.filter((row) => row.index === index).map((row) => row.power);
      expect(watts).toEqual(inWindow.map((sample) => number(at(sample, 'per_gpu_watts', uuid))));
    }
  });

  it('carries per-GPU role, energy and sample gap, and its stats agree with the document peaks', async () => {
    const { bundle, cell } = await firstCell();
    const telemetry = videoPowerTelemetry(bundle, cell)!;
    const stats = computeGpuStats(telemetry.data, 'power');
    for (const chip of telemetry.chips) {
      const entry = at(cell.power, 'per_gpu', chip.uuid);
      expect(chip.role).toBe(at(entry, 'role') as string);
      expect(chip.energyJ).toBe(number(at(entry, 'energy_j')));
      expect(chip.maxSampleGapS).toBe(number(at(entry, 'max_sample_gap_s')));
      expect(stats.find((row) => row.gpuIndex === chip.index)?.max).toBe(
        number(at(entry, 'observed_peak_power_w'))!,
      );
    }
  });

  it('numbers GPUs in the document order, not by UUID', async () => {
    const { bundle, cell } = await firstCell();
    const uuids = rows(at(cell.power, 'gpu_uuids')) as string[];
    record(cell.power).gpu_uuids = uuids.toReversed();
    const telemetry = videoPowerTelemetry(bundle, cell)!;
    expect(telemetry.chips.map((chip) => chip.uuid)).toEqual(uuids.toReversed());
  });

  it('keeps chip numbers when a listed GPU has no samples', async () => {
    const { bundle, cell } = await firstCell();
    const uuids = rows(at(cell.power, 'gpu_uuids')) as string[];
    const missing = uuids[1];
    for (const sample of rows(at(cell.power, 'sample_series')))
      delete record(record(sample).per_gpu_watts)[missing];
    const telemetry = videoPowerTelemetry(bundle, cell)!;
    expect(telemetry.chips.map((chip) => chip.uuid)).toEqual(uuids);
    expect(telemetry.gpuCount).toBe(uuids.length);
    expect(telemetry.data.some((row) => row.index === 1)).toBe(false);
    expect(new Set(telemetry.data.map((row) => row.index))).toEqual(
      new Set(uuids.flatMap((_, index) => (index === 1 ? [] : [index]))),
    );
  });

  it('names the collector from the sensor scope, not the harness source', async () => {
    const { bundle, cell } = await firstCell();
    const scope = (value: string) => ({
      ...cell,
      power: { ...record(cell.power), source: 'srt-slurm', semantics: { scope: value } },
    });
    expect(
      videoPowerTelemetry(bundle, scope('gpu_device_board_as_reported_by_dcgm'))!.sidecars,
    ).toEqual({ context: { producer: 'gpu_device_board_as_reported_by_dcgm' } });
    expect(
      videoPowerTelemetry(bundle, { ...cell, power: { ...record(cell.power), semantics: {} } })!
        .sidecars,
    ).toEqual({ context: { producer: text(at(cell.power, 'source')) } });
  });

  it('drops samples the producer marked invalid', async () => {
    const { bundle, cell } = await firstCell();
    const before = videoPowerTelemetry(bundle, cell)!.data.length;
    const start = number(at(cell.power, 'window', 'start_unix'))!;
    const sample = rows(at(cell.power, 'sample_series')).find(
      (entry) => number(at(entry, 'unix_seconds')) === start + 10,
    )!;
    record(sample).valid = false;
    const after = videoPowerTelemetry(bundle, cell)!;
    expect(after.data).toHaveLength(before - after.gpuCount);
    expect(after.data.some((row) => Date.parse(row.timestamp) / 1000 === start + 10)).toBe(false);
  });

  it('shows nothing for a trace that recorded only totals', async () => {
    const { bundle, cell } = await firstCell();
    for (const sample of rows(at(cell.power, 'sample_series'))) delete record(sample).per_gpu_watts;
    expect(videoPowerTelemetry(bundle, cell)).toBeNull();
  });

  it('shows nothing when the power validation failed', async () => {
    const { bundle, cell } = await firstCell();
    record(bundle.documents.get(`gpu/${cell.id}/aggregate.json`)!).power_valid = 0;
    expect(videoPowerTelemetry(bundle, cell)).toBeNull();
    expect(videoPowerSeries(bundle, cell)).toBeNull();
  });

  it('buckets into the PowerX timeline series, one row per GPU', async () => {
    const { bundle, cell } = await firstCell();
    const telemetry = videoPowerTelemetry(bundle, cell)!;
    const series = videoPowerSeries(bundle, cell)!;
    expect(series.gpus).toEqual(telemetry.chips.map((chip) => chip.index));
    expect(series.power).toHaveLength(telemetry.gpuCount);
    expect(series.t).toHaveLength(telemetry.data.length / telemetry.gpuCount);
  });
});
