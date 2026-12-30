import type { CaseRecord } from './compare';
import type { FileCheckReport } from './file-checks';
import { videoHistoryEntry } from './history';
import type { VideoPoint } from './metrics';
import { artifactPoints } from './points';
import { qualityFamily } from './quality-family';
import type { ClipQuality } from './reference-quality';
import { publishedResultsSide, type ClipUnscored, type ResultsClipSide } from './results-clips';
import type { StoredArtifact, StoredMedia } from './stored';

/** A `ResultsClipSide` as JSON, without what the point that shows it adds. */
interface StoredClipSide {
  records: CaseRecord[];
  media: [string, StoredMedia][];
  fileChecks: [string, FileCheckReport][];
  referenceFamily: ResultsClipSide['referenceFamily'];
  quality: [string, ClipQuality][];
  unscored: [string, ClipUnscored][];
  cfg: number | null;
}

/** What the clip stage reads of a published artifact, stored when it is published. */
export interface ArtifactClips {
  runId: string;
  artifactId: number;
  /** By point id. */
  sides: Record<string, StoredClipSide>;
}

export function artifactClips(saved: StoredArtifact): ArtifactClips {
  // A baseline and candidate bundle has observations but no serving cell, and so no clips.
  const points = artifactPoints([videoHistoryEntry(saved, null)]).filter(
    (point) => point.cell !== null,
  );
  const referenceFamily = qualityFamily(saved);
  const sides = points.map((point): [string, StoredClipSide] => {
    const side = publishedResultsSide(saved, point);
    return [
      point.id,
      {
        records: side.records,
        // A bundle also stores its logs and documents, which the stage never plays.
        media: [...side.media].filter(([path]) => path.endsWith('.mp4')),
        fileChecks: [...(side.fileChecks ?? [])],
        referenceFamily,
        quality: [...side.quality],
        unscored: [...side.unscored],
        cfg: side.cfg ?? null,
      },
    ];
  });
  return {
    runId: saved.runId,
    artifactId: saved.artifact.id,
    sides: Object.fromEntries(sides),
  };
}

/** The side of `point` as `publishedResultsSide` builds it from the artifact's documents. */
export function clipSide(clips: ArtifactClips, point: VideoPoint): ResultsClipSide {
  const side = clips.sides[point.id];
  if (!side) throw new Error('Selected observation is not published');
  const { media, fileChecks, quality, unscored, ...rest } = side;
  return {
    ...rest,
    media: new Map(media),
    fileChecks: new Map(fileChecks),
    quality: new Map(quality),
    unscored: new Map(unscored),
    pointId: point.id,
    hardwareKey: point.hardwareKey ?? '',
    // Null for a run without its full identity, whose clips never pair.
    generationKey: point.workloadKey ?? '',
  };
}
