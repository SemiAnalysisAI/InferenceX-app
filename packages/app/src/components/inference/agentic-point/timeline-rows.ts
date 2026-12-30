import { localePath, type Locale } from '@/lib/i18n/i18n';
import { AGENTX_ROUTE } from '@/lib/routing/dashboard-routes';

import type { SortedRequestTimes } from './timeline-cursor-stats';
import type { RequestTimeline, TimelineLane, TimelineRequest } from './timeline-lanes';

export type RowMode = 'conversation' | 'worker';

export function datasetConvId(cid: string): string {
  const i = cid.indexOf('::');
  return i === -1 ? cid : cid.slice(0, i);
}

export function subagentIdOf(cid: string): string | null {
  const i = cid.indexOf('::sa:');
  if (i === -1) return null;
  const raw = cid.slice(i + '::sa:'.length);
  const colon = raw.indexOf(':');
  return colon === -1 ? raw : raw.slice(0, colon);
}

export function conversationHref(
  datasetSlug: string,
  req: TimelineRequest,
  locale: Locale = 'en',
): string {
  const convId = datasetConvId(req.cid);
  const params = new URLSearchParams({ turn: String(req.ti) });
  if (typeof req.srcOuter === 'number' && Number.isInteger(req.srcOuter) && req.srcOuter >= 0) {
    params.set('raw', String(req.srcOuter));
    if (typeof req.srcInner === 'number' && Number.isInteger(req.srcInner) && req.srcInner >= 0) {
      params.set('inner', String(req.srcInner));
    }
  }
  const sa = subagentIdOf(req.cid);
  if (sa && !params.has('inner')) params.set('sa', sa);
  return localePath(
    `${AGENTX_ROUTE.path}/${datasetSlug}/conversations/${encodeURIComponent(convId)}?${params.toString()}`,
    locale,
  );
}

export function requestSourceLabel(req: TimelineRequest, locale: Locale = 'en'): string {
  if (typeof req.srcOuter === 'number') {
    if (typeof req.srcInner === 'number')
      return locale === 'zh'
        ? `原始记录 ${req.srcOuter} / 子项 ${req.srcInner}`
        : `raw ${req.srcOuter} / child ${req.srcInner}`;
    return locale === 'zh' ? `原始记录 ${req.srcOuter}` : `raw ${req.srcOuter}`;
  }
  return locale === 'zh' ? `回放轮次 ${req.ti + 1}` : `replay turn ${req.ti + 1}`;
}

export interface RequestIdleStats {
  idleNs: number;
  spanNs: number;
}

export function requestIdleStats({
  starts,
  ends,
}: Pick<SortedRequestTimes, 'starts' | 'ends'>): RequestIdleStats {
  if (starts.length === 0) return { idleNs: 0, spanNs: 0 };
  let idleNs = 0;
  // The pause before starts[i] begins once the i requests that started earlier have all ended.
  for (let i = 1; i < starts.length; i++) idleNs += Math.max(0, starts[i]! - ends[i - 1]!);
  return { idleNs, spanNs: ends[starts.length - 1]! - starts[0]! };
}

const ROW_COLORS = [
  '#3b82f6',
  '#ef4444',
  '#10b981',
  '#f59e0b',
  '#a855f7',
  '#06b6d4',
  '#f97316',
  '#84cc16',
  '#ec4899',
  '#14b8a6',
  '#8b5cf6',
  '#eab308',
];

export type RowKind = 'parent' | 'worker' | 'subagent' | 'stream' | 'aux';

export interface RequestTimelineRow {
  key: string;
  label: string;
  color: string;
  lanes: TimelineLane[];
  requestCount: number;
  depth: number;
  kind: RowKind;
  streamCount?: number;
  parentRowKey?: string;
  auxCount?: number;
}

export function splitTimelineCid(cid: string): {
  parent: string;
  subagentBase: string | null;
  stream: number | null;
  aux: string | null;
} {
  const sep = cid.indexOf('::sa:');
  if (sep === -1) {
    const auxSep = cid.indexOf('::aux:');
    if (auxSep !== -1) {
      return {
        parent: cid.slice(0, auxSep),
        subagentBase: null,
        stream: null,
        aux: cid.slice(auxSep + '::aux:'.length),
      };
    }
    return { parent: cid, subagentBase: null, stream: null, aux: null };
  }
  const parent = cid.slice(0, sep);
  const raw = cid.slice(sep + 5);
  const auxMatch = /^(?<base>[^:]+):aux:(?<aux>.+)$/.exec(raw);
  if (auxMatch) {
    return {
      parent,
      subagentBase: auxMatch.groups!.base!,
      stream: null,
      aux: auxMatch.groups!.aux!,
    };
  }
  const m = /^(?<base>.*):s(?<stream>\d+)$/.exec(raw);
  if (m) return { parent, subagentBase: m[1]!, stream: Number(m[2]), aux: null };
  return { parent, subagentBase: raw, stream: null, aux: null };
}

