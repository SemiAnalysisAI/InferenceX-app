import {
  timelineRequest,
  type RequestTimeline,
  type TimelineLane,
  type TimelinePhase,
  type TimelineRequest,
} from './timeline-lanes';
import { CHART_WIDTH } from './timeline-layout';

/** With more requests in view, the bars of a row are too thin to tell apart. */
const MAX_SINGLE_BARS = CHART_WIDTH / 4;
/** Resolution of the paths, so that short pauses stay visible. */
const STEPS_PER_PX = 4;
const STEPS = CHART_WIDTH * STEPS_PER_PX;

/** The requests of a row in view, by start, or `null` if they are too many for single bars. */
export function requestsInView(
  data: RequestTimeline,
  phase: TimelinePhase,
  lanes: TimelineLane[],
  xOf: (ns: number) => number,
): TimelineRequest[] | null {
  const { credit, end } = data.columns;
  const requests: TimelineRequest[] = [];
  for (const lane of lanes) {
    for (let entry = lane.from; entry < lane.to; entry++) {
      if (xOf(end[entry]! - phase.originNs) < -2) continue;
      if (xOf(credit[entry]! - phase.originNs) > CHART_WIDTH + 2) continue;
      if (requests.length === MAX_SINGLE_BARS) return null;
      requests.push(timelineRequest(data, phase, lane, entry));
    }
  }
  return requests.sort((a, b) => a.start - b.start);
}

function cover(changes: Int32Array, left: number, right: number): void {
  const from = Math.max(0, Math.floor(left * STEPS_PER_PX));
  const to = Math.min(STEPS, Math.ceil(right * STEPS_PER_PX));
  if (from >= to) return;
  changes[from]! += 1;
  changes[to]! -= 1;
}

/** SVG paths along the time a row had requests running, and the rest of the time any waited. */
export function busyPaths(
  { columns: { credit, start, end } }: RequestTimeline,
  { originNs }: TimelinePhase,
  lanes: TimelineLane[],
  xOf: (ns: number) => number,
): { running: string; waiting: string } {
  const runningChanges = new Int32Array(STEPS + 1);
  const waitingChanges = new Int32Array(STEPS + 1);
  for (const lane of lanes) {
    for (let entry = lane.from; entry < lane.to; entry++) {
      const left = xOf(start[entry]! - originNs);
      cover(waitingChanges, xOf(credit[entry]! - originNs), left);
      cover(runningChanges, left, Math.max(xOf(end[entry]! - originNs), left + 1));
    }
  }
  const paths = { running: '', waiting: '' };
  let drawn: keyof typeof paths | null = null;
  let running = 0;
  let waiting = 0;
  for (let step = 0; step <= STEPS; step++) {
    running += runningChanges[step]!;
    waiting += waitingChanges[step]!;
    const next = running > 0 ? 'running' : waiting > 0 ? 'waiting' : null;
    if (next === drawn) continue;
    if (drawn) paths[drawn] += `H${step / STEPS_PER_PX}`;
    if (next) paths[next] += `M${step / STEPS_PER_PX} 0`;
    drawn = next;
  }
  return paths;
}

/** The request on top at a position of a row, which is the running one that started last. */
export function requestAt(
  data: RequestTimeline,
  phase: TimelinePhase,
  lanes: TimelineLane[],
  xOf: (ns: number) => number,
  x: number,
  slack = 0,
): TimelineRequest | null {
  const { start, end } = data.columns;
  let top: { lane: TimelineLane; entry: number } | null = null;
  for (const lane of lanes) {
    for (let entry = lane.from; entry < lane.to; entry++) {
      const left = xOf(start[entry]! - phase.originNs);
      if (left - slack > x) break;
      const right = Math.max(xOf(end[entry]! - phase.originNs), left + 1);
      if (right + slack < x) continue;
      if (!top || start[entry]! >= start[top.entry]!) top = { lane, entry };
    }
  }
  if (top) return timelineRequest(data, phase, top.lane, top.entry);
  // The painted path is up to one step longer than the requests.
  return slack ? null : requestAt(data, phase, lanes, xOf, x, 1 / STEPS_PER_PX);
}
