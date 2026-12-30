import type { ApiOperation, ApiParameter, ApiResponse } from '@/lib/api/api-documentation';
import {
  API_BASE_URL,
  MODEL_PARAM_FORMS,
  SUPPORTED_BENCHMARK_MODELS,
} from '@/lib/api/api-documentation-base';
import {
  text,
  stringSchema,
  numberSchema,
  integerSchema,
  nullableStringSchema,
  nullableNumberSchema,
  errorSchema,
  objectSchema,
  arraySchema,
} from '@/lib/api/api-documentation-helpers';

const VIEWS_GROUP: ApiOperation['group'] = 'views';

const parameters: readonly ApiParameter[] = [
  {
    name: 'model',
    location: 'query',
    required: true,
    type: 'string',
    description: text(MODEL_PARAM_FORMS.en, MODEL_PARAM_FORMS.zh),
    schema: { type: 'string', enum: SUPPORTED_BENCHMARK_MODELS },
    example: 'DeepSeek-V4-Pro',
  },
  {
    name: 'benchmark',
    location: 'query',
    required: false,
    type: 'string',
    description: text(
      'Evaluation task key (e.g. gsm8k). Default: the first available benchmark for the model (alphabetical). Unknown values return 400 with the available list.',
      '评测任务键（例如 gsm8k）。默认取该模型可用基准中按字母序的第一个。传入未知值会返回 400，并列出可用基准。',
    ),
    schema: stringSchema,
    example: 'gsm8k',
  },
  {
    name: 'date',
    location: 'query',
    required: false,
    type: 'date',
    description: text(
      'Requested eval run date (YYYY-MM-DD), resolved to the nearest available date like the dashboard. Default: latest available date.',
      '请求的评测运行日期（YYYY-MM-DD），会像页面一样解析到最接近的可用日期。默认使用最新可用日期。',
    ),
    schema: { type: 'string', format: 'date' },
    example: '2026-08-20',
  },
  {
    name: 'precisions',
    location: 'query',
    required: false,
    type: 'CSV list',
    description: text(
      'Comma-separated precision filter (fp4, fp4fp8, fp8, bf16, int4). Default: every precision present in the model’s eval rows.',
      '以逗号分隔的精度过滤（fp4、fp4fp8、fp8、bf16、int4）。默认包含该模型评测数据中出现的全部精度。',
    ),
    schema: stringSchema,
    example: 'fp8',
  },
  {
    name: 'format',
    location: 'query',
    required: false,
    type: 'enum',
    description: text(
      'Response encoding. csv returns one flat row per config with newline-free labels.',
      '响应编码。csv 为每个配置返回一行平面数据，标签中的换行会被展平。',
    ),
    schema: { type: 'string', enum: ['json', 'csv'], default: 'json' },
    example: 'json',
  },
];

const nullableInteger = { type: ['integer', 'null'] } as const;
const poolProperties = {
  tp: integerSchema,
  ep: integerSchema,
  dpAttention: { type: 'boolean' },
  workers: nullableInteger,
  chips: nullableInteger,
} as const;
const poolRequired = Object.keys(poolProperties);

