'use client';

import { useEffect, useState } from 'react';
import type { Bundle } from './bundle';
import type { VideoPoint } from './metrics';
import { readPointArtifact } from './point-artifact';
import { servingCells, type ServingCell } from './serving';
import { storedBundle, type StoredArtifact } from './stored';

type CellPoint = Pick<VideoPoint, 'id' | 'cell' | 'runId' | 'artifactId'>;

export interface PublishedCell {
  bundle: Bundle;
  cell: ServingCell;
}

/**
 * The serving cell of one dashboard point inside its stored artifact: the source whose manifest
 * SHA the point id names. Null when the artifact does not publish that cell.
 */
export function publishedCell(
  saved: StoredArtifact,
  point: Pick<CellPoint, 'id' | 'cell'>,
): PublishedCell | null {
  const manifestSha = point.id.split(':')[0];
  const source = saved.sources.find(
    (item) =>
      !item.kind &&
      item.checksums.some(([path, sha]) => path === 'manifest.json' && sha === manifestSha),
  );
  if (!source || point.cell === null) return null;
  const bundle = storedBundle(source);
  const cell = servingCells(bundle).find((item) => item.id === point.cell);
  return cell ? { bundle, cell } : null;
}

type PublishedCellRead =
  | { status: 'loading' | 'failed' }
  | { status: 'ready'; published: PublishedCell | null };

/**
 * Reads a point's cell from its artifact when the detail view opens: History carries neither the
 * power trace nor the launch record, so both come from here.
 */
export function usePublishedCell(
  { id, cell, runId, artifactId }: CellPoint,
  unofficialRun: string | null,
): PublishedCellRead {
  const key = JSON.stringify([runId, artifactId, id, cell]);
  const [read, setRead] = useState<{ key: string; read: PublishedCellRead } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    readPointArtifact({ runId, artifactId }, unofficialRun, controller.signal)
      .then((saved): PublishedCellRead => ({
        status: 'ready',
        published: saved && publishedCell(saved, { id, cell }),
      }))
      .catch((): PublishedCellRead => ({ status: 'failed' }))
      .then((next) => {
        if (!controller.signal.aborted) setRead({ key, read: next });
      });
    return () => controller.abort();
  }, [key, id, cell, runId, artifactId, unofficialRun]);
  return read?.key === key ? read.read : { status: 'loading' };
}
