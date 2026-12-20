import type {
  ApiOperation,
  ApiParameter,
  ApiResponse,
  ApiSchema,
} from '@/lib/api/api-documentation';
import { API_BASE_URL } from '@/lib/api/api-documentation-base';
import {
  text,
  booleanSchema,
  stringSchema,
  numberSchema,
  integerSchema,
  nullableStringSchema,
  nullableNumberSchema,
  errorSchema,
  objectSchema,
  arraySchema,
} from '@/lib/api/api-documentation-helpers';

/** Docs fragment for GET /api/v1/views/operatorx. */

const VIEWS_GROUP: ApiOperation['group'] = 'views';

const query = (
  name: string,
  en: string,
  zh: string,
  schema: ApiSchema,
  example: string,
): ApiParameter => ({
  name,
  location: 'query',
  required: false,
  type: schema.enum ? 'enum' : 'string',
  description: text(en, zh),
  schema,
  example,
});

const parameters: readonly ApiParameter[] = [
  query(
    'op',
    'Op family: gemm (default), moe, or attention (every attention module type).',
    '算子类别：gemm（默认）、moe 或 attention（包含所有注意力模块类型）。',
    { type: 'string', enum: ['gemm', 'moe', 'attention'], default: 'gemm' },
    'attention',
  ),
  query(
    'workload',
    'Workload source id from options.workloads, such as attention:Kimi-K3. Defaults to the best-covered workload. Mutually exclusive with model.',
    'options.workloads 中的工作负载 ID，例如 attention:Kimi-K3。默认选择覆盖最广的工作负载。不能与 model 同时使用。',
    stringSchema,
    'attention:DeepSeek-V4-Pro',
  ),
  query(
    'model',
    'Model name from options.models, case-insensitive: every case the model contributes, across workloads. Mutually exclusive with workload.',
    'options.models 中的模型名称，不区分大小写：返回该模型贡献的所有用例，跨工作负载。不能与 workload 同时使用。',
    stringSchema,
    'DeepSeek-V4-Pro',
  ),
  query(
    'parallel',
    'Device split key from options.parallel: 1 for one device (tp=dp=ep=dcp=1), else axes above 1 such as tp8 or dp8·ep8. Defaults to one device, else the smallest split present.',
    'options.parallel 中的设备切分键：1 表示单卡（tp=dp=ep=dcp=1），其余为大于 1 的维度，例如 tp8 或 dp8·ep8。默认单卡；没有单卡数据时选择最小的切分。',
    stringSchema,
    '1',
  ),
  query(
    'hardware',
    'Comma-separated GPU keys from options.hardware (h200, b200, mi355x, ...). Omit for all.',
    '以逗号分隔的 GPU 键，取自 options.hardware（h200、b200、mi355x 等）。省略时选择全部。',
    stringSchema,
    'b200,h200',
  ),
  query(
    'precision',
    'Compute precision of the case (bf16, fp8 or fp4): the model view Precision control, URL modelPrecision. Omit for every precision.',
    '用例的计算精度（bf16、fp8 或 fp4），对应模型视图的精度控件及 URL 参数 modelPrecision。省略时返回全部精度。',
    { type: 'string', enum: ['bf16', 'fp8', 'fp4'] },
    'fp8',
  ),
  query(
    'bin',
    'Half-octave token-size bin, round(log2(x) * 2): the model view token slider, URL modelBin. Cases without a positive x are excluded. Omit for every size (the slider at All token counts).',
    '半倍频程 token 尺寸分桶，即 round(log2(x) * 2)，对应模型视图的 token 滑块及 URL 参数 modelBin。x 不是正数的用例会被排除。省略时返回所有尺寸（即滑块位于全部 token 数）。',
    integerSchema,
    '14',
  ),
  query(
    'status',
    'Result status: ok (default), unsupported, error, missing, or all. A GPU that never ran a case has no row for it.',
    '结果状态：ok（默认）、unsupported、error、missing 或 all。未运行某用例的 GPU 不返回该用例的行。',
    {
      type: 'string',
      enum: ['ok', 'unsupported', 'error', 'missing', 'all'],
      default: 'ok',
    },
    'ok',
  ),
  query(
    'page',
    'Zero-based JSON page of 100 rows. CSV returns every matching row.',
    'JSON 页码，从 0 开始，每页 100 行。CSV 返回全部匹配行。',
    { type: 'integer', minimum: 0, default: 0 },
    '0',
  ),
  query(
    'format',
    'Response encoding. csv returns one flat row per case and GPU; sources and dims are joined into text.',
    '响应编码。csv 为每个用例与 GPU 返回一行平面数据；sources 与 dims 合并为文本。',
    { type: 'string', enum: ['json', 'csv'], default: 'json' },
    'json',
  ),
  query(
    'view',
    'rows (default) returns the flat case rows. Beta, while the /opx UI is redesigned: compare returns the comparison panels (hardware peak references, per-GPU quantile boxes, median and best roofline bars); timeline returns one stored result’s kernel timeline as the case detail draws it. compare and timeline are JSON only, and each view rejects the other views’ parameters.',
    'rows（默认）返回平面用例行。以下为 Beta，/opx 界面重新设计期间可能变化：compare 返回对比面板（硬件峰值参考、各 GPU 分位数箱线统计、roofline 中位数与最佳柱）；timeline 返回单个存储结果的内核时间线，与用例详情绘制的一致。compare 与 timeline 仅支持 JSON，各视图拒绝其他视图的参数。',
    { type: 'string', enum: ['rows', 'compare', 'timeline'], default: 'rows' },
    'compare',
  ),
  query(
    'metric',
    'view=compare: distribution metric (latency, tflops, bandwidth, computeUtil, bandwidthUtil, rooflineUtil), the page URL metric. Default tflops.',
    'view=compare：分布指标（latency、tflops、bandwidth、computeUtil、bandwidthUtil、rooflineUtil），对应页面 URL 参数 metric。默认 tflops。',
    {
      type: 'string',
      enum: ['latency', 'tflops', 'bandwidth', 'computeUtil', 'bandwidthUtil', 'rooflineUtil'],
      default: 'tflops',
    },
    'tflops',
  ),
  query(
    'matchedOnly',
    'view=compare: true (default) keeps only cases measured on every selected GPU in the quantile boxes.',
    'view=compare：true（默认）时分位数箱线只统计所有所选 GPU 都有测量值的用例。',
    { type: 'string', enum: ['true', 'false'], default: 'true' },
    'true',
  ),
  query(
    'normalized',
    'view=compare: true divides tflops by the case precision’s peak TFLOPS and bandwidth by peak TB/s (1 = 100%); latency and share metrics stay unnormalized. Default false.',
    'view=compare：true 时 tflops 除以该用例精度的峰值 TFLOPS，带宽除以峰值 TB/s（1 = 100%）；延迟与占比类指标不归一化。默认 false。',
    { type: 'string', enum: ['true', 'false'], default: 'false' },
    'false',
  ),
  query(
    'summaryPrecision',
    'view=compare: compute precision of the median and best roofline bars (bf16, fp8 or fp4), the page URL summaryPrecision. Defaults to the workload’s roofline precision.',
    'view=compare：roofline 中位数与最佳柱的计算精度（bf16、fp8 或 fp4），对应页面 URL 参数 summaryPrecision。默认取该工作负载的 roofline 精度。',
    { type: 'string', enum: ['bf16', 'fp8', 'fp4'] },
    'bf16',
  ),
  query(
    'summaryNormalized',
    'view=compare: true (default) reports the bars as a fraction of peak TFLOPS; false in TFLOPS. Page URL summaryNormalized.',
    'view=compare：true（默认）时柱值为峰值 TFLOPS 的比例；false 时为 TFLOPS。对应页面 URL 参数 summaryNormalized。',
    { type: 'string', enum: ['true', 'false'], default: 'true' },
    'true',
  ),
  query(
    'summarySharedOnly',
    'view=compare: true (default) uses only cases measured and compute-bound on every selected GPU; false gives each GPU its own compute-bound cases. Page URL summarySharedOnly.',
    'view=compare：true（默认）时只使用所有所选 GPU 都有测量且均为算力受限的用例；false 时每个 GPU 使用各自的算力受限用例。对应页面 URL 参数 summarySharedOnly。',
    { type: 'string', enum: ['true', 'false'], default: 'true' },
    'true',
  ),
  query(
    'run',
    'view=timeline: run_id of a row. Required for view=timeline.',
    'view=timeline：行中的 run_id。view=timeline 必填。',
    stringSchema,
    '36372535030',
  ),
  query(
    'index',
    'view=timeline: result_index of the row, zero-based. Required for view=timeline.',
    'view=timeline：行中的 result_index，从 0 开始。view=timeline 必填。',
    { type: 'integer', minimum: 0 },
    '66',
  ),
  query(
    'revision',
    'view=timeline: revision of the row. Defaults to the run’s current revision; a result replaced by a re-ingest answers 404.',
    'view=timeline：行中的 revision。默认取该运行的当前修订；被重新入库替换的结果返回 404。',
    stringSchema,
    '63',
  ),
];