const responseSchema = objectSchema({
  view: { type: 'string', enum: ['evaluation'] },
  apiVersion: { type: 'string', enum: ['v1'] },
  params: objectSchema({
    model: stringSchema,
    benchmark: { type: ['string', 'null'] },
    date: { type: ['string', 'null'], format: 'date' },
    precisions: arraySchema(stringSchema),
    gpus: arraySchema(stringSchema),
    unofficialrun: { type: ['string', 'null'] },
    format: { type: 'string', enum: ['json', 'csv'] },
  }),
  benchmarks: arraySchema(stringSchema),
  availableDates: {
    ...arraySchema({ type: 'string', format: 'date' }),
    description:
      'Run dates with evaluation rows for the model and precisions, as the date picker offers.',
    'x-description-zh': '所选模型和精度下有评测数据的运行日期，与页面日期选择器一致。',
  },
  changelog: {
    ...arraySchema(objectSchema({ benchmark: stringSchema, configs: arraySchema(stringSchema) })),
    description:
      'Configurations measured on exactly params.date, grouped by benchmark. Covers every benchmark and ignores the gpus filter.',
    'x-description-zh':
      '仅在 params.date 当天测得的配置，按基准分组。包含全部基准，不受 gpus 筛选影响。',
  },
  rows: arraySchema(
    objectSchema({
      source: stringSchema,
      hwKey: stringSchema,
      label: stringSchema,
      score: numberSchema,
      stderr: numberSchema,
      n: {
        ...integerSchema,
        description: 'How many repeated runs (retries/reruns) the row averages.',
      },
      precision: stringSchema,
      framework: stringSchema,
      date: { type: 'string', format: 'date' },
      min: { ...nullableNumberSchema, description: 'Lowest score among the averaged runs.' },
      max: { ...nullableNumberSchema, description: 'Highest score among the averaged runs.' },
      errorMin: {
        ...nullableNumberSchema,
        description:
          'Lower end of the error bar, clamped to 0. Null when no averaged run reports a standard error.',
      },
      errorMax: {
        ...nullableNumberSchema,
        description:
          'Upper end of the error bar, clamped to 1. Null when no averaged run reports a standard error.',
      },
      conc: { ...nullableInteger, description: 'Concurrency of the evaluation run.' },
      engine: { ...stringSchema, description: 'Serving engine and speculative decoding label.' },
      specMethod: stringSchema,
      chips: {
        ...nullableInteger,
        description: 'Physical chips of the deployment. Null when unknown or withheld.',
      },
      layout: {
        type: ['object', 'null'],
        description:
          'Deployment layout. Null when the model withholds it. prefill is null for aggregated serving; pool chips are null when the row does not record the split.',
        'x-description-zh':
          '部署布局。模型不公开布局时为 null。非 PD 分离部署的 prefill 为 null；数据未记录两侧芯片分配时，各侧 chips 为 null。',
        properties: {
          disagg: { type: 'boolean' },
          multinode: { type: 'boolean' },
          dp: nullableInteger,
          prefill: {
            type: ['object', 'null'],
            properties: poolProperties,
            required: poolRequired,
          },
          decode: { type: 'object', properties: poolProperties, required: poolRequired },
        },
        required: ['disagg', 'multinode', 'dp', 'prefill', 'decode'],
      },
      evalResultId: {
        ...nullableInteger,
        description: 'The averaged run whose samples the page opens. Null for unofficial runs.',
      },
      runUrl: {
        ...nullableStringSchema,
        description: 'Workflow run of the first averaged run, as the page links it.',
      },
      samplesPath: {
        ...nullableStringSchema,
        description:
          'API path of the evaluation samples behind evalResultId. Null for unofficial runs.',
      },
    }),
  ),
});

const responseExample = {
  view: 'evaluation',
  apiVersion: 'v1',
  params: {
    model: 'DeepSeek-V4-Pro',
    benchmark: 'gsm8k',
    date: '2026-10-29',
    precisions: ['fp4', 'fp8'],
    gpus: [],
    unofficialrun: null,
    format: 'json',
  },
  benchmarks: ['gsm8k'],
  availableDates: ['2026-04-24', '2026-04-25'],
  changelog: [
    {
      benchmark: 'gsm8k',
      configs: ['B200 (vLLM · DSpark)\nFP4 · C10 · TP8', 'B200 (vLLM · DSpark)\nFP4 · C14 · TP8'],
    },
  ],
  rows: [
    {
      source: 'official',
      hwKey: 'b200_sglang',
      label: 'B200 (SGLang)\nFP4 · C1024 · TP8 EP8 DPA',
      score: 0.962092,
      stderr: 0.00526033,
      n: 1,
      precision: 'fp4',
      framework: 'sglang',
      date: '2026-07-01',
      min: 0.962092,
      max: 0.962092,
      errorMin: 0.956832,
      errorMax: 0.967353,
      conc: 1024,
      engine: 'SGLang',
      specMethod: 'none',
      chips: 8,
      layout: {
        disagg: false,
        multinode: false,
        dp: null,
        prefill: null,
        decode: { tp: 8, ep: 8, dpAttention: true, workers: null, chips: 8 },
      },
      evalResultId: 8214,
      runUrl: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/28403258484',
      samplesPath: '/api/v1/evaluations/8214/samples',
    },
  ],
};

