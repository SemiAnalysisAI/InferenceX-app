import { replaceClientSearch } from '@/lib/routing/client-navigation';
import { compareDeployments, deploymentKey, losslessTwin, runtimeKey } from './deployment';
import type { VideoPoint } from './metrics';
import { isLossy } from './optimizations';
import { RESULTS_HARDWARE } from './points';
import { leadPrecisionFirst, precisionOf } from './precision';
import { resultsPointKey } from './results-chart';
import { resultsClipGroups, type ResultsClipGroup, type ResultsClipSide } from './results-clips';

/** Ways the comparison stage shows its two clips; Wipe is the default and is omitted from the URL. */
export const STAGE_VIEWS = ['wipe', 'side', 'toggle', 'diff'] as const;
export type StageView = (typeof STAGE_VIEWS)[number];

export interface StageState {
  /** `promptKey` of the shown prompt; null or unknown shows the first prompt. */
  prompt: string | null;
  view: StageView;
  /** `resultsPointKey` of the chart point the stage plays; null or an undrawn point plays the default. */
  clip: string | null;
  /**
   * `StageOption.value` the subject is compared with, or an old link's hardware key
   * (`pairingValue`); null, or a value the subject does not offer, pairs it by `defaultPairing`.
   */
  vs: string | null;
  /** The two sides have exchanged places on the stage. */
  swap: boolean;
  /** The chart's Log Scale and High Contrast switches, kept as the inference page keeps `i_log` and `i_hc`. */
  log: boolean;
  hc: boolean;
  /** Line Labels and Framework Line Label, on by default and kept as `i_linelabel` and `i_frameworklabel`. */
  lineLabels: boolean;
  frameworkLabel: boolean;
}

/**
 * The stage's own URL keys (`v_`, as only VideoGenX has them) and the chart's display switches,
 * kept under the inference chart's keys. VideoDashboard's `commit` rewrites the results keys and
 * keeps these. An old link's `r_` key is read when the new one is absent.
 */
const STAGE_PARAMS = {
  prompt: ['v_prompt', 'r_prompt'],
  view: ['v_view', 'r_view'],
  clip: ['v_clip', 'r_clip'],
  vs: ['v_vs', 'r_vs'],
  swap: ['v_swap', 'r_swap'],
  log: ['i_log', 'r_log'],
  hc: ['i_hc', 'r_hc'],
  lineLabels: ['i_linelabel', 'r_linelabel'],
  frameworkLabel: ['i_frameworklabel', 'r_frameworklabel'],
} as const satisfies Record<keyof StageState, readonly [string, string]>;
const STAGE_KEYS: ReadonlySet<string> = new Set(Object.values(STAGE_PARAMS).flat());
export const isStageParam = (key: string) => STAGE_KEYS.has(key);

export function parseStage(search: string): StageState {
  const params = new URLSearchParams(search);
  const get = (field: keyof StageState) => {
    const [key, legacy] = STAGE_PARAMS[field];
    return params.get(key) ?? params.get(legacy);
  };
  const view = get('view');
  return {
    prompt: get('prompt') || null,
    view: STAGE_VIEWS.find((item) => item === view) ?? 'wipe',
    clip: get('clip') || null,
    vs: get('vs') || null,
    swap: get('swap') === '1',
    log: get('log') === '1',
    hc: get('hc') === '1',
    lineLabels: get('lineLabels') !== '0',
    frameworkLabel: get('frameworkLabel') !== '0',
  };
}

/** `search` with the stage keys replaced, an old link's `r_` stage keys dropped, and every other key kept. */
export function stageSearch(state: StageState, search: string): URLSearchParams {
  const params = new URLSearchParams(search);
  const values: Record<keyof StageState, string | null> = {
    prompt: state.prompt,
    view: state.view === 'wipe' ? null : state.view,
    clip: state.clip,
    vs: state.vs,
    swap: state.swap ? '1' : null,
    log: state.log ? '1' : null,
    hc: state.hc ? '1' : null,
    lineLabels: state.lineLabels ? null : '0',
    frameworkLabel: state.frameworkLabel ? null : '0',
  };
  for (const [field, value] of Object.entries(values) as [keyof StageState, string | null][]) {
    const [key, legacy] = STAGE_PARAMS[field];
    params.delete(legacy);
    if (value) params.set(key, value);
    else params.delete(key);
  }
  return params;
}

export function writeStage(state: StageState) {
  replaceClientSearch(stageSearch(state, window.location.search));
}

/** Element id of the stage and its transport, which a reveal scrolls into view. */
export const STAGE_ID = 'comparison-stage';

