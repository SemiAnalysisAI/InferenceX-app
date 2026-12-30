import type { ApiOperation, ApiParameter, ApiResponse } from '@/lib/api/api-documentation';
import { API_BASE_URL } from '@/lib/api/api-documentation-base';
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
import { GPU_CHART_METRICS, GPU_SPECS } from '@/lib/catalog/gpu-specs';
import { chipKey } from '@/lib/catalog/gpu-specs-radar';

const VIEWS_GROUP: ApiOperation['group'] = 'views';

const METRIC_KEYS = GPU_CHART_METRICS.map((metric) => metric.key);
const CHIP_KEYS = GPU_SPECS.map(chipKey);

const parameters: readonly ApiParameter[] = [
  {
    name: 'metric',
    location: 'query',
    required: false,
    type: 'enum',
    description: text(
      'Chart metric key. When set, the response adds a ranking array of chips ordered by that metric (descending; chips without a value omitted).',
      '图表指标键。设置后响应会附加 ranking 数组，按该指标降序排列芯片（无该指标值的芯片不参与排名）。',
    ),
    schema: { type: 'string', enum: METRIC_KEYS },
    example: 'memoryBandwidth',
  },
  {
    name: 'chips',
    location: 'query',
    required: false,
    type: 'CSV list',
    description: text(
      `Comma-separated chip keys for chips, ranking, radar.series and the CSV rows: ${CHIP_KEYS.join(', ')}. Omitted or empty returns every chip. rank and the radar scale always come from all chips, so a filtered ranking can start above 1.`,
      `以逗号分隔的芯片键，筛选 chips、ranking、radar.series 和 CSV 行：${CHIP_KEYS.join(', ')}。省略或留空时返回全部芯片。rank 和雷达图归一化始终基于全部芯片，因此筛选后的排名不一定从 1 开始。`,
    ),
    schema: stringSchema,
    example: 'h100-sxm,mi355x',
  },
  {
    name: 'format',
    location: 'query',
    required: false,
    type: 'enum',
    description: text(
      'Response encoding. csv returns one flat row per chip.',
      '响应编码。csv 为每个芯片返回一行平面数据。',
    ),
    schema: { type: 'string', enum: ['json', 'csv'], default: 'json' },
    example: 'json',
  },
];

const chipSchema = objectSchema({
  key: stringSchema,
  label: stringSchema,
  name: stringSchema,
  vendor: { type: 'string', enum: ['nvidia', 'amd'] },
  memory: stringSchema,
  memoryType: stringSchema,
  memoryBandwidth: stringSchema,
  fp4: nullableNumberSchema,
  fp8: numberSchema,
  bf16: numberSchema,
  scaleUpTech: stringSchema,
  scaleUpBandwidth: stringSchema,
  scaleUpWorldSize: integerSchema,
  scaleOutBandwidth: nullableStringSchema,
  scaleOutTech: nullableStringSchema,
  nic: {
    ...nullableStringSchema,
    description:
      'Installed NIC model and per-GPU port rate; GB200 NVL72 uses ConnectX-7 400G and GB300 NVL72 uses ConnectX-8 800G.',
  },
  scaleOutSwitch: nullableStringSchema,
  scaleOutTopology: {
    ...nullableStringSchema,
    description:
      'Null means the topology is unspecified; it does not imply that a known NIC or network is absent.',
  },
  scaleUpTopology: stringSchema,
  scaleUpSwitch: nullableStringSchema,
  memoryGB: nullableNumberSchema,
  memoryBandwidthTBs: nullableNumberSchema,
  fp4Tflops: nullableNumberSchema,
  fp8Tflops: numberSchema,
  bf16Tflops: numberSchema,
  scaleUpBandwidthGBs: nullableNumberSchema,
  domainMemoryTB: numberSchema,
  domainMemoryBandwidthTBs: numberSchema,
  scaleOutBandwidthGbits: nullableNumberSchema,
});

const responseSchema = objectSchema(
  {
    view: { type: 'string', enum: ['gpu-specs'] },
    apiVersion: { type: 'string', enum: ['v1'] },
    params: objectSchema({
      metric: { type: ['string', 'null'] },
      format: { type: 'string', enum: ['json', 'csv'] },
      chips: { ...arraySchema(stringSchema), description: 'Empty means every chip.' },
    }),
    chips: arraySchema(chipSchema),
    metrics: arraySchema(
      objectSchema({ key: stringSchema, label: stringSchema, unit: stringSchema }),
    ),
    radar: {
      ...objectSchema({
        normalization: { type: 'string', enum: ['all-chips'] },
        metrics: arraySchema(
          objectSchema({
            key: stringSchema,
            label: stringSchema,
            unit: stringSchema,
            max: numberSchema,
          }),
        ),
        series: arraySchema(
          objectSchema({
            chip: stringSchema,
            label: stringSchema,
            values: arraySchema(nullableNumberSchema),
          }),
        ),
      }),
      description:
        'The radar chart. values follow metrics in order, each the chip value divided by max, the largest value among all chips whether selected or not. Null means the chip has no value for that metric.',
      'x-description-zh':
        '雷达图数据。values 与 metrics 顺序一致，每项为该芯片的数值除以 max；max 取全部芯片（无论是否选中）中的最大值。null 表示该芯片没有此指标。',
    },
    ranking: arraySchema(
      objectSchema({
        chip: stringSchema,
        label: stringSchema,
        value: numberSchema,
        rank: integerSchema,
      }),
    ),
  },
  ['view', 'apiVersion', 'params', 'chips', 'metrics', 'radar'],
);

