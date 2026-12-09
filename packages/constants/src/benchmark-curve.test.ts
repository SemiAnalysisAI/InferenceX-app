import { describe, expect, it } from 'bun:test';
import { benchmarkCurveScope, curveLineImages, type BenchmarkCurveInput } from './benchmark-curve';

const agg: BenchmarkCurveInput = {
  model: 'glm5.2',
  hardware: 'gb300',
  framework: 'dynamo-trt',
  precision: 'fp4',
  benchmark_type: 'agentic_traces',
  isl: null,
  osl: null,
  spec_method: 'mtp',
  disagg: false,
  offload_mode: 'off',
};

describe('benchmarkCurveScope', () => {
  it('replaces AgentX curves across topology, speculative decoding and offload choices', () => {
    expect(benchmarkCurveScope(agg)).toBe(
      benchmarkCurveScope({
        ...agg,
        disagg: true,
        spec_method: 'none',
        offload_mode: 'on',
      }),
    );
  });
  it.each([
    { model: 'dsv4' },
    { hardware: 'gb200' },
    { framework: 'sglang' },
    { precision: 'fp8' },
    { benchmark_type: 'single_turn', isl: 1024, osl: 1024 },
  ])('keeps a separate replacement scope for %j', (change) => {
    expect(benchmarkCurveScope(agg)).not.toBe(benchmarkCurveScope({ ...agg, ...change }));
  });
  it.each([{ disagg: true }, { offload_mode: 'on' }, { spec_method: 'none' }, { isl: 8192 }])(
    'preserves fixed-sequence distinctions for %j',
    (change) => {
      const fixed = { ...agg, benchmark_type: 'single_turn', isl: 1024, osl: 1024 };
      expect(benchmarkCurveScope(fixed)).not.toBe(benchmarkCurveScope({ ...fixed, ...change }));
    },
  );
});

describe('curveLineImages', () => {
  it('splits AgentX lines by AGG/disagg and offload, as InferenceX does', () => {
    expect(
      curveLineImages([
        { ...agg, image: 'a' },
        { ...agg, disagg: true, image: 'b' },
        { ...agg, offload_mode: 'on', image: 'c' },
      ]),
    ).not.toBeNull();
    expect(
      curveLineImages([
        { ...agg, image: 'a' },
        { ...agg, spec_method: 'none', image: 'b' },
      ]),
    ).toEqual(new Map());
    expect(
      curveLineImages([
        { ...agg, offload_mode: null, image: 'a' },
        { ...agg, image: 'b' },
      ]),
    ).toEqual(new Map());
  });

  it('leaves out a line that mixes images and still pins the single-image lines', () => {
    expect(
      curveLineImages([
        { ...agg, image: 'a' },
        { ...agg, image: 'b' },
        { ...agg, disagg: true, image: 'd' },
      ]),
    ).toEqual(new Map([[JSON.stringify([true, agg.offload_mode ?? 'off']), 'd']]));
    expect(
      curveLineImages([
        { ...agg, image: 'a' },
        { ...agg, image: null },
      ]),
    ).toBeNull();
  });
});