const rowSchema = objectSchema({
  case_key: stringSchema,
  op_type: {
    type: 'string',
    enum: ['gemm', 'moe', 'mla', 'mla_dsa', 'dsv4_attn', 'gqa', 'qsa', 'gdn', 'kda'],
  },
  parallel: stringSchema,
  testlist: stringSchema,
  sources: arraySchema(objectSchema({ model: stringSchema, roles: arraySchema(stringSchema) })),
  shape: stringSchema,
  precision: stringSchema,
  compute_precision: { type: 'string', enum: ['fp4', 'fp8', 'bf16', 'other'] },
  x: nullableNumberSchema,
  dims: { type: 'object', additionalProperties: numberSchema },
  flops: nullableNumberSchema,
  bytes: nullableNumberSchema,
  hardware: stringSchema,
  status: { type: 'string', enum: ['ok', 'unsupported', 'error', 'missing'] },
  latency_us: nullableNumberSchema,
  tflops: nullableNumberSchema,
  tb_s: nullableNumberSchema,
  roofline_us: nullableNumberSchema,
  roofline_share: nullableNumberSchema,
  kernel: nullableStringSchema,
  cuda_graph: { type: ['boolean', 'null'] },
  run_id: nullableStringSchema,
  result_index: { type: ['integer', 'null'] },
  revision: nullableStringSchema,
});

