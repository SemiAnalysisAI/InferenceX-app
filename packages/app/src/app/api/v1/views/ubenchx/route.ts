import {
  HUAWEI_SKU_GPU_KEYS,
  huaweiSkuConfigurations,
} from '@/components/ubenchx/huawei-sku-configurations';
import {
  CORE_PROFILE_GPU_KEYS,
  coreMemoryProfileResults,
} from '@/components/ubenchx/core-memory-profiles';
import { BLACKWELL_RESULTS } from '@/components/ubenchx/blackwell/results';
import { BLACKWELL_TEST_SLUGS } from '@/components/ubenchx/blackwell/tests';
import { HUAWEI_RESULTS } from '@/components/ubenchx/huawei/results';
import { HUAWEI_TEST_SLUGS } from '@/components/ubenchx/huawei/tests';
import { RUBIN_RESULTS } from '@/components/ubenchx/rubin/results';
import { RUBIN_TEST_SLUGS } from '@/components/ubenchx/rubin/tests';
import { SM_L2_RUNS } from '@/components/ubenchx/sm-l2-data';
import { transformSmL2Run } from '@/components/ubenchx/sm-l2-transform';
import { TRAINIUM3_RESULTS } from '@/components/ubenchx/trainium3/results';
import {
  TOPOLOGY_UNITS,
  topologyEndCount,
  topologySelection,
} from '@/components/ubenchx/trainium3/topology/selection';
import { TRAINIUM3_TEST_SLUGS } from '@/components/ubenchx/trainium3/tests';
import { TPC_SKYLINE_RUNS } from '@/components/ubenchx/tpc-skyline-data';
import { transformTpcSkylineRun } from '@/components/ubenchx/tpc-skyline-transform';
import { UBENCHX_RUNS } from '@/components/ubenchx/ubenchx-data';
import { transformUbenchxRun } from '@/components/ubenchx/ubenchx-transform';
import { cachedJson } from '@/lib/cache/api-cache';
import { runViewsRoute, ViewsApiParamError } from '@/lib/views-api/errors';
import {
  parseEnumParam,
  parseNumberParam,
  validateParams as validateViewParams,
} from '@/lib/views-api/params';
import { VIEW_QUERY_PARAMS } from '@/lib/views-api/registry';
import type { NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

const AVAILABLE_TESTS = [
  'mem-bw',
  'sm-l2-distance',
  'tpc-skyline',
  'core-memory-profiles',
] as const;

/**
 * `all`: the cross-vendor tests. Every other value is the microbenchmark set of one accelerator,
 * the tests of its `/ubx/<set>` pages.
 */
const HARDWARE_SETS = ['all', 'trainium3', 'blackwell', 'rubin', 'huawei'] as const;

/**
 * The tests of each accelerator set, in menu order, and the result module of each. A result is
 * what its page draws from: charts for most tests, and for Blackwell's `tpc-skyline` the TPC
 * groupings table and the SM-to-SM heatmap.
 */
const SET_RESULTS: Record<
  Exclude<(typeof HARDWARE_SETS)[number], 'all'>,
  { slugs: readonly string[]; results: Readonly<Record<string, { test: string }>> }
> = {
  trainium3: { slugs: TRAINIUM3_TEST_SLUGS, results: TRAINIUM3_RESULTS },
  blackwell: { slugs: BLACKWELL_TEST_SLUGS, results: BLACKWELL_RESULTS },
  rubin: { slugs: RUBIN_TEST_SLUGS, results: RUBIN_RESULTS },
  huawei: { slugs: HUAWEI_TEST_SLUGS, results: HUAWEI_RESULTS },
};

const PAIR_PARAMS = ['a', 'b', 'unit'] as const;

/** The pair selects two ends of the Trainium3 topology, so no other test may silently drop it. */
function rejectTopologyPair(s: URLSearchParams) {
  const key = PAIR_PARAMS.find((name) => s.has(name));
  if (key)
    throw new ViewsApiParamError(key, `${key} applies only to hardware=trainium3&test=topology`);
}

/** The two ends `a` and `b`, or null when the request names neither. */
function parseTopologyPair(s: URLSearchParams) {
  if (!PAIR_PARAMS.some((name) => s.has(name))) return null;
  const unit = parseEnumParam(s.get('unit'), 'unit', TOPOLOGY_UNITS, 'core');
  const end = (key: 'a' | 'b') => {
    if (!s.get(key)?.trim())
      throw new ViewsApiParamError(key, `${key} is required: a and b go together`);
    const max = topologyEndCount(unit) - 1;
    return parseNumberParam(s.get(key), key, 0, { integer: true, min: 0, max });
  };
  const pair = { unit, a: end('a'), b: end('b') };
  if (pair.a === pair.b) throw new ViewsApiParamError('b', 'a and b must differ');
  return pair;
}

/**
 * An accelerator set (`hardware=trainium3`, `hardware=blackwell`, `hardware=rubin`,
 * `hardware=huawei`): one test, or
 * every test keyed by slug. Each body is the result module its page draws from, so the page and
 * this response cannot disagree.
 */
function setResponse(request: NextRequest, hardware: keyof typeof SET_RESULTS) {
  const s = request.nextUrl.searchParams;
  if (s.get('gpu') !== null)
    throw new ViewsApiParamError('gpu', `gpu does not apply to hardware=${hardware}`);
  const { slugs, results } = SET_RESULTS[hardware];
  const test = parseEnumParam(s.get('test'), 'test', ['all', ...slugs], 'all');
  const isTopology = hardware === 'trainium3' && test === 'topology';
  if (!isTopology) rejectTopologyPair(s);
  const pair = parseTopologyPair(s);
  const envelope = {
    apiVersion: 'v1',
    view: 'ubenchx',
    hardware,
    test,
    params: { hardware, test, ...pair },
    ...(pair ? { selection: topologySelection(pair.unit, pair.a, pair.b) } : {}),
  } as const;
  if (test !== 'all') {
    const { test: _slug, ...result } = results[test];
    return cachedJson(request, { ...envelope, ...result });
  }
  return cachedJson(request, {
    ...envelope,
    tests: slugs,
    results: Object.fromEntries(
      slugs.map((slug) => {
        const { test: _slug, ...result } = results[slug];
        return [slug, result];
      }),
    ),
  });
}

/** TPC per GPC groupings for every GPU (`gpu=all`, the default) or one GPU. */
function tpcSkylineResults(gpu: string) {
  return gpu === 'all'
    ? Object.entries(TPC_SKYLINE_RUNS).map(([key, run]) => transformTpcSkylineRun(key, run))
    : TPC_SKYLINE_RUNS[gpu]
      ? [transformTpcSkylineRun(gpu, TPC_SKYLINE_RUNS[gpu])]
      : [];
}

export function GET(request: NextRequest) {
  return runViewsRoute('ubenchx', () => {
    validateViewParams(request.nextUrl.searchParams, VIEW_QUERY_PARAMS.ubenchx);
    const s = request.nextUrl.searchParams;
    const hardware = parseEnumParam(s.get('hardware'), 'hardware', HARDWARE_SETS, 'all');
    if (hardware !== 'all') return Promise.resolve(setResponse(request, hardware));
    rejectTopologyPair(s);
    const test = parseEnumParam(s.get('test'), 'test', ['all', ...AVAILABLE_TESTS], 'all');
    const rawGpu = s.get('gpu');

    if (test === 'core-memory-profiles') {
      const gpu = parseEnumParam(rawGpu, 'gpu', ['all', ...CORE_PROFILE_GPU_KEYS], 'all');
      return Promise.resolve(
        cachedJson(request, {
          apiVersion: 'v1',
          view: 'ubenchx',
          test,
          params: { hardware, test, gpu },
          gpus: coreMemoryProfileResults(gpu),
        }),
      );
    }

    if (test === 'tpc-skyline') {
      const gpuKeys = [...Object.keys(TPC_SKYLINE_RUNS), 'Huawei 950PR', ...HUAWEI_SKU_GPU_KEYS];
      const gpu = parseEnumParam(s.get('gpu'), 'gpu', ['all', ...gpuKeys], 'all');
      return Promise.resolve(
        cachedJson(request, {
          apiVersion: 'v1',
          view: 'ubenchx',
          test: 'tpc-skyline',
          params: { hardware, test: 'tpc-skyline', gpu },
          gpus: tpcSkylineResults(gpu),
          skuConfigurations: huaweiSkuConfigurations(gpu),
        }),
      );
    }

    if (test === 'mem-bw' || test === 'all') {
      const gpuKeys =
        test === 'all'
          ? [...Object.keys(UBENCHX_RUNS), ...HUAWEI_SKU_GPU_KEYS]
          : Object.keys(UBENCHX_RUNS);
      const gpu = parseEnumParam(s.get('gpu'), 'gpu', ['all', ...gpuKeys], gpuKeys[0]);

      const memBwResults =
        gpu === 'all'
          ? Object.entries(UBENCHX_RUNS).map(([key, run]) => transformUbenchxRun(key, run))
          : UBENCHX_RUNS[gpu]
            ? [transformUbenchxRun(gpu, UBENCHX_RUNS[gpu])]
            : [];

      if (test === 'mem-bw') {
        return Promise.resolve(
          cachedJson(request, {
            apiVersion: 'v1',
            view: 'ubenchx',
            test: 'mem-bw',
            params: { hardware, test: 'mem-bw', gpu },
            gpus: memBwResults,
          }),
        );
      }

      // test === 'all': return every test
      const smL2Results =
        rawGpu === null || gpu === 'all'
          ? Object.entries(SM_L2_RUNS).map(([key, run]) => transformSmL2Run(key, run))
          : SM_L2_RUNS[gpu]
            ? [transformSmL2Run(gpu, SM_L2_RUNS[gpu])]
            : [];

      return Promise.resolve(
        cachedJson(request, {
          apiVersion: 'v1',
          view: 'ubenchx',
          test: 'all',
          params: { hardware, test: 'all', gpu },
          tests: AVAILABLE_TESTS,
          memBw: { gpus: memBwResults },
          smL2Distance: { gpus: smL2Results },
          coreMemoryProfiles: {
            gpus: coreMemoryProfileResults(rawGpu === null ? 'all' : gpu),
          },
          // Like smL2Distance, default to every GPU rather than mem-bw's first one, and
          // match the GPU key case-insensitively as parseEnumParam does for the others.
          tpcSkyline: {
            skuConfigurations: huaweiSkuConfigurations(rawGpu === null ? 'all' : gpu),
            gpus:
              rawGpu === null || gpu === 'all'
                ? tpcSkylineResults('all')
                : TPC_SKYLINE_RUNS[gpu]
                  ? tpcSkylineResults(gpu)
                  : [],
          },
        }),
      );
    }

    // test === 'sm-l2-distance'
    const smL2GpuKeys = Object.keys(SM_L2_RUNS);
    const gpu = parseEnumParam(s.get('gpu'), 'gpu', ['all', ...smL2GpuKeys], smL2GpuKeys[0]);
    const smL2Results =
      gpu === 'all'
        ? Object.entries(SM_L2_RUNS).map(([key, run]) => transformSmL2Run(key, run))
        : [transformSmL2Run(gpu, SM_L2_RUNS[gpu])];

    return Promise.resolve(
      cachedJson(request, {
        apiVersion: 'v1',
        view: 'ubenchx',
        test: 'sm-l2-distance',
        params: { hardware, test: 'sm-l2-distance', gpu },
        gpus: smL2Results,
      }),
    );
  });
}