export function conversationReplayKey({ cid, ri }: Pick<TimelineLane, 'cid' | 'ri'>): string {
  const parent = splitTimelineCid(cid).parent;
  return ri === undefined ? parent : `${parent}::replay-lane:${ri}`;
}

function lanesIn<K>(rows: Map<K, TimelineLane[]>, key: K): TimelineLane[] {
  let lanes = rows.get(key);
  if (!lanes) {
    lanes = [];
    rows.set(key, lanes);
  }
  return lanes;
}

const firstStartOf = (lanes: TimelineLane[]): number =>
  lanes.reduce((first, lane) => Math.min(first, lane.firstStart), Number.POSITIVE_INFINITY);

const byFirstStart = (a: [string, TimelineLane[]], b: [string, TimelineLane[]]): number =>
  firstStartOf(a[1]) - firstStartOf(b[1]);

const countRequests = (lanes: TimelineLane[]): number =>
  lanes.reduce((count, lane) => count + lane.to - lane.from, 0);

export function computeStableRowIndex(
  { warmup, profiling }: RequestTimeline['phases'],
  mode: RowMode,
): Map<string, number> {
  const firstStart = new Map<string, number>();
  const keysIn = (lanes: TimelineLane[]): Set<string> => {
    const keys = new Set<string>();
    for (const lane of lanes) {
      const key = mode === 'conversation' ? conversationReplayKey(lane) : lane.wid;
      const current = firstStart.get(key);
      if (current === undefined || lane.firstStart < current) firstStart.set(key, lane.firstStart);
      keys.add(key);
    }
    return keys;
  };
  const inWarmup = keysIn(warmup.lanes);
  const inProfiling = keysIn(profiling.lanes);
  const spansBoth = (key: string) => inProfiling.has(key) && inWarmup.has(key);
  const keys = [...firstStart.keys()].toSorted(
    (a, b) =>
      Number(spansBoth(b)) - Number(spansBoth(a)) ||
      firstStart.get(a)! - firstStart.get(b)! ||
      (a < b ? -1 : a > b ? 1 : 0),
  );
  const index = new Map<string, number>();
  keys.forEach((key, i) => index.set(key, i));
  return index;
}

