import {
  CACHE_REUSE_CSV_COLUMNS,
  FIRST_TOKEN_CSV_COLUMNS,
  PROFIT_CSV_COLUMNS,
} from '@/lib/views-api/calculator-extension-csv';
import type {
  ApiOperation,
  ApiParameter,
  ApiResponse,
  ApiSchema,
} from '@/lib/api/api-documentation';
import {
  API_BASE_URL,
  DEFAULT_PRECISIONS_NOTE,
  MODEL_PARAM_FORMS,
} from '@/lib/api/api-documentation-base';
import { COLLECTIVEX_READER_VERSION } from '@/components/collectivex/types';
import { TRAINIUM3_CHIP_KEY, TRAINIUM3_CORE_KEY } from '@/components/ubenchx/trainium3-keys';

import { UBENCHX_BLACKWELL_DOC, UBENCHX_BLACKWELL_HARDWARE_NOTE } from './ubenchx-blackwell';
import { UBENCHX_HUAWEI_DOC, UBENCHX_HUAWEI_HARDWARE_NOTE } from './ubenchx-huawei';
import { UBENCHX_RUBIN_DOC, UBENCHX_RUBIN_HARDWARE_NOTE } from './ubenchx-rubin';
import { UBENCHX_HARDWARE_NOTE, UBENCHX_TRAINIUM3_DOC } from './ubenchx-trainium3';
import { VIDEO_HISTORY_MAX_PAGES } from '@/components/video-benchmark/history';
import { RESULT_CSV_COLUMNS } from '@/components/video-benchmark/results-csv';
import { text } from '@/lib/api/api-documentation-helpers';
import { VIEW_QUERY_PARAMS, type ReadonlyView } from '../registry';

const object: ApiSchema = { type: 'object', additionalProperties: true };
const observation: ApiSchema = {
  type: ['object', 'null'],
  properties: {
    count: { type: 'integer', minimum: 1 },
    first: { type: 'number', minimum: 0, description: 'First occurrence in seconds.' },
  },
  required: ['count', 'first'],
};
const objects: ApiSchema = { type: 'array', items: object };
const strings: ApiSchema = { type: 'array', items: { type: 'string' } };
export const collectiveXEpCaseSchema: ApiSchema = {
  ...object,
  properties: {
    workload: { type: ['string', 'null'] },
    routing: { type: ['string', 'null'] },
    hidden: { type: ['integer', 'null'] },
    topk: { type: ['integer', 'null'] },
    experts: { type: ['integer', 'null'] },
  },
  required: ['workload', 'routing', 'hidden', 'topk', 'experts'],
};
const epComponent: ApiSchema = {
  type: ['object', 'null'],
  properties: {
    latency_us: object,
    activation_data_rate_gbps_at_latency_percentile: {
      type: ['object', 'null'],
      description:
        'Aggregate activation GB/s across all ranks. 所有 rank 的激活数据总速率（GB/s）。',
    },
    payload_data_rate_gbps_at_latency_percentile: {
      type: ['object', 'null'],
      description:
        'Payload GB/s per rank, aggregate rate divided by EP size. 每个 rank 的载荷速率（总速率除以 EP 规模，GB/s）。',
    },
    payload_bytes: {
      type: ['integer', 'null'],
      description: 'Aggregate payload bytes across all ranks. 所有 rank 的载荷总字节数。',
    },
  },
};
const epPoint: ApiSchema = {
  ...object,
  properties: {
    components: {
      ...object,
      properties: {
        dispatch: epComponent,
        stage: epComponent,
        combine: epComponent,
        roundtrip: epComponent,
        pair_period: {
          ...epComponent,
          properties: {
            ...epComponent.properties,
            origin: { type: ['string', 'null'] },
            trials: {
              type: ['object', 'null'],
              properties: {
                count: { type: 'integer' },
                multimodal: { type: 'boolean' },
                level_range_fraction: { type: ['number', 'null'] },
                tail_excluded_count: { type: 'integer' },
              },
            },
          },
        },
      },
    },
  },
};
export const collectiveXEpSeriesSchema: ApiSchema = {
  ...collectiveXEpCaseSchema,
  properties: {
    ...collectiveXEpCaseSchema.properties,
    source_sha: { type: ['string', 'null'], description: 'Measurement revision. 实测版本。' },
    kernel_generation: { type: ['string', 'null'] },
    cuda_graph_replay: { type: ['boolean', 'null'] },
    points: { type: 'array', items: epPoint },
  },
};
/** A schema whose nested fields may carry their Chinese description too. */
type BilingualSchema = Omit<ApiSchema, 'properties' | 'items'> & {
  'x-description-zh'?: string;
  properties?: Record<string, BilingualSchema>;
  items?: BilingualSchema;
};
const clipQuality: BilingualSchema = {
  type: 'object',
  description:
    'Per-clip evidence from the same selected artifacts and matching helper as the UI. No cohort PSNR aggregate; missing pairs remain null.',
  'x-description-zh':
    '与播放器逐条对应。无配对时 PSNR 为 null，无汇总值。visual 记录接近全黑的帧数、画面变化很小及亮度快速交替的片段数和首次出现时间。仅完成后的 null 表示未检测到。',
  properties: {
    status: { type: 'string', enum: ['ready', 'partial', 'unavailable'] },
    groups: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          key: {
            type: 'string',
            description: 'Group identity, a JSON array that starts with its compact workload key.',
          },
          prompt: { type: 'string' },
          seed: { type: 'number' },
          take: { type: 'integer' },
          clips: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                hardware: { type: 'string' },
                pointId: { type: 'string', description: 'Performance point identity.' },
                slotId: { type: 'string' },
                caseId: { type: ['string', 'null'] },
                mediaPath: { type: ['string', 'null'] },
                seconds: {
                  type: ['number', 'null'],
                  description:
                    'Submit to downloaded media for this request, in seconds; null when unrecorded.',
                  'x-description-zh': '该请求从提交到视频下载完成的秒数，未记录时为 null。',
                },
                outcome: {
                  type: ['string', 'null'],
                  description:
                    'How the attempt ended, as recorded (completed, timed_out, invalid_media and others); null when unrecorded.',
                  'x-description-zh':
                    '记录的请求结束方式（completed、timed_out、invalid_media 等），未记录时为 null。',
                },
                fileChecks: {
                  type: ['object', 'null'],
                  description:
                    'The recorded file checks the readout lists, as main and more arrays of { name, status, expected, observed, tolerance?, greaterThan? }. status is passed, failed, not_applicable or missing. Null for an unapproved run or a clip without checks.',
                  'x-description-zh':
                    '页面列出的文件检查结果，分为 main 和 more 两组，每项为 { name, status, expected, observed, tolerance?, greaterThan? }。status 为 passed、failed、not_applicable 或 missing。未批准的运行或没有检查记录的视频为 null。',
                  properties: { main: objects, more: objects },
                  required: ['main', 'more'],
                },
                url: {
                  type: ['string', 'null'],
                  description:
                    'Direct public link to the MP4 the player uses: the web rendition when one exists, otherwise the sealed original. Null when no file is stored or the run is not approved. A rendition is re-encoded, so its bytes do not match the media hashes in quality.',
                  'x-description-zh':
                    '页面播放器所用 MP4 的公开直链：有网页转码版本时为转码版本，否则为封存的原始文件。没有已存文件或运行未批准时为 null。转码版本经过重新编码，与 quality 中的媒体哈希不对应。',
                },
                referenceFamily: {
                  type: ['string', 'null'],
                  description:
                    'Reference descriptor for the recorded plan and GPU. Null when none matches. A matching descriptor does not guarantee a score.',
                  'x-description-zh':
                    '与实测方案和 GPU 匹配的参考组。没有匹配项时为 null。即使有匹配项，也可能没有评分。',
                },
                quality: {
                  type: ['object', 'null'],
                  properties: {
                    attachmentSha256: { type: 'string' },
                    candidate: {
                      ...object,
                      description: 'Exact CI candidate identity.',
                    },
                    reference: {
                      ...object,
                      description:
                        'Reference case from the public descriptor: receipt/plan/media hashes, official Diffusers/model revisions, denoising_updates, sigma_points, optional hardware (the hardware keys of the GPU generation a Wan2.2 reference was run on, with the engines’ GPU noise), and the stored MP4 url (empty for an unstored named run) with optional previewUrl and posterUrl (first-frame JPEG). Reference execution is not a hardware performance result.',
                    },
                    scorer: {
                      ...object,
                      description:
                        'evaluator.media.compare_media source revision and SHA256; method decoded-rgb24-all-frames.',
                    },
                    status: { type: 'string', enum: ['measured', 'identical', 'incompatible'] },
                    psnrDb: {
                      type: ['number', 'null'],
                      description:
                        'Decoded RGB24, every pixel/frame, peak=1 after division by 255, full-stream MSE; dB. Null for exact decoded equality or incompatible pairs; status distinguishes them. No quality pass/fail threshold.',
                    },
                    comparedFrames: { type: 'integer', minimum: 0 },
                    totalFrames: { type: 'integer', minimum: 0 },
                    checks: objects,
                    notes: strings,
                    qualityStatus: { type: 'string', enum: ['unjudged'] },
                    releaseQualified: { type: 'boolean', enum: [false] },
                  },
                  required: [
                    'candidate',
                    'reference',
                    'scorer',
                    'status',
                    'psnrDb',
                    'comparedFrames',
                    'totalFrames',
                    'qualityStatus',
                    'releaseQualified',
                  ],
                },
                frameScanStatus: {
                  type: 'string',
                  enum: [
                    'unavailable',
                    'no_result',
                    'read_failed',
                    'pending',
                    'failed',
                    'complete',
                  ],
                  description:
                    'For approved clips with media. Unavailable means there is no public scan response. No result means the response has no entry for this clip. A read failure leaves the scan outcome unknown. Only complete carries observations.',
                  'x-description-zh':
                    '仅用于已批准且有视频的条目。unavailable 表示没有公开的检查数据，no_result 表示返回的数据中没有这条视频，read_failed 表示本次读取失败。只有 complete 才能判断是否检测到相应现象。',
                },
                visual: {
                  type: 'object',
                  description:
                    'Optional full-frame scan. Only complete carries observations. Null means the pattern was absent at the configured threshold. No prompt verdict or audio rating.',
                  properties: {
                    status: { type: 'string', enum: ['pending', 'failed', 'complete'] },
                    reason: {
                      type: 'string',
                      enum: ['invalid_result'],
                      description: 'The scan completed but its recorded result failed validation.',
                      'x-description-zh': '检查已完成，但记录的结果没有通过校验。',
                    },
                    revision: { type: 'string' },
                    checkedAt: { type: 'string', format: 'date-time' },
                    frameCount: { type: 'integer', minimum: 11 },
                    darkFrames: { ...observation, description: 'Nearly black frames.' },
                    stillSpans: {
                      ...observation,
                      description:
                        'Intervals of little frame-to-frame change lasting at least 0.5 seconds.',
                    },
                    brightnessAlternation: {
                      ...observation,
                      description: 'Bursts of rapid changes in mean brightness.',
                    },
                  },
                  required: ['status'],
                },
                unscored: {
                  type: ['object', 'null'],
                  description:
                    'Why the scorer did not compare this clip; unreadable when it could not read the artifact. Null when the clip has a pair or no quality attachment exists.',
                  properties: {
                    reason: {
                      type: 'string',
                      enum: [
                        'invalid_candidate',
                        'checksum_mismatch',
                        'no_reference',
                        'settings_mismatch',
                        'unreadable',
                      ],
                    },
                    fields: { ...strings, description: 'Settings that differ from the reference.' },
                  },
                  required: ['reason', 'fields'],
                },
              },
              required: [
                'hardware',
                'pointId',
                'slotId',
                'caseId',
                'mediaPath',
                'seconds',
                'outcome',
                'fileChecks',
                'url',
                'quality',
                'unscored',
              ],
            },
          },
        },
        required: ['key', 'prompt', 'seed', 'take', 'clips'],
      },
    },
    requests: {
      ...objects,
      description:
        'Every measured request of each read deployment, valid or not, as { hardware, pointId, requests: [{ slotId, caseId, seed, status, outcome, valid, seconds, attemptSeconds }] }. groups holds valid clips only.',
      'x-description-zh':
        '每个已读取部署的全部测量请求（含无效请求），每项为 { hardware, pointId, requests: [{ slotId, caseId, seed, status, outcome, valid, seconds, attemptSeconds }] }。groups 只包含有效视频。',
    },
  },
  required: ['status', 'groups', 'requests'],
};
const chart: BilingualSchema = {
  type: 'object',
  description:
    'Overview JSON only. The lines /vgx draws for r_x, r_y, r_optimal, r_lossy, r_hidden, r_tier and r_configs. x and y name the plotted metrics; Chip config history plots p50 even when r_x=gpus.',
  'x-description-zh':
    '仅概览 JSON。/vgx 按 r_x、r_y、r_optimal、r_lossy、r_hidden、r_tier 和 r_configs 绘制的曲线。x 和 y 为实际绘制的指标；芯片配置历史即使传入 r_x=gpus 也按 p50 绘制。',
  properties: {
    x: { type: 'string', enum: ['p50', 'gpus'] },
    y: {
      type: 'string',
      enum: [
        'usdPerClip',
        'usdPerVideoSecond',
        'videoSecondsPerDollar',
        'videosPerGpuHour',
        'kjPerClip',
      ],
    },
    series: {
      type: 'array',
      items: {
        type: 'object',
        description:
          'One line: key, hardwareKey, engine, optimizations, precision, lossy, overlay, measured (deployments before Optimal Only) and twin (drawn only as the lossless pair of a lossy line).',
        'x-description-zh':
          '一条曲线：key、hardwareKey、engine、optimizations、precision、lossy、overlay、measured（应用 Optimal Only 之前的部署数）和 twin（仅作为有损曲线的无损对照绘制）。',
        properties: {
          points: {
            type: 'array',
            description:
              'Plotted points. key is runId:pointId, found in cells or overlayCells, or in history with r_configs. A deployment without either axis value has no point.',
            'x-description-zh':
              '绘制的数据点。key 为 runId:pointId，对应 cells 或 overlayCells 中的数据点，带 r_configs 时对应 history。缺少任一坐标轴数值的部署没有数据点。',
            items: {
              type: 'object',
              properties: {
                key: { type: 'string' },
                x: { type: 'number' },
                y: { type: 'number' },
                optimal: { type: 'boolean' },
              },
              required: ['key', 'x', 'y', 'optimal'],
            },
          },
          frontier: {
            ...strings,
            description: 'Keys of the points the frontier line joins, in line order.',
            'x-description-zh': '前沿曲线依次连接的数据点 key。',
          },
        },
        required: ['key', 'hardwareKey', 'points', 'frontier', 'twin'],
      },
    },
    unplotted: {
      ...objects,
      description:
        'Shown deployments r_y cannot place, as { reason, chips: [{ hardwareKey, overlay, points }] }: rate when the GPU has no price under r_tier, power when the run has no valid GPU power.',
      'x-description-zh':
        '可见但无法按 r_y 绘制的部署，每项为 { reason, chips: [{ hardwareKey, overlay, points }] }：rate 表示 r_tier 下该 GPU 没有单价，power 表示运行没有有效的 GPU 功率。',
    },
  },
  required: ['x', 'y', 'series', 'unplotted'],
};
const imageAgePoint: ApiSchema = {
  type: 'object',
  properties: {
    date: { type: 'string', format: 'date' },
    p90AgeDays: { type: ['integer', 'null'], minimum: 0 },
    configurationCount: { type: 'integer', minimum: 0 },
  },
  required: ['date', 'p90AgeDays', 'configurationCount'],
  additionalProperties: false,
};