const rowsSchema = objectSchema(
  {
    view: { type: 'string', enum: ['operatorx'] },
    apiVersion: { type: 'string', enum: ['v1'] },
    params: objectSchema({
      op: stringSchema,
      workload: nullableStringSchema,
      model: nullableStringSchema,
      parallel: stringSchema,
      hardware: arraySchema(stringSchema),
      status: stringSchema,
      precision: nullableStringSchema,
      bin: { type: ['integer', 'null'] },
      page: integerSchema,
      format: { type: 'string', enum: ['json', 'csv'] },
    }),
    options: objectSchema({
      ops: arraySchema(stringSchema),
      workloads: arraySchema(
        objectSchema({
          id: stringSchema,
          label: stringSchema,
          cases: integerSchema,
          hardware: arraySchema(stringSchema),
        }),
      ),
      models: arraySchema(stringSchema),
      parallel: arraySchema(
        objectSchema({ key: stringSchema, label: stringSchema, cases: integerSchema }),
      ),
      hardware: arraySchema(
        objectSchema({
          id: stringSchema,
          runner: stringSchema,
          runs: arraySchema(objectSchema({ runId: stringSchema, generatedAt: stringSchema })),
        }),
      ),
    }),
    url: stringSchema,
    total: integerSchema,
    pageSize: integerSchema,
    rows: arraySchema(rowSchema),
  },
  ['view', 'apiVersion', 'params', 'options', 'url', 'total', 'pageSize', 'rows'],
);

const optionsSchema = rowsSchema.properties!.options;

const boxSchema = objectSchema({
  hardware: stringSchema,
  caseIndices: arraySchema(integerSchema),
  n: integerSchema,
  p5: numberSchema,
  p25: numberSchema,
  p50: numberSchema,
  p75: numberSchema,
  p95: numberSchema,
});

const barSchema = objectSchema({
  hardware: stringSchema,
  n: integerSchema,
  caseIndices: arraySchema(integerSchema),
  median: numberSchema,
  best: numberSchema,
  medianTflops: numberSchema,
  bestTflops: numberSchema,
  bestCaseIndex: integerSchema,
});

