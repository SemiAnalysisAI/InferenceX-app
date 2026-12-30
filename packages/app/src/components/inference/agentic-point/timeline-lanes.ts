import type { RequestRecord } from '@semianalysisai/inferencex-db/etl/compute-request-timeline';

import type { StagePhase } from './phase-slice';

/** Names the stored copies of the response. Raise it when the response changes. */
export const TIMELINE_LANES_VERSION = 1;

/**
 * The requests one client worker sent for one replay of a conversation, by start. They are the
 * entries `from` to `to` of every column.
 */
export interface TimelineLane {
  cid: string;
  ri?: number;
  wid: string;
  ad: number;
  from: number;
  to: number;
  firstStart: number;
}

/** One array per request field, in ns from the start of the run. No value is -1 or NaN. */
interface TimelineColumns {
  turn: Int32Array;
  outer: Int32Array;
  inner: Int32Array;
  phase: Uint8Array;
  cancelled: Uint8Array;
  credit: Float64Array;
  start: Float64Array;
  end: Float64Array;
  ttftMs: Float64Array;
  isl: Int32Array;
  osl: Int32Array;
}

export interface TimelinePhase {
  lanes: TimelineLane[];
  count: number;
  /** Start of the phase. Its requests are shown relative to it. */
  originNs: number;
}

export interface RequestTimeline {
  count: number;
  hasWarmup: boolean;
  phaseNames: string[];
  columns: TimelineColumns;
  phases: Record<StagePhase, TimelinePhase>;
}

/** A request as the timeline draws it, in ns from the start of the shown phase. */
export type TimelineRequest = Omit<RequestRecord, 'ack' | 'tpotMs' | 'srcTrace' | 'srcKind'>;

const LANE_FIELDS = ['cid', 'replay', 'worker', 'depth', 'count'] as const;
/** `true`: sent as the difference to the previous request of the lane, which is mostly small. */
const REQUEST_FIELDS = {
  turn: true,
  outer: true,
  inner: true,
  phase: false,
  cancelled: false,
  start: true,
  wait: false,
  duration: false,
  ttft: false,
  isl: true,
  osl: false,
};
type RequestField = keyof typeof REQUEST_FIELDS;

/**
 * The response. Times are whole microseconds, `wait` is credit to start and `duration` start to
 * end. Fields that can be missing are one higher than their value, and 0 when missing.
 */
export interface TimelineLanesWire {
  cids: string[];
  workers: string[];
  phases: string[];
  lanes: Record<(typeof LANE_FIELDS)[number], number[]>;
  requests: Record<RequestField, number[]>;
}

const toUs = (ns: number) => Math.round(ns / 1000);
const orZero = (value: number | null | undefined) => (typeof value === 'number' ? value + 1 : 0);

function dictionary() {
  const values: string[] = [];
  const indices = new Map<string, number>();
  const indexOf = (value: string): number => {
    let index = indices.get(value);
    if (index === undefined) {
      index = values.length;
      values.push(value);
      indices.set(value, index);
    }
    return index;
  };
  return { values, indexOf };
}

/**
 * Collects the `count` requests of a run, added by start, and writes them lane by lane. Replays of
 * one conversation follow each other, so gzip finds their repeated turns and token counts.
 */
