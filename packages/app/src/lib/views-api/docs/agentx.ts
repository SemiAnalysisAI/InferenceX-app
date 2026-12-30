import type { ApiOperation, ApiSchema } from '@/lib/api/api-documentation';
import { API_BASE_URL } from '@/lib/api/api-documentation-base';
import {
  arraySchema,
  booleanSchema,
  errorSchema,
  integerSchema,
  nullableNumberSchema,
  nullableStringSchema,
  numberSchema,
  objectSchema,
  objectSchemaWithOptional,
  parameterErrorSchema,
  queryParameter,
  stringSchema,
  text,
} from '@/lib/api/api-documentation-helpers';

const nullable = (schema: ApiSchema): ApiSchema => ({ oneOf: [schema, { type: 'null' }] });
const enumSchema = (...values: string[]): ApiSchema => ({ type: 'string', enum: values });
const described = (schema: ApiSchema, description: string): ApiSchema => ({
  ...schema,
  description,
});

const lineSchema: ApiSchema = {
  ...arraySchema(objectSchema({ t: numberSchema, value: numberSchema })),
  description: 'Samples in time order; t is seconds from the start of the phase.',
};
const averagedSchema = objectSchema({ raw: lineSchema, average: lineSchema });
const latencySchema = objectSchema({
  count: integerSchema,
  raw: lineSchema,
  p75: objectSchema({ trend: lineSchema, cumulative: lineSchema }),
  p90: objectSchema({ trend: lineSchema, cumulative: lineSchema }),
});
const lengthsSchema = nullable({
  type: 'object',
  description: 'Token-length histogram on a log axis and its percentiles; null without lengths.',
  additionalProperties: true,
});

const requestsSchema = objectSchema({
  durationS: numberSchema,
  lengths: objectSchema({ isl: lengthsSchema, osl: lengthsSchema }),
  lengthInFlight: objectSchema({ isl: averagedSchema, osl: averagedSchema }),
  latency: described(
    objectSchema({ interactivity: latencySchema, ttft: latencySchema, e2e: latencySchema }),
    'interactivity is in tok/s/user; ttft and e2e are in seconds. P90 interactivity is the slow tail.',
  ),
  completed: lineSchema,
  uniqueTokensInFlight: objectSchema({
    raw: lineSchema,
    average: lineSchema,
    cumulative: lineSchema,
  }),
});

const serverSchema = objectSchema({
  durationS: numberSchema,
  kvCacheUtilization: objectSchema({
    chip: averagedSchema,
    cpuOffloadPool: averagedSchema,
    engines: arraySchema(objectSchema({ name: stringSchema, average: lineSchema })),
  }),
  queueDepth: objectSchema({ running: lineSchema, waiting: lineSchema, total: lineSchema }),
  prefixCacheHitRate: objectSchema({
    unavailable: nullableStringSchema,
    denominator: enumSchema('prompt-tokens', 'reported-rate'),
    samplesTotal: { type: ['integer', 'null'] },
    samplesOmitted: { type: ['integer', 'null'] },
    average: nullable(lineSchema),
  }),
  throughput: objectSchema({
    unavailable: nullableStringSchema,
    input: nullable(lineSchema),
    decode: nullable(lineSchema),
    totalRunningAverage: nullable(lineSchema),
  }),
  promptSourceShares: objectSchema({
    unavailable: nullableStringSchema,
    combinedCache: booleanSchema,
    t: nullable(arraySchema(numberSchema)),
    shares: nullable({
      type: 'object',
      description: 'Cumulative share of prompt tokens per source, one value per entry of t.',
      additionalProperties: true,
    }),
  }),
});

