import { describe, expect, it } from 'bun:test';
import {
  blindRole,
  blindSides,
  blindSwapped,
  blindTally,
  nextUnanswered,
  startBlind,
} from './blind-ab';
import type { StageClip } from './VideoClipStage';

const PROMPTS = ['ceramic-wheel', 'paper-fold', 'wind-chimes', 'coffee-pour'];

describe('blind A/B', () => {
  it('shuffles each prompt on its own from the run’s seed', () => {
    // Within one run some prompts trade sides and some do not; another run trades others.
    expect(PROMPTS.map((prompt) => blindSwapped(1, prompt))).toEqual([true, true, false, true]);
    expect(PROMPTS.map((prompt) => blindSwapped(2, prompt))).toEqual([true, true, true, false]);
    // A second take and the matched-noise rerun of a prompt are shuffled as prompts of their own.
    expect(blindSwapped(1, 'ceramic-wheel~2')).toBe(false);
    expect(blindSwapped(2, 'diag:ceramic-wheel')).toBe(true);
  });

  it('draws a seed per run and starts without answers', () => {
    const run = startBlind('["b200","reference"]');
    expect(run.pair).toBe('["b200","reference"]');
    expect(run.votes).toEqual({});
    expect(Number.isInteger(run.seed) && run.seed >= 0 && run.seed < 2 ** 32).toBe(true);
  });

  it('puts the pair on the left until the sides trade places', () => {
    expect(blindRole('left', false)).toBe('b');
    expect(blindRole('right', false)).toBe('a');
    expect(blindRole('left', true)).toBe('a');
    expect(blindRole('right', true)).toBe('b');
  });

  it('keeps the picture and drops everything that names a side', () => {
    const subject: StageClip = {
      source: '123:c1',
      id: 'b200',
      label: 'B200',
      engine: 'SGLang',
      meta: '4 GPUs · FP8',
      color: '#76b900',
      url: '/b200.mp4',
      previewUrl: '/b200-web.mp4',
      posterUrl: '/b200.jpg',
      empty: 'Media is not shown for an unpublished run.',
      unofficial: true,
    };
    const reference: StageClip = {
      source: 'reference',
      id: 'reference',
      label: 'Diffusers reference',
      meta: 'official',
      color: null,
      url: '',
      empty: 'No sealed reference pair for this clip.',
    };
    expect(blindSides(subject, reference, false, 'No matched clip')).toEqual({
      a: {
        source: '123:c1',
        id: 'blind',
        label: 'B',
        meta: '',
        color: null,
        url: '/b200.mp4',
        previewUrl: '/b200-web.mp4',
        posterUrl: '/b200.jpg',
        empty: 'No matched clip',
      },
      b: {
        source: 'reference',
        id: 'blind',
        label: 'A',
        meta: '',
        color: null,
        url: '',
        previewUrl: undefined,
        posterUrl: undefined,
        empty: 'No matched clip',
      },
    });
    const traded = blindSides(subject, reference, true, 'No matched clip');
    expect([traded.a.label, traded.b.label]).toEqual(['A', 'B']);
  });

  it('counts the answers over the prompts both sides can play', () => {
    const votes = {
      'ceramic-wheel': 'a',
      'paper-fold': 'b',
      'wind-chimes': 'none',
      'coffee-pour': 'b',
      // Answered before its clip went missing: no longer a prompt the run asks about.
      'ice-melt': 'a',
    } as const;
    expect(blindTally(votes, [...PROMPTS, 'rain-window'])).toEqual({
      answered: 4,
      total: 5,
      a: 1,
      b: 2,
      none: 1,
    });
    expect(blindTally({}, PROMPTS)).toEqual({ answered: 0, total: 4, a: 0, b: 0, none: 0 });
  });

  it('finds the next unanswered prompt after the shown one, wrapping round', () => {
    const votes = { 'paper-fold': 'a', 'coffee-pour': 'none' } as const;
    expect(nextUnanswered(votes, PROMPTS, 'paper-fold')).toBe('wind-chimes');
    expect(nextUnanswered(votes, PROMPTS, 'coffee-pour')).toBe('ceramic-wheel');
    // A shown prompt the run cannot ask about starts from the first.
    expect(nextUnanswered(votes, PROMPTS, 'rain-window')).toBe('ceramic-wheel');
    expect(
      nextUnanswered({ ...votes, 'ceramic-wheel': 'b', 'wind-chimes': 'b' }, PROMPTS, 'paper-fold'),
    ).toBeNull();
  });
});
