import type { VideoPoint } from './metrics';

const REPO = 'https://github.com/SemiAnalysisAI/InferenceX';

export type DetailLinkAction = 'run' | 'artifact';

export interface DetailLink {
  action: DetailLinkAction;
  href: string;
}

const isRunId = (value: string) => /^[1-9]\d*$/.test(value);

/**
 * Provenance actions for a deployment detail page. Each link appears only when the
 * point carries the identity it needs, so a malformed or missing ID never yields a
 * dead GitHub URL. A preview result has no CI run: its run ID is a label, numeric or not.
 */
export function detailLinks(
  point: Pick<VideoPoint, 'runId' | 'artifactId' | 'preview'>,
): DetailLink[] {
  const links: DetailLink[] = [];
  const runId = String(point.runId ?? '');
  if (!point.preview && isRunId(runId)) {
    const runUrl = `${REPO}/actions/runs/${runId}`;
    links.push({ action: 'run', href: runUrl });
    if (Number.isSafeInteger(point.artifactId) && point.artifactId > 0) {
      links.push({ action: 'artifact', href: `${runUrl}/artifacts/${point.artifactId}` });
    }
  }
  return links;
}