const compareSchema = objectSchema(
  {
    view: { type: 'string', enum: ['operatorx'] },
    apiVersion: { type: 'string', enum: ['v1'] },
    params: objectSchema({
      view: { type: 'string', enum: ['compare'] },
      op: stringSchema,
      workload: nullableStringSchema,
      model: nullableStringSchema,
      parallel: stringSchema,
      hardware: arraySchema(stringSchema),
      metric: stringSchema,
      matchedOnly: booleanSchema,
      normalized: booleanSchema,
      summaryPrecision: nullableStringSchema,
      summaryNormalized: booleanSchema,
      summarySharedOnly: booleanSchema,
      format: { type: 'string', enum: ['json'] },
    }),
    options: optionsSchema,
    url: stringSchema,
    hardware: arraySchema(
      objectSchema({
        id: stringSchema,
        label: stringSchema,
        runner: stringSchema,
        peakTflops: objectSchema({
          bf16: nullableNumberSchema,
          fp8: nullableNumberSchema,
          fp4: nullableNumberSchema,
        }),
        memoryBandwidthTBs: nullableNumberSchema,
        scaleUpTBs: nullableNumberSchema,
        reference: {
          oneOf: [
            { type: 'null' },
            objectSchema({
              memoryBandwidthAssumed: booleanSchema,
              source: stringSchema,
              qualification: stringSchema,
            }),
          ],
        },
      }),
    ),
    cases: arraySchema(
      objectSchema({
        case_key: stringSchema,
        op_type: stringSchema,
        shape: stringSchema,
        precision: stringSchema,
        compute_precision: { type: 'string', enum: ['fp4', 'fp8', 'bf16', 'other'] },
        x: nullableNumberSchema,
        flops: nullableNumberSchema,
        bytes: nullableNumberSchema,
      }),
    ),
    distribution: objectSchema({
      requestedMetric: stringSchema,
      metric: stringSchema,
      hardware: arraySchema(stringSchema),
      matchedOnly: booleanSchema,
      matchedCases: integerSchema,
      normalized: booleanSchema,
      boxes: arraySchema(boxSchema),
    }),
    rooflineSummary: objectSchema({
      precision: nullableStringSchema,
      hardware: arraySchema(stringSchema),
      normalized: booleanSchema,
      sharedOnly: booleanSchema,
      cohort: { type: 'string', enum: ['shared-compute-bound', 'per-hardware-compute-bound'] },
      matchedCases: integerSchema,
      caseIndices: arraySchema(integerSchema),
      missingReferences: arraySchema(stringSchema),
      bars: arraySchema(barSchema),
    }),
  },
  [
    'view',
    'apiVersion',
    'params',
    'options',
    'url',
    'hardware',
    'cases',
    'distribution',
    'rooflineSummary',
  ],
);

const timelineSchema = objectSchema(
  {
    view: { type: 'string', enum: ['operatorx'] },
    apiVersion: { type: 'string', enum: ['v1'] },
    params: objectSchema({
      view: { type: 'string', enum: ['timeline'] },
      op: stringSchema,
      run: stringSchema,
      index: integerSchema,
      revision: stringSchema,
      format: { type: 'string', enum: ['json'] },
    }),
    ref: stringSchema,
    categories: arraySchema(objectSchema({ id: stringSchema, label: stringSchema })),
    timeline: {
      oneOf: [
        { type: 'null' },
        objectSchema({
          spanUs: numberSchema,
          busyUs: numberSchema,
          gapUs: numberSchema,
          overlapUs: numberSchema,
          lanes: arraySchema(stringSchema),
          names: arraySchema(stringSchema),
          categories: arraySchema(stringSchema),
          events: arraySchema(arraySchema(numberSchema)),
          kernels: arraySchema(
            objectSchema({
              name: integerSchema,
              usPerCall: numberSchema,
              countPerCall: numberSchema,
              grid: { type: ['array', 'null'], items: integerSchema },
              block: { type: ['array', 'null'], items: integerSchema },
              regs: { type: ['integer', 'null'] },
              smemBytes: { type: ['integer', 'null'] },
              occupancyPct: nullableNumberSchema,
            }),
          ),
          truncated: booleanSchema,
          ranks: {
            oneOf: [
              { type: 'null' },
              objectSchema({
                world: integerSchema,
                latencyUsMin: nullableNumberSchema,
                skewUs: nullableNumberSchema,
                latencyUs: arraySchema(nullableNumberSchema),
              }),
            ],
          },
        }),
      ],
    },
  },
  ['view', 'apiVersion', 'params', 'ref', 'categories', 'timeline'],
);