const PARAMETER_NOTES: Record<string, [string, string]> = {
  model: [
    `${MODEL_PARAM_FORMS.en} Required for benchmark-based views. The image view also accepts current image-catalog names, trims whitespace and defaults to all; unknown models return 400.`,
    `${MODEL_PARAM_FORMS.zh}基于基准测试的视图需要此参数。镜像视图还接受当前镜像列表中的模型名，去除首尾空白后匹配，默认 all；未知模型返回 400。`,
  ],
  scenario: [
    'Workload scenario: 1k/1k, 1k/8k, 8k/1k or agentic-traces. AgentX extension views default to agentic-traces.',
    '工作负载场景：1k/1k、1k/8k、8k/1k 或 agentic-traces。AgentX 扩展视图默认使用 agentic-traces。',
  ],
  sequence: [
    'Older name of scenario, still accepted. scenario takes precedence when both are sent, and params returns the resolved value under both names.',
    'scenario 的旧参数名，仍可使用。两者同时传入时以 scenario 为准；解析后的值在 params 中以两个名称同时返回。',
  ],
  date: [
    'Snapshot cutoff date, YYYY-MM-DD. runId selects an exact logical run snapshot instead.',
    '快照截止日期，格式为 YYYY-MM-DD。指定 runId 时改为读取该次运行的逻辑快照。',
  ],
  runId: [
    'Safe integer workflow run ID; negative for results published outside GitHub Actions. Omit to select the default run; required for GPU metrics.',
    '安全整数格式的工作流运行 ID；在 GitHub Actions 之外发布的结果为负数。不填时选择默认运行；GPU 指标必须填写。',
  ],
  precisions: [
    `Comma-separated precision keys. ${DEFAULT_PRECISIONS_NOTE.en} The default also includes precisions present in unofficial-run overlays.`,
    `以逗号分隔的精度键。${DEFAULT_PRECISIONS_NOTE.zh}默认选择还会纳入 unofficial-run 叠加数据中的精度。`,
  ],
  gpus: [
    'Comma-separated hardware/config keys; for gpu-metrics use numeric GPU indices. Omit for all.',
    '以逗号分隔的硬件或配置键；gpu-metrics 使用数字 GPU 索引。省略时选择全部。',
  ],
  percentile: [
    'AgentX supports latency percentiles p75 and p90. CollectiveX supports p50, p90, p95 and p99.',
    'AgentX 延迟分位点为 p75 或 p90。CollectiveX 支持 p50、p90、p95 和 p99。',
  ],
  engine: [
    'MiniMax-M4 supports sglang and vllm. Kimi-K3.1-Pro also supports csplash for vLLM draft_model rows. Kimi TokenSpeed mtp rows follow vllm and draft_model rows follow sglang. Unassigned rows appear on every graph. Views default to sglang, filter overlays too and echo params.engine. Other models reject engine.',
    'MiniMax-M4 支持 sglang 和 vllm。Kimi-K3.1-Pro 另有 csplash，单独显示 vLLM 的 draft_model 数据。Kimi 的 TokenSpeed 数据按方法分图，mtp 归入 vllm，draft_model 归入 sglang。未分组的数据出现在所有图中。视图默认选用 sglang，叠加数据一同筛选，实际选择见 params.engine。其他模型不接受 engine。',
  ],
  tcoBasis: [
    'external (default) or internal. Applies the same configured owning/rental cost basis as the UI.',
    'external（默认）或 internal，使用与界面相同的自有或租赁成本口径。',
  ],
  chipBasis: [
    'pool (default) or total. Chips that divide disaggregated input and output throughput and every metric derived from them: pool uses prefill chips for input and decode chips for output; total uses every chip in the deployment, the basis aggregated configs and tput_per_gpu always use. Aggregated rows are identical under both. When the two pools run on different chips, pool prices input at the cost and power of the prefill chip and output at those of the decode chip, and total prices both at the chip-count-weighted average, as the total-token metrics always do.',
    'pool（默认）或 total，指定分离式配置的输入、输出吞吐量及其派生指标所除的芯片数：pool 下输入按预填充芯片、输出按解码芯片计；total 按部署中的芯片总数计，与聚合配置及 tput_per_gpu 口径一致。聚合配置在两种口径下结果相同。预填充与解码使用不同芯片时，pool 下输入按预填充芯片的成本与功耗计、输出按解码芯片的计；total 下二者均按芯片数加权平均计，总 token 指标始终采用该加权平均。',
  ],
  tokenBasis: [
    'total (default) or uncached, the dashboard token basis (i_tokens). uncached drops each AgentX trace’s theoretically cacheable prompt prefix from token-rate metrics (throughput, cost and energy per token) and omits points without a theoretical cache hit rate or input throughput. Metrics that count no input tokens and fixed-sequence rows are identical under both; params.tokenBasis returns the basis the metric uses.',
    'total（默认）或 uncached，对应仪表板的 token 口径（i_tokens）。uncached 从 token 速率类指标（吞吐量、每 token 成本和能耗）中去掉每条 AgentX trace 理论上可缓存的提示前缀，缺少理论缓存命中率或输入吞吐量的数据点会被省略。不计输入 token 的指标及固定序列数据在两种口径下相同；params.tokenBasis 返回该指标实际使用的口径。',
  ],
  memoryBasis: [
    'provisioned (default) or by-use, the dashboard host memory basis (i_mem). by-use reprices owning-cost metrics for the host DRAM and NVMe each AgentX point used (16 GB DRAM per GPU plus its declared KV-offload pools) instead of the DRAM its SKU provisions; points whose pools or SKU provisioning are unknown lose those metrics. Other scenarios always use provisioned, and params.memoryBasis returns the basis applied.',
    'provisioned（默认）或 by-use，对应仪表板的主机内存口径（i_mem）。by-use 按每个 AgentX 数据点实际使用的主机 DRAM 和 NVMe（每 GPU 16 GB DRAM 加上声明的 KV offload 池）重新计算自有成本类指标，而不按 SKU 预配的 DRAM 计算；内存池或 SKU 预配量未知的数据点不返回这些指标。其他场景始终使用 provisioned，params.memoryBasis 返回实际采用的口径。',
  ],
  unofficialrun: [
    'Up to eight comma-separated public CI run IDs. Surrounding whitespace and duplicates are removed; run indices follow the remaining order. Overlay sources remain separate from official data. Rows marked require_power without valid power are omitted, as ingest omits them.',
    '最多八个公开 CI 运行 ID，以逗号分隔。去除各项首尾空白和重复 ID 后，按剩余顺序分配运行索引。叠加结果与官方数据分开。带 require_power 标记但没有有效功耗数据的数据行会被省略，与入库规则一致。',
  ],
  dates: [
    'Up to twelve comma-separated YYYY-MM-DD or YYYY-MM-DD~rRUN_ID comparison entries. Date-only entries select that exact logical snapshot, not an as-of cutoff; run entries select the exact logical run snapshot. Each snapshot is evaluated independently.',
    '最多十二个比较项，以逗号分隔，格式为 YYYY-MM-DD 或 YYYY-MM-DD~rRUN_ID。仅含日期时读取当天的逻辑快照，不按截止日期向前回溯；含运行 ID 时读取该次运行的逻辑快照。各快照独立计算。',
  ],
  start: [
    'Comparison range start, YYYY-MM-DD. With end, adds the two endpoints, not every intermediate date. Historical uses an inclusive data bound.',
    '比较范围起始日期 YYYY-MM-DD。与 end 一起只加入两个端点，不加入中间所有日期。历史视图将其用作含起点的数据范围。',
  ],
  end: [
    'Comparison range end, YYYY-MM-DD; must not precede start. Historical uses an inclusive data bound.',
    '比较范围结束日期 YYYY-MM-DD，不得早于 start。历史视图将其用作含终点的数据范围。',
  ],
  target: [
    'Positive operating-point target, tok/s/user in interactivity-to-throughput mode. Both profit views use model-specific defaults: Kimi K3 60, GLM-5.2/5.3 135, MiniMax M3 115, DeepSeek V4 Pro 170, DeepSeek V4.1 Flash 150 and Muse Spark 1.3/Open 100 tok/s/user. Dashboard links use /<model>/target/<value> route segments; this API continues to accept the target query parameter. These are editable operating-point assumptions, not hosted API P90-equivalent measurements.',
    '正数工作点目标；交互性转吞吐量模式下单位为 tok/s/user。两个利润视图按模型设置默认值：Kimi K3 为 60、GLM-5.2/5.3 为 135、MiniMax M3 为 115、DeepSeek V4 Pro 为 170、DeepSeek V4.1 Flash 为 150、Muse Spark 1.3/Open 为 100 tok/s/user。仪表板链接通过 /<model>/target/<value> 路径片段传递目标值；本 API 仍使用 target 查询参数。这些默认值是可修改的工作点假设，并非与托管 API P90 等价的实测值。',
  ],
  throughputMode: [
    'measured (default) selects the highest measured total throughput among runs meeting the target at the selected percentile (default P90). interpolated estimates throughput at the target between runs. Modeled power requires valid power data. Neither mode prices a target above the fastest measured interactivity.',
    'measured（默认）按所选百分位（默认 P90）筛选交互性达到或超过目标的实测点，取其中最高的总吞吐量。interpolated 在实测点之间插值估算目标交互性下的吞吐量。使用建模功耗时，实测点须有有效功耗数据。目标高于最高实测交互性时，两种模式均不计价。',
  ],
  costProvider: [
    'costh = owning, costr = renting. Profit views additionally accept custom with customCosts. No costn provider.',
    'costh 为自有成本，costr 为租赁成本。利润视图还支持 custom，需配合 customCosts。不支持 costn。',
  ],
  costType: [
    'total (default), input or output tokens. Disaggregated input/output rates retain their prefill/decode denominators.',
    'total（默认）、input 或 output token。分离式输入和输出速率保留各自的 prefill、decode 分母。',
  ],
  hideSkuAboveConfigLimit: [
    'Boolean, default true. Omit hardware whose interpolation clamps above its measured configuration limit.',
    '布尔值，默认为 true。排除目标超出配置实测上限的硬件。',
  ],
  caps: [
    'One to eight positive finite first-token caps in seconds, sorted and deduplicated; default 2,5,10,15,20. Any invalid entry returns 400.',
    '一至八个有限正数，表示首 token 时间上限（秒）；排序去重后使用，默认 2,5,10,15,20。任一值无效时返回 400。',
  ],
  minInteractivity: [
    'Minimum tok/s/user, default 150 for AgentX or 35 for fixed-length workloads.',
    '最低 tok/s/user，AgentX 默认 150，固定长度工作负载默认 35。',
  ],
  config: [
    'Exact cache-reuse configuration key from configurations. Omit for the shared dashboard default.',
    'configurations 中的缓存复用配置键。省略时采用仪表板默认配置。',
  ],
  recipe: [
    'Exact key from data.recipes (dashboard c_recipe). Results with the same layout, speculative decoding and KV offload share a recipe. Where it ran a concurrency more than once, data.bars holds the run with the highest tput_per_gpu. A c_recipe value from a result link also works and keeps that result in its sweep. Missing or unknown keys select the recipe with the most tiered rows, then most rows, then label; overlays supply choices only without official rows. params.recipe reports the resolved key.',
    'data.recipes 中的方案键，对应仪表板 c_recipe。并行方式、投机解码与 KV offload 均相同的结果属于同一方案。同一方案在相同并发数下运行过多次时，data.bars 返回 tput_per_gpu 最高的一次。也可传入结果链接中的 c_recipe 值，此时保留该链接指向的结果。省略或未知键按缓存层级数据行数、总行数和标签依次选择默认方案；仅在没有官方数据时使用叠加运行的方案。params.recipe 返回实际选择的键。',
  ],
  customCosts: [
    'JSON object from base hardware keys to finite nonnegative USD/chip-hour values, at most 100 entries.',
    'JSON 对象，将基础硬件键映射为有限非负美元/芯片小时，最多 100 项。',
  ],
  userCosts: [
    'JSON object from hardware keys to finite nonnegative USD/chip-hour values for user-priced metrics.',
    'JSON 对象，将硬件键映射为有限非负美元/芯片小时，用于自定义成本指标。',
  ],
  userPowers: [
    'JSON object from hardware keys to finite nonnegative power assumptions in kW/chip.',
    'JSON 对象，将硬件键映射为有限非负千瓦/芯片功率假设。',
  ],
  priceSource: [
    'Profit: list, openrouter or custom. Inference/history: normalized or openrouter. Returned pricing records the prices actually used. Muse-Spark-Open defaults to list: Muse Spark 1.3 rates published at https://vercel.com/ai-gateway/models/muse-spark-1.3 ($1.25 input, $0.15 cached input and $4.25 output per million tokens). It prices Open checkpoint measurements, not Meta production costs or profits; the default 30% labCut is an editable assumption, not actual license terms.',
    '利润视图支持 list、openrouter、custom；推理和历史视图支持 normalized、openrouter。响应 pricing 记录实际使用的价格。Muse-Spark-Open 默认使用 list，即 https://vercel.com/ai-gateway/models/muse-spark-1.3 公布的 Muse Spark 1.3 价格：每百万 token 输入 $1.25、缓存输入 $0.15、输出 $4.25。估算使用 Open checkpoint 的实测数据，并非 Meta 生产环境成本或利润；默认 30% labCut 为可修改的假设，并非实际许可条款。',
  ],
  inputPrice: [
    'Custom uncached input USD/million tokens, default 1.',
    '自定义未缓存输入价格，单位 USD/百万 token，默认 1。',
  ],
  cachedInputPrice: [
    'Custom cached input USD/million tokens, default 0.1.',
    '自定义缓存输入价格，单位 USD/百万 token，默认 0.1。',
  ],
  outputPrice: [
    'Custom output USD/million tokens, default 1.',
    '自定义输出价格，单位 USD/百万 token，默认 1。',
  ],
  utilization: [
    'Utilization percent from 0 through 100, default 60.',
    '利用率百分比，范围 0 至 100，默认 60。',
  ],
  labCut: [
    'Model license/revenue-share percentage, 0 through 100; model-specific default.',
    '模型许可或收入分成百分比，范围 0 至 100，默认值随模型变化。',
  ],
  powerBasis: [
    'provisioned (default, All in Provisioned), modeled (All in Measured) or compare. For GW-year estimates, modeled filters source points to valid system-power inputs before building the curve at the same target, without extrapolation or historical substitution. compare uses identical valid-curve throughput for paired budgets; when no valid curve reaches the target, it retains the original provisioned estimate. provisioned-only keeps the original performance curve. All in Measured adds modeled components and PUE to measured inputs; it is not measured wall power. NVL72 rows need validated GPU telemetry; each compute tray takes an equal share of a modeled liquid-cooled rack, with measured Grace-socket power when the row has complete validated socket telemetry (CPU-rail-only and module-sensor readings are not accepted) and modeled Grace power otherwise. A fully measured x86 chassis uses measured RAPL package power for the host CPUs when the row has complete validated RAPL telemetry (DRAM stays modeled); partially allocated chassis and rows without that telemetry keep the modeled host CPU. Both interpolation knots must share a power basis, except that an x86 curve between a measured-CPU and a modeled-CPU knot uses the modeled host CPU at both. powerSource records topology (chassis or nvl72-tray), cpu (measured or modeled), PUE and the pinned power-model revision. powerLabel marks paired estimates and full-chassis extrapolation; skipped reasons preserve missing coverage.',
    'provisioned（默认，整体预配功耗）、modeled（整体实测功耗）或 compare。按 GW 年估算时，modeled 先筛选满足系统功耗要求的数据点，再在同一目标值上构建曲线，不外推，也不借用历史数据。compare 的两种功耗方案使用同一条有效曲线的吞吐量；没有有效曲线覆盖目标时，保留原曲线的预配估算。provisioned 单独使用时仍沿用原性能曲线。整体实测功耗在实测输入上叠加组件估算和 PUE，并非墙上电表读数。NVL72 需要通过验证的 GPU 遥测，每个计算 tray 平均分摊建模液冷机架的功耗；带有完整且通过验证的 Grace socket 遥测时使用实测 Grace 功耗（不接受仅有 CPU rail 或模块传感器的读数），否则使用 Grace 功耗估算值。完整分配的 x86 机箱若带有齐全且通过验证的 RAPL 遥测，主机 CPU 改用 RAPL 实测的 CPU 封装功耗（DRAM 仍为估算值）；部分分配的机箱以及缺少该遥测的数据行仍使用主机 CPU 功耗估算值。插值的两个数据点须采用相同功耗口径；x86 曲线在实测 CPU 与估算 CPU 数据点之间插值时，两端均使用主机 CPU 功耗估算值。powerSource 记录拓扑（chassis 或 nvl72-tray）、cpu（measured 或 modeled）、PUE 和固定的功耗模型版本；powerLabel 标明配对估算和整机外推，skipped 保留覆盖缺失原因。',
  ],
  pue: [
    'Facility PUE for modeled facility power in place of the power model’s assumed PUE: 1.3 for air-cooled chassis and 1.1 for liquid-cooled NVL72 racks. These defaults are model assumptions, not measurements of any site. Facility power is IT power × PUE, so modeled facility values scale linearly. Finite and at least 1; anything else returns 400 with param pue. profit-estimator-per-gigawatt: applies to the modeled (All in Measured) budget and requires powerBasis=modeled or compare; powerSource.pue reports it. video: applies to view=powerx (facility kJ per clip, facility W per GPU, systemPower.pue and powerBreakdowns); other views return 400. Omit it for the defaults, with an unchanged response; when given, params.pue echoes it.',
    '建模数据中心功耗使用的设施 PUE，替代功耗模型假定的 PUE：风冷机箱 1.3，液冷 NVL72 机架 1.1。这两个默认值是模型假设，并非任何站点的实测值。数据中心功耗 = IT 功耗 × PUE，因此建模数据中心功耗值随之线性缩放。须为有限值且不小于 1，否则返回 400（param 为 pue）。profit-estimator-per-gigawatt：作用于建模（整体实测功耗）预算，须配合 powerBasis=modeled 或 compare，powerSource.pue 报告该值。video：作用于 view=powerx（每条视频数据中心 kJ、每 GPU 数据中心功耗、systemPower.pue 与 powerBreakdowns），其他视图返回 400。省略时使用默认值，响应不变；指定时 params.pue 回显该值。',
  ],
  power: [
    'Comma-separated certified and/or legacy power tiers. Omit for all tiers.',
    '以逗号分隔的 certified、legacy 功率数据等级。省略时选择全部等级。',
  ],
  topologies: [
    'Comma-separated exact topology keys from the Dashboard topology selector, view point topologyKey or the response availableTopologies. Filters allocation and parallelism without filtering concurrency; omitted means all. Preserve the keys verbatim. A key absent from availableTopologies for the selected model, scenario and precisions returns 400 with that list as allowed.',
    '逗号分隔的精确拓扑键，取自仪表板拓扑选择器、数据点的 topologyKey 或响应中的 availableTopologies。按 GPU 分配和并行配置筛选，保留全部已测并发；省略时不限制拓扑。原样使用这些键。所选模型、场景和精度的 availableTopologies 中没有的键返回 400，allowed 列出该列表。',
  ],
  allPoints: [
    'Boolean, default false. Include points clipped by dashboard limits; optimal and best still apply independently.',
    '布尔值，默认为 false。包括被图表范围裁剪的数据点；optimal 和 best 仍独立生效。',
  ],
  extendToDate: [
    'Synthetic history-line end date, YYYY-MM-DD; defaults to current UTC date, matching the dashboard.',
    '历史曲线补齐至此日期，格式为 YYYY-MM-DD；默认当前 UTC 日期，与仪表板一致。',
  ],
  asOf: [
    'Reference date YYYY-MM-DD for reproducible rolling reliability or image-age calculations.',
    '用于复现滚动可靠性或镜像日期差计算的参考日期 YYYY-MM-DD。',
  ],
  includeHistory: [
    'true or false (default). Include 90 daily UTC image-age points ending on asOf, with nearest-rank p90AgeDays and configurationCount. Covers the same configurations as ageSummary (current filtered rows dated on or before asOf), so the last point equals ageSummary. Each configuration replays its successful image-bearing submissions up to its current row date, with an older seed before the window. Missing p90 is null; no future observations are backfilled. All image filters apply. This is submission age, not container build age.',
    'true 或 false（默认）。返回截至 asOf 的 90 个 UTC 日期点，包含最近秩法计算的 p90AgeDays 和 configurationCount。统计的配置与 ageSummary 相同，即当前筛选结果中日期不晚于 asOf 的行，因此最后一个点与 ageSummary 一致。每个配置的历史由其带镜像的成功提交重建，截至当前行的日期，并保留窗口开始前的最近一次记录。无数据时 p90 为 null，不用未来记录向前回填。所有镜像筛选条件均适用。此指标是提交年龄，不是镜像构建年龄。',
  ],
  runs: [
    'Up to eight comma-separated run IDs, in order. Omit for the newest measured run. Use runs= for kernel support with empty coverage and measurements (HTTP 200). For example, runs=&workload=kimi-k3.1-pro returns the Kimi K3.1 Pro tables. Empty numeric and enum parameters use their defaults.',
    '按顺序传入最多八个运行 ID，以逗号分隔。省略时选择最新有实测数据的运行。传入 runs= 可读取 Kernel 支持矩阵（HTTP 200），覆盖记录和实测结果均为空。例如，runs=&workload=kimi-k3.1-pro 返回 Kimi K3.1 Pro 的支持矩阵。数值和枚举参数留空时使用默认值。',
  ],
  v: [
    'Positive integer cache revision. Use v=2 to bypass cached views from before EP model selection. It does not affect the selected data.',
    '缓存版本号须为正整数。传入 v=2 可避开支持 EP 模型选择之前缓存的视图，不影响数据筛选。',
  ],
  version: [
    'CollectiveX dataset schema version; default 1.',
    'CollectiveX 数据集 schema 版本，默认 1。',
  ],
  suite: [
    'Filter the run list by all (default), ep or swap. The dashboard opens one suite at a time.',
    '按测试套件筛选运行列表，可选 all（默认）、ep 或 swap。仪表板每次只展示一个套件。',
  ],
  workload: [
    'Exact, case-sensitive EP model key from options.workloads. Omit for Kimi K3.1 Pro (kimi-k3.1-pro) when present, otherwise the first key. A blank or unavailable key returns 400. With runs=, omitting it leaves params.workload null. Scopes EP options, coverage, kernel support and measurements.',
    'options.workloads 中的 EP 模型键，区分大小写。省略时优先选用 Kimi K3.1 Pro（kimi-k3.1-pro），否则选第一项。键为空或不可用时返回 400。传入 runs= 且省略时，params.workload 为 null。决定 EP 选项、覆盖情况、Kernel 支持矩阵和实测结果。',
  ],
  epSize: [
    'EP size defaults to 8 when compatible with the supplied filters, otherwise the smallest matching size.',
    'EP 并行度优先选 8，若与指定的筛选条件不兼容，则选符合条件的最小值。',
  ],
  phase: [
    'Use decode (Decode) or prefill (Prefill). Defaults to Decode. Prefill is selected when the available choices contain only Prefill. An empty choice set keeps Decode.',
    '可选 decode（解码）或 prefill（预填充）。默认选择解码。若仅有预填充可选，则选择预填充。没有可选阶段时仍使用解码。',
  ],
  modes: [
    'Comma-separated EP modes normal and low-latency. Omit or use all for every available mode in source order. The dashboard lists Normal (throughput) before Low-latency. An empty list selects none. EP enums ignore case.',
    'EP 模式可选 normal 和 low-latency，多项用逗号分隔。省略或设为 all 时按原始顺序返回全部可用模式，仪表板先列出常规模式（吞吐量优先），再列出低延迟模式。空列表表示不选任何模式。EP 枚举值不区分大小写。',
  ],
  precision: [
    'CollectiveX prefers fp8 for dispatch among matching series. Combine uses BF16. Pair period excludes FP8 staging. A bf16-only backend selects bf16 when precision is omitted. The image view trims whitespace, ignores case and defaults to all.',
    'CollectiveX 在匹配的序列中优先选择 fp8 分发。合并使用 BF16，成对周期不含 FP8 中间处理。省略精度时，若所选后端仅支持 bf16，则选用 bf16。镜像视图去除首尾空白、不区分大小写，默认 all。',
  ],
  operation: [
    'Choose pair_period (chained steady-state period), roundtrip (fresh entry), dispatch, stage or combine. Defaults to pair_period if any matching series has pair periods before activeSeries is applied, otherwise roundtrip. Explicit operations never fall back.',
    '可选 pair_period（连续成对的稳态周期）、roundtrip（单次往返）、dispatch、stage 或 combine。应用 activeSeries 前，若筛选出的任一序列有成对周期数据，默认使用 pair_period，否则使用 roundtrip。显式指定的操作不会自动切换。',
  ],
  yAxis: [
    'Choose latency, tokens-per-second, activation-rate (aggregate GB/s) or payload-rate (GB/s per chip). Token rate (tokens/s) requires roundtrip. For other operations, tokens-per-second resolves to latency.',
    '可选 latency、tokens-per-second、activation-rate（激活数据总速率，GB/s）或 payload-rate（每芯片有效载荷带宽，GB/s）。仅 roundtrip 支持 token 速率（tokens/s）。其他操作选择 tokens-per-second 时，实际返回 latency。',
  ],
  activeSeries: [
    'Comma-separated IDs from params.activeSeries. Omit for all. An empty list selects none. Applied after EP defaults and filters to series, points and fits only. Ranges include all matches. For repeated case IDs use runId@sku:caseId with the URL-encoded pool ID. Legacy runId:caseId must be unique after explicit filters alone.',
    '以逗号分隔的 params.activeSeries ID。省略时选择全部，空列表表示不选。确定 EP 默认值并应用筛选条件后，仅筛选序列、数据点和拟合结果。范围包含所有匹配序列。用例 ID 重复时使用 runId@sku:caseId，其中 sku 为经 URL 编码的 GPU 池 ID。旧格式 runId:caseId 仅在显式筛选后能唯一确定序列时有效。',
  ],
  swapSeries: [
    'Comma-separated IDs from params.swapSeries (every seed in a group) or params.swapSeedSeries (one seed). Omit for all. An empty list selects none.',
    '以逗号分隔的 ID：取自 params.swapSeries 时选中整组 seed，取自 params.swapSeedSeries 时选中单个 seed。省略时选择全部，空列表表示不选。',
  ],
  swapDirection: ['h2d (default), d2h or d2d.', 'h2d（默认）、d2h 或 d2d。'],
  swapLayout: ['contiguous (default) or random.', 'contiguous（默认）或 random。'],
  swapMetric: ['bandwidth (default) or latency.', 'bandwidth（默认）或 latency。'],
  swapPercentile: ['p50 (default), p90, p95 or p99.', 'p50（默认）、p90、p95 或 p99。'],
  swapView: [
    'best (default) and range return swap.ranges by run and SKU. Each block size has min, median, max and selected members ordered by highest bandwidth or lowest latency. best plots members[0] and lists ties. range plots the band and median. series returns empty ranges.',
    'best（默认）和 range 按运行和 SKU 返回 swap.ranges。每个块大小列出最小值、中位数、最大值和所选成员（按带宽降序或延迟升序）。best 绘制 members[0] 并列出并列最佳的序列，range 绘制色带和中位数。series 返回空范围列表。',
  ],
  backend: [
    'Exact, case-sensitive ID: deepep-v2 (DeepEP V2), deepep-v26 (DeepEP V2.6, Kimi K3.1 Pro, Normal only), nccl-ep (NCCL EP), flashinfer-ep (FlashInfer EP), uccl-ep (UCCL-EP) or mori (MoRI). Omit or use all for every backend. Only then is ep.ranges returned. An empty value matches nothing.',
    '后端 ID 区分大小写：deepep-v2（DeepEP V2）、deepep-v26（DeepEP V2.6，仅 Kimi K3.1 Pro 常规模式）、nccl-ep（NCCL EP）、flashinfer-ep（FlashInfer EP）、uccl-ep（UCCL-EP）、mori（MoRI）。省略或设为 all 时选择全部后端，仅此时返回 ep.ranges。空值没有匹配结果。',
  ],
  sku: [
    'Use the exact normalized lowercase SKU key (b200). The display name B200 and pool ID b200-nscale match no series. Omit or use all for every SKU. An empty value matches nothing.',
    '请使用归一化后的小写 SKU 键（如 b200）。显示名称 B200 和 GPU 池 ID b200-nscale 均匹配不到序列。省略或设为 all 时选择全部 SKU，传入空值时没有匹配结果。',
  ],
  metric: [
    'View-specific metric key. GPU metrics: power, temperature, clocks, utilization or available AMD metrics.',
    '各视图对应的指标键。GPU 指标支持功耗、温度、时钟、利用率及可用 AMD 指标。',
  ],
  artifact: [
    'GPU metric artifact name, or <artifact>/<file> for multi-file artifacts, as returned in artifacts[].',
    'GPU 指标使用 artifacts[] 返回的产物名称；一个产物含多个文件时，格式为 <artifact>/<file>。',
  ],
  chartView: [
    'chart (default) or correlation. Both return unsampled source rows.',
    'chart（默认）或 correlation，两者均返回未降采样来源行。',
  ],
  corrXMetric: [
    'Correlation x-axis GPU metric, default power.',
    '相关性图 x 轴 GPU 指标，默认 power。',
  ],
  corrYMetric: [
    'Correlation y-axis GPU metric. Defaults to temperature when the artifact sampled it, otherwise to the first collected metric other than corrXMetric; without one the correlation is empty. An explicit metric is used even when unsampled, giving an empty correlation.',
    '相关性图 y 轴 GPU 指标。默认 temperature；若该产物未采集温度，则改用 corrXMetric 以外第一个已采集的指标，没有此类指标时相关性数据为空。显式指定的指标即使未采集也照常使用，此时相关性数据为空。',
  ],
  downsample: [
    'Boolean, default true; sets the renderer hint maxInteractivePoints to 2000, or null when false. Returned raw rows and statistics are never sampled.',
    '布尔值，默认 true；将渲染提示 maxInteractivePoints 设为 2000，false 时为 null。返回的原始行和统计量不降采样。',
  ],
  sort: [
    'Table sort column; submissions defaults to date, GPU statistics to gpuIndex.',
    '表格排序列；提交记录默认 date，GPU 统计默认 gpuIndex。',
  ],
  direction: [
    'asc or desc. Defaults: submissions desc, GPU statistics asc.',
    'asc 或 desc。提交记录默认 desc，GPU 统计默认 asc。',
  ],
  search: [
    'Case-insensitive submission search over chip, model, framework, precision, speculation and vendor.',
    '提交记录搜索，不区分大小写，覆盖芯片、模型、框架、精度、投机解码及厂商。',
  ],
  limit: [
    'Submission table row limit, default 100, maximum 10000.',
    '提交表格行数上限，默认 100，最大 10000。',
  ],
  offset: ['Submission table offset, default 0.', '提交表格偏移量，默认 0。'],
  mode: [
    'Submissions: weekly (default) or cumulative. Calculator modes use interactivity_to_throughput or throughput_to_interactivity.',
    '提交图支持 weekly（默认）、cumulative；计算器支持 interactivity_to_throughput、throughput_to_interactivity。',
  ],
  onChangeOnly: [
    'Boolean, default true. For weekly charts only, apply the dashboard on-change reporting cutoff.',
    '布尔值，默认 true。仅周图按仪表板规则应用按变更运行的统计起点。',
  ],
  lines: [
    'Submission chart lines, comma-separated from nvidia, amd, openai, google, aws, huawei, unknown and total. Defaults to every vendor with submissions plus total, as in the UI.',
    '提交图曲线，以逗号分隔，可选 nvidia、amd、openai、google、aws、huawei、unknown 和 total。默认与界面一致，包含所有有提交记录的厂商及 total。',
  ],
  hardware: [
    'Image-view hardware key; whitespace is trimmed and case ignored. Default all.',
    '镜像视图硬件键，去除首尾空白、不区分大小写，默认 all。',
  ],
  nodeType: [
    'Image deployment: all (default), single or disagg.',
    '镜像部署类型：all（默认）、single 或 disagg。',
  ],
  frameworks: [
    'Comma-separated framework-family keys; omitted selection includes all.',
    '以逗号分隔的框架系列键；省略时选择全部。',
  ],
  spec: [
    'Speculative decoding filter; the image view trims whitespace and ignores case for a single value, default all. Inference uses a comma-separated list.',
    '投机解码筛选；镜像视图使用单个值，去除首尾空白、不区分大小写，默认 all。推理视图使用逗号分隔列表。',
  ],
  gpu: [
    'Accelerator key, e.g. "H100 SXM", "Huawei 950PR", "Trainium3 (1 NeuronCore)", "B200 SXM" or "Ascend 950PR_9579". core-memory-profiles and tpc-skyline default to "all"; other tests default to the first available device. "all" returns all devices; unavailable tests retain an empty gpus array for an explicitly selected device. Not accepted with hardware=trainium3.',
    '加速器键，如 "H100 SXM"、"Huawei 950PR"、"Trainium3 (1 NeuronCore)"、"B200 SXM" 或 "Ascend 950PR_9579"。core-memory-profiles 和 tpc-skyline 默认 "all"，其他测试默认首个可用设备。"all" 返回全部设备；显式选择设备时，没有数据的测试保留空 gpus 数组。hardware=trainium3 时不接受此参数。',
  ],
  a: [
    'First end of a pair on the Trainium3 topology, only with hardware=trainium3&test=topology. An integer: 0 to 511 for unit=core (NeuronCore, 8 x (16 x node + chip) + core), 0 to 63 for unit=chip (16 x node + chip). Requires b, which must differ.',
    'Trainium3 拓扑上一对端点的第一端，仅适用于 `hardware=trainium3&test=topology`。整数：默认按 NeuronCore 编号，为 0 至 511（8 ×（16 × 节点 + 芯片）+ core）；按芯片编号时为 0 至 63（16 × 节点 + 芯片）。须同时传入 b，且两者不能相同。',
  ],
  b: [
    'Second end of the pair, with the same range as a. Requires a.',
    '这一对端点的第二端，取值范围与 a 相同。须同时传入 a。',
  ],
  unit: [
    'What a and b number: core (default, NeuronCores) or chip. Only with a and b.',
    'a 和 b 的编号对象：默认 `core` 为 NeuronCore，另一取值为芯片。仅与 a、b 一起使用。',
  ],
  test: [
    'uBenchX test selector: mem-bw, sm-l2-distance, tpc-skyline, core-memory-profiles, or all (default). With hardware=trainium3, hardware=blackwell, hardware=rubin or hardware=huawei it names a microbenchmark of that set instead. Determines which benchmark data is returned.',
    'uBenchX 测试选择：mem-bw、sm-l2-distance、tpc-skyline、core-memory-profiles 或 all（默认）；hardware 为 trainium3、blackwell、rubin 或 huawei 时改为选择该测试集中的微基准测试。决定返回哪种基准测试数据。',
  ],
  view: [
    'Video view, selected with the same r_* parameters: overview (default; chart, results table, deployment detail), scaling (speedup, efficiency and cost per added GPU), engines (side by side), repeatability (run-to-run range), detail (r_point deployment), compare (r_point against r_against) or powerx (power rows and breakdown for r_model). The /vgx address bar names the same selections as the rest of the site does: g_model, g_rundate, g_runid, i_vwork, i_prec, i_fw, i_vx, i_metric (y_ prefixed, as y_videosPerGpuHour), i_optimal, i_active (the hardware shown, where r_hidden lists the hardware hidden), i_gpus, i_dstart, i_dend, and v_ keys for settings only VideoGenX has (v_resolution, v_duration, v_mode, v_steps, v_lossy, v_deadline, v_tier, v_rates, v_kwh, v_point). The API takes the r_ names.',
    '视频视图，均用相同的 r_* 参数选择：overview（默认；图表、结果表格、部署详情）、scaling（每增加 GPU 的加速比、效率和成本）、engines（引擎并排）、repeatability（运行间波动范围）、detail（r_point 所指部署）、compare（r_point 与 r_against 对比）或 powerx（r_model 的功耗数据行与构成）。/vgx 地址栏中的同一组选择项与网站其他页面同名：g_model、g_rundate、g_runid、i_vwork、i_prec、i_fw、i_vx、i_metric（带 y_ 前缀，如 y_videosPerGpuHour）、i_optimal、i_active（列出显示的硬件，r_hidden 则列出隐藏的硬件）、i_gpus、i_dstart、i_dend，以及仅 VideoGenX 使用的 v_ 参数（v_resolution、v_duration、v_mode、v_steps、v_lossy、v_deadline、v_tier、v_rates、v_kwh、v_point）。API 使用 r_ 参数名。',
  ],
  r_model: [
    'Exact model identifier; omitted selects the best-covered eligible workload.',
    '完整模型标识；未指定时选择硬件覆盖最多的合格工作负载。',
  ],
  r_workload: [
    "Model slug from options.workloads[].slug, such as minimax-h3: that model's best-covered workload under any filter. A workload without a slug uses its compact key from options.workloads. A workload is one model, resolution, duration, frame rate, step count and mode. Canonical identities that differ in anything else, such as a later prompt set, are versions of it: the run in view (r_date and r_run, else the latest run; a named run's own version) decides which version returns, and options.workloads[].identity carries that version's complete identity. Any source point ID of any version also resolves, so shared links survive later publications. One shared 20-scheduled-clip C1 spec with at least 10 valid samples per hardware.",
    'options.workloads[].slug 中的模型 slug（如 minimax-h3），无论筛选条件如何，都指向该模型硬件覆盖最多的工作负载。没有 slug 的工作负载使用 options.workloads 中的短 key。一个工作负载由模型、分辨率、时长、帧率、步数和模式确定；只在其他方面不同的 canonical 身份（例如之后更换的 prompt 集）是它的不同版本：返回哪个版本由当前查看的运行决定（由 r_date 与 r_run 选定，默认为最新运行；带 unofficialrun 时取该运行自己的版本），该版本的完整身份见 options.workloads[].identity。任一版本任一数据点的 ID 也能解析，因此之后有新结果发布时，已分享的链接仍然有效。所有硬件共用计划 20 条视频的 C1 spec，每种硬件至少 10 个有效样本。',
  ],
  r_resolution: [
    'Exact width×height from the sealed plan, such as 1344×768.',
    '封印计划中的完整宽×高，例如 1344×768。',
  ],
  r_duration: [
    'Positive requested clip duration from the plan, in seconds: duration_seconds, or frame_count ÷ fps for plans that request frames; not decoded output duration.',
    '计划中的请求视频时长，单位秒，必须为正数：取 duration_seconds，按帧数请求的计划取 frame_count ÷ fps；不是解码输出时长。',
  ],
  r_mode: [
    'Explicit generation mode; unknown modes are never inferred from model names.',
    '明确记录的生成模式；不从模型名称推断缺失模式。',
  ],
  r_steps: ['Recorded denoising step count.', '记录的去噪步数。'],
  r_gpus: [
    'Deprecated overview control, accepted but ignored. All GPU counts are included.',
    '已弃用的概览控件参数，仍可传入但会被忽略。始终包含全部 GPU 数量。',
  ],
  r_engine: [
    'Recorded engine name, such as sglang or vllm-omni, separate from runtime revision. Limits cells, runs and chip configs to that engine; it never changes which workload is selected.',
    '记录的引擎名称（如 sglang 或 vllm-omni），与 runtime revision 分开。将数据点、运行和芯片配置限定为该引擎，不会改变所选的工作负载。',
  ],
  r_prec: [
    'Comma-separated weight precisions, such as bf16 or bf16,fp8, matching the inference view’s precisions and the AgentX i_prec selector. Omitted, it resolves to bf16, the Diffusers reference’s precision, plus any precision of the unofficialrun cells. Unknown values are dropped; when no picked precision has cells, the first available one is used. Narrows cells, runs, chip configs and the workload mix, never which workload is selected. params.precisions returns the resolved list and options.precisions the selected workload’s precisions. Each precision is its own deployment and chart line. Best ranks engines within each shown precision, never across precisions. A hardware never plots two engines: its BF16 winner, else its first precision’s, sets the engine every precision draws. A hardware with BF16 cells takes its clip from them.',
    '以逗号分隔的权重精度，如 bf16 或 bf16,fp8，与 inference 视图的 precisions 及 AgentX 的 i_prec 选择器一致。省略时解析为 bf16（Diffusers 参考视频的精度），再加上 unofficialrun 数据点的精度。未知取值会被忽略；所选精度都没有数据点时使用第一个可用精度。只筛选数据点、运行、芯片配置和工作负载构成，不会改变所选的工作负载。params.precisions 返回解析后的列表，options.precisions 返回所选工作负载已有的精度。每种精度都是独立的部署和图表曲线。「最优」在每种已显示精度内分别评选引擎，不跨精度比较。同一硬件不会绘制两个引擎：BF16 的胜者（没有 BF16 时为第一种精度的胜者）决定各精度所画的引擎。有 BF16 数据点的硬件从中选取代表视频。',
  ],
  r_compare: [
    'Retired engine comparison, accepted but ignored. Each hardware plots the lossless series with the largest Pareto frontier area, or the r_engine series.',
    '已停用的引擎对比参数，仍可传入但会被忽略。每种硬件只绘制 Pareto 前沿面积最大的无损曲线，或 r_engine 指定引擎的曲线。',
  ],
  r_lossy: [
    'Lossy optimizations: 1 also plots series whose declared optimizations skip or approximate computation, such as cross-step caching or sparse attention. They never compete for a hardware’s default series and show only for the engine that hardware plots. Presentation only.',
    '有损优化：为 1 时同时绘制声明了跳过或近似部分计算的优化（例如跨步 cache 或稀疏注意力）的曲线。这些曲线不参与每种硬件默认曲线的评选，且只显示该硬件所画引擎的曲线。仅影响展示。',
  ],
  r_date: [
    'As-of execution date, YYYY-MM-DD; never publication date. Each official deployment shows its latest run measured on or before this date; named-run overlays are not filtered. runs lists every official run of the workload and run names the selected one.',
    '截至该执行日期查看结果，格式 YYYY-MM-DD；不以发布日期替代。每个正式部署显示其在该日期或之前测得的最新运行；指定运行叠加不受此筛选。runs 列出该工作负载的全部正式运行，run 为当前选中的运行。',
  ],
  r_run: [
    'Show results through this GitHub Actions run on r_date. The default is the last run that day. History and named runs omit withdrawn artifacts.',
    '填入 GitHub Actions 运行 ID，查看截至 r_date 当天该次运行的结果。默认取当天最后一次运行。历史记录和指定运行的结果均不包含已撤回的产物。',
  ],
  r_configs: [
    'Comma-separated chip configs (hardware:runtime:GPUs:tp:ulysses keys from chipConfigs, at most 4) whose official runs history returns for the Compare history chart. A key the selected workload does not offer, such as one written before engines were part of the key, is ignored and left out of state.configs.',
    '以逗号分隔的芯片配置（chipConfigs 中的 hardware:runtime:GPU 数:tp:ulysses 键，最多 4 个）；history 返回这些配置的正式运行，用于对比历史趋势图。所选工作负载不提供的键（例如引擎加入键之前生成的旧键）会被忽略，也不出现在 state.configs 中。',
  ],
  r_from: [
    'Earliest execution date, YYYY-MM-DD, of the runs history returns; default unbounded.',
    'history 返回的运行的最早执行日期，格式 YYYY-MM-DD；默认不限。',
  ],
  r_to: [
    'Latest execution date, YYYY-MM-DD, of the runs history returns; default unbounded.',
    'history 返回的运行的最晚执行日期，格式 YYYY-MM-DD；默认不限。',
  ],
  r_hidden: [
    'Comma-separated hardware keys hidden from the overview chart, table, deployment detail and clips.',
    '以逗号分隔的隐藏硬件键，作用于概览图表、表格、部署详情和视频。',
  ],
  r_deadline: [
    'Delivery deadline in seconds, default 120. Attainment divides on-time valid clips by valid clips. Goodput divides by measured wall time. In overview JSON, deadlineChoices ranks deployments that delivered all 20 clips within this limit.',
    '交付时限，单位秒，默认 120。达标率是有效视频中按时交付的比例。goodput 是按时交付的有效视频数除以测量窗口时长。概览 JSON 中的 deadlineChoices 对 20 条视频全部按时交付的部署排序。',
  ],
  r_tier: [
    'Cost tier: h (owning, default), r (renting), u (your $/GPU/hr from r_rates) or e (electricity only, measured GPU energy at r_kwh). Both GPU cost bases are returned; e prices only the participating GPUs.',
    '成本层级：h（自有，默认）、r（租赁）、u（r_rates 给出的自定义 $/GPU/hr）或 e（仅电费，实测 GPU 能耗按 r_kwh 计价）。同时返回两种 GPU 成本口径；e 只对参与计算的 GPU 计价。',
  ],
  r_rates: [
    'Your $/GPU/hr for r_tier=u, as comma-separated hardwareKey:rate pairs (b200:3.5,h100:2). Hardware without a positive rate keeps its owning rate.',
    'r_tier=u 时使用的自定义 $/GPU/hr，格式为以逗号分隔的 hardwareKey:rate（如 b200:3.5,h100:2）。未给出正数价格的硬件沿用自有档位的价格。',
  ],
  r_kwh: [
    'Electricity price in $/kWh for r_tier=e: a positive number, default 0.1.',
    'r_tier=e 时使用的电价，单位 $/kWh；须为正数，默认 0.1。',
  ],
  r_api: [
    'Retired profit-estimator input, accepted but ignored.',
    '已移除的利润估算器参数，仍可传入但会被忽略。',
  ],
  r_price_t2v: [
    'Retired profit-estimator input, accepted but ignored.',
    '已移除的利润估算器参数，仍可传入但会被忽略。',
  ],
  r_price_i2v: [
    'Retired profit-estimator input, accepted but ignored.',
    '已移除的利润估算器参数，仍可传入但会被忽略。',
  ],
  r_price_r2v: [
    'Retired profit-estimator input, accepted but ignored.',
    '已移除的利润估算器参数，仍可传入但会被忽略。',
  ],
  r_utilization: [
    'Retired profit-estimator input, accepted but ignored.',
    '已移除的利润估算器参数，仍可传入但会被忽略。',
  ],
  r_x: [
    'Chart x metric: p50 per-clip latency (default) or gpus (participating GPUs per deployment). Sets chart.x and chart.series in the overview and never changes cells. Invalid values, including the retired p90, use the default. view=powerx also accepts videosPerGpuHour and returns each row’s x on the chosen axis.',
    '图表 X 轴指标：单条视频 p50 延迟（默认）或 gpus（每个部署参与计算的 GPU 数）。决定概览中的 chart.x 和 chart.series，不改变返回的 cells；无效值（包括已停用的 p90）使用默认值。view=powerx 还接受 videosPerGpuHour，并按所选坐标轴返回每行的 x。',
  ],
  r_y: [
    'Chart y metric: usdPerClip (default), usdPerVideoSecond, videoSecondsPerDollar, videosPerGpuHour or kjPerClip. Sets chart.y and chart.series in the overview; invalid values use the default.',
    '图表 Y 轴指标：usdPerClip（默认）、usdPerVideoSecond、videoSecondsPerDollar、videosPerGpuHour 或 kjPerClip。决定概览中的 chart.y 和 chart.series；无效值使用默认值。',
  ],
  r_basis: [
    'Deprecated overview control, accepted but ignored. The chart always uses participating GPUs; params.costBasis is participating. Both cost bases remain in the evidence and CSV.',
    '已弃用的概览控件参数，仍可传入但会被忽略。图表始终采用参与计算的 GPU 口径，params.costBasis 返回 participating。证据数据和 CSV 仍保留两种成本口径。',
  ],
  r_optimal: [
    'Optimal Only: 0 also plots dominated deployments; any other value plots each hardware frontier only. Applies to chart.series in the overview; cells keep every deployment.',
    'Optimal Only：为 0 时同时绘制被支配的部署，其他值只绘制各硬件的前沿部署。作用于概览的 chart.series，cells 仍保留全部部署。',
  ],
  r_point: [
    'Deployment as runId:pointId. view=detail requires it and returns that cell and its detail; a hidden chip or unknown key returns cell null and detail null. view=compare requires it as the candidate. On the page it opens deployment detail, and unknown or filtered-out keys show the overview. Other views ignore it.',
    '部署，格式为 runId:pointId。view=detail 必须带此参数，返回该数据点及其详情；芯片被隐藏或 key 未知时 cell 和 detail 均为 null。view=compare 也必须带此参数，作为被比较的部署。在页面上它打开部署详情，未知或已被筛除的键回退到概览页。其他视图忽略此参数。',
  ],
  r_against: [
    'view=compare only, and required there: the baseline r_point is read against. runId:pointId names a deployment, twin the lossless deployment paired with a lossy r_point, and reference the Diffusers reference clips. An unknown or hidden deployment, or a missing twin, returns baseline null. Must differ from r_point.',
    '仅用于 view=compare，且必须提供：r_point 的比较基线。runId:pointId 指定一个部署，twin 为有损 r_point 对应的无损部署，reference 为 Diffusers 参考视频。部署未知或被隐藏、或没有对应的无损部署时，baseline 为 null。不能与 r_point 相同。',
  ],
};

