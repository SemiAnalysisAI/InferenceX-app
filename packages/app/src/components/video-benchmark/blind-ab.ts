import type { StageClip } from './VideoClipStage';

/** The side a viewer found better by its stage role (`a` plays, `b` is its pair), or neither. */
export type BlindVote = 'a' | 'b' | 'none';

/** One blind run over a pairing. It lives in page state alone: never in the URL, never stored. */
export interface BlindRun {
  /** The pairing the answers belong to; another pairing starts a new run. */
  pair: string;
  /** Drawn once per run; with a prompt's key it decides which side that prompt shows on the left. */
  seed: number;
  /** Answers by `promptKey`. */
  votes: Readonly<Record<string, BlindVote>>;
}

export const startBlind = (pair: string): BlindRun => ({
  pair,
  seed: crypto.getRandomValues(new Uint32Array(1))[0],
  votes: {},
});

/**
 * Whether a prompt's sides trade places on the stage: one bit of a hash of the run's seed and the
 * prompt's key, so each prompt is shuffled on its own and keeps its sides while the run lasts.
 */
export function blindSwapped(seed: number, prompt: string): boolean {
  // FNV-1a over the key, then MurmurHash3's finalizer: an FNV hash's low bit follows its input's
  // low bits, so the bits are mixed before one is read.
  let hash = seed >>> 0;
  for (const char of prompt) hash = Math.imul(hash ^ char.codePointAt(0)!, 16_777_619);
  hash = Math.imul(hash ^ (hash >>> 16), 2_246_822_507);
  hash = Math.imul(hash ^ (hash >>> 13), 3_266_489_909);
  return ((hash ^ (hash >>> 16)) & 1) === 1;
}

/** The role on a side of the stage: the pair (`b`) is on the left until the sides trade places. */
export const blindRole = (side: 'left' | 'right', swapped: boolean): 'a' | 'b' =>
  (side === 'left') === swapped ? 'a' : 'b';

/**
 * The two sides as a blind prompt shows them: A on the left and B on the right, with the picture
 * and the audio identity kept and the hardware, engine, GPU count, tags, color and unofficial mark
 * removed. `empty` replaces the reason a side has no clip, which would name it.
 */
export function blindSides(a: StageClip, b: StageClip, swapped: boolean, empty: string) {
  const side = (clip: StageClip, label: string): StageClip => ({
    source: clip.source,
    id: 'blind',
    label,
    meta: '',
    color: null,
    url: clip.url,
    previewUrl: clip.previewUrl,
    posterUrl: clip.posterUrl,
    empty,
  });
  return { a: side(a, swapped ? 'A' : 'B'), b: side(b, swapped ? 'B' : 'A') };
}

/** Where a viewer stands over `prompts`, the prompts both sides have a clip of. */
export function blindTally(votes: BlindRun['votes'], prompts: readonly string[]) {
  const tally = { answered: 0, total: prompts.length, a: 0, b: 0, none: 0 };
  for (const prompt of prompts) {
    const vote = votes[prompt];
    if (!vote) continue;
    tally.answered += 1;
    tally[vote] += 1;
  }
  return tally;
}

/** The first of `prompts` after `current` that has no answer, wrapping round; null with none left. */
export function nextUnanswered(
  votes: BlindRun['votes'],
  prompts: readonly string[],
  current: string | null,
): string | null {
  const start = current === null ? 0 : prompts.indexOf(current) + 1;
  return (
    [...prompts.slice(start), ...prompts.slice(0, start)].find((prompt) => !votes[prompt]) ?? null
  );
}