const responseSchema: ApiSchema = { oneOf: [rowsSchema, compareSchema, timelineSchema] };

const exampleRow = {
  case_key: '{"batch":{"groups":[{"count":1,"ctx":1024,"q":1}]},...}|vllm',
  op_type: 'dsv4_attn',
  parallel: '1',
  testlist: 'attn_deepseek_v4',
  sources: [{ model: 'DeepSeek-V4-Pro', roles: ['attn'] }],
  shape: 'V4 attention ÷4 · 1×q1 ctx1024',
  precision: 'proj e4m3 (128×128 ue8m0) · kv fp8',
  compute_precision: 'fp8',
  x: 1,
  dims: { tokens: 1, hidden: 7168, heads: 128, compressRatio: 4 },
  flops: 1.2e9,
  bytes: 1.1e8,
  hardware: 'b200',
  status: 'ok',
  latency_us: 41.2,
  tflops: 29.1,
  tb_s: 2.67,
  roofline_us: 18.3,
  roofline_share: 0.44,
  kernel: 'flash_mla_sparse_fwd',
  cuda_graph: true,
  run_id: '36372535030',
  result_index: 66,
  revision: '63',
};

const responseExample = {
  view: 'operatorx',
  apiVersion: 'v1',
  params: {
    op: 'attention',
    workload: null,
    model: 'DeepSeek-V4-Pro',
    parallel: '1',
    hardware: ['b200', 'h200'],
    status: 'ok',
    precision: null,
    bin: null,
    page: 0,
    format: 'json',
  },
  options: {
    ops: ['gemm', 'moe', 'attention'],
    workloads: [
      {
        id: 'attention:DeepSeek-V4-Pro',
        label: 'DeepSeek-V4-Pro attention',
        cases: 99,
        hardware: ['b200', 'h200'],
      },
    ],
    models: ['DeepSeek-V4-Pro'],
    parallel: [{ key: '1', label: '1 GPU', cases: 99 }],
    hardware: [
      {
        id: 'b200',
        runner: 'b200-dgxc',
        runs: [{ runId: '36372535030', generatedAt: '2026-09-27T12:00:00Z' }],
      },
    ],
  },
  url: '/opx/model?model=DeepSeek-V4-Pro',
  total: 1,
  pageSize: 100,
  rows: [exampleRow],
};

const responses: readonly ApiResponse[] = [
  {
    status: '200',
    description: text(
      'The resolved selection, its options, and one row per case and GPU with that GPU’s newest stored result.',
      '解析后的选择、可选项，以及每个用例与 GPU 一行的数据（该 GPU 最新存储的结果）。',
    ),
    schema: responseSchema,
    example: responseExample,
    mediaType: 'application/json',
    alternateRepresentations: [
      {
        mediaType: 'text/csv',
        schema: stringSchema,
        example:
          'case_key,op_type,parallel,testlist,sources,shape,precision,compute_precision,x,dims,flops,bytes,hardware,status,latency_us,tflops,tb_s\r\n...,dsv4_attn,1,attn_deepseek_v4,DeepSeek-V4-Pro: attn,V4 attention ÷4 · 1×q1 ctx1024,proj e4m3 (128×128 ue8m0) · kv fp8,fp8,1,tokens=1 hidden=7168 heads=128 compressRatio=4,1200000000,110000000,b200,ok,41.2,29.1,2.67',
      },
    ],
  },
  {
    status: '400',
    description: text(
      'A parameter is unknown, repeated, or out of range. The body lists the allowed values where they are known.',
      '参数未知、重复或超出范围。响应体会在可能时列出允许的取值。',
    ),
    schema: errorSchema,
    example: {
      error: 'Unknown parallel: tp4',
      param: 'parallel',
      allowed: ['1', 'tp8'],
    },
    mediaType: 'application/json',
  },
  {
    status: '404',
    description: text(
      'view=timeline only: the run is unknown, or the result is gone, replaced by a re-ingest, or of another op family. Not cached.',
      '仅 view=timeline：运行未知，或结果已不存在、已被重新入库替换、或属于其他算子类别。不缓存。',
    ),
    schema: errorSchema,
    example: { error: 'Unknown run: 123', code: 'run_not_found' },
    mediaType: 'application/json',
  },
  {
    status: '503',
    description: text(
      'The OperatorX database could not be read. Not cached.',
      '无法读取 OperatorX 数据库。不缓存。',
    ),
    schema: errorSchema,
    example: { error: 'Source data unavailable' },
    mediaType: 'application/json',
  },
  {
    status: '500',
    description: text('Assembling the view failed.', '视图组装失败。'),
    schema: errorSchema,
    example: { error: 'Internal server error' },
    mediaType: 'application/json',
  },
];