const collectiveXExamples: Record<string, string> = {
  activeSeries: '160:b200-nscale-deepep-v2-kimi-k3-1-pro-normal-decode-ep8-speedbench-coding-bf16',
  swapSeries: '170__swap-h200-dgxc-contiguous-0__1',
  backend: 'all',
  epSize: '8',
  modes: 'all',
  operation: 'pair_period',
  percentile: 'p50',
  phase: 'decode',
  precision: 'bf16',
  runs: '160',
  sku: 'b200',
  suite: 'ep',
  swapDirection: 'h2d',
  swapLayout: 'contiguous',
  swapMetric: 'bandwidth',
  swapPercentile: 'p50',
  swapView: 'best',
  v: String(COLLECTIVEX_READER_VERSION),
  version: '1',
  workload: 'kimi-k3.1-pro',
  yAxis: 'latency',
};

const EXTENSION_CSV: Partial<
  Record<string, { columns: readonly string[]; en: string; zh: string }>
> = {
  'first-token': {
    columns: FIRST_TOKEN_CSV_COLUMNS,
    en: 'one row per cap and series, with the winner cells empty where no configuration qualifies',
    zh: '每个首 token 上限与序列的组合一行；没有配置达标时，达标配置相关列为空',
  },
  'cache-reuse': {
    columns: CACHE_REUSE_CSV_COLUMNS,
    en: 'one row per measured concurrency and series; hbm and host are empty, not 0, where the engine did not report that tier or reports both as one rate (host), and points without tier data are left out',
    zh: '每个实测并发数与序列的组合一行；引擎未单独上报某一级时，hbm 或 host 为空而不是 0；两级合并为一个命中率时 host 为空；没有分级缓存数据的点不导出',
  },
  'profit-estimator': {
    columns: PROFIT_CSV_COLUMNS,
    en: 'one row per priced configuration in USD per chip-hour; source is official, overlay or comparison, and comparison holds the requested date entry. Skipped configurations are listed only in JSON',
    zh: '每个可估算的配置一行，金额单位为每芯片小时美元；source 为 official、overlay 或 comparison，comparison 列为所请求的日期条目。被跳过的配置仅在 JSON 中列出',
  },
  'profit-estimator-per-gigawatt': {
    columns: PROFIT_CSV_COLUMNS,
    en: 'one row per priced configuration in USD per gigawatt-year; source is official, overlay or comparison, and comparison holds the requested date entry. Skipped configurations are listed only in JSON',
    zh: '每个可估算的配置一行，金额单位为每吉瓦年美元；source 为 official、overlay 或 comparison，comparison 列为所请求的日期条目。被跳过的配置仅在 JSON 中列出',
  },
};

