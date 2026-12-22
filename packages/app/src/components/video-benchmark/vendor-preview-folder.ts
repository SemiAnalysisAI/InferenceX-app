/** Read a vendor preview submission folder from disk and import it (server and scripts only). */

import { lstat, readdir, readFile } from 'node:fs/promises';
import { basename, relative, resolve, sep } from 'node:path';

import { duplicateKeys, importPreview, relativePath, type PreviewImport } from './vendor-preview';

/**
 * Validate `folder` (or its `manifest.json`) and build the snapshot. Only regular files count: a
 * symlink could point outside the folder or change after review. Throws listing every problem.
 */
export async function importPreviewFolder(source: string): Promise<PreviewImport> {
  const folder = resolve(source.endsWith('manifest.json') ? resolve(source, '..') : source);
  const manifestPath = resolve(folder, 'manifest.json');
  const manifestStat = await lstat(manifestPath).catch(() => null);
  if (!manifestStat?.isFile()) throw new Error('manifest.json must be a regular file');
  const manifestText = await readFile(manifestPath, 'utf8');
  const repeated = duplicateKeys(manifestText);
  if (repeated.length > 0) throw new Error(`manifest.json repeats keys: ${repeated.join(', ')}`);
  const listing = await readdir(folder, { recursive: true, withFileTypes: true });
  const path = (entry: (typeof listing)[number]) =>
    relative(folder, resolve(entry.parentPath, entry.name)).split(sep).join('/');
  const links = listing.filter((entry) => !entry.isFile() && !entry.isDirectory());
  if (links.length > 0)
    throw new Error(`Only regular files are accepted; found ${links.map(path).join(', ')}`);
  const read = async (file: string) => {
    if (!relativePath(file)) return null;
    try {
      const stat = await lstat(resolve(folder, file));
      return stat.isFile() ? new Uint8Array(await readFile(resolve(folder, file))) : null;
    } catch {
      return null;
    }
  };
  return importPreview(
    JSON.parse(manifestText) as unknown,
    read,
    listing.filter((entry) => entry.isFile()).map(path),
    basename(folder),
  );
}