export const operations: ApiOperation[] = [
  {
    id: 'get-operatorx-view',
    group: VIEWS_GROUP,
    method: 'GET',
    path: '/api/v1/views/operatorx',
    summary: text('Get the OperatorX view', '获取 OperatorX 视图'),
    description: text(
      'OperatorX kernel-level measurements behind the /opx page: GEMM, MoE and attention ops timed on each GPU, aligned by case across hardware. One row per case and GPU, from that GPU’s newest stored run. Cases come from one workload source or from every case one model contributes, at one device split (parallel). flops and bytes are useful work per GPU (each data-parallel group’s work divided by tp), so tflops and tb_s compare across splits; they are null where the op has no defined count. roofline_us is the least time the case can take on that GPU: each stage (projection, attention core, experts, router, ...) bound by compute at the peak for its precision or by memory bandwidth, plus its collectives over the scale-up link; roofline_share is roofline_us over latency_us. run_id and result_index identify the stored result. url opens the /opx page on this selection, with the hardware list when narrowed and, for a model, modelPrecision and modelBin when filtered. Cached until new results are ingested; a response missing an unreadable run is not cached. Beta while the /opx UI is redesigned: view=compare returns the comparison panels with the same quantile boxes (distribution) and median and best roofline bars (rooflineSummary) the page computes, per-GPU peak references (peakTflops, memoryBandwidthTBs, scaleUpTBs) and the cases their caseIndices and bestCaseIndex point into; its GPUs default to those with at least one ok result, as on the page. view=timeline with run, index and optional revision from a row returns that result’s kernel timeline (lanes, events as [name, lane, startUs, durationUs], kernels and per-rank timing) as the case detail draws it, or null when the result stored no trace.',
      '/opx 页面背后的 OperatorX 算子级实测数据：在各 GPU 上计时的 GEMM、MoE 与注意力算子，按用例跨硬件对齐。每个用例与 GPU 一行，取该 GPU 最新存储的运行结果。用例来自一个工作负载，或某个模型贡献的全部用例，并限定在一种设备切分（parallel）下。flops 与 bytes 为每 GPU 的有效工作量（每个数据并行组的工作量除以 tp），因此 tflops 与 tb_s 可跨切分比较；算子未定义计数时为 null。roofline_us 为该用例在该 GPU 上的最短可能时间：每个阶段（投影、注意力核心、专家、路由等）按其自身精度的峰值算力或内存带宽取较慢者，再加上经 scale-up 链路的集合通信；roofline_share 为 roofline_us 与 latency_us 之比。run_id 与 result_index 标识存储的结果。url 指向展示该选择的 /opx 页面：限定了 GPU 时附带 hardware 列表；按模型查询并做了筛选时附带 modelPrecision 和 modelBin。在新结果入库前保持缓存；缺少无法读取的运行时不缓存。以下为 Beta，/opx 界面重新设计期间可能变化：view=compare 返回对比面板，包括与页面计算一致的分位数箱线统计（distribution）和 roofline 中位数与最佳柱（rooflineSummary）、各 GPU 峰值参考（peakTflops、memoryBandwidthTBs、scaleUpTBs），以及 caseIndices 与 bestCaseIndex 所指向的 cases；GPU 默认取至少有一个 ok 结果的 GPU，与页面一致。view=timeline 使用行中的 run、index 及可选的 revision，返回该结果的内核时间线（lanes、按 [name, lane, startUs, durationUs] 排列的 events、kernels 及各 rank 计时），与用例详情绘制的一致；结果未存储追踪时为 null。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters,
    responses,
    responseShapeName: 'OperatorXView',
    curlUrl: `${API_BASE_URL}/api/v1/views/operatorx?op=attention&model=DeepSeek-V4-Pro`,
  },
];