const responseExample = {
  view: 'gpu-specs',
  apiVersion: 'v1',
  params: { metric: 'memoryBandwidth', format: 'json', chips: [] },
  chips: [
    {
      key: 'b200-sxm',
      label: 'B200 SXM',
      name: 'B200 SXM',
      vendor: 'nvidia',
      memory: '180 GB',
      memoryType: 'HBM3e',
      memoryBandwidth: '8 TB/s',
      fp4: 9000,
      fp8: 4500,
      bf16: 2250,
      scaleUpTech: 'NVLink 5.0',
      scaleUpBandwidth: '900 GB/s',
      scaleUpWorldSize: 8,
      scaleOutBandwidth: '400 Gbit/s',
      scaleOutTech: 'gIB RoCEv2 Ethernet',
      nic: 'ConnectX-7 400GbE',
      scaleOutSwitch: '12.8T Whitebox Leaf Tomahawk3 & 25.6T Whitebox Tomahawk4',
      scaleOutTopology: '4-rail optimized',
      scaleUpTopology: 'Switched 2-rail Optimized',
      scaleUpSwitch: '28.8Tbit/s NVSwitch Gen 4.0',
      memoryGB: 180,
      memoryBandwidthTBs: 8,
      fp4Tflops: 9000,
      fp8Tflops: 4500,
      bf16Tflops: 2250,
      scaleUpBandwidthGBs: 900,
      domainMemoryTB: 1.44,
      domainMemoryBandwidthTBs: 64,
      scaleOutBandwidthGbits: 400,
    },
  ],
  metrics: [
    { key: 'memory', label: 'Memory', unit: 'GB' },
    { key: 'memoryBandwidth', label: 'Mem BW', unit: 'TB/s' },
  ],
  radar: {
    normalization: 'all-chips',
    metrics: [{ key: 'memory', label: 'Memory', unit: 'GB', max: 288 }],
    series: [{ chip: 'b200-sxm', label: 'B200 SXM', values: [0.625] }],
  },
  ranking: [{ chip: 'b200-sxm', label: 'B200 SXM', value: 8, rank: 1 }],
};

const responses: readonly ApiResponse[] = [
  {
    status: '200',
    description: text(
      'Static chip specifications plus chart metric metadata; ranking is present only when metric is set.',
      '静态芯片规格与图表指标元数据；仅在设置 metric 时返回 ranking。',
    ),
    schema: responseSchema,
    example: responseExample,
    mediaType: 'application/json',
    alternateRepresentations: [
      {
        mediaType: 'text/csv',
        schema: stringSchema,
        example:
          'key,label,name,vendor,memory,memoryType,memoryBandwidth,fp4,fp8,bf16,scaleUpTech,scaleUpBandwidth,scaleUpWorldSize,scaleOutBandwidth,scaleOutTech,nic,scaleOutSwitch,scaleOutTopology,scaleUpTopology,scaleUpSwitch,memoryGB,memoryBandwidthTBs,fp4Tflops,fp8Tflops,bf16Tflops,scaleUpBandwidthGBs,domainMemoryTB,domainMemoryBandwidthTBs,scaleOutBandwidthGbits,metric,metricValue,metricRank\r\nh100-sxm,H100 SXM,H100 SXM,nvidia,80 GB,HBM3,3.35 TB/s,,1979,989,NVLink 4.0,450 GB/s,8,400 Gbit/s,RoCEv2 Ethernet,ConnectX-7 2x200GbE,25.6T Arista Tomahawk4 7060DX5-64S,8-rail optimized,Switched 4-rail Optimized,7.2Tbit/s NVSwitch Gen 3.0,80,3.35,,1979,989,450,0.64,26.8,400,memoryBandwidth,3.35,9',
      },
    ],
  },
  {
    status: '400',
    description: text(
      'The metric, chips or format value is invalid. The body lists the allowed values.',
      'metric、chips 或 format 参数无效。响应体会列出允许的取值。',
    ),
    schema: errorSchema,
    example: { error: 'Unknown metric: tdp', param: 'metric', allowed: METRIC_KEYS },
    mediaType: 'application/json',
  },
  {
    status: '500',
    description: text('Assembling the GPU specs payload failed.', 'GPU 规格数据组装失败。'),
    schema: errorSchema,
    example: { error: 'Internal server error' },
    mediaType: 'application/json',
  },
];

export const operations: ApiOperation[] = [
  {
    id: 'get-gpu-specs-view',
    group: VIEWS_GROUP,
    method: 'GET',
    path: '/api/v1/views/gpu-specs',
    summary: text('Get the GPU specs view', '获取 GPU 规格视图'),
    description: text(
      'Returns the static chip specification table behind the /infx/gpu-specs page — usable memory, bandwidth, dense tensor-core TFLOP/s, and scale-up/scale-out interconnect details — plus the chartable metric metadata and the normalized radar chart. No database read; compute TFLOPS are dense (no sparsity) and memory capacities are driver-usable values. NVL72 NICs and per-GPU network bandwidth are included (GB200: ConnectX-7 400G NDR; GB300: ConnectX-8 800G XDR), while inter-rack switch/topology remain null. MI355X uses fourth-generation Infinity Fabric.',
      '返回 /infx/gpu-specs 页面背后的静态芯片规格表——可用显存、带宽、稠密 Tensor Core TFLOP/s，以及 scale-up/scale-out 互连细节——并附带可作图指标的元数据和归一化后的雷达图数据。不读取数据库；算力为稠密（不含稀疏）值，显存容量为驱动可用值。NVL72 包含网卡及单 GPU 网络带宽（GB200：ConnectX-7 400G NDR；GB300：ConnectX-8 800G XDR），机柜间交换机和拓扑仍为 null。MI355X 使用第四代 Infinity Fabric。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters,
    responses,
    responseShapeName: 'GpuSpecsView',
    curlUrl: `${API_BASE_URL}/api/v1/views/gpu-specs?metric=memoryBandwidth&format=json`,
  },
];
