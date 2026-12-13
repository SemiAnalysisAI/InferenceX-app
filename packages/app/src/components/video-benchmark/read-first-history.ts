import { historyIncomplete } from './history';
import { videoPoints } from './points';
import { readHistory } from './use-video-points';

/**
 * The first History read as video points; a partial read fails. A leaf loaded on demand, because
 * an `import()` of History's own modules keeps all their exports in every bundle that imports
 * them statically, such as /vgx's.
 */
export async function readFirstHistoryPoints(signal: AbortSignal) {
  const { data, response } = await readHistory(1, signal);
  if (historyIncomplete(response)) throw new Error('Published history incomplete');
  return videoPoints([data]);
}