/** A prompt's URL id: its case id, with `~take` after the first take. */
export function promptKey(group: ResultsClipGroup): string {
  const caseId = [...group.clips.values()][0]?.record.caseId ?? '';
  return group.take > 1 ? `${caseId}~${group.take}` : caseId;
}

export const stagePrompt = (groups: readonly ResultsClipGroup[], key: string | null) =>
  groups.find((group) => promptKey(group) === key) ?? groups[0] ?? null;

/** The other side's group for the subject's prompt: the same generation, prompt, seed and take. */
export const pairedGroup = (groups: readonly ResultsClipGroup[], group: ResultsClipGroup | null) =>
  group ? groups.find((g) => g.key === group.key) : undefined;

export interface StageCandidate {
  point: VideoPoint;
  /** Undefined while its published read is in flight; null when there is none. */
  side: ResultsClipSide | null | undefined;
}

export interface StageSubject {
  point: VideoPoint;
  side: ResultsClipSide | null;
  groups: ResultsClipGroup[];
  pending: boolean;
}

/** Hardware the stage prefers, in order: B200 first, then the roster. */
export const SUBJECT_ORDER = ['b200', ...RESULTS_HARDWARE.filter((key) => key !== 'b200')];

export const stagePointKey = (point: VideoPoint) => resultsPointKey({ point });

/**
 * Stored cells may have published clips; a live named run is read from GitHub without media.
 * The chart draws the rest hollow. A stored cell without clips still gets the stage's empty state.
 */
export const mayHaveClips = (point: VideoPoint) => Boolean(point.publishedAt);

/**
 * The clip the stage plays. The chart point named by `clipKey` (`v_clip`) comes first. Then a
 * visible point of `namedRun` (the `?unofficialrun=` overlay), with or without media, so the run
 * the user loaded stays on the stage. Otherwise the B200 lead, else the first visible roster
 * hardware with a playable clip. A preferred side still loading holds its place, so the stage
 * does not jump once it arrives. Without any playable clip, scored clips are next, then the first
 * visible hardware, so its empty state stays in view.
 */
export function stageSubject(
  candidates: readonly StageCandidate[],
  namedRun?: string,
  clipKey?: string | null,
): StageSubject | null {
  const ordered = SUBJECT_ORDER.flatMap((key) =>
    candidates
      .filter((candidate) => candidate.point.hardwareKey === key)
      .map(({ point, side }) => ({
        point,
        side: side ?? null,
        groups: side ? resultsClipGroups([side]) : [],
        pending: side === undefined,
      })),
  );
  const picked = clipKey && ordered.find((subject) => stagePointKey(subject.point) === clipKey);
  if (picked) return picked;
  const named = ordered.filter((subject) => subject.point.runId === namedRun);
  const pool = named.length > 0 ? named : ordered;
  for (const subject of pool) {
    if (subject.pending) return subject;
    if (subject.groups.some((group) => [...group.clips.values()].some((clip) => clip.url)))
      return subject;
  }
  return pool.find((subject) => subject.groups.length > 0) ?? pool[0] ?? null;
}

/**
 * The order both Compare row selects list deployments in: `compareDeployments`, then precision,
 * then a lossless config before a lossy one.
 */
export const compareOffered = (a: VideoPoint, b: VideoPoint): number =>
  compareDeployments(a, b) ||
  leadPrecisionFirst(precisionOf(a), precisionOf(b)) ||
  Number(isLossy(a)) - Number(isLossy(b));

/** What the stage's second side shows, and the point it plays; null for the reference. */
export interface StageOption {
  /** `reference`, `twin`, or the `stagePointKey` of the deployment it plays. */
  value: string;
  kind: 'reference' | 'deployment' | 'twin';
  /** Null for the reference, and for a twin the subject's run does not have. */
  point: VideoPoint | null;
}

/**
 * What the subject can be compared with: its Diffusers reference (the default), for a lossy
 * subject its lossless twin from `deployments`, then every other deployment of `offered`, the
 * points the chart draws, and `own`, its official counterpart, when the chart does not draw it.
 */
export function stageOptions(
  subject: VideoPoint,
  offered: readonly VideoPoint[],
  deployments: readonly VideoPoint[],
  own: VideoPoint | null = null,
): StageOption[] {
  const others = new Map(
    [...offered, ...(own ? [own] : [])].map((point) => [stagePointKey(point), point]),
  );
  others.delete(stagePointKey(subject));
  return [
    { value: 'reference', kind: 'reference', point: null },
    ...(isLossy(subject)
      ? [{ value: 'twin', kind: 'twin' as const, point: losslessTwin(subject, deployments) }]
      : []),
    ...[...others]
      .toSorted(([, a], [, b]) => compareOffered(a, b))
      .map(([value, point]) => ({ value, kind: 'deployment' as const, point })),
  ];
}