export function viewParameter(view: ReadonlyView, name: string): ApiParameter {
  if (view === 'collectivex') {
    const notes: Record<string, readonly [string, string]> = {
      percentile: [
        'Latency percentile for EP values and fits. Choose p50 (default), p90, p95 or p99.',
        'EP 实测值和拟合使用的延迟分位点，可选 p50（默认）、p90、p95 或 p99。',
      ],
      precision: [
        'Choose fp8 (FP8) or bf16 (BF16). Defaults to FP8. BF16 is selected when the available choices contain only BF16. An empty choice set keeps FP8.',
        '可选 fp8（FP8）或 bf16（BF16）。默认选择 FP8。若仅有 BF16 可选，则选择 BF16。没有可选精度时仍使用 FP8。',
      ],
    };
    return {
      name,
      location: 'query',
      required: false,
      type: 'string',
      schema:
        name === 'workload'
          ? { type: 'string', minLength: 1, pattern: String.raw`\S` }
          : { type: 'string' },
      allowEmptyValue: name !== 'workload',
      description: text(...(notes[name] ?? PARAMETER_NOTES[name])),
      example: collectiveXExamples[name],
    };
  }
  const csv = name === 'format' ? EXTENSION_CSV[view] : undefined;
  const note: readonly [string, string] = csv
    ? [`json (default) or csv. CSV returns ${csv.en}.`, `json（默认）或 csv。CSV ${csv.zh}。`]
    : view === 'video' && name === 'format'
      ? [
          'JSON by default. CSV is available only for view=overview; format=csv with another view returns 400. CSV flattens the selected official, preview and named cells with source identities, both GPU cost bases and units. duration_s is the requested plan duration; video_seconds_per_s is validated decoded output seconds per wall second. Empty CSV cells represent missing values.',
          '默认返回 JSON。CSV 仅适用于 view=overview，其他视图传入 format=csv 返回 400。CSV 按当前选择导出正式、预览及指定运行的数据点，包含来源标识、两种 GPU 成本口径和单位。duration_s 为计划请求时长，video_seconds_per_s 为每测量秒生成的有效解码视频秒数。CSV 空单元格表示数据缺失。',
        ]
      : view === 'video' && (name === 'unofficialrun' || name === 'unofficialruns')
        ? [
            'Single run ID (unofficialrun or canonical unofficialruns alias; multiple IDs and both aliases together return 400) for the separate overview overlayCells. A stored run keeps its actual approval. A run absent from the five History pages is read live from the JSON documents of its public native h3-results artifacts and is always unapproved, with publishedAt null and no media. The selected run is excluded from official cells. Unknown, unreadable or ineligible runs return no overlay. No storage or publication is triggered.',
            '单个运行 ID，可用 unofficialrun 或分享链接的 unofficialruns 别名；多个 ID 或同时使用两个别名返回 400。所选运行只放入 overview 中独立的 overlayCells，并从正式结果中排除。已存储的运行保留实际批准状态；不在前五页 History 中的运行，会从其公开的原生 h3-results 产物实时读取 JSON 文档，始终视为未批准，publishedAt 为 null，且不附带媒体。未知、无法读取或未达准入要求的运行不返回叠加结果。该参数不会触发存储或发布。',
          ]
        : view === 'current-inferencex-image' && name === 'scenario'
          ? ([
              'Image scenario. Defaults to agentic-traces (Agentic), falling back to the first available active scenario for the selected model.',
              '镜像场景。默认为 agentic-traces（Agentic）；所选模型无此场景时，回退到其首个有效场景。',
            ] as const)
          : view === 'ubenchx' && name === 'hardware'
            ? ([
                `${UBENCHX_HARDWARE_NOTE[0]}${UBENCHX_BLACKWELL_HARDWARE_NOTE[0]}${UBENCHX_HUAWEI_HARDWARE_NOTE[0]}${UBENCHX_RUBIN_HARDWARE_NOTE[0]}`,
                `${UBENCHX_HARDWARE_NOTE[1]}${UBENCHX_BLACKWELL_HARDWARE_NOTE[1]}${UBENCHX_HUAWEI_HARDWARE_NOTE[1]}${UBENCHX_RUBIN_HARDWARE_NOTE[1]}`,
              ] as const)
            : (view === 'profit-estimator' || view === 'profit-estimator-per-gigawatt') &&
                name === 'model'
              ? ([
                  `${MODEL_PARAM_FORMS.en} The dashboards offer agentic-trace models with usable benchmark curves and token pricing; this API also accepts other known models, which may return no estimated rows. Check /api/v1/availability for agentic_traces data.`,
                  `${MODEL_PARAM_FORMS.zh}仪表板提供具有可用 AgentX 测试曲线和 token 定价的模型；本 API 也接受其他已知模型，但可能返回空的估算结果。可通过 /api/v1/availability 查询 agentic_traces 数据。`,
                ] as const)
              : (PARAMETER_NOTES[name] ?? [
                  `${name} selector for ${view}; resolved value is returned in params.`,
                  `${view} 的 ${name} 选择项；解析后的值在 params 中返回。`,
                ]);
  return {
    name,
    location: 'query',
    required:
      (name === 'model' &&
        !['current-inferencex-image', 'overview', 'rankings', 'compare'].includes(view)) ||
      (view === 'gpu-metrics' && name === 'runId'),
    type:
      name === 'pue'
        ? 'number'
        : view === 'ubenchx' && (name === 'a' || name === 'b')
          ? 'integer'
          : 'string',
    schema:
      csv || (view === 'video' && name === 'format')
        ? { type: 'string', enum: ['json', 'csv'], default: 'json' }
        : view === 'video' && name === 'view'
          ? {
              type: 'string',
              enum: [
                'overview',
                'scaling',
                'engines',
                'repeatability',
                'detail',
                'compare',
                'powerx',
              ],
              default: 'overview',
            }
          : name === 'throughputMode'
            ? { type: 'string', enum: ['interpolated', 'measured'], default: 'measured' }
            : name === 'pue'
              ? { type: 'number', minimum: 1 }
              : view === 'ubenchx' && name === 'unit'
                ? { type: 'string', enum: ['core', 'chip'], default: 'core' }
                : view === 'ubenchx' && (name === 'a' || name === 'b')
                  ? { type: 'integer', minimum: 0, maximum: 511 }
                  : { type: 'string' },
    description: text(...note),
    example:
      name === 'workload'
        ? 'kimi-k3.1-pro'
        : name === 'model'
          ? 'DeepSeek-V4-Pro'
          : name === 'runId'
            ? '123'
            : name === 'pue'
              ? '1.5'
              : '',
  };
}

