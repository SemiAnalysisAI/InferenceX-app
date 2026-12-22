/**
 * Real 20-request windows from the AgentX v1.0 256k dataset, one per workload pattern. Token
 * counts are copied from each conversation's published structure
 * (`/api/v1/datasets/cc-traces-weka-062126-256k/conversations/<convId>`): `cached` is the
 * request's input served from the session's KV cache, `fresh` the input it prefills and
 * `output` its decoded tokens. A step lists the requests that run together: one main-agent
 * request, or one request from each parallel subagent (`lane`).
 *
 * Requests are stored as `[cached, fresh, output]`, plus the lane for a subagent request.
 */
export const REPLAY_DATASET = 'cc-traces-weka-062126-256k';

export type CaseKey = 'steady' | 'subagents' | 'prefixBreak' | 'largeInput' | 'compaction';

export type CaseRequest = [cached: number, fresh: number, output: number, lane?: number];

export interface CaseData {
  key: CaseKey;
  convId: string;
  /** Position of the window's first request in the whole session, counting subagent requests. */
  firstRequest: number;
  totalRequests: number;
  /** Steps where the note changes. They play slowly so the note can be read. */
  notes: number[];
  /** The step whose requests carry the case's callout on the chart, if any. */
  callout?: number;
  steps: CaseRequest[][];
}

export const CASES: CaseData[] = [
  {
    key: 'steady',
    convId: 'f24dcb93a1e178092c7a526631b26db37cbb',
    firstRequest: 4,
    totalRequests: 71,
    notes: [0, 6],
    steps: [
      [[59328, 3840, 140]],
      [[63168, 4480, 1294]],
      [[67648, 3200, 343]],
      [[70848, 1792, 1888]],
      [[72640, 7488, 1600]],
      [[80128, 2112, 995]],
      [[82240, 17728, 2448]],
      [[99968, 4032, 348]],
      [[104000, 8064, 2295]],
      [[112064, 2240, 17]],
      [[113920, 0, 314]],
      [[113920, 3968, 457]],
      [[117888, 1536, 177]],
      [[119424, 320, 279]],
      [[119744, 7360, 749]],
      [[127104, 7744, 2588]],
      [[134848, 4352, 1609]],
      [[139200, 2048, 123]],
      [[141184, 5120, 1705]],
      [[146304, 1856, 116]],
    ],
  },
  {
    key: 'subagents',
    convId: '00ca01c4aaeccee751ae6285beb54dea262f',
    firstRequest: 3,
    totalRequests: 35,
    notes: [0, 3, 4, 5],
    callout: 3,
    steps: [
      [[64128, 2112, 767]],
      [[66240, 10304, 1139]],
      [[76544, 7424, 3008]],
      [
        [0, 34880, 420, 0],
        [0, 34944, 554, 1],
        [0, 34880, 544, 2],
      ],
      [
        [34880, 32128, 3304, 0],
        [34944, 34240, 2584, 1],
        [34880, 20096, 3473, 2],
      ],
      [[83968, 16000, 2429]],
      [[99968, 2432, 151]],
      [[102400, 1984, 241]],
      [[104384, 4416, 643]],
      [[108800, 2304, 373]],
      [[111104, 7040, 593]],
      [[118144, 4096, 590]],
      [[122240, 7168, 298]],
      [[129408, 4352, 608]],
      [[133760, 960, 119]],
      [[134720, 1344, 1914]],
    ],
  },
  {
    key: 'prefixBreak',
    convId: '5a9a76f59fdf426aa787299972bd5241209e',
    firstRequest: 43,
    totalRequests: 154,
    notes: [0, 12, 13],
    callout: 12,
    steps: [
      [[204288, 2240, 1175]],
      [[206528, 1472, 4877]],
      [[208000, 4928, 841]],
      [[212928, 2112, 765]],
      [[215040, 1600, 2221]],
      [[216640, 2880, 1100]],
      [[219520, 1984, 2871]],
      [[221504, 2880, 6179]],
      [[224384, 5696, 628]],
      [[230080, 1984, 1802]],
      [[232064, 1600, 1486]],
      [[233664, 2304, 98]],
      [[118720, 116864, 570]],
      [[235584, 1536, 235]],
      [[237120, 1984, 335]],
      [[239104, 1344, 444]],
      [[240448, 1536, 89]],
      [[241920, 128, 612]],
      [[242048, 2176, 3613]],
      [[244224, 2880, 3813]],
    ],
  },
  {
    key: 'largeInput',
    convId: '8e2301f72609826ad0eb34ad324cb9ac7adc',
    firstRequest: 3,
    totalRequests: 35,
    notes: [0, 10, 11],
    callout: 10,
    steps: [
      [[42304, 12416, 3725]],
      [[54720, 2304, 460]],
      [[57024, 1024, 996]],
      [[58048, 19072, 4051]],
      [[77120, 2048, 2634]],
      [[79168, 11840, 2293]],
      [[91008, 1600, 186]],
      [[92608, 3520, 1640]],
      [[96128, 2496, 783]],
      [[98624, 4416, 1366]],
      [[103040, 82560, 8523]],
      [[185600, 3904, 1594]],
      [[189504, 12736, 11565]],
      [[202240, 1728, 3661]],
      [[203968, 5376, 6746]],
      [[209344, 7040, 2308]],
      [[216384, 1600, 331]],
      [[217984, 384, 147]],
      [[218368, 256, 1121]],
      [[218624, 1344, 107]],
    ],
  },
  {
    key: 'compaction',
    convId: '16b968359e79eda8a61415fa7ad536f6cda5',
    firstRequest: 61,
    totalRequests: 162,
    notes: [0, 10, 11],
    callout: 10,
    steps: [
      [[237888, 1472, 276]],
      [[239360, 1408, 1179]],
      [[240768, 1472, 1229]],
      [[242240, 1920, 10]],
      [[243584, 64, 479]],
      [[243648, 1536, 150]],
      [[245184, 2624, 195]],
      [[247808, 320, 457]],
      [[248128, 1792, 174]],
      [[249920, 2304, 524]],
      [[62720, 12160, 165]],
      [[74880, 3328, 318]],
      [[78208, 1792, 247]],
      [[80000, 2944, 1155]],
      [[82944, 1984, 167]],
      [[84928, 2176, 314]],
      [[87104, 2560, 3242]],
      [[89664, 2240, 440]],
      [[91904, 1920, 239]],
      [[93824, 2176, 427]],
    ],
  },
];