/**
 * The official side a `namedRun` subject is read against: the official cell of the same
 * deployment and concurrency on its GPU, so a 4-GPU candidate meets production's 4 GPUs, else that
 * GPU's official stage opening. Null for an official subject.
 */
export function officialCounterpart(
  subject: VideoPoint,
  deployments: readonly VideoPoint[],
  openings: readonly VideoPoint[],
  namedRun?: string,
): VideoPoint | null {
  if (!namedRun || subject.runId !== namedRun) return null;
  const same = deployments.find(
    (p) =>
      p.runId !== namedRun &&
      p.hardwareKey === subject.hardwareKey &&
      p.concurrency === subject.concurrency &&
      deploymentKey(p) === deploymentKey(subject) &&
      mayHaveClips(p),
  );
  return same ?? openings.find((p) => p.hardwareKey === subject.hardwareKey) ?? null;
}

/**
 * The option a subject pairs with until the reader picks another: a lossy config's lossless twin,
 * an unofficial run's `officialCounterpart` (`own`), else the Diffusers reference.
 */
export const defaultPairing = (subject: VideoPoint, own: VideoPoint | null) =>
  isLossy(subject) ? 'twin' : own ? stagePointKey(own) : 'reference';

/**
 * `v_vs` as a `StageOption.value`. A link from before a pairing named a deployment holds a
 * hardware key: that hardware's opening, or `own` on the subject's hardware.
 */
export function pairingValue(
  vs: string | null,
  subject: VideoPoint,
  openings: readonly VideoPoint[],
  own: VideoPoint | null,
): string | null {
  if (vs === null) return null;
  const named =
    vs === subject.hardwareKey ? own : openings.find((point) => point.hardwareKey === vs);
  return named ? stagePointKey(named) : vs;
}

/**
 * `v_vs` once `subject` plays: a deployment the reader picked as the baseline stays the baseline,
 * so the next pick is read against it. A default pairing, the reference and a lossless twin
 * belong to their subject, and a subject is never its own baseline; those return to the default.
 */
export const nextPairing = (vs: string | null, baseline: string | null, subject: string) =>
  vs === null || vs === 'twin' || baseline === null || baseline === subject ? null : baseline;

/**
 * The pairing a phone opens with when the link names none and `defaultPairing` is the reference:
 * of the offered deployments on another hardware with the subject's workload, engine and GPU
 * count that may have clips, the one with the highest median latency. Null when there is none,
 * which keeps the reference.
 */
export function phonePairing(
  subject: VideoPoint,
  options: readonly StageOption[],
  hasClips: (point: VideoPoint) => boolean,
): string | null {
  const slowest = options
    .flatMap((option) => (option.kind === 'deployment' && option.point ? [option.point] : []))
    .filter(
      (point) =>
        point.hardwareKey !== subject.hardwareKey &&
        point.workload === subject.workload &&
        runtimeKey(point) === runtimeKey(subject) &&
        point.participating === subject.participating &&
        point.p50 !== null &&
        hasClips(point),
    )
    .toSorted((a, b) => b.p50! - a.p50!)[0];
  return slowest ? stagePointKey(slowest) : null;
}

/** The subject's speed against its pair, rounded to the two decimals the readout shows. */
export interface Speed {
  direction: 'faster' | 'slower' | 'same';
  times: string;
}

/**
 * Compares seconds per clip: a subject taking 10 s against a pair taking 28 s is 2.80× faster.
 * Null unless both times are positive, so a missing time never reads as a ratio.
 */
export function speedVs(subject: number | null, pair: number | null): Speed | null {
  if (subject === null || pair === null || !(subject > 0) || !(pair > 0)) return null;
  const times = (Math.max(subject, pair) / Math.min(subject, pair)).toFixed(2);
  return { direction: times === '1.00' ? 'same' : subject < pair ? 'faster' : 'slower', times };
}

/** Chart point keys of the stage's two sides; `baseline` is null for the reference. */
export interface StagePair {
  playing: string | null;
  baseline: string | null;
  /** First frames of the shown prompt by chart point key for read points; null when one has none. */
  posters: Readonly<Record<string, string | null>>;
  /** What plays for the shown prompt by chart point key, a web rendition where one exists. */
  media?: Readonly<Record<string, string | null>>;
  /** The shown prompt's case id and seed. */
  prompt?: { id: string; seed: number } | null;
}
