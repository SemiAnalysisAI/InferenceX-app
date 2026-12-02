import { at, entries, number, rows, text } from './bundle';
import type { ServingCell } from './serving';

export interface TimeSplit {
  /** The warmup clip, submit to downloaded media; null when the receipt has no warmup record. */
  firstSeconds: number | null;
  /** Median over the valid measured clips on that same boundary. */
  steadySeconds: number | null;
  /** How much longer the first clip took than the steady median, as a fraction of the median. */
  firstOverSteady: number | null;
  /** Client-measured medians over the valid measured clips, in request order. */
  client: { accepted: number; engine: number; download: number } | null;
  /** The engine's own stage medians, longest first; null when the run recorded none. */
  stages: { name: string; seconds: number }[] | null;
  /** The engine wait no stage covers; null without stages or when the stages exceed the wait. */
  unstagedSeconds: number | null;
  /** Why the bundle has no stages, as it recorded it; null for a receipt from before it could say. */
  stagesUnavailable: string | null;
  /** Server entry point to the launcher's ready marker; null unless both were recorded. */
  startupSeconds: number | null;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = values.toSorted((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Each clip's seconds from one boundary to the next; none unless both boundaries are complete. */
const between = (from: number[], to: number[]) =>
  from.length === to.length ? to.map((end, index) => end - from[index]) : [];

/**
 * Where a deployment's clip time goes and what its first clip after load cost. Each figure is read
 * from the bundle's `time_breakdown` and, on receipts from before that block, from the run records
 * the block is built from. Engine stages and server start exist only in the block: without it they
 * are null, never estimated.
 */
export function timeSplit(cell: Pick<ServingCell, 'cell' | 'run'>): TimeSplit {
  const block = at(cell.cell, 'metrics', 'time_breakdown');
  const records = rows(at(cell.run, 'records'));
  const valid = records.filter(
    (record) =>
      at(record, 'phase') === 'measurement' &&
      at(record, 'status') === 'succeeded' &&
      at(record, 'media', 'valid') === true,
  );
  const seconds = (key: string) => {
    const values = valid.flatMap((record) => number(at(record, key)) ?? []);
    // A valid clip without the boundary leaves no median rather than one over the rest.
    return values.length === valid.length ? values : [];
  };
  const accepted = seconds('submit_to_accepted_seconds');
  const terminal = seconds('submit_to_terminal_seconds');
  const media = seconds('submit_to_media_seconds');
  const figure = (group: string, key: string, recorded: number | null) =>
    number(at(block, group, key)) ?? recorded;

  const toAccepted = figure(
    'client_measured',
    'submit_to_accepted_median_seconds',
    median(accepted),
  );
  const engine = figure(
    'client_measured',
    'accepted_to_terminal_median_seconds',
    median(between(accepted, terminal)),
  );
  const download = figure(
    'client_measured',
    'terminal_to_media_median_seconds',
    median(between(terminal, media)),
  );
  // The warmup record's `latency_seconds` also counts client-side validation, so both sides of the
  // comparison use submit to downloaded media.
  const first = figure(
    'cold_start',
    'first_request_submit_to_media_seconds',
    number(
      at(
        records.find((record) => at(record, 'phase') === 'warmup') ?? null,
        'submit_to_media_seconds',
      ),
    ),
  );
  const steady = figure('cold_start', 'steady_submit_to_media_median_seconds', median(media));
  const stages = entries(at(block, 'engine_reported', 'stage_median_seconds'))
    .flatMap(([name, value]) => {
      const stageSeconds = number(value);
      return stageSeconds === null ? [] : [{ name, seconds: stageSeconds }];
    })
    .toSorted((a, b) => b.seconds - a.seconds);
  const unstaged =
    engine === null ? null : engine - stages.reduce((sum, stage) => sum + stage.seconds, 0);
  const startup =
    (Date.parse(text(at(block, 'cold_start', 'launcher_ready_at'))) -
      Date.parse(text(at(block, 'cold_start', 'server_entry_started_at')))) /
    1000;
  return {
    firstSeconds: first,
    steadySeconds: steady,
    firstOverSteady: first === null || steady === null || steady <= 0 ? null : first / steady - 1,
    client:
      toAccepted === null || engine === null || download === null
        ? null
        : { accepted: toAccepted, engine, download },
    stages: stages.length > 0 ? stages : null,
    unstagedSeconds: stages.length > 0 && unstaged !== null && unstaged > 0 ? unstaged : null,
    stagesUnavailable: text(at(block, 'engine_reported', 'unavailable_reason')) || null,
    startupSeconds: startup >= 0 ? startup : null,
  };
}