export function buildRequestTimelineRows(
  lanes: TimelineLane[],
  mode: RowMode,
  expandedSubagents: ReadonlySet<string>,
  index: ReadonlyMap<string, number>,
  locale: Locale = 'en',
): RequestTimelineRow[] {
  const colorFor = (key: string) =>
    ROW_COLORS[
      (((index.get(key) ?? 0) % ROW_COLORS.length) + ROW_COLORS.length) % ROW_COLORS.length
    ]!;
  const orderOf = (key: string) => index.get(key) ?? Number.POSITIVE_INFINITY;
  if (mode !== 'conversation') {
    const workers = new Map<string, TimelineLane[]>();
    for (const lane of lanes) lanesIn(workers, lane.wid).push(lane);
    return [...workers]
      .toSorted(([a], [b]) => orderOf(a) - orderOf(b))
      .map(([key, workerLanes]) => ({
        key,
        label: shortenWid(key),
        color: colorFor(key),
        lanes: workerLanes,
        requestCount: countRequests(workerLanes),
        depth: 0,
        kind: 'worker',
      }));
  }

  interface SubagentLanes {
    streams: Map<number | null, TimelineLane[]>;
    aux: Map<string, TimelineLane[]>;
  }
  interface Tree {
    groupKey: string;
    parentCid: string;
    replayIndex?: number;
    parentLanes: TimelineLane[];
    parentAux: Map<string, TimelineLane[]>;
    subagents: Map<string, SubagentLanes>;
  }
  const trees = new Map<string, Tree>();
  for (const lane of lanes) {
    const { parent, subagentBase, stream, aux } = splitTimelineCid(lane.cid);
    const groupKey = conversationReplayKey(lane);
    let tree = trees.get(groupKey);
    if (!tree) {
      tree = {
        groupKey,
        parentCid: parent,
        replayIndex: lane.ri,
        parentLanes: [],
        parentAux: new Map(),
        subagents: new Map(),
      };
      trees.set(groupKey, tree);
    }
    if (subagentBase === null) {
      (aux === null ? tree.parentLanes : lanesIn(tree.parentAux, aux)).push(lane);
      continue;
    }
    let subagent = tree.subagents.get(subagentBase);
    if (!subagent) {
      subagent = { streams: new Map(), aux: new Map() };
      tree.subagents.set(subagentBase, subagent);
    }
    (aux === null ? lanesIn(subagent.streams, stream) : lanesIn(subagent.aux, aux)).push(lane);
  }

  const sortedTrees = [...trees.values()].toSorted(
    (a, b) => orderOf(a.groupKey) - orderOf(b.groupKey),
  );
  const rows: RequestTimelineRow[] = [];
  for (const tree of sortedTrees) {
    const color = colorFor(tree.groupKey);
    const parentRowKey = tree.parentLanes.length > 0 ? tree.groupKey : `__parent_${tree.groupKey}`;
    const replayLabel =
      tree.replayIndex === undefined
        ? tree.parentCid
        : `${tree.parentCid} · ${locale === 'zh' ? '重放' : 'replay'} ${tree.replayIndex + 1}`;
    rows.push({
      key: parentRowKey,
      label: replayLabel,
      color,
      lanes: tree.parentLanes,
      requestCount: countRequests(tree.parentLanes),
      depth: 0,
      kind: 'parent',
    });

    for (const [auxId, auxLanes] of [...tree.parentAux].toSorted(byFirstStart)) {
      rows.push({
        key: `${tree.groupKey}::aux:${auxId}`,
        label: `aux ${auxId} · ${locale === 'zh' ? '并行' : 'parallel'}`,
        color,
        lanes: auxLanes,
        requestCount: countRequests(auxLanes),
        depth: 1,
        kind: 'aux',
        parentRowKey,
      });
    }

    const subagentStart = ({ streams, aux }: SubagentLanes) =>
      firstStartOf([...streams.values(), ...aux.values()].flat());
    const subagentEntries = [...tree.subagents].toSorted(
      (a, b) => subagentStart(a[1]) - subagentStart(b[1]),
    );
    for (const [saBase, subagent] of subagentEntries) {
      const subagentKey = `${tree.groupKey}::sa:${saBase}`;
      const streamLanes = [...subagent.streams.values()].flat();
      const streamCount = subagent.streams.size;
      rows.push({
        key: subagentKey,
        label: `↳ ${formatSubagentLabel(saBase, locale)}`,
        color,
        lanes: streamLanes,
        requestCount: countRequests(streamLanes),
        depth: 1,
        kind: 'subagent',
        streamCount,
        auxCount: subagent.aux.size,
      });

      if (streamCount > 1 && expandedSubagents.has(subagentKey)) {
        const streamEntries = [...subagent.streams].toSorted((a, b) => {
          const ai = a[0] ?? -1;
          const bi = b[0] ?? -1;
          return ai - bi;
        });
        for (const [streamIdx, lanesOfStream] of streamEntries) {
          rows.push({
            key: `${subagentKey}:s${streamIdx ?? '∅'}`,
            label: `${locale === 'zh' ? '流' : 'stream'} ${streamIdx ?? '∅'}`,
            color,
            lanes: lanesOfStream,
            requestCount: countRequests(lanesOfStream),
            depth: 2,
            kind: 'stream',
            parentRowKey: subagentKey,
          });
        }
      }

      for (const [auxId, auxLanes] of [...subagent.aux].toSorted(byFirstStart)) {
        rows.push({
          key: `${subagentKey}:aux:${auxId}`,
          label: `aux ${auxId} · ${locale === 'zh' ? '并行' : 'parallel'}`,
          color,
          lanes: auxLanes,
          requestCount: countRequests(auxLanes),
          depth: 2,
          kind: 'aux',
          parentRowKey: subagentKey,
        });
      }
    }
  }
  return rows;
}

export function formatSubagentLabel(raw: string, _locale: Locale): string {
  const m = /^subagent_(?<index>\d+)_(?<hash>[0-9a-f]+)$/iu.exec(raw);
  if (!m) return raw;
  return `subagent ${m[1]} · ${m[2]!.slice(0, 4)}`;
}

export function shortenWid(wid: string): string {
  return wid.replace(/^worker_/, 'w_').slice(0, 12);
}