const responses: readonly ApiResponse[] = [
  {
    status: '200',
    description: text(
      'Aggregated evaluation chart rows for the resolved model, benchmark, and date.',
      '按解析后的模型、基准和日期聚合的评测图表数据行。',
    ),
    schema: responseSchema,
    example: responseExample,
    mediaType: 'application/json',
    alternateRepresentations: [
      {
        mediaType: 'text/csv',
        schema: stringSchema,
        example:
          'source,hwKey,label,score,stderr,n,precision,framework,date,min,max,errorMin,errorMax,conc,engine,specMethod,chips,evalResultId,runUrl,samplesPath,disagg,multinode,dp,prefillTp,prefillEp,prefillDpAttention,prefillWorkers,prefillChips,decodeTp,decodeEp,decodeDpAttention,decodeWorkers,decodeChips\r\nofficial,b200_sglang,B200 (SGLang) FP4 · C1024 · TP8 EP8 DPA,0.962092,0.00526033,1,fp4,sglang,2026-07-01,0.962092,0.962092,0.956832,0.967353,1024,SGLang,none,8,8214,https://github.com/SemiAnalysisAI/InferenceX/actions/runs/28403258484,/api/v1/evaluations/8214/samples,false,false,,,,,,,8,8,true,,8',
      },
    ],
  },
  {
    status: '400',
    description: text(
      'The model, benchmark, date, precisions, or format value is invalid. The body lists the allowed values.',
      'model、benchmark、date、precisions 或 format 参数无效。响应体会列出允许的取值。',
    ),
    schema: errorSchema,
    example: {
      error: 'Unknown benchmark for DeepSeek-V4-Pro: mmlu',
      param: 'benchmark',
      allowed: ['aime25', 'gsm8k'],
    },
    mediaType: 'application/json',
  },
  {
    status: '500',
    description: text('The evaluation query failed.', '评测数据查询失败。'),
    schema: errorSchema,
    example: { error: 'Internal server error' },
    mediaType: 'application/json',
  },
];

export const operations: ApiOperation[] = [
  {
    id: 'get-evaluation-view',
    group: VIEWS_GROUP,
    method: 'GET',
    path: '/api/v1/views/evaluation',
    summary: text('Get the evaluation chart view', '获取评测图表视图'),
    description: text(
      'Returns the aggregated evaluation bars the /infx/evaluation dashboard renders for a model, benchmark, and run date: latest rows per config, with same-config retries averaged into one row (score is the mean; stderr covers the min/max error range; n counts the averaged runs). benchmarks lists every benchmark available for the model. Each row also carries the score range (min, max), the error bar ends (errorMin, errorMax), concurrency, engine, chips, layout, the workflow run and the path to its evaluation samples. availableDates lists the run dates, and changelog the configurations measured on the resolved date. MiniMax M4 deployment details are withheld: chips and layout are null and labels omit the layout. CSV holds the rows only, with the layout as flat columns.',
      '返回 /infx/evaluation 页面为指定模型、基准和运行日期渲染的聚合评测柱状数据：每个配置取最新数据，同配置的重试合并为一行（score 为平均值，stderr 覆盖最小/最大误差范围，n 为参与平均的运行次数）。benchmarks 列出该模型的全部可用基准。每行还包含得分范围（min、max）、误差线两端（errorMin、errorMax）、并发数、引擎、芯片数、部署布局、工作流运行链接以及对应评测样本的 API 路径。availableDates 列出运行日期，changelog 列出解析后日期当天测得的配置。MiniMax M4 的部署细节不公开：chips 和 layout 为 null，标签中也不含布局信息。CSV 仅包含 rows，布局展开为单独的列。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters,
    responses,
    responseShapeName: 'EvaluationView',
    curlUrl: `${API_BASE_URL}/api/v1/views/evaluation?model=DeepSeek-V4-Pro&benchmark=gsm8k&format=json`,
  },
];
