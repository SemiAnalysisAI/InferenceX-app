import { historyIncomplete } from './history';
import { videoPoints } from './points';
import { readHistory } from './use-video-points';

/**
 * The first History read as video points; a partial read fails, as every History reader treats
 * it. A leaf loaded on demand: importing History's modules themselves by `import()` keeps all of
 * their exports in every bundle that also imports them statically, such as /vgx's.
 */
export async function readFirstHistoryPoints(signal: AbortSignal) {
  const { data, response } = await readHistory(1, signal);
  if (historyIncomplete(response)) throw new Error('Published history incomplete');
  return videoPoints([data]);
}
