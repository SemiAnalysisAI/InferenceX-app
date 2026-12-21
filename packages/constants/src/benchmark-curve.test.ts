import { describe, expect, it } from 'bun:test';
import {
  benchmarkCurveScope,
  benchmarkLineScope,
  curveLineImages,
  type BenchmarkCurveInput,
} from './benchmark-curve';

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

const scope = (spec_method: string, model = 'kimik3.1', framework = 'tokenspeed') =>
  benchmarkCurveScope({ ...agg, model, framework, spec_method });

describe('benchmarkCurveScope', () => {
  it('separates only the TokenSpeed methods assigned to distinct Kimi K3.1 graphs', () => {
    expect(scope('mtp')).not.toBe(scope('draft_model'));
    expect(scope('none')).not.toBe(scope('mtp'));
    expect(scope('none')).toBe(scope('other'));
    expect(scope('mtp', 'kimik3')).toBe(scope('draft_model', 'kimik3'));
    expect(scope('mtp', 'kimik3.1', 'vllm')).toBe(scope('none', 'kimik3.1', 'vllm'));
  });
  it('gives vLLM draft-model rows, wrapped or not, the CSplash curve', () => {
    for (const framework of ['vllm', 'llmd-vllm', 'dynamo-vllm']) {
      expect(scope('draft_model', 'kimik3.1', framework)).not.toBe(
        scope('mtp', 'kimik3.1', framework),
      );
      expect(scope('mtp', 'kimik3.1', framework)).toBe(scope('none', 'kimik3.1', framework));
    }
    expect(scope('draft_model', 'kimik3.1', 'sglang')).toBe(scope('none', 'kimik3.1', 'sglang'));
    expect(scope('draft_model', 'kimik3', 'vllm')).toBe(scope('mtp', 'kimik3', 'vllm'));
  });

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

describe('benchmarkLineScope', () => {
  it('puts interchangeable point releases on one line while their curves stay apart', () => {
    const newer = { ...agg, model: 'glm5.3' };
    expect(benchmarkLineScope(newer)).toBe(benchmarkLineScope(agg));
    expect(benchmarkCurveScope(newer)).not.toBe(benchmarkCurveScope(agg));
  });
  it.each([
    { model: 'glm5.3flash' },
    { model: 'glm5.1' },
    { model: 'not-a-registered-key' },
    { hardware: 'gb200' },
    { framework: 'dynamo-sglang' },
    { precision: 'fp8' },
    { benchmark_type: 'single_turn', isl: 8192, osl: 1024 },
  ])('keeps a separate line for %j', (change) => {
    expect(benchmarkLineScope({ ...agg, ...change })).not.toBe(benchmarkLineScope(agg));
  });
  it('keeps the releases of a model that does not mark them interchangeable apart', () => {
    expect(benchmarkLineScope({ ...agg, model: 'kimik2.6' })).not.toBe(
      benchmarkLineScope({ ...agg, model: 'kimik2.5' }),
    );
  });
  it('gives two rows of one unregistered key the same line', () => {
    const unknown = { ...agg, model: 'not-a-registered-key' };
    expect(benchmarkLineScope(unknown)).toBe(benchmarkLineScope({ ...unknown, disagg: true }));
  });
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
