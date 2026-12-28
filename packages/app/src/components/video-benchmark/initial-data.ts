import type {
  VideoHistoryEntry,
  VideoHistoryObservation,
  VideoHistoryPage,
  VideoHistorySource,
} from './history';
import type { ResultsState } from './results';
import type { ResultsClipSide } from './results-clips';
import type { VideoPoint } from './metrics';

export const videoClipSourceKey = (point: Pick<VideoPoint, 'runId' | 'artifactId' | 'id'>) =>
  JSON.stringify([point.runId, point.artifactId, point.id]);

export interface VideoHistoryData {
  pages: VideoHistoryPage[];
  replay: boolean;
}

export interface VideoInitialData {
  state: ResultsState;
  history: VideoHistoryData | null;
  sides: Record<string, ResultsClipSide | null>;
}

/** History pages whose observations are `Observation`. */
type PagesOf<Observation> = (Omit<VideoHistoryPage, 'entries'> & {
  entries: (Omit<VideoHistoryEntry, 'sources'> & {
    sources: (Omit<VideoHistorySource, 'observations'> & { observations: Observation[] })[];
  })[];
})[];

const mapObservations = <From, To>(
  pages: PagesOf<From>,
  convert: (observation: From) => To,
): PagesOf<To> =>
  pages.map((page) => ({
    ...page,
    entries: page.entries.map((entry) => ({
      ...entry,
      sources: entry.sources.map((source) => ({
        ...source,
        observations: source.observations.map(convert),
      })),
    })),
  }));

/**
 * `VideoInitialData` as the document carries it. A workload key holds every prompt of its plan and
 * most results share one, so each key is sent once and named by its position.
 */
export interface VideoPageSeed {
  state: ResultsState;
  workloadKeys: (string | null)[];
  history: {
    pages: PagesOf<Omit<VideoHistoryObservation, 'workloadKey'> & { workloadKey: number }>;
    replay: boolean;
  } | null;
  sides: Record<
    string,
    (Omit<ResultsClipSide, 'generationKey'> & { generationKey: number }) | null
  >;
}

export function packInitialData({ state, history, sides }: VideoInitialData): VideoPageSeed {
  const positions = new Map<string | null, number>();
  const position = (key: string | null) => {
    const held = positions.get(key) ?? positions.size;
    positions.set(key, held);
    return held;
  };
  const packed = {
    state,
    history: history && {
      ...history,
      pages: mapObservations(history.pages, (observation) => ({
        ...observation,
        workloadKey: position(observation.workloadKey ?? null),
      })),
    },
    sides: Object.fromEntries(
      Object.entries(sides).map(([key, side]) => [
        key,
        side && { ...side, generationKey: position(side.generationKey) },
      ]),
    ),
  };
  return { ...packed, workloadKeys: [...positions.keys()] };
}

export const unpackInitialData = ({
  state,
  workloadKeys,
  history,
  sides,
}: VideoPageSeed): VideoInitialData => ({
  state,
  history: history && {
    ...history,
    pages: mapObservations(history.pages, (observation) => ({
      ...observation,
      workloadKey: workloadKeys[observation.workloadKey],
    })),
  },
  sides: Object.fromEntries(
    Object.entries(sides).map(([key, side]) => [
      key,
      side && { ...side, generationKey: workloadKeys[side.generationKey] ?? '' },
    ]),
  ),
});

/** Whether a request's User-Agent names a phone: the server's guess of the viewport. */
export const phoneUserAgent = (userAgent: string | null | undefined) =>
  /\bMobi/u.test(userAgent ?? '');