const summarySchema = objectSchema({
  model: stringSchema,
  hardware: stringSchema,
  framework: stringSchema,
  precision: stringSchema,
  specMethod: stringSchema,
  benchmarkType: stringSchema,
  concurrency: integerSchema,
  isl: { type: ['integer', 'null'] },
  osl: { type: ['integer', 'null'] },
  date: stringSchema,
  runUrl: nullableStringSchema,
  tokenCoverageVerified: booleanSchema,
  responseUsage: nullable(
    objectSchema({ input: integerSchema, output: integerSchema, requests: integerSchema }),
  ),
  deployment: nullable(
    objectSchema({
      disagg: booleanSchema,
      multiNode: booleanSchema,
      offloadType: stringSchema,
      offloadEngine: nullableStringSchema,
      transferEngine: nullableStringSchema,
      router: nullableStringSchema,
    }),
  ),
  cacheHitRates: nullable(
    objectSchema({
      basis: nullable(enumSchema('profiling-counters', 'prefill-samples', 'run-summary')),
      combined: booleanSchema,
      chip: nullableNumberSchema,
      external: nullableNumberSchema,
      cpu: nullableNumberSchema,
    }),
  ),
});

export const operations: readonly ApiOperation[] = [
  {
    id: 'get-agentx-catalog-view',
    group: 'views',
    method: 'GET',
    path: '/api/v1/views/agentx-catalog',
    summary: text('List AgentX configurations with traces', '列出有 trace 数据的 AgentX 配置'),
    description: text(
      'The configurations on the AgentX drill-down index page, grouped by model. Each card gives its point count, concurrency range, latest date, and the benchmark result id that /api/v1/views/agentx-point takes. No parameters.',
      'AgentX 明细索引页上的全部配置，按模型分组。每张卡片包含数据点数量、并发范围、最近日期，以及可传给 /api/v1/views/agentx-point 的基准测试结果 id。不接受参数。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters: [],
    responses: [
      {
        status: '200',
        description: text('Configurations grouped by model.', '按模型分组的配置。'),
        schema: objectSchema({
          view: enumSchema('agentx-catalog'),
          apiVersion: enumSchema('v1'),
          params: objectSchema({}),
          groups: arraySchema(
            objectSchema({
              key: stringSchema,
              label: stringSchema,
              cards: arraySchema(
                objectSchema({
                  id: integerSchema,
                  label: stringSchema,
                  hardwareKey: stringSchema,
                  hardwareLabel: stringSchema,
                  frameworkLabel: stringSchema,
                  precisionLabel: stringSchema,
                  vendor: stringSchema,
                  arch: stringSchema,
                  points: integerSchema,
                  minConc: integerSchema,
                  maxConc: integerSchema,
                  latestDate: stringSchema,
                }),
              ),
              totalPoints: integerSchema,
            }),
          ),
          configCount: integerSchema,
          pointCount: integerSchema,
        }),
        example: {
          view: 'agentx-catalog',
          apiVersion: 'v1',
          params: {},
          groups: [
            {
              key: 'dsv41flash',
              label: 'DeepSeek V4.1 Flash 552B',
              cards: [
                {
                  id: 448150,
                  label: 'Vera Rubin NVL72 · Dynamo vLLM',
                  hardwareKey: 'vr200',
                  hardwareLabel: 'Vera Rubin NVL72',
                  frameworkLabel: 'Dynamo vLLM',
                  precisionLabel: 'FP4',
                  vendor: 'NVIDIA',
                  arch: 'Vera Rubin',
                  points: 7,
                  minConc: 1,
                  maxConc: 15800,
                  latestDate: '2026-11-13',
                },
              ],
              totalPoints: 1784,
            },
          ],
          configCount: 227,
          pointCount: 8137,
        },
      },
      {
        status: '400',
        description: text('Unknown query parameter.', '存在未知查询参数。'),
        schema: parameterErrorSchema,
        example: { error: 'Unknown query parameter: format', param: 'format' },
      },
      {
        status: '500',
        description: text('The catalog query failed.', '目录查询失败。'),
        schema: errorSchema,
        example: { error: 'Internal server error' },
      },
    ],
    responseShapeName: 'AgentxCatalogView',
    curlUrl: `${API_BASE_URL}/api/v1/views/agentx-catalog`,
  },
  {
    id: 'get-agentx-point-view',
    group: 'views',
    method: 'GET',
    path: '/api/v1/views/agentx-point',
    summary: text('Read the charts of one AgentX point', '读取单个 AgentX 数据点的图表数据'),
    description: text(
      'The numbers behind the detail page of one AgentX point, computed by the same functions: summary, request charts, server charts, and timeline statistics. t is seconds from the start of the phase; rates and shares are 0 to 1. Averages use every stored sample, and only then is a line cut to maxSamples; runs above 20,000 requests are stored at about 1,000 samples per line, which a larger maxSamples cannot raise. Per-engine lines hold at most 1,000 samples. A chart the page does not draw is null, with the reason in its unavailable field or in serverUnavailable. requests or server is null when that recording is not stored. For the MiniMax M4 preview, deployment, cache rates, metric sources and server charts are withheld. Raw records stay in /api/v1/request-timeline and /api/v1/trace-server-metrics, which applies the same withholding.',
      '单个 AgentX 数据点明细页背后的数值，由与页面相同的函数计算：摘要、请求图表、服务器图表和时间线统计。t 为距该阶段开始的秒数，比率和占比取值 0 到 1。平均值先用全部已存储的采样计算，然后才把曲线抽样到 maxSamples 个点；超过 20,000 个请求的运行，每条曲线只存储约 1,000 个采样，调大 maxSamples 也不会增加。每个引擎的曲线最多 1,000 个采样。页面不绘制的图表返回 null，原因见该图表的 unavailable 字段或 serverUnavailable。没有存储对应记录时，requests 或 server 为 null。MiniMax M4 预览结果不公开部署信息、cache 命中率、指标来源和服务器图表。原始记录仍由 /api/v1/request-timeline 和 /api/v1/trace-server-metrics 提供，后者对预览结果同样不公开上述内容。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters: [
      queryParameter(
        'id',
        true,
        'integer',
        'Benchmark result ID, as listed by /api/v1/views/agentx-catalog.',
        '基准测试结果 ID，可从 /api/v1/views/agentx-catalog 获取。',
        { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
        447975,
      ),
      queryParameter(
        'phase',
        false,
        'string',
        'Phase to show. warmup returns 400 for a point without warmup requests.',
        '要查看的阶段。数据点没有预热请求时，warmup 返回 400。',
        { type: 'string', enum: ['profiling', 'warmup'], default: 'profiling' },
        'profiling',
      ),
      queryParameter(
        'source',
        false,
        'string',
        'Server metrics source: all, or a key from metricSources such as role:prefill or decode:1. An unknown key returns 400 with the valid keys.',
        '服务器指标来源：all，或 metricSources 中的 key，例如 role:prefill 或 decode:1。未知的 key 返回 400，并列出可用的 key。',
        { type: 'string', maxLength: 512, default: 'all' },
        'all',
      ),
      queryParameter(
        'at',
        false,
        'number',
        'Seconds from the start of the phase. Adds the requests running, waiting, completed and in flight at that moment, and turns timeline on. A time after the last request ended returns 400.',
        '距该阶段开始的秒数。返回该时刻正在运行、等待、已完成和在途的请求数，并自动启用 timeline。晚于最后一个请求的结束时间时返回 400。',
        { type: 'number', minimum: 0 },
        60,
      ),
      queryParameter(
        'timeline',
        false,
        'boolean',
        'Add the timeline statistics, such as idle time. Off by default because it reads every request.',
        '返回空闲时间等时间线统计。由于需要读取全部请求，默认关闭。',
        { type: 'boolean', default: false },
        true,
      ),
      queryParameter(
        'maxSamples',
        false,
        'integer',
        'Most samples per line; a line may carry up to two extra end points.',
        '每条曲线的最大采样数；曲线可能另含最多两个端点。',
        { type: 'integer', minimum: 100, maximum: 5000, default: 1000 },
        1000,
      ),
    ],
    responses: [
      {
        status: '200',
        description: text('Summary, charts and statistics.', '摘要、图表和统计数据。'),
        schema: objectSchema({
          view: enumSchema('agentx-point'),
          apiVersion: enumSchema('v1'),
          params: objectSchema({
            id: integerSchema,
            phase: enumSchema('profiling', 'warmup'),
            source: stringSchema,
            at: nullableNumberSchema,
            timeline: booleanSchema,
            maxSamples: integerSchema,
          }),
          phases: arraySchema(enumSchema('profiling', 'warmup')),
          requests: nullable(requestsSchema),
          summary: nullable(summarySchema),
          metricSources: arraySchema(
            objectSchema({
              key: stringSchema,
              label: stringSchema,
              role: enumSchema('router', 'prefill', 'decode', 'combined', 'unknown'),
            }),
          ),
          scope: nullable(
            objectSchema({
              kind: enumSchema('service', 'frontend', 'pooled', 'aggregate'),
              label: stringSchema,
              coverage: nullableStringSchema,
              countNote: nullableStringSchema,
              partial: booleanSchema,
              ratesUnavailable: nullableStringSchema,
              note: nullableStringSchema,
            }),
          ),
          server: nullable(serverSchema),
          serverUnavailable: nullableStringSchema,
          kvCachePoolTokens: nullableNumberSchema,
          profilingStartS: described(
            nullableNumberSchema,
            'When profiling starts in the server recording, in seconds; null without a warmup boundary.',
          ),
          timeline: nullable(
            objectSchema({
              requests: integerSchema,
              spanS: nullableNumberSchema,
              endS: nullableNumberSchema,
              idleS: nullableNumberSchema,
              idleShare: nullableNumberSchema,
              at: nullable(
                objectSchemaWithOptional(
                  {
                    t: numberSchema,
                    running: integerSchema,
                    waiting: integerSchema,
                    completed: integerSchema,
                    inflight: integerSchema,
                  },
                  [],
                ),
              ),
            }),
          ),
        }),
        example: {
          view: 'agentx-point',
          apiVersion: 'v1',
          params: {
            id: 447975,
            phase: 'profiling',
            source: 'all',
            at: null,
            timeline: false,
            maxSamples: 1000,
          },
          phases: ['profiling', 'warmup'],
          requests: {
            durationS: 3625.27,
            lengths: {
              isl: {
                count: 11789,
                excluded: 0,
                histogram: {
                  edges: [168, 199.3],
                  counts: [6, 2],
                  lnStep: 0.17085,
                  lnMin: 5.12396,
                  lnMax: 13.6664,
                },
                percentiles: { p50: 88821, p75: 190165, p90: 349905, p95: 559520 },
              },
              osl: {
                count: 11789,
                excluded: 0,
                histogram: {
                  edges: [1, 1.24609],
                  counts: [7, 0],
                  lnStep: 0.22001,
                  lnMin: 0,
                  lnMax: 11.0005,
                },
                percentiles: { p50: 461, p75: 1109, p90: 2385.6, p95: 3919.2 },
              },
            },
            lengthInFlight: {
              isl: { raw: [{ t: 0, value: 36575 }], average: [{ t: 0, value: 36575 }] },
              osl: { raw: [{ t: 0, value: 432 }], average: [{ t: 0, value: 432 }] },
            },
            latency: {
              interactivity: {
                count: 11782,
                raw: [{ t: 0.621536, value: 33.6576 }],
                p75: {
                  trend: [{ t: 0.621536, value: 33.6576 }],
                  cumulative: [{ t: 0.621536, value: 33.6576 }],
                },
                p90: {
                  trend: [{ t: 0.621536, value: 33.6576 }],
                  cumulative: [{ t: 0.621536, value: 33.6576 }],
                },
              },
              ttft: {
                count: 11789,
                raw: [{ t: 0.621536, value: 0.026689 }],
                p75: {
                  trend: [{ t: 0.621536, value: 0.026689 }],
                  cumulative: [{ t: 0.621536, value: 0.026689 }],
                },
                p90: {
                  trend: [{ t: 0.621536, value: 0.026689 }],
                  cumulative: [{ t: 0.621536, value: 0.026689 }],
                },
              },
              e2e: {
                count: 11789,
                raw: [{ t: 0.621536, value: 0.620926 }],
                p75: {
                  trend: [{ t: 0.621536, value: 0.620926 }],
                  cumulative: [{ t: 0.621536, value: 0.620926 }],
                },
                p90: {
                  trend: [{ t: 0.621536, value: 0.620926 }],
                  cumulative: [{ t: 0.621536, value: 0.620926 }],
                },
              },
            },
            completed: [{ t: 0, value: 0 }],
            uniqueTokensInFlight: {
              raw: [{ t: 0, value: 0 }],
              average: [{ t: 0, value: 0 }],
              cumulative: [{ t: 0, value: 36575 }],
            },
          },
          summary: {
            model: 'dsv41flash',
            hardware: 'gb200',
            framework: 'vllm',
            precision: 'fp4',
            specMethod: 'mtp',
            benchmarkType: 'agentic_traces',
            concurrency: 64,
            isl: null,
            osl: null,
            date: '2026-11-11',
            runUrl:
              'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/42626988505/attempts/1',
            tokenCoverageVerified: false,
            responseUsage: null,
            deployment: {
              disagg: false,
              multiNode: false,
              offloadType: 'None',
              offloadEngine: null,
              transferEngine: null,
              router: 'vLLM Router 0.1.14',
            },
            cacheHitRates: {
              basis: 'run-summary',
              combined: false,
              chip: 0.969113,
              external: null,
              cpu: null,
            },
          },
          metricSources: [],
          scope: {
            kind: 'aggregate',
            label: 'Server aggregate',
            coverage: null,
            countNote: null,
            partial: false,
            ratesUnavailable: null,
            note: null,
          },
          server: {
            durationS: 3630.2,
            kvCacheUtilization: {
              chip: {
                raw: [{ t: 0.141387, value: 0.00852425 }],
                average: [{ t: 0.141387, value: 0.00642468 }],
              },
              cpuOffloadPool: { raw: [], average: [] },
              engines: [{ name: 'DP 0', average: [{ t: 0.141387, value: 0.00901849 }] }],
            },
            queueDepth: {
              running: [{ t: 0.661275, value: 3.91603 }],
              waiting: [{ t: 0.661275, value: 0.475 }],
              total: [{ t: 0.661275, value: 4.39103 }],
            },
            prefixCacheHitRate: {
              unavailable: null,
              denominator: 'reported-rate',
              samplesTotal: null,
              samplesOmitted: null,
              average: [{ t: 0.661275, value: 0.891781 }],
            },
            throughput: {
              unavailable: null,
              input: [{ t: 0.661275, value: 100177 }],
              decode: [{ t: 0.661275, value: 960.5 }],
              totalRunningAverage: [{ t: 60.6613, value: 166159 }],
            },
            promptSourceShares: {
              unavailable: null,
              combinedCache: false,
              t: [0.661275, 5.66128],
              shares: { local_compute: [1, 0.660872], local_cache_hit: [null, 0.339128] },
            },
          },
          serverUnavailable: null,
          kvCachePoolTokens: 13868792,
          profilingStartS: 141.339,
          timeline: null,
        },
      },
      {
        status: '400',
        description: text(
          'A parameter is missing, unknown, repeated or outside what this point has.',
          '参数缺失、未知、重复，或超出该数据点的可用范围。',
        ),
        schema: parameterErrorSchema,
        example: {
          error: 'This point has no such metrics source',
          param: 'source',
          allowed: ['all', 'role:prefill', 'role:decode'],
        },
      },
      {
        status: '404',
        description: text(
          'No request or server recording is stored for this ID.',
          '该 ID 没有已存储的请求记录或服务器记录。',
        ),
        schema: errorSchema,
        example: { error: 'Not found' },
      },
      {
        status: '500',
        description: text('A stored recording could not be read.', '无法读取已存储的记录。'),
        schema: errorSchema,
        example: { error: 'Internal server error' },
      },
    ],
    responseShapeName: 'AgentxPointView',
    curlUrl: `${API_BASE_URL}/api/v1/views/agentx-point?id=447975`,
  },
];
