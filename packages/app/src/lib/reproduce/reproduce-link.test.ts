// @test-environment jsdom
import { describe, expect, it } from 'bun:test';

import { buildReproduceConfig } from './reproduce-config';

import type { ReproducePayload } from './reproduce-payload';
import {
  parseReproduceLink,
  pointFromReproducePayload,
  replaceReproduceLink,
  withReproduceLink,
} from './reproduce-link';

describe('reproduce links', () => {
  it('round-trips the result and tab, keeping the chart state around them', () => {
    const href = withReproduceLink('https://x.test/infx?g_model=dsr1', { id: 42, tab: 'config' });
    expect(href).toBe('https://x.test/infx?g_model=dsr1&reproduce=42&reproduce_tab=config');
    expect(parseReproduceLink(new URL(href).search)).toEqual({ id: 42, tab: 'config' });
    expect(withReproduceLink(href, null)).toBe('https://x.test/infx?g_model=dsr1');
  });

  it('opens on the command for the default or an unknown tab, and ignores overlay ids', () => {
    expect(withReproduceLink('https://x.test/', { id: 7, tab: 'command' })).toBe(
      'https://x.test/?reproduce=7',
    );
    expect(parseReproduceLink('?reproduce=7&reproduce_tab=nope')).toEqual({
      id: 7,
      tab: 'command',
    });
    expect(parseReproduceLink('?reproduce=-1')).toBeNull();
    expect(parseReproduceLink('?reproduce=abc')).toBeNull();
  });

  it('rebuilds a disaggregated point the drawer can show from the stored record', () => {
    const point = pointFromReproducePayload({
      id: 9,
      config: {
        model: 'DeepSeek-R1-0528',
        hardware: 'b200',
        framework: 'dynamo-sglang',
        precision: 'fp8',
        spec_decoding: 'none',
        conc: 64,
        disagg: true,
        topology: {
          prefill: { gpus: 8, workers: 1, tp: 8 },
          decode: { gpus: 24, workers: 3, tp: 8 },
        },
        date: '2026-11-01',
      },
      run: { run_url: 'https://github.com/r/1', head_sha: null },
      logs: null,
    } as unknown as ReproducePayload);
    expect(point).toMatchObject({
      id: 9,
      hw: 'b200',
      precision: 'fp8',
      num_prefill_gpu: 8,
      decode_num_workers: 3,
      run_url: 'https://github.com/r/1',
    });
    expect(String(point.hwKey)).toStartWith('b200_dynamo-sglang');
  });

  it('keeps the context-parallel sizes, so a link reopens the same stored topology', () => {
    const topology = {
      prefill: { gpus: 8, workers: 1, tp: 8, dcp_size: 2, pcp_size: 2, dwdp_size: 4 },
      decode: { gpus: 16, workers: 2, tp: 8, dcp_size: 4, pcp_size: 1 },
    };
    const point = pointFromReproducePayload({
      id: 9,
      config: { hardware: 'b200', framework: 'dynamo-trt', disagg: true, topology },
      run: { run_url: null, head_sha: null },
      logs: null,
    } as unknown as ReproducePayload);
    expect(buildReproduceConfig(point).topology).toMatchObject(topology);
  });

  it('lets only the last drawer to write the link clear it', () => {
    const linked = {};
    const chart = {};
    replaceReproduceLink({ id: 5, tab: 'command' }, linked);
    replaceReproduceLink({ id: 7, tab: 'config' }, chart);
    replaceReproduceLink(null, linked);
    expect(window.location.search).toBe('?reproduce=7&reproduce_tab=config');
    replaceReproduceLink(null, chart);
    expect(window.location.search).toBe('');
  });
});
