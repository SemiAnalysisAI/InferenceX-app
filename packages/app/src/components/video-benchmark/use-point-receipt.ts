'use client';

import { useEffect, useState } from 'react';
import type { VideoPoint } from './metrics';
import { enginePeakMemoryMb } from './peak-memory';
import { readPointArtifact } from './point-artifact';
import { powerTrace, type PowerSample } from './results-evidence';
import { servingCells } from './serving';
import { storedBundle, type StoredArtifact } from './stored';
import { timeSplit, type TimeSplit } from './time-split';

type ReceiptPoint = Pick<VideoPoint, 'id' | 'cell' | 'runId' | 'artifactId'>;

/** What the detail view reads from a point's artifact because History does not carry it. */
interface PointReceipt {
  samples: PowerSample[];
  peakMemoryMb: number | null;
  time: TimeSplit | null;
}
const UNPUBLISHED: PointReceipt = { samples: [], peakMemoryMb: null, time: null };

/**
 * The power trace, engine-reported peak memory and time split of one dashboard point inside its
 * stored artifact: the source whose manifest SHA the point id names. Empty when the artifact does not
 * publish that cell.
 */
export function publishedReceipt(
  saved: StoredArtifact,
  point: Pick<ReceiptPoint, 'id' | 'cell'>,
): PointReceipt {
  const manifestSha = point.id.split(':')[0];
  const source = saved.sources.find(
    (item) =>
      !item.kind &&
      item.checksums.some(([path, sha]) => path === 'manifest.json' && sha === manifestSha),
  );
  if (!source || point.cell === null) return UNPUBLISHED;
  const bundle = storedBundle(source);
  const cell = servingCells(bundle).find((item) => item.id === point.cell);
  return cell
    ? {
        samples: powerTrace(bundle, cell),
        peakMemoryMb: enginePeakMemoryMb(bundle, cell),
        time: timeSplit(cell),
      }
    : UNPUBLISHED;
}

type PointReceiptRead = { status: 'loading' | 'failed' } | ({ status: 'ready' } & PointReceipt);

/** Reads a point's receipt from its artifact when the detail view opens. */
export function usePointReceipt(
  { id, cell, runId, artifactId }: ReceiptPoint,
  unofficialRun: string | null,
): PointReceiptRead {
  const key = JSON.stringify([runId, artifactId, id, cell]);
  const [read, setRead] = useState<{ key: string; receipt: PointReceipt | null } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    readPointArtifact({ runId, artifactId }, unofficialRun, controller.signal)
      .then((saved) => (saved ? publishedReceipt(saved, { id, cell }) : UNPUBLISHED))
      .catch(() => null)
      .then((receipt) => {
        if (!controller.signal.aborted) setRead({ key, receipt });
      });
    return () => controller.abort();
  }, [key, id, cell, runId, artifactId, unofficialRun]);
  if (read?.key !== key) return { status: 'loading' };
  return read.receipt === null ? { status: 'failed' } : { status: 'ready', ...read.receipt };
}