export function createTimelineLanesEncoder(count: number) {
  const cids = dictionary();
  const workers = dictionary();
  const phases = dictionary();
  const lanes: Record<(typeof LANE_FIELDS)[number], number>[] = [];
  const lanesByCid = new Map<number, Map<number, number>>();
  const laneOf = new Uint32Array(count);
  const columns = {
    turn: new Uint32Array(count),
    outer: new Uint32Array(count),
    inner: new Uint32Array(count),
    phase: new Uint8Array(count),
    cancelled: new Uint8Array(count),
    start: new Float64Array(count),
    wait: new Float64Array(count),
    duration: new Float64Array(count),
    ttft: new Float64Array(count),
    isl: new Uint32Array(count),
    osl: new Uint32Array(count),
  };
  let added = 0;

  const laneIndex = (request: RequestRecord): number => {
    const cid = cids.indexOf(request.cid);
    const worker = workers.indexOf(request.wid);
    const replay = orZero(request.ri);
    let replays = lanesByCid.get(cid);
    if (!replays) {
      replays = new Map();
      lanesByCid.set(cid, replays);
    }
    const key = replay * 2 ** 20 + worker;
    let lane = replays.get(key);
    if (lane === undefined) {
      lane = lanes.length;
      lanes.push({ cid, replay, worker, depth: request.ad, count: 0 });
      replays.set(key, lane);
    }
    return lane;
  };

  const add = (request: RequestRecord): void => {
    const lane = laneIndex(request);
    lanes[lane]!.count += 1;
    laneOf[added] = lane;
    const start = toUs(request.start);
    columns.turn[added] = request.ti;
    columns.outer[added] = orZero(request.srcOuter);
    columns.inner[added] = orZero(request.srcInner);
    columns.phase[added] = phases.indexOf(request.phase);
    columns.cancelled[added] = request.cancelled ? 1 : 0;
    columns.start[added] = start;
    columns.wait[added] = start - toUs(request.credit);
    columns.duration[added] = toUs(request.end) - start;
    columns.ttft[added] = orZero(request.ttftMs === null ? null : toUs(request.ttftMs * 1e6));
    columns.isl[added] = orZero(request.isl);
    columns.osl[added] = orZero(request.osl);
    added += 1;
  };

  function* json(): Generator<string> {
    const sorted = lanes
      .map((lane, index) => ({ ...lane, index }))
      .toSorted((a, b) => a.cid - b.cid || a.replay - b.replay || a.worker - b.worker);
    const nextEntry = new Uint32Array(lanes.length);
    let entries = 0;
    for (const lane of sorted) {
      nextEntry[lane.index] = entries;
      entries += lane.count;
    }
    const order = new Uint32Array(added);
    for (let request = 0; request < added; request++) {
      order[nextEntry[laneOf[request]!]++] = request;
    }

    const dictionaries = { cids: cids.values, workers: workers.values, phases: phases.values };
    yield `${JSON.stringify(dictionaries).slice(0, -1)},"lanes":{`;
    yield LANE_FIELDS.map(
      (field) => `"${field}":[${sorted.map((lane) => lane[field]).join(',')}]`,
    ).join(',');
    yield '},"requests":{';
    const values = new Float64Array(added);
    let separator = '';
    for (const [field, stepped] of Object.entries(REQUEST_FIELDS)) {
      const column = columns[field as RequestField];
      let entry = 0;
      for (const lane of sorted) {
        let previous = 0;
        for (const end = entry + lane.count; entry < end; entry++) {
          const value = column[order[entry]!]!;
          values[entry] = value - previous;
          if (stepped) previous = value;
        }
      }
      yield `${separator}"${field}":[${values.join(',')}]`;
      separator = ',';
    }
    yield '}}';
  }

  return { add, json };
}

function splitPhases(
  lanes: TimelineLane[],
  { start, phase }: TimelineColumns,
  profiling: number,
): Pick<RequestTimeline, 'hasWarmup' | 'phases'> {
  let hasWarmup = false;
  let boundary = Number.POSITIVE_INFINITY;
  for (let entry = 0; entry < phase.length; entry++) {
    if (phase[entry] !== profiling) hasWarmup = true;
    else if (start[entry]! < boundary) boundary = start[entry]!;
  }
  if (!hasWarmup || boundary === Number.POSITIVE_INFINITY) {
    const all = { lanes, count: start.length, originNs: 0 };
    return { hasWarmup, phases: { warmup: all, profiling: all } };
  }

  const phases = {
    warmup: { lanes: [] as TimelineLane[], count: 0, originNs: 0 },
    profiling: { lanes: [] as TimelineLane[], count: 0, originNs: boundary },
  };
  const add = (target: TimelinePhase, lane: TimelineLane, from: number, to: number) => {
    if (from === to) return;
    target.lanes.push({ ...lane, from, to, firstStart: start[from]! });
    target.count += to - from;
  };
  for (const lane of lanes) {
    let split = lane.from;
    while (split < lane.to && start[split]! < boundary) split++;
    add(phases.warmup, lane, lane.from, split);
    add(phases.profiling, lane, split, lane.to);
  }
  return { hasWarmup, phases };
}