const NEW_VIEWS = {
  'first-token': ['First-token winners', '首 token 达标配置', { data: object }],
  'cache-reuse': [
    'Cache-reuse curves',
    '缓存复用曲线',
    {
      configurations: object,
      data: {
        type: ['object', 'null'],
        additionalProperties: true,
        properties: {
          recipe: { type: ['string', 'null'] },
          recipes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                key: { type: 'string' },
                label: { type: 'string' },
                rows: { type: 'integer' },
                tiered: { type: 'integer' },
              },
              required: ['key', 'label', 'rows', 'tiered'],
            },
          },
        },
      },
    },
  ],
  'profit-estimator': [
    'Profit per chip-hour',
    '每芯片小时利润',
    { pricing: object, data: object, overlays: object, comparisons: objects },
  ],
  'profit-estimator-per-gigawatt': [
    'Profit per gigawatt-year',
    '每吉瓦年利润',
    { pricing: object, data: object, overlays: object, comparisons: objects },
  ],
  collectivex: [
    'CollectiveX EP and swap views',
    'CollectiveX EP 与块交换视图',
    {
      params: {
        ...object,
        properties: {
          workload: { type: ['string', 'null'] },
          epSize: { type: 'integer' },
          phase: { type: 'string', enum: ['decode', 'prefill'] },
          modes: { type: 'array', items: { type: 'string', enum: ['normal', 'low-latency'] } },
          precision: { type: 'string', enum: ['fp8', 'bf16'] },
          sku: { type: 'string' },
          backend: { type: 'string' },
          activeSeries: strings,
          swapSeries: strings,
          swapSeedSeries: strings,
          operation: {
            type: 'string',
            enum: ['pair_period', 'roundtrip', 'dispatch', 'stage', 'combine'],
          },
          percentile: { type: 'string', enum: ['p50', 'p90', 'p95', 'p99'] },
          runs: strings,
        },
        required: ['workload'],
      },
      runs: objects,
      coverage: {
        type: 'array',
        items: {
          ...object,
          properties: {
            runId: { type: 'string' },
            coverage: {
              type: 'array',
              items: {
                ...collectiveXEpCaseSchema,
                properties: {
                  ...collectiveXEpCaseSchema.properties,
                  label: { type: 'string' },
                  displayLabel: {
                    type: 'string',
                    description:
                      'Full English case label. The original label and case_id are unchanged.',
                    'x-description-zh': '完整的英文用例标签。原始 label 和 case_id 保持不变。',
                  },
                },
              },
            },
          },
        },
      },
      ep: {
        ...object,
        properties: {
          series: {
            type: 'array',
            items: {
              ...collectiveXEpSeriesSchema,
              properties: {
                ...collectiveXEpSeriesSchema.properties,
                series_id: { type: 'string' },
                display_pool: { type: 'string' },
              },
            },
          },
          points: {
            type: 'array',
            items: {
              ...object,
              properties: {
                seriesId: { type: 'string' },
                point: epPoint,
                seriesLabel: {
                  type: 'string',
                  description:
                    'Full English label, including the pool ID when needed and † after a candidate backend. Routing and shape distinguish variants across measured and requested cases. The dashboard moves shared dimensions into the caption. Use seriesId for selection.',
                  'x-description-zh':
                    '完整英文标签，必要时附上 GPU 池 ID，候选后端标有 †。若实测或请求用例存在不同路由或张量形状，标签会注明差异。仪表板将共同维度移至副标题。选择序列时请使用 seriesId。',
                },
                colorKey: { type: 'string' },
              },
            },
          },
          ranges: {
            ...objects,
            description:
              'Full English band labels. Each point lists all contributing backend and mode labels, best first. Equal best values are tied.',
            'x-description-zh':
              '返回完整英文范围标签。各点按性能从优到劣列出所有参与计算的后端和模式，最佳值相同的配置并列最佳。',
          },
          fits: {
            type: 'array',
            description:
              'One entry per series: a least-squares fit of latency at the selected percentile against payload bytes per GPU. Missing or non-finite latency and payload values are excluded. fit is null with fewer than three usable points, no spread in payload size, or a non-positive slope. Report betaGbps as a bandwidth only when betaReliable is true: r2 is at least 0.9 and bandwidthShare is at least 0.25. Otherwise the series has no reliable bandwidth estimate and alphaUs is not a measured floor.',
            'x-description-zh':
              '每个序列一项：以每 GPU 载荷字节数为自变量、所选延迟分位点的测量值为因变量的最小二乘直线。延迟或载荷字节数缺失或非有限的点不参与拟合。可用数据点少于三个、载荷大小没有变化或斜率不为正时，fit 为 null。仅当 betaReliable 为 true（r2 不低于 0.9 且 bandwidthShare 不低于 0.25）时，才可将 betaGbps 作为带宽报告。否则该序列没有可靠的带宽估算，alphaUs 也不代表实测的固定开销。',
            items: {
              ...object,
              properties: {
                seriesId: { type: 'string' },
                fit: {
                  type: ['object', 'null'],
                  properties: {
                    alphaUs: { type: 'number' },
                    betaGbps: { type: 'number' },
                    pointCount: { type: 'integer' },
                    r2: { type: 'number' },
                    bandwidthShare: {
                      type: 'number',
                      description:
                        'Fitted transfer term at the largest payload over the largest measured latency.',
                      'x-description-zh': '最大载荷处拟合的传输项与最大实测延迟之比。',
                    },
                    betaReliable: { type: 'boolean' },
                  },
                },
              },
            },
          },
        },
      },
      swap: {
        ...object,
        description:
          'English labels distinguish pools before swapSeries filtering and include block count and, when needed, seed. For individual lines use seedSeriesId (seriesId plus __seed_<seed>) and seedColorKey. Ties retain input order. Bandwidth divides copied payload by latency at swapPercentile.',
        'x-description-zh':
          '英文标签在按 swapSeries 筛选前区分 GPU 池，包含块数，必要时标明 seed。用 seedSeriesId（seriesId 后追加 __seed_<seed>）和 seedColorKey 区分各条曲线。并列时保留输入顺序。带宽为复制的有效载荷除以 swapPercentile 对应的延迟。',
        properties: {
          points: {
            type: 'array',
            items: {
              ...object,
              properties: {
                seriesId: { type: 'string' },
                colorKey: { type: 'string' },
                seedSeriesId: { type: 'string' },
                seedColorKey: { type: 'string' },
                seriesLabel: { type: 'string' },
                systemLabel: { type: 'string' },
                seed: { type: 'integer' },
                sku: { type: 'string' },
              },
            },
          },
          ranges: {
            type: 'array',
            items: {
              ...object,
              properties: {
                label: { type: 'string' },
                sku: { type: 'string' },
                points: {
                  type: 'array',
                  items: {
                    ...object,
                    properties: {
                      members: {
                        type: 'array',
                        items: {
                          ...object,
                          properties: {
                            seriesId: { type: 'string' },
                            seedSeriesId: { type: 'string' },
                            numBlocks: { type: 'integer' },
                            seed: { type: 'integer' },
                            y: { type: 'number' },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          rooflines: objects,
        },
      },
      options: {
        ...object,
        description:
          'skus lists SKUs at the selected precision. backends lists available backends for the selected SKU. Both include all.',
        'x-description-zh':
          'skus 列出选定精度下的 SKU，backends 列出所选 SKU 可用的后端。两者均包含 all。',
        properties: {
          workloads: strings,
          epSizes: { type: 'array', items: { type: 'integer' } },
          phases: strings,
          modes: strings,
          precisions: strings,
          skus: strings,
          backends: strings,
        },
      },
      knownSupport: {
        ...object,
        description:
          'Kernel support by mode, SKU, backend and EP size for the selected workload. With params.workload=null, the reference matrix is for DeepSeek V4 Pro. For unrecorded or uncurated models, both matrices have na cells with the unqualified-model note. On MI300X and MI325X, Low-latency UCCL-EP (uccl-ep) is na for Kimi K3.1 Pro at both EP sizes and works for DeepSeek V4 Pro at EP16. Look up each note in knownSupportFootnotes.',
        'x-description-zh':
          '按模式、SKU、后端和 EP 并行度列出所选模型的 Kernel 支持情况。params.workload 为 null 时，返回 DeepSeek V4 Pro 的参考矩阵。未记录模型或暂无验证结果时，两个矩阵的所有单元格均标为 na，并附有 unqualified-model 注释。在 MI300X 和 MI325X 上，UCCL-EP（uccl-ep）低延迟模式对 Kimi K3.1 Pro 的 EP8 和 EP16 均标为 na，对 DeepSeek V4 Pro 的 EP16 标为 works。用 note 字段的值在 knownSupportFootnotes 中查阅说明。',
      },
      knownSupportFootnotes: object,
      knownVersions: {
        type: 'object',
        additionalProperties: strings,
        description:
          'Library versions recorded for the loaded EP series, keyed mode/sku/library as in knownSupport and sorted. Unshortened; the page shortens commit hashes and drops build flags. A cell without a recorded version has no key.',
        'x-description-zh':
          '已加载 EP 序列中记录的库版本，键为 mode/sku/library，与 knownSupport 对应，按顺序排列。返回完整版本号；页面显示时会缩短 commit 哈希并省略构建选项。没有版本记录的单元格不出现在结果中。',
      },
    },
  ],
  submissions: [
    'Submission table and weekly volume',
    '提交表格与每周数量',
    { rows: objects, stats: object, series: objects },
  ],
  'current-inferencex-image': [
    'Current serving images',
    '当前推理镜像',
    {
      rows: objects,
      options: object,
      releases: object,
      ageSummary: imageAgePoint,
      ageHistory: { type: 'array', items: imageAgePoint },
      ageMethodology: object,
    },
  ],
  'gpu-metrics': [
    'GPU telemetry and full-record statistics',
    'GPU 遥测与全记录统计',
    {
      runInfo: object,
      artifacts: strings,
      coverage: {
        type: ['object', 'null'],
        properties: {
          status: { type: 'string', enum: ['complete', 'partial', 'unknown'] },
          missingArtifacts: strings,
        },
        required: ['status', 'missingArtifacts'],
        additionalProperties: false,
      },
      rows: objects,
      stats: {
        ...objects,
        description:
          'Per-GPU statistics for the selected file/host series, including startup and warmup. For stored runs they are computed on each read from the stored samples: a missing reading stays missing, and a series whose stored samples do not match its recorded sample count returns no statistics. Count is the finite-reading count after first-wins timestamp/GPU deduplication. Mean is sample-weighted, P50/P95/P99 use linear interpolation at p*(N-1), and standard deviation divides by N. Values use the selected metric unit; rows carry no metric field, since params.metric identifies it. GPU visibility and chart downsampling do not change this population. These are not serving-window power or J/token.',
      },
      rendering: object,
    },
  ],
  video: [
    'VideoGenX results views',
    'VideoGenX 结果视图',
    {
      cells: objects,
      deadlineChoices: {
        type: 'object',
        description:
          'Overview JSON only. measured counts approved, verified deployments in filtered cells, including off-chart engines, with 20 valid client delivery times at concurrency 1 and no known lossy optimization. quickestMax is the lowest of their maximum times in seconds, or null. Both precede the deadline check. Future latency and quality may vary.',
        'x-description-zh':
          '仅概览 JSON。measured 统计筛选后已批准、通过校验、无已知有损优化且并发 1 时有 20 条有效交付记录的部署，含未绘制的引擎。quickestMax 是各部署最慢耗时的最小值（秒），无部署时为 null。两者均不受时限影响。未来耗时和质量可能变化。',
        properties: {
          measured: { type: 'integer', minimum: 0 },
          quickestMax: { type: ['number', 'null'] },
          byTime: {
            ...strings,
            description:
              'point.runId:point.id keys with all 20 times ≤ r_deadline, ordered by client median then key. participating and allocated rank these keys by positive cost per clip on GPUs used and all allocated GPUs respectively. Ties keep byTime order. Unpriced entries are omitted. For electricity, allocated is empty.',
            'x-description-zh':
              '列出 20 条耗时均 ≤ r_deadline 的部署键 point.runId:point.id，按客户端耗时中位数、键升序排列。participating 和 allocated 分别按参与和分配的 GPU 核算单条成本，仅列正值，按成本升序排列，同价沿用 byTime 顺序。仅计电费时 allocated 为空。',
          },
          participating: strings,
          allocated: strings,
        },
        required: ['measured', 'quickestMax', 'byTime', 'participating', 'allocated'],
      },
      workloadMix: {
        ...objects,
        description:
          "The other workloads' cells, each at its newest version, under the model, engine, precision, as-of date and hardware filters; the selected workload's cells are cells.",
        'x-description-zh':
          '按模型、引擎、精度、截至日期和硬件筛选后，其他工作负载（各取最新版本）的数据点；所选工作负载的数据点见 cells。',
      },
      overlayCells: objects,
      clipQuality,
      chart,
      options: {
        ...object,
        description:
          "Selector choices. options.workloads has one { key, label, slug?, identity } entry per workload, at the version in view (the selected workload's, else its newest): key is the compact workload key that every point.workloadKey and clip group uses, and identity is that version's canonical { plan, semantics }, carried only there.",
        'x-description-zh':
          '各选择器的可选项。options.workloads 中每个工作负载对应一项 { key, label, slug?, identity }，所选工作负载取当前查看的版本，其余取最新版本：key 是所有 point.workloadKey 和视频分组都使用的工作负载短 key，identity 是该版本的 canonical { plan, semantics }，整个响应只在此处给出。',
      },
      state: object,
      workloadKey: {
        type: ['string', 'null'],
        description:
          'Compact key of the selected workload, as cells name it; null when no workload matches.',
        'x-description-zh':
          '所选工作负载的短 key，与数据点中的写法相同；没有匹配的工作负载时为 null。',
      },
      runs: {
        ...objects,
        description:
          'Official runs of the selected workload in measurement order, each { id, date } with the GitHub Actions run ID and execution date.',
        'x-description-zh':
          '所选工作负载的正式运行，按测量时间排序；每项为 { id, date }，即 GitHub Actions 运行 ID 和执行日期。',
      },
      run: {
        type: ['object', 'null'],
        description:
          'The run the official cells are shown as of (r_date and r_run); null when no official run matches.',
        'x-description-zh':
          '正式结果所截至的运行（由 r_date 和 r_run 决定）；没有匹配的正式运行时为 null。',
      },
      chipConfigs: {
        ...objects,
        description:
          'Every official deployment (hardware, runtime, GPUs and TP × Ulysses split) of the selected workload as { key, point }, the r_configs choices.',
        'x-description-zh':
          '所选工作负载的全部正式部署（硬件、runtime、GPU 数及 TP × Ulysses 并行配置），每项为 { key, point }，即 r_configs 的可选项。',
      },
      history: {
        ...objects,
        description:
          "Cells for every official run of the r_configs chip configs within r_from and r_to, each run contributing its newest publication of each deployment, plus the named overlay run's cells for those configs; empty when r_configs names no offered chip config.",
        'x-description-zh':
          'r_configs 所选芯片配置在 r_from 至 r_to 期间每次正式运行的结果（每次运行中的每个部署取最新发布的结果），以及指定叠加运行中这些配置的结果；r_configs 中没有可选的芯片配置时为空数组。',
      },
      excludedCount: { type: 'integer', minimum: 0 },
      sampleFloor: { type: 'integer', const: 10 },
      scheduledClips: { type: 'integer', const: 20 },
      roster: {
        ...strings,
        description:
          'Legend keys for qualified results from approved runs, the selected unofficial run and official previews. MI355X is always listed. Vera Rubin NVL72 uses vr200.',
        'x-description-zh':
          '图例列出已批准的运行、选中的非正式运行和官方预览中达到展示门槛的硬件键。MI355X 始终列出。Vera Rubin NVL72 对应 vr200。',
      },
      coverage: {
        type: 'object',
        properties: {
          pagesRead: { type: 'integer', minimum: 1, maximum: VIDEO_HISTORY_MAX_PAGES },
          maxPages: { type: 'integer', enum: [VIDEO_HISTORY_MAX_PAGES] },
          nextPage: { type: ['integer', 'null'] },
          truncated: { type: 'boolean' },
        },
        required: ['pagesRead', 'maxPages', 'nextPage', 'truncated'],
      },
    },
  ],
  ubenchx: [
    'uBenchX microbenchmarks with per-device protocols and bandwidth references (mem-bw, sm-l2-distance, tpc-skyline, and core-memory-profiles), plus the Trainium3 microbenchmark set',
    'uBenchX 微基准测试及各设备的测试协议和带宽参考值（mem-bw、sm-l2-distance、tpc-skyline 和 core-memory-profiles），以及 Trainium3 微基准测试集',
    {
      gpus: objects,
      tests: strings,
      hardware: { type: 'string' },
      metadata: object,
      charts: objects,
      tables: objects,
      extras: object,
      results: object,
      memBw: object,
      smL2Distance: object,
      tpcSkyline: object,
      skuConfigurations: objects,
      coreMemoryProfiles: object,
      selection: object,
    },
  ],
} as const;

const RESULTS_OVERVIEW_NOTES = {
  en: 'GET /api/v1/views/video has seven views: overview (default), scaling, engines, repeatability, detail, compare and powerx; the last six are described at the end. view=overview shares resultProjection with the /vgx results UI, admits one canonical 20-clip C1 workload with ten valid samples per hardware, and returns measured metrics plus separately labelled participating/allocated cost. Deployment cells are keyed by hardware, runtime (serving engine plus the optimizations its run configuration declared), weight precision, participating GPUs, TP × Ulysses split and concurrency, so cells of two engines, of one engine with and without an optimization, or of one engine in two precisions never replace each other. Points name their workload by compact key (point.workloadKey, the options.workloads key, which the CSV workload_key repeats); options.workloads[].identity carries each workload’s canonical plan and semantics once. workloadMix holds only the other workloads’ cells. metadata.precision is the precision the cell’s InferenceX aggregate records; runs recorded before the field read bf16. metadata.optimizations lists the declared optimization keys; runs recorded before the field existed list none. Missing allocation remains null. Each cell’s gpuSecondsPerClip (CSV gpu_seconds_per_clip) is measurement wall seconds × participating GPUs over valid clips, the GPU time its cost per clip charges; null while any part is unrecorded. point.videoSecondsPerHour carries validated decoded output seconds per measurement wall hour from valid measured requests, excluding warmup. Video-second throughput and both per-video-second cost bases use this output rate. Missing valid output durations or older History without this optional field leave these metrics null; requested durationSeconds remains workload/filter metadata and is never a fallback. Default points require publication approval. The one exception is an InferenceX Official Preview, a result a vendor ran itself with the InferenceX video client: such cells join cells only while the latest run is selected and only for hardware no CI run of the workload measured, never appear in runs, history, chipConfigs or workloadMix, never change a default or an option, come only from owner-approved entries of the reviewed preview registry (the newest submission per hardware, runtime and GPU count), and carry point.preview true, a runId that names no CI run, artifactId 0 and no approval, media or stored artifact (view=detail returns detail null). unofficialrun selects only the exact run, at every matching GPU count, into overlayCells, excluding it from official cells and workload mix. The run is compared with its own version of the workload, so cells and runs hold that version only. A stored run keeps its actual approval; a run absent from History is read live from its public h3-results artifact documents, unapproved and without media; its clips still carry PSNR and unscored reasons from the trusted quality artifact of its workload (chosen by the plan_id of its sealed workload_plan and, for Wan2.2, its GPU generation: h3-quality for h3-native-engine-release-v2, h3-v2-release-v2-quality for h3-shared-release-v2, wan22-hopper-quality for wan22-t2v-a14b-release-v1 on H100/H200, wan22-v2-hopper-quality or wan22-v2-blackwell-quality for wan22-t2v-a14b-720p-shared-release-v1 on H100/H200 or B200/B300, none otherwise) of the same run attempt. Approved cohorts retain default preference; named-only workloads require explicit selection or no matching approved cohort. Clearing never promotes unapproved evidence. Dismissal retains a workload selector only if it remains in the approved choices. The overview returns JSON by default; format=csv returns selected official, preview and named cells (channel official, preview or named; a preview row has an empty source_manifest_sha256) with source identities, units and both GPU cost bases as a private no-store download. duration_s is the requested plan duration; video_seconds_per_s beside clips_per_s is validated decoded output seconds per wall second. deliveryMin and deliveryMax (client_min_s and client_max_s in CSV) are the fastest and slowest valid clip of a cell, null unless every valid request recorded its time; 20 clips do not support a tail percentile, so the former p95 and p95_s are removed. Missing values are empty CSV cells. Missing quality evidence stays null. The overview carries no stage timing, peak memory or startup fields (evidence.gpuMemoryMiB stays null); view=detail reads them from the point’s artifact. Play/pause, scrub, difference rendering, theme and expand controls are presentation-only; each clip’s url is the public link the player uses, null for an unapproved run or a clip without a stored file. ',
  zh: 'GET /api/v1/views/video 有七个视图：overview（默认）、scaling、engines、repeatability、detail、compare 和 powerx，后六个视图的说明见末尾。view=overview 与 /vgx 结果页共用 resultProjection，只准入同一份计划 20 条视频的 C1 工作负载，各硬件统一至少 10 个有效样本。响应包含实测指标及分别标注的参与/已分配 GPU 成本；分配证据缺失时保留 null。每个数据点的 gpuSecondsPerClip（CSV 中为 gpu_seconds_per_clip）为测量墙钟秒数 × 参与计算的 GPU 数 ÷ 有效视频数，即每条视频成本所计的 GPU 时间；任一项未记录时为 null。部署数据点按硬件、runtime（引擎加上运行配置声明的优化项）、权重精度、参与计算的 GPU 数、TP × Ulysses 并行配置和并发数区分，不同引擎、同一引擎开与不开某项优化、或同一引擎的两种精度的数据点互不覆盖。数据点用工作负载短 key 标识所属工作负载（point.workloadKey，即 options.workloads 中的 key，CSV 的 workload_key 列与之相同）；每个工作负载的 canonical plan 与 semantics 只在 options.workloads[].identity 中给出一次。workloadMix 只包含其他工作负载的数据点。metadata.precision 为该数据点 InferenceX aggregate 记录的精度；该字段出现之前记录的运行按 bf16 处理。metadata.optimizations 列出声明的优化项 key；该字段出现之前记录的运行为空列表。point.videoSecondsPerHour 表示有效测量请求每小时生成的实际解码视频秒数，排除 warmup；视频秒吞吐量和两种 GPU 口径的每视频秒成本共用此输出速率。有效输出时长不完整或旧 History 缺少此可选字段时，这些指标均为 null；durationSeconds 保留计划请求时长，仅用于工作负载身份与筛选，不作替代。默认数据点须有发布批准。唯一的例外是 InferenceX 官方预览，即厂商用 InferenceX 视频客户端自测的结果：只有选中最新运行、且该硬件在此工作负载下没有 CI 运行结果时才加入 cells，不会出现在 runs、history、chipConfigs 和 workloadMix 中，也不影响任何默认值和选项，且只来自经负责人批准的预览登记条目（同一硬件、runtime 和 GPU 数只取最新提交）；数据点带 point.preview true，runId 不对应任何 CI 运行，artifactId 为 0，没有批准回执、媒体和已存产物（view=detail 返回的 detail 为 null）。unofficialrun 只把指定运行放入 overlayCells（包含所有匹配的 GPU 数），并将其排除在正式结果和工作负载构成之外。指定运行只与同一版本的工作负载比较，此时 cells 和 runs 只包含该版本。已存储的运行保留实际批准状态；不在 History 中的运行从其公开的 h3-results 产物实时读取文档，视为未批准，且不附带媒体；其视频仍会附上同一运行尝试中、与其工作负载对应的可信质量产物（按封存 workload_plan 的 plan_id 选择，Wan2.2 再按 GPU 代际选择：h3-native-engine-release-v2 为 h3-quality，h3-shared-release-v2 为 h3-v2-release-v2-quality，wan22-t2v-a14b-release-v1 在 H100/H200 上为 wan22-hopper-quality，wan22-t2v-a14b-720p-shared-release-v1 在 H100/H200 上为 wan22-v2-hopper-quality、在 B200/B300 上为 wan22-v2-blackwell-quality，其他情况没有）里的 PSNR 与未评分原因。默认优先选择有已批准结果的工作负载；仅由指定运行提供的工作负载须明确选择，或在没有匹配的已批准结果时作为回退。清除叠加运行后也不会把未批准数据转为正式结果。移除时，工作负载选择仅在已批准选项中仍然有效时保留。overview 默认返回 JSON；format=csv 导出当前筛选的正式、预览及指定运行数据点（channel 为 official、preview 或 named；预览行的 source_manifest_sha256 为空），包含来源标识、单位和两种 GPU 成本口径。duration_s 保留计划请求时长；紧邻 clips_per_s 的 video_seconds_per_s 为每测量秒生成的有效解码视频秒数。deliveryMin 与 deliveryMax（CSV 中为 client_min_s、client_max_s）是该数据点最快和最慢的有效视频用时，只有全部有效请求都记录了用时才有值；20 条视频不足以估计尾部分位数，原 p95 与 p95_s 已移除。CSV 响应设置 Cache-Control: private, no-store；缺失值以空单元格表示。质量证据缺失时保留 null。overview 不含阶段计时、峰值显存和启动字段（evidence.gpuMemoryMiB 保持 null），view=detail 从该数据点的产物中读取这些数据。播放、拖动、差异显示、主题和展开控件只影响展示；媒体使用只读已发布路径。',
};

export const operations: ApiOperation[] = Object.entries(NEW_VIEWS).map(
  ([key, [en, zh, fields]]) => {
    const view = key as keyof typeof NEW_VIEWS;
    const csv = EXTENSION_CSV[view];
    return {
      id: `get-${view}-view`,
      group: 'views',
      method: 'GET',
      path: `/api/v1/views/${view}`,
      summary: text(en, zh),
      description: text(
        `${view === 'video' ? RESULTS_OVERVIEW_NOTES.en : ''}Read-only ${view === 'collectivex' ? en : en.toLowerCase()} using the dashboard's source handlers and calculation helpers. Unknown and repeated query keys return 400. The response includes resolved params and preserves missing evidence. Renderer-only styling is not an API parameter.${view === 'ubenchx' ? ` tpc-skyline also returns skuConfigurations separately from measured NVIDIA gpus. gpu=all (default) or Huawei 950PR includes all nine supplied 950PR configurations; an exact Ascend 950PR_<suffix> selects one. Rows preserve Cube/Vector/AICPU counts, MHz clocks, GiB memory, MiB L2, virtualisationOptions and raw ddrRate values with unit=null. Source metadata links the supplied screenshot and marks vendorSourceVerified=false; these are not topology measurements. test=all includes the same array inside tpcSkyline, honoring explicit gpu filters. core-memory-profiles defaults to gpu=all and returns Ascend 950PR_9579 first, followed by B200 SXM; gpu selects either device. B200 retains orderedSms, smInfo, gpcBounds, matrix, stats and metadata, with unit=clock64 cycles and its own colorLimits. The legacy sm-l2-distance API remains available with its original shape. Ascend returns panels with actual coreIds, dieGroups, full matrices, raw SYS_CNT tick units and unique-pair within/between-group statistics; a missing pair class is null. Shared colorLimits and limitations preserve the interpretation. These are profile differences, not core-to-core latency or a floorplan. mem-bw includes Huawei rotating-pool FP16 graph results. timeMs is amortized per copy for metadata.protocol=rotating-pool-npu-graph. peakBandwidthSource documents the per-run normalization reference; optional rows retain observations, bandwidthP10Gbps, bandwidthP90Gbps, processBandwidthGbps, slots and combinedPoolBytes. Missing sizes are listed in metadata.missingSizesBytes. Huawei now covers 8 B through 16 GiB. metadata.smallMessageExtension identifies the separate CANN 9.2.1 run for 8 B–2 KiB, its 4096-byte slot stride, archive digest and cache qualification; the original run metadata applies from 4 KiB upward. mem-bw also includes two Amazon Trainium3 series measured on one chip: gpu=${TRAINIUM3_CHIP_KEY} is the full chip (four LNC=2 logical cores, together all eight NeuronCores, copying at once, normalized by 4.9 TB/s) and gpu=${TRAINIUM3_CORE_KEY} is one physical NeuronCore at LNC=1 copying within its HBM stack (normalized by that stack’s quarter of the chip figure, 1,225 GB/s). For metadata.protocol=nki-dma-copy-static-device-time, timeMs is the median on-device execution time of an NKI HBM-to-HBM dma_copy from the neuron-explorer profiler, not host time, so latency-bound sizes are not like for like with host-timed series. Sizes are 16 per octave, and each row adds bytesCapturedFraction, the share of the copied bytes that the profile recorded. metadata.unit, chipIndex, node, kernel, sourceSeries, sourceSha256 and plateauGbps identify each series. metadata.chipVariation reports the two chip speed bins: both series come from a faster-bin chip (17 of 48 surveyed), and slowBinPlateauGbps gives both plateaus on a slower-bin chip. Trainium3 has no tpc-skyline, sm-l2-distance or core-memory-profiles data.${UBENCHX_TRAINIUM3_DOC.en}${UBENCHX_BLACKWELL_DOC.en + UBENCHX_RUBIN_DOC.en}${UBENCHX_HUAWEI_DOC.en}` : ''}${
          view === 'video'
            ? " view=overview is the default view. Like the UI, every view reads the first five history pages plus the latest source of every deployment older than them, and reports coverage/truncation of the history pages. A History read whose index or approval receipt could not be read returns 502 instead of presenting fewer cells as complete; a failed live read of an unstored unofficialrun returns the source status instead of omitting the overlay. Allocated GPU counts require retained scheduler allocation evidence; native power device counts cannot substitute for it. Missing allocation and allocation-normalized metrics remain null. No date range, full-catalog completeness, power/quality qualification or causal bottleneck claim is implied. Local bundles and arbitrary URLs are excluded. HTTP responses remain private, no-store. Published History and media metadata are cached across instances under the video tag, without a GitHub read. Errors, History pages whose index or approval reads failed and missing media are not retained; publication, History backfill or ?scope=video expires that cache at once. Server page seeding and first-frame preloading are presentation-only and change no selectors, metrics or source membership. view=scaling, view=engines, view=repeatability and view=detail return the /vgx Scaling table, Engines table, deployment-detail repeatability and deployment detail through the helpers /vgx calls (scalingView, enginesView, repeatability, resultsDetailCell and the detail helpers), on the projection /vgx makes: hidden hardware stays in the projection and each view leaves r_hidden chips out of what it returns. Each returns params (the resolved state, including view) and coverage of the first five-page read, and its cells name their workload by compact key, as the overview's do. view=scaling returns lines[], one per drawn line (official or unofficialrun overlay) of a shown chip that measured two GPU counts. Optimal Only does not thin it, and r_configs (Chip config history) returns no lines. Each line carries its series identity (key, hardwareKey, engine, optimizations, precision, lossy, overlay), a baseline cell at its fewest GPUs (where two layouts share a GPU count, the faster stands for it) and steps[] of { cell, ideal, speedup, efficiency, relativeCost }: ideal is the step's GPU count over the baseline's, speedup the baseline median over the step's, efficiency the baseline GPU-seconds per clip over the step's (1 is linear scaling) and relativeCost the step's cost per clip over the baseline's on the participating-GPU basis at the selected r_tier, null when either cost is unmodelled. view=engines returns engines[] and rows[], one row per chip, precision and GPU count with lossless cells, setting every engine side by side even when r_engine narrows the chart to one; an unofficialrun overlay’s cells form rows of their own with overlay true, and engines[] lists only engines a shown chip measured. cells maps each engine to its cell, lowest median first; measured lists the engines with a result at any GPU count; speedup is the next engine's median over the lowest; faster is null on a tie or with one engine; drawn names the engine Best draws for the chip; behind is slower, missing or null; relativeCost is the first listed engine's cost per clip over the next one's. Both arrays are empty when no shown chip has two engines at one GPU count, and under r_configs. view=repeatability returns cells, overlayCells and history as the overview selects them, without hidden chips, each with repeatability: null for a point outside published History, such as an unapproved or live-read unofficialrun overlay, otherwise { runs, since, min, max, otherRevisions }. runs counts the runs of the same workload, hardware, deployment and engine revision, since is the earliest one's execution day, min and max bound their median seconds per clip, and otherRevisions counts the runs on another engine revision, which stay out of the range. To count them it reads every History page after the first five, as /vgx does after first paint, so it is slower, and an incomplete later page also returns 502. view=detail requires r_point=runId:pointId (400 without it) and opens the cell /vgx's deployment detail opens (resultsDetailCell): a shown deployment or Chip config run; a hidden chip or unknown key returns cell null and detail null. It reads that point's published artifact, or the live read of an unstored unofficialrun, and returns cell plus detail. settings lists each launch, image, runtime, workload and measurement setting as { id, value }, where value is { state: 'recorded', value }, { state: 'unset' } (the launch passed no such flag, so the engine default applies) or { state: 'unrecorded' }. gpuLayout { cfg, product, gpus } shows whether the TP × CFG × Ulysses × ring factors account for the GPUs. launchArgv is the recorded server command line. reproduce is what the Reproduce sheet shows: command (the server environment exports and command the GPU job recorded, the spec argv without an environment for older artifacts, null when neither is recorded), commandFile (the artifact file it came from), configs[] ({ file, text } of spec.json, plan.json and configuration.json) and environment[] ({ key, value, href } for the engine image, engine, runtime and model revisions, GPUs, cluster, Slurm allocation, launcher, client environment and build, InferenceX commit, workflow and workflow run; value is null when the artifact does not record it). timeSplit holds the first clip against the steady median, the client accepted/engine/download medians, the engine stage medians, unstaged seconds and startupSeconds, null where unrecorded and never estimated. peakMemoryMb is the peak one engine process reported, beside cardMemoryGb, one card's memory for that hardware. powerTrace is the valid GPU power samples in the measurement window as { seconds, watts, perGpuWatts }, perGpuWatts mapping each GPU UUID to its board watts, [] when power is invalid. powerChips has one entry per GPU the power document lists, in its order, then any unlisted GPU with per-GPU readings, numbered as the telemetry chart's Chip N: { index, uuid, role, energyJ, maxSampleGapS, stats }, stats being the per-chip table's { count, min, max, mean, median, p95, p99, stddev } power statistics over the measurement window (null for a listed GPU without readings), [] when power is invalid or only totals were recorded. Smoothing, the per-chip or mean line choice and chip toggles are presentation-only and change no returned data. detail is null when the artifact does not publish the cell; a failed artifact read returns the source status. view=compare requires r_point and r_against (400 without either) and reads r_point as the candidate against that baseline, as the /vgx comparison stage does. It returns candidate and baseline (cells, null when hidden or unknown), comparison and clips. comparison, null unless both cells exist, holds medianSpeedup (baseline median over candidate median, above 1 when the candidate is faster), the comparePoints result (totalTimeSpeedup, null unless it differs from the median speedup by more than 5%; gpuSecondsPerClip per side; scalingEfficiency, null unless only the GPU count differs; limits[]), relativeCost ({ participating, allocated }, candidate cost per clip over baseline) and relativeEnergy (candidate kJ per clip over baseline). A ratio with a missing side is null. clips has status, pairs[] (one entry per candidate prompt, seed and take: { key, prompt, seed, take, candidate, baseline } with the clip fields of clipQuality, baseline null when it has no such clip) and requests[]. With r_against=reference the reference is each candidate clip’s quality.reference. view=powerx requires r_model (400 without it; unofficialrun is rejected) and returns the /pwx video-scenario rows for the cells /vgx charts, one engine per GPU: measured kjPerClip (kJ per valid clip), wattsPerGpu and percentTdp, plus IT and facility values modeled at an assumed fixed-seq-len state (null where systemPower is unsupported, such as A100). Invalid power leaves every power field null, never zero. It also returns powerBreakdowns, headroom[] (the observed peak in place of P90) and unavailable."
            : view === 'current-inferencex-image'
              ? " ageSummary is the nearest-rank p90 of current filtered row submission ages at asOf (future-dated rows excluded). includeHistory=true adds 90 daily ageHistory points reconstructed from the successful image-bearing submissions of those same configurations, so the last point equals ageSummary. Configurations absent from the current table, such as speculation or node-type variants replaced by a newer run, are excluded. Each displayed configuration has one vote; repeated submissions reset its age even if the image tag is unchanged. Neither metric measures container build age. A row is outdated when its tag version is below the base engine's latest vLLM or SGLang release. A nightly whose commit GitHub resolves is outdated only when that commit is an ancestor of the release. Other nightlies compare their build date with the release's publish date: the tag's date, else the build's earliest submission in the catalog. Other tags, and engines without a release stream, are not flagged."
              : view === 'gpu-metrics'
                ? ' Telemetry comes from one source per run: its stored DB series once the run is ingested, otherwise its GitHub artifacts. Stored coverage describes the entire run: complete means the recorded artifact/file inventory is present, partial means recorded telemetry is missing, and unknown means no complete inventory was retained; missingArtifacts names entirely missing artifacts and may be empty when only a file is incomplete. GitHub coverage is null (unassessed). Responses use private, no-store; an upstream database failure remains HTTP 503 rather than an empty dataset. File/host series retain separate identities. Raw rows and charts respect selected GPU indices. Statistics cover every chip of the selected file/host series, including startup and warmup, and are computed from its samples on each read; a stored series whose samples do not match its recorded sample count returns none. Mean is sample-weighted, P50/P95/P99 interpolate linearly at p*(N-1), and standard deviation divides by N. These statistics are not serving-window power or J/token. Line time remains relative to the first sample across all chips; missing metric readings are omitted rather than zero-filled. Correlations require both readings. This endpoint projects the raw GPU-metrics explorer, not the inference Power Timeline. Timeline role/window evidence comes from its existing series=power read plus benchmark power_audit. Timeline i_ptaxis, i_ptlines, i_ptwindow, i_ptfocus, i_ptutility and i_ptconc share fields control client rendering only and are not accepted here; they do not change raw telemetry or full-record statistics. To reach the telemetry of one benchmark point, read series[].artifact from /api/v1/gpu-metrics-point/stats?id=<point id> and pass it as artifact with the point’s runId. If that artifact holds several files, the view names them <artifact>/<file> and an unmatched name returns 400 with the available names.'
                : ''
        }`,
        `${view === 'video' ? RESULTS_OVERVIEW_NOTES.zh : ''}只读${view === 'collectivex' ? ' ' : ''}${zh}，使用仪表板的数据读取和计算函数。未知或重复查询键返回 400；响应包含解析后的参数，保留缺失数据。仅影响样式的控件不作为 API 参数。${view === 'ubenchx' ? ` tpc-skyline 另外返回 skuConfigurations，与 NVIDIA 实测的 gpus 分开列出。gpu=all（默认）或 Huawei 950PR 时返回所提供的全部九种 950PR 配置；指定完整的 Ascend 950PR_<suffix> 时只返回该 SKU。每行保留 Cube/Vector/AICPU 数量、频率（MHz）、内存（GiB）、L2（MiB）、virtualisationOptions，以及原始 ddrRate 数值（unit=null）。来源元数据链接到所提供的截图，并标记 vendorSourceVerified=false；这些配置数据不是拓扑实测结果。test=all 时，tpcSkyline 中返回同一数组，并遵循显式指定的 gpu 筛选。 core-memory-profiles 默认 gpu=all，先返回 Ascend 950PR_9579，再返回 B200 SXM；gpu 可单独选择设备。B200 保留 orderedSms、smInfo、gpcBounds、matrix、stats 和 metadata，单位为 clock64 cycles，使用独立 colorLimits。旧版 sm-l2-distance API 仍可使用，响应结构不变。Ascend 返回各面板的实际 coreIds、dieGroups、完整矩阵、原始 SYS_CNT tick 单位及去重核心对的组内和组间统计；没有对应核心对时为 null。colorLimits 和 limitations 保留统一色标及解释限制。这些数据是访存特征差异，不是核心间通信延迟或物理布局图。 mem-bw 包含 Huawei FP16 轮转缓冲池图执行结果。metadata.protocol=rotating-pool-npu-graph 时，timeMs 为每次拷贝的摊销时间。peakBandwidthSource 说明该次测量采用的归一化参考值；行数据可保留 observations、bandwidthP10Gbps、bandwidthP90Gbps、processBandwidthGbps、slots 和 combinedPoolBytes。缺失大小列在 metadata.missingSizesBytes。Huawei 现覆盖 8 B 至 16 GiB。metadata.smallMessageExtension 记录 8 B–2 KiB 的独立 CANN 9.2.1 测量、4096 字节槽间距、归档摘要及缓存影响说明；原测量元数据适用于 4 KiB 及以上。 mem-bw 还包含在同一颗芯片上测得的两条 Amazon Trainium3 曲线：gpu=${TRAINIUM3_CHIP_KEY} 为整颗芯片（四个 LNC=2 逻辑核心，即全部八个 NeuronCore 同时拷贝，按 4.9 TB/s 归一化），gpu=${TRAINIUM3_CORE_KEY} 为 LNC=1 下的单个物理 NeuronCore，在其所在的 HBM stack 内拷贝（按该 stack 对应的四分之一即 1,225 GB/s 归一化）。metadata.protocol=nki-dma-copy-static-device-time 时，timeMs 为 neuron-explorer profiler 记录的 NKI HBM 间 dma_copy 设备端执行时间的中位数，不是主机侧计时，因此在受延迟主导的小消息区间，与主机侧计时的曲线不能直接比较。消息大小每翻一倍取 16 个测点，每行另含 bytesCapturedFraction，即 profile 记录到的字节数占拷贝字节数的比例。metadata.unit、chipIndex、node、kernel、sourceSeries、sourceSha256 和 plateauGbps 标识各条曲线。metadata.chipVariation 说明芯片的快慢两档：两条曲线均来自较快档芯片（抽测的 48 颗中有 17 颗属于这一档），slowBinPlateauGbps 给出较慢档芯片上两条曲线各自的带宽平台值。Trainium3 没有 tpc-skyline、sm-l2-distance 和 core-memory-profiles 数据。${UBENCHX_TRAINIUM3_DOC.zh}${UBENCHX_BLACKWELL_DOC.zh + UBENCHX_RUBIN_DOC.zh}${UBENCHX_HUAWEI_DOC.zh}` : ''}${
          view === 'video'
            ? ' view=overview 为默认视图。与界面一样，每个视图都读取前五页历史，并补充更早部署各自的最新来源，返回历史分页的覆盖范围和截断状态。History 的索引或批准回执读取失败时返回 502，而不是把数据点不全的结果当作完整结果返回；未存储的 unofficialrun 实时读取失败时返回上游状态码，而不是返回不含叠加数据的结果。已分配 GPU 数须有保留的调度器分配证据，原生功率设备数不能替代；缺失的分配数量及按其归一化的指标保持 null。不代表日期区间、完整历史、功率/质量验收或瓶颈因果判断。不读取本地数据包或任意 URL。HTTP 响应仍为 private, no-store。已发布 History 和媒体元数据以 video 标签跨实例缓存，读取时不调用 GitHub；错误、索引或批准回执读取失败的 History 页和缺失媒体不保留，发布、History 补建或 ?scope=video 会立即使缓存失效。页面首屏数据和真实首帧预读仅影响展示，不改变选择项、指标或来源归属。view=scaling、view=engines、view=repeatability 和 view=detail 分别返回 /vgx 的扩展性视图、引擎视图、部署详情中的可重复性和部署详情，调用 /vgx 所用的同一组函数（scalingView、enginesView、repeatability、resultsDetailCell 及详情函数），输入也是 /vgx 生成的同一份投影：隐藏的硬件仍留在投影中，由各视图把 r_hidden 中的芯片排除在返回结果之外。每个视图都返回 params（解析后的状态，含 view）和前五页读取的 coverage，数据点与 overview 一样用工作负载短 key 标识所属工作负载。view=scaling 返回 lines[]：可见芯片中测过至少两种 GPU 数的每条已绘制曲线（正式结果或 unofficialrun 叠加）各一项；「仅最优」不会删减其中的点，指定 r_configs（芯片配置历史）时不返回曲线。每条曲线带有系列身份（key、hardwareKey、engine、optimizations、precision、lossy、overlay）、GPU 数最少的 baseline 数据点（同一 GPU 数有两种并行配置时取较快的一种）和 steps[]，每项为 { cell, ideal, speedup, efficiency, relativeCost }：ideal 是该步与基线的 GPU 数之比，speedup 是基线中位耗时除以该步的中位耗时，efficiency 是基线每条视频的 GPU 秒数除以该步的值（1 表示线性扩展），relativeCost 是按参与计算的 GPU 口径和所选 r_tier 计算的该步每条视频成本与基线之比，任一成本无法建模时为 null。view=engines 返回 engines[] 和 rows[]，每个芯片、精度和 GPU 数组合一行，只含无损数据点，unofficialrun 叠加的数据点单独成行（overlay 为 true），engines[] 只列出可见芯片测过的引擎；即使 r_engine 把图表限定为一个引擎，也并排列出所有引擎。cells 把每个引擎映射到它的数据点，按中位耗时从低到高排列；measured 列出在任一 GPU 数下有结果的引擎；speedup 是下一个引擎的中位耗时除以最低中位耗时；中位耗时相同或只有一个引擎时 faster 为 null；drawn 是「最优」为该芯片绘制的引擎；behind 为 slower、missing 或 null；relativeCost 是排在第一的引擎与下一个引擎每条视频的成本之比。没有可见芯片在同一 GPU 数下有两个引擎，或指定了 r_configs 时，两个数组都为空。view=repeatability 返回与 overview 选择相同的 cells、overlayCells 和 history（不含隐藏芯片），每个数据点带 repeatability：不在已发布 History 中的数据点（如未批准或实时读取的 unofficialrun 叠加）为 null，其余为 { runs, since, min, max, otherRevisions }。runs 是同一工作负载、硬件、部署和Runtime 版本的运行次数，since 是其中最早一次运行的执行日期，min 和 max 是这些运行每条视频中位耗时的最小值和最大值，otherRevisions 是其他Runtime 版本的运行次数，不计入该范围。为统计这些运行，它会像 /vgx 在首屏之后那样读取前五页之后的全部 History 页，因此响应较慢；后续某页不完整时同样返回 502。view=detail 必须带 r_point=runId:pointId（缺少时返回 400），打开 /vgx 部署详情所打开的同一个数据点（resultsDetailCell）：可见的部署或芯片配置历史中的运行；芯片被隐藏或 key 未知时 cell 和 detail 均为 null。它读取该数据点已发布的产物（未存储的 unofficialrun 则实时读取），返回 cell 和 detail。settings 列出启动、镜像、runtime、工作负载和测量的每项设置，每项为 { id, value }，value 的 state 为 recorded（附 value）、unset（启动时未传入该参数，使用引擎默认值）或 unrecorded。gpuLayout 为 { cfg, product, gpus }，表示 TP × CFG × Ulysses × ring 各并行因子之积能否对上 GPU 数。launchArgv 是记录的服务启动命令行。reproduce 是复现面板展示的内容：command（GPU 作业记录的服务端环境变量导出和启动命令；较早的产物只有 spec 中的 argv，没有环境变量；两者都未记录时为 null）、commandFile（命令所在的产物文件）、configs[]（spec.json、plan.json 和 configuration.json 的 { file, text }）和 environment[]（{ key, value, href }：引擎镜像、引擎、Runtime 版本、模型与模型版本、GPU、集群、Slurm 资源分配、启动器、客户端环境与构建、InferenceX commit、工作流和工作流运行；产物未记录时 value 为 null）。timeSplit 包含首条视频与稳态中位耗时的对比、客户端 accepted/engine/download 中位耗时、引擎各阶段中位耗时、未归入阶段的秒数和 startupSeconds，未记录的字段为 null，不作估算。peakMemoryMb 是单个引擎进程上报的峰值显存，cardMemoryGb 是该硬件单张卡的显存容量。powerTrace 是测量窗口内有效的 GPU 功率样本 { seconds, watts, perGpuWatts }，perGpuWatts 按 GPU UUID 给出各板卡功率，功率无效时为空数组。powerChips 按功率文档列出的 GPU 顺序各一项，其后是未列出但有单卡读数的 GPU，编号与遥测图的「芯片 N」一致：{ index, uuid, role, energyJ, maxSampleGapS, stats }，stats 即单芯片统计表在测量窗口内的功率统计 { count, min, max, mean, median, p95, p99, stddev }（列出但没有读数的 GPU 为 null），功率无效或只记录了总功率时为空数组。平滑、单芯片/均值曲线选择和芯片开关只影响展示，不改变返回数据。产物中没有该数据点时 detail 为 null；产物读取失败时返回上游状态码。 view=compare 必须带 r_point 和 r_against（缺少任一项时返回 400），与 /vgx 的对比区一样，以 r_point 为被比较的部署、r_against 为基线。返回 candidate 和 baseline（数据点，被隐藏或未知时为 null）、comparison 和 clips。comparison 仅在两个数据点都存在时返回，否则为 null，包含 medianSpeedup（基线中位耗时除以 candidate 中位耗时，大于 1 表示 candidate 更快）、comparePoints 的结果（totalTimeSpeedup，仅在与中位加速比相差超过 5% 时返回，否则为 null；双方的 gpuSecondsPerClip；scalingEfficiency，仅在只有 GPU 数不同时返回；limits[]）、relativeCost（{ participating, allocated }，candidate 与基线的单条视频成本之比）和 relativeEnergy（candidate 与基线的单条视频能耗之比）。任一方缺少数据时，对应比值为 null。clips 包含 status、pairs[]（candidate 的每个 prompt、seed 和 take 一项：{ key, prompt, seed, take, candidate, baseline }，视频字段与 clipQuality 相同，基线没有对应视频时为 null）和 requests[]。r_against=reference 时，参考视频见各 candidate 视频的 quality.reference。 view=powerx 必须带 r_model（缺少时返回 400；不接受 unofficialrun），返回 /pwx 视频场景为 /vgx 所绘数据点生成的数据行，每种 GPU 一个引擎：实测 kjPerClip（每条有效视频 kJ）、wattsPerGpu 与 percentTdp，以及按假定的 fixed-seq-len 状态建模的 IT 与数据中心值（systemPower 为 unsupported 时为 null，如 A100）。功率无效时所有功耗字段为 null，不填 0。另返回 powerBreakdowns、headroom[]（以观测峰值代替 P90）和 unavailable。'
            : view === 'current-inferencex-image'
              ? ' ageSummary 按最近秩法计算当前筛选行在 asOf 的提交年龄 P90（排除未来日期行）。includeHistory=true 基于同一批配置的带镜像成功提交，重建 90 个每日 ageHistory 点，因此最后一个点与 ageSummary 一致。当前表格中没有的配置（例如已被更新 run 取代的投机解码或节点类型变体）不计入。每个展示配置计一次；即使镜像标签未变，重新提交仍会重置年龄。两项指标均不代表镜像构建年龄。镜像标签中的版本号低于对应基础引擎（vLLM 或 SGLang）的最新 release 时，该行标记为 outdated。nightly 镜像的 commit 若能在 GitHub 上解析，则仅当该 commit 是此 release 的祖先提交时才标记；其余 nightly 镜像比较构建日期与 release 发布日期，构建日期取标签中的日期，标签无日期时取该构建在镜像目录中最早的提交日期。其他标签以及没有 release 来源的引擎不作标记。'
              : view === 'gpu-metrics'
                ? ' 每个 run 只从一个来源读取遥测：已入库的 run 读取数据库中存储的序列，其余 run 读取 GitHub 产物。数据库 coverage 描述整个 run：complete 表示记录的产物与文件清单均已入库，partial 表示部分已记录的遥测缺失，unknown 表示未保留完整清单；missingArtifacts 仅列出整体缺失的产物；若只是文件不完整，此列表可能为空。GitHub 数据的 coverage 为 null，表示尚未评估。响应使用 private, no-store；上游数据库故障保留 HTTP 503，不作为空数据返回。各文件、主机的序列身份独立保留。原始数据行和图表按所选 GPU 索引筛选。统计则覆盖所选文件或主机序列的全部 GPU，包含启动阶段和 warmup，每次读取时由该序列的样本计算；若已存序列读取到的样本数与记录不符，则不返回统计。均值按样本加权，P50/P95/P99 在 p*(N-1) 处线性插值，标准差以 N 为分母。这些统计不是 serving-window 功率或 J/token。折线时间以所有 GPU 的首个采样为起点；缺失指标读数会被跳过，不补零。相关性图要求两个指标均有读数。本接口投影原始 GPU-metrics 浏览器，不是推理页的 Power Timeline。时间线通过现有 series=power 读取和基准测试 power_audit 获取角色与窗口证据；i_ptaxis、i_ptlines、i_ptwindow、i_ptfocus、i_ptutility 和 i_ptconc 分享字段仅控制客户端显示，本接口不接受这些参数。它们不改变原始遥测或全记录统计。如需查找某个基准测试点的遥测，先从 /api/v1/gpu-metrics-point/stats?id=<数据点 id> 读取 series[].artifact，再连同该数据点的 runId 作为 artifact 传入。若一个产物包含多个文件，该视图中的名称为 <artifact>/<file>；名称不匹配时返回 400，并列出可用名称。'
                : ''
        }`,
      ),
      audience: 'public',
      stability: 'beta',
      parameters: VIEW_QUERY_PARAMS[view].map((name) => viewParameter(view, name)),
      responses: [
        {
          status: '200',
          description: text(
            'Resolved selection and public view data.',
            '解析后的选择与公开视图数据。',
          ),
          schema: {
            type: 'object',
            properties: {
              view: { type: 'string', enum: [view] },
              apiVersion: { type: 'string', enum: ['v1'] },
              params:
                view === 'profit-estimator' || view === 'profit-estimator-per-gigawatt'
                  ? {
                      ...object,
                      properties: {
                        cacheHitMode: {
                          type: 'string',
                          enum: ['theoretical'],
                          description:
                            'Pricing uses the trace-derived infinite-cache hit rate, falling back to the measured rate only when the theoretical rate is unavailable.',
                          'x-description-zh':
                            '计价时采用根据 trace 推算的无限缓存命中率，仅在缺少理论值时使用实测命中率。',
                        },
                      },
                    }
                  : object,
              ...fields,
            },
            required: ['view', 'apiVersion', 'params'],
            additionalProperties: true,
          },
          example:
            view === 'collectivex'
              ? {
                  view,
                  apiVersion: 'v1',
                  params: {
                    workload: 'kimi-k3.1-pro',
                    runs: ['160'],
                    epSize: 8,
                    phase: 'decode',
                    modes: ['normal'],
                    precision: 'bf16',
                    sku: 'all',
                    backend: 'all',
                    operation: 'pair_period',
                    activeSeries: [
                      '160:b200-nscale-deepep-v2-kimi-k3-1-pro-normal-decode-ep8-speedbench-coding-bf16',
                      '160:b200-nscale-deepep-v26-kimi-k3-1-pro-normal-decode-ep8-speedbench-coding-bf16',
                    ],
                  },
                  options: {
                    workloads: ['kimi-k3.1-pro', 'deepseek-v4-pro'],
                    skus: ['all', 'b200'],
                    backends: ['all', 'deepep-v2', 'deepep-v26'],
                  },
                }
              : { view, apiVersion: 'v1', params: {} },
          mediaType: 'application/json',
          ...(view === 'video'
            ? {
                alternateRepresentations: [
                  {
                    mediaType: 'text/csv',
                    schema: { type: 'string' },
                    example: `${RESULT_CSV_COLUMNS.join(',')}\r\n`,
                  },
                ],
              }
            : csv
              ? {
                  alternateRepresentations: [
                    {
                      mediaType: 'text/csv',
                      schema: { type: 'string' },
                      example: `${csv.columns.join(',')}\r\n`,
                    },
                  ],
                }
              : {}),
        },
        ...(view === 'video'
          ? [
              {
                status: '502',
                description: text(
                  'Published History is incomplete: an index or approval receipt could not be read. Retry later. Not cached.',
                  '已发布 History 不完整：有索引或批准回执读取失败。请稍后重试。响应不缓存。',
                ),
                schema: object,
                example: { error: 'Published history incomplete' },
                mediaType: 'application/json',
              } satisfies ApiResponse,
            ]
          : []),
        ...(view === 'gpu-metrics'
          ? [
              {
                status: '422',
                description: text(
                  'Every telemetry artifact of the run exceeds the live download size limit (ARTIFACT_TOO_LARGE). Not cached.',
                  '该运行的所有遥测产物都超过实时下载大小上限（ARTIFACT_TOO_LARGE）。响应不缓存。',
                ),
                schema: object,
                example: {
                  error: 'Telemetry artifacts exceed the live download size limit',
                  code: 'ARTIFACT_TOO_LARGE',
                },
                mediaType: 'application/json',
              } satisfies ApiResponse,
            ]
          : []),
        ...(['404', '429', '503'] as const).map((status): ApiResponse =>
          view === 'gpu-metrics' && status === '404'
            ? {
                status,
                description: text(
                  'The run does not exist on GitHub (RUN_NOT_FOUND), or it lists no telemetry artifacts or all of them are expired, unreadable or without series (NO_TELEMETRY). Do not retry. Not cached.',
                  'GitHub 上不存在该运行（RUN_NOT_FOUND），或该运行没有遥测产物、遥测产物均已过期、无法读取或不含任何序列（NO_TELEMETRY）。无需重试。响应不缓存。',
                ),
                schema: object,
                example: { error: 'No Chip metrics data found in artifacts', code: 'NO_TELEMETRY' },
                mediaType: 'application/json',
              }
            : view === 'gpu-metrics' && status === '503'
              ? {
                  status,
                  description: text(
                    'GitHub could not return the run, its artifact list or an artifact (GITHUB_UNAVAILABLE); retry later. Other source failures keep the status without internal details. Not cached.',
                    'GitHub 未能返回该运行、产物列表或产物（GITHUB_UNAVAILABLE），请稍后重试。其他上游失败只保留状态码，不含内部详情。响应不缓存。',
                  ),
                  schema: object,
                  example: {
                    error: 'Telemetry artifacts could not be downloaded from GitHub; retry later',
                    code: 'GITHUB_UNAVAILABLE',
                  },
                  mediaType: 'application/json',
                }
              : {
                  status,
                  description: text(
                    'Source status is preserved; internal details are removed and failures are not cached.',
                    '保留上游状态码，移除内部详情，失败响应不缓存。',
                  ),
                  schema: object,
                  example: { error: 'Source data unavailable' },
                  mediaType: 'application/json',
                },
        ),
        {
          status: '400',
          description:
            view === 'collectivex'
              ? text(
                  'Invalid or repeated parameter, or a blank or unavailable workload.',
                  '参数无效或重复，或模型键为空或不可用。',
                )
              : text('Invalid or unsupported query.', '查询无效或不受支持。'),
          schema: object,
          example:
            view === 'collectivex'
              ? { error: 'Expected a nonempty workload / 模型键不能为空', param: 'workload' }
              : { error: 'Invalid parameter', param: 'model' },
          mediaType: 'application/json',
        },
        {
          status: '500',
          description: text('Data retrieval or projection failed.', '数据读取或视图计算失败。'),
          schema: object,
          example: { error: 'Internal server error' },
          mediaType: 'application/json',
        },
      ],
      responseShapeName: `${view
        .split('-')
        .map((word) => word[0].toUpperCase() + word.slice(1))
        .join('')}View`,
      curlUrl: `${API_BASE_URL}/api/v1/views/${view}${view === 'collectivex' ? `?v=${COLLECTIVEX_READER_VERSION}` : view === 'gpu-metrics' ? '?runId=123' : view.includes('profit') || view === 'first-token' || view === 'cache-reuse' ? '?model=DeepSeek-V4-Pro' : ''}`,
    };
  },
);

export function extendViewOperations(baseOperations: readonly ApiOperation[]): ApiOperation[] {
  return baseOperations.map((operation) => {
    const view = operation.path.split('/').at(-1) as ReadonlyView;
    const names = VIEW_QUERY_PARAMS[view];
    return {
      ...operation,
      parameters: names.map(
        (name) => operation.parameters.find((p) => p.name === name) ?? viewParameter(view, name),
      ),
    };
  });
}
