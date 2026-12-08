/**
 * Real 20-request windows from the AgentX v1.0 256k dataset, one per workload pattern. Token
 * counts are copied from each conversation's published structure
 * (`/api/v1/datasets/cc-traces-weka-062126-256k/conversations/<convId>`): `cached` is the
 * request's input served from the session's KV cache, `fresh` the input it prefills and
 * `output` its decoded tokens. A step lists the requests that run together: one main-agent
 * request, or one request from each parallel subagent (`lane`).
 */
export const REPLAY_DATASET = 'cc-traces-weka-062126-256k';

export type CaseKey = 'steady' | 'subagents' | 'prefixBreak' | 'largeInput' | 'compaction';

export interface CaseRequest {
  lane: number | null;
  cached: number;
  fresh: number;
  output: number;
}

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
      [{ lane: null, cached: 59328, fresh: 3840, output: 140 }],
      [{ lane: null, cached: 63168, fresh: 4480, output: 1294 }],
      [{ lane: null, cached: 67648, fresh: 3200, output: 343 }],
      [{ lane: null, cached: 70848, fresh: 1792, output: 1888 }],
      [{ lane: null, cached: 72640, fresh: 7488, output: 1600 }],
      [{ lane: null, cached: 80128, fresh: 2112, output: 995 }],
      [{ lane: null, cached: 82240, fresh: 17728, output: 2448 }],
      [{ lane: null, cached: 99968, fresh: 4032, output: 348 }],
      [{ lane: null, cached: 104000, fresh: 8064, output: 2295 }],
      [{ lane: null, cached: 112064, fresh: 2240, output: 17 }],
      [{ lane: null, cached: 113920, fresh: 0, output: 314 }],
      [{ lane: null, cached: 113920, fresh: 3968, output: 457 }],
      [{ lane: null, cached: 117888, fresh: 1536, output: 177 }],
      [{ lane: null, cached: 119424, fresh: 320, output: 279 }],
      [{ lane: null, cached: 119744, fresh: 7360, output: 749 }],
      [{ lane: null, cached: 127104, fresh: 7744, output: 2588 }],
      [{ lane: null, cached: 134848, fresh: 4352, output: 1609 }],
      [{ lane: null, cached: 139200, fresh: 2048, output: 123 }],
      [{ lane: null, cached: 141184, fresh: 5120, output: 1705 }],
      [{ lane: null, cached: 146304, fresh: 1856, output: 116 }],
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
      [{ lane: null, cached: 64128, fresh: 2112, output: 767 }],
      [{ lane: null, cached: 66240, fresh: 10304, output: 1139 }],
      [{ lane: null, cached: 76544, fresh: 7424, output: 3008 }],
      [
        { lane: 0, cached: 0, fresh: 34880, output: 420 },
        { lane: 1, cached: 0, fresh: 34944, output: 554 },
        { lane: 2, cached: 0, fresh: 34880, output: 544 },
      ],
      [
        { lane: 0, cached: 34880, fresh: 32128, output: 3304 },
        { lane: 1, cached: 34944, fresh: 34240, output: 2584 },
        { lane: 2, cached: 34880, fresh: 20096, output: 3473 },
      ],
      [{ lane: null, cached: 83968, fresh: 16000, output: 2429 }],
      [{ lane: null, cached: 99968, fresh: 2432, output: 151 }],
      [{ lane: null, cached: 102400, fresh: 1984, output: 241 }],
      [{ lane: null, cached: 104384, fresh: 4416, output: 643 }],
      [{ lane: null, cached: 108800, fresh: 2304, output: 373 }],
      [{ lane: null, cached: 111104, fresh: 7040, output: 593 }],
      [{ lane: null, cached: 118144, fresh: 4096, output: 590 }],
      [{ lane: null, cached: 122240, fresh: 7168, output: 298 }],
      [{ lane: null, cached: 129408, fresh: 4352, output: 608 }],
      [{ lane: null, cached: 133760, fresh: 960, output: 119 }],
      [{ lane: null, cached: 134720, fresh: 1344, output: 1914 }],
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
      [{ lane: null, cached: 204288, fresh: 2240, output: 1175 }],
      [{ lane: null, cached: 206528, fresh: 1472, output: 4877 }],
      [{ lane: null, cached: 208000, fresh: 4928, output: 841 }],
      [{ lane: null, cached: 212928, fresh: 2112, output: 765 }],
      [{ lane: null, cached: 215040, fresh: 1600, output: 2221 }],
      [{ lane: null, cached: 216640, fresh: 2880, output: 1100 }],
      [{ lane: null, cached: 219520, fresh: 1984, output: 2871 }],
      [{ lane: null, cached: 221504, fresh: 2880, output: 6179 }],
      [{ lane: null, cached: 224384, fresh: 5696, output: 628 }],
      [{ lane: null, cached: 230080, fresh: 1984, output: 1802 }],
      [{ lane: null, cached: 232064, fresh: 1600, output: 1486 }],
      [{ lane: null, cached: 233664, fresh: 2304, output: 98 }],
      [{ lane: null, cached: 118720, fresh: 116864, output: 570 }],
      [{ lane: null, cached: 235584, fresh: 1536, output: 235 }],
      [{ lane: null, cached: 237120, fresh: 1984, output: 335 }],
      [{ lane: null, cached: 239104, fresh: 1344, output: 444 }],
      [{ lane: null, cached: 240448, fresh: 1536, output: 89 }],
      [{ lane: null, cached: 241920, fresh: 128, output: 612 }],
      [{ lane: null, cached: 242048, fresh: 2176, output: 3613 }],
      [{ lane: null, cached: 244224, fresh: 2880, output: 3813 }],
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
      [{ lane: null, cached: 42304, fresh: 12416, output: 3725 }],
      [{ lane: null, cached: 54720, fresh: 2304, output: 460 }],
      [{ lane: null, cached: 57024, fresh: 1024, output: 996 }],
      [{ lane: null, cached: 58048, fresh: 19072, output: 4051 }],
      [{ lane: null, cached: 77120, fresh: 2048, output: 2634 }],
      [{ lane: null, cached: 79168, fresh: 11840, output: 2293 }],
      [{ lane: null, cached: 91008, fresh: 1600, output: 186 }],
      [{ lane: null, cached: 92608, fresh: 3520, output: 1640 }],
      [{ lane: null, cached: 96128, fresh: 2496, output: 783 }],
      [{ lane: null, cached: 98624, fresh: 4416, output: 1366 }],
      [{ lane: null, cached: 103040, fresh: 82560, output: 8523 }],
      [{ lane: null, cached: 185600, fresh: 3904, output: 1594 }],
      [{ lane: null, cached: 189504, fresh: 12736, output: 11565 }],
      [{ lane: null, cached: 202240, fresh: 1728, output: 3661 }],
      [{ lane: null, cached: 203968, fresh: 5376, output: 6746 }],
      [{ lane: null, cached: 209344, fresh: 7040, output: 2308 }],
      [{ lane: null, cached: 216384, fresh: 1600, output: 331 }],
      [{ lane: null, cached: 217984, fresh: 384, output: 147 }],
      [{ lane: null, cached: 218368, fresh: 256, output: 1121 }],
      [{ lane: null, cached: 218624, fresh: 1344, output: 107 }],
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
      [{ lane: null, cached: 237888, fresh: 1472, output: 276 }],
      [{ lane: null, cached: 239360, fresh: 1408, output: 1179 }],
      [{ lane: null, cached: 240768, fresh: 1472, output: 1229 }],
      [{ lane: null, cached: 242240, fresh: 1920, output: 10 }],
      [{ lane: null, cached: 243584, fresh: 64, output: 479 }],
      [{ lane: null, cached: 243648, fresh: 1536, output: 150 }],
      [{ lane: null, cached: 245184, fresh: 2624, output: 195 }],
      [{ lane: null, cached: 247808, fresh: 320, output: 457 }],
      [{ lane: null, cached: 248128, fresh: 1792, output: 174 }],
      [{ lane: null, cached: 249920, fresh: 2304, output: 524 }],
      [{ lane: null, cached: 62720, fresh: 12160, output: 165 }],
      [{ lane: null, cached: 74880, fresh: 3328, output: 318 }],
      [{ lane: null, cached: 78208, fresh: 1792, output: 247 }],
      [{ lane: null, cached: 80000, fresh: 2944, output: 1155 }],
      [{ lane: null, cached: 82944, fresh: 1984, output: 167 }],
      [{ lane: null, cached: 84928, fresh: 2176, output: 314 }],
      [{ lane: null, cached: 87104, fresh: 2560, output: 3242 }],
      [{ lane: null, cached: 89664, fresh: 2240, output: 440 }],
      [{ lane: null, cached: 91904, fresh: 1920, output: 239 }],
      [{ lane: null, cached: 93824, fresh: 2176, output: 427 }],
    ],
  },
];
