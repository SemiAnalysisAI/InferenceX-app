'use client';

import { useEffect, useState } from 'react';
import type { VideoPoint } from './metrics';
import { readPointArtifact } from './point-artifact';
import { pointCell, type StoredCell } from './stored';

type CellPoint = Pick<VideoPoint, 'id' | 'cell' | 'runId' | 'artifactId' | 'preview'>;

/** The serving cell of one dashboard point, read from its artifact; throws when the read fails. */
async function readPublishedCell(
  point: CellPoint,
  unofficialRun: string | null,
  signal: AbortSignal,
): Promise<StoredCell | null> {
  const saved = await readPointArtifact(point, unofficialRun, signal);
  return saved && pointCell(saved, point);
}

/** A ready read names the point it was read for, which a stale read no longer is. */
export type PublishedCellRead<P> =
  | { status: 'loading' | 'failed' }
  | { status: 'ready'; point: P; published: StoredCell | null; stale?: true };

/** Reads a point's cell from its artifact when the detail view opens. */
export function usePublishedCell<P extends CellPoint>(
  point: P,
  unofficialRun: string | null,
): PublishedCellRead<P> {
  const key = JSON.stringify([point.runId, point.artifactId, point.id, point.cell]);
  const [read, setRead] = useState<{ key: string; read: PublishedCellRead<P> } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    readPublishedCell(point, unofficialRun, controller.signal)
      .then((published): PublishedCellRead<P> => ({ status: 'ready', point, published }))
      .catch((): PublishedCellRead<P> => ({ status: 'failed' }))
      .then((next) => {
        if (!controller.signal.aborted) setRead({ key, read: next });
      });
    return () => controller.abort();
    // The key is the point's identity: a new object for the same point needs no second read.
  }, [key, unofficialRun]);
  if (read?.key === key) return read.read;
  // Switching to a sibling deployment keeps the last read on screen, marked stale, as the
  // inference chart keeps its rows while it refetches; only the first read shows a skeleton.
  return read?.read.status === 'ready' ? { ...read.read, stale: true } : { status: 'loading' };
}