export function decodeTimelineLanes(wire: TimelineLanesWire): RequestTimeline {
  const { requests } = wire;
  const count = requests.start.length;
  const columns: TimelineColumns = {
    turn: new Int32Array(count),
    outer: new Int32Array(count),
    inner: new Int32Array(count),
    phase: new Uint8Array(requests.phase),
    cancelled: new Uint8Array(requests.cancelled),
    credit: new Float64Array(count),
    start: new Float64Array(count),
    end: new Float64Array(count),
    ttftMs: new Float64Array(count),
    isl: new Int32Array(count),
    osl: new Int32Array(count),
  };
  const lanes: TimelineLane[] = [];
  let entry = 0;
  for (const [index, cid] of wire.lanes.cid.entries()) {
    const replay = wire.lanes.replay[index]!;
    const from = entry;
    const to = from + wire.lanes.count[index]!;
    let turn = 0;
    let outer = -1;
    let inner = -1;
    let start = 0;
    let isl = -1;
    for (; entry < to; entry++) {
      turn += requests.turn[entry]!;
      outer += requests.outer[entry]!;
      inner += requests.inner[entry]!;
      start += requests.start[entry]!;
      isl += requests.isl[entry]!;
      columns.turn[entry] = turn;
      columns.outer[entry] = outer;
      columns.inner[entry] = inner;
      columns.start[entry] = start * 1000;
      columns.credit[entry] = (start - requests.wait[entry]!) * 1000;
      columns.end[entry] = (start + requests.duration[entry]!) * 1000;
      const ttft = requests.ttft[entry]!;
      columns.ttftMs[entry] = ttft > 0 ? (ttft - 1) / 1000 : Number.NaN;
      columns.isl[entry] = isl;
      columns.osl[entry] = requests.osl[entry]! - 1;
    }
    lanes.push({
      cid: wire.cids[cid]!,
      ri: replay > 0 ? replay - 1 : undefined,
      wid: wire.workers[wire.lanes.worker[index]!]!,
      ad: wire.lanes.depth[index]!,
      from,
      to,
      firstStart: columns.start[from]!,
    });
  }
  return {
    count,
    phaseNames: wire.phases,
    columns,
    ...splitPhases(lanes, columns, wire.phases.indexOf('profiling')),
  };
}

const known = (value: number): number | null => (value >= 0 ? value : null);

export function timelineRequest(
  { columns, phaseNames }: RequestTimeline,
  { originNs }: TimelinePhase,
  { cid, ri, wid, ad }: TimelineLane,
  entry: number,
): TimelineRequest {
  return {
    cid,
    ri,
    wid,
    ad,
    ti: columns.turn[entry]!,
    srcOuter: known(columns.outer[entry]!) ?? undefined,
    srcInner: known(columns.inner[entry]!) ?? undefined,
    phase: phaseNames[columns.phase[entry]!]!,
    cancelled: columns.cancelled[entry] === 1,
    credit: columns.credit[entry]! - originNs,
    start: columns.start[entry]! - originNs,
    end: columns.end[entry]! - originNs,
    ttftMs: known(columns.ttftMs[entry]!),
    isl: known(columns.isl[entry]!),
    osl: known(columns.osl[entry]!),
  };
}
