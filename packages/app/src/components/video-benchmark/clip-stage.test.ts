import { describe, expect, it } from 'bun:test';
import { blindRole, blindSides, blindSwapped, blindTally, nextUnanswered } from './blind-ab';
import {
  defaultPairing,
  nextPairing,
  pairingValue,
  parseStage,
  phonePairing,
  promptKey,
  speedVs,
  stageOptions,
  stagePrompt,
  stageSearch,
  stageSubject,
} from './clip-stage';
import type { CaseRecord } from './compare';
import type { VideoPoint } from './metrics';
import type { StageClip } from './VideoClipStage';
import { resultsClipGroups, type ResultsClipSide } from './results-clips';

const record = (caseId: string, take = 1): CaseRecord => ({
  slotId: `measurement-r00${take}-c001`,
  caseId,
  prompt: `${caseId} prompt`,
  seed: 11,
  status: 'succeeded',
  valid: true,
  seconds: 120,
  mediaPath: `artifacts/${caseId}-${take}.mp4`,
});
const side = (hardwareKey: string, records: CaseRecord[], media = true): ResultsClipSide => ({
  pointId: hardwareKey,
  hardwareKey,
  generationKey: 'same-workload',
  quality: new Map(),
  // An unpublished run keeps its scored clips without media.
  unscored: new Map(records.map((r) => [r.slotId, { reason: 'no_reference', fields: [] }])),
  records,
  media: new Map(
    media
      ? records.map((r) => [r.mediaPath!, { url: `/${hardwareKey}.mp4`, downloadUrl: '' }])
      : [],
  ),
});
const point = (hardwareKey: string, runId = 'official') =>
  ({ id: hardwareKey, hardwareKey, runId }) as VideoPoint;
const deployment = (hardwareKey: string, participating: number, precision = 'bf16', p50 = 30) =>
  ({
    id: `${hardwareKey}-${participating}-${precision}`,
    hardwareKey,
    runId: 'official',
    publishedAt: '2026-11-28T00:00:00Z',
    workload: 'w',
    concurrency: 1,
    participating,
    p50,
    results: { engine: 'vllm-omni', optimizations: [], precision },
  }) as unknown as VideoPoint;

describe('clip stage', () => {
  it('rewrites only its own URL keys and reads an unknown view as Wipe', () => {
    const search = stageSearch(
      {
        prompt: 'crane',
        view: 'wipe',
        clip: null,
        vs: null,
        swap: false,
        sheet: null,
        log: false,
        hc: false,
      },
      '?r_y=videosPerGpuHour&r_view=side&r_clip=1:old&r_vs=h200&r_swap=1&r_log=1&r_hc=1',
    );
    expect(Object.fromEntries(search)).toEqual({ r_y: 'videosPerGpuHour', r_prompt: 'crane' });
    expect(parseStage('?r_view=zoom&r_prompt=')).toEqual({
      prompt: null,
      view: 'wipe',
      clip: null,
      vs: null,
      swap: false,
      sheet: null,
      log: false,
      hc: false,
    });
    const clip = stageSearch(
      {
        prompt: null,
        view: 'side',
        clip: '34341996789:abc:c1',
        vs: null,
        swap: false,
        sheet: null,
        log: true,
        hc: true,
      },
      '',
    );
    expect(parseStage(`?${clip}`)).toEqual({
      prompt: null,
      view: 'side',
      clip: '34341996789:abc:c1',
      vs: null,
      swap: false,
      sheet: null,
      log: true,
      hc: true,
    });
  });

  it('leads with the named run, skips clipless hardware, and waits for a preferred side', () => {
    const official = { point: point('b200'), side: side('b200', [record('crane')]) };
    const clipless = { point: point('b200'), side: side('b200', [record('crane')], false) };
    const h200 = { point: point('h200'), side: side('h200', [record('crane')]) };
    expect(stageSubject([clipless, h200])?.point.hardwareKey).toBe('h200');
    // The named run is the subject on any hardware, with or without media.
    const unpublished = { ...clipless, point: point('b200', 'named') };
    expect(stageSubject([unpublished, h200], 'named')?.point).toBe(unpublished.point);
    const namedH200 = { ...h200, point: point('h200', 'named') };
    expect(stageSubject([official, namedH200], 'named')?.point).toBe(namedH200.point);
    // A clicked chart point outranks the named run.
    expect(stageSubject([official, namedH200], 'named', 'official:b200')?.point).toBe(
      official.point,
    );
    expect(stageSubject([{ point: point('b200'), side: undefined }, h200])).toMatchObject({
      point: { hardwareKey: 'b200' },
      pending: true,
    });
    expect(stageSubject([clipless])?.groups).toHaveLength(1);
  });

  it('offers every other drawn deployment as the baseline, the subject’s own hardware included', () => {
    const [b2, b4, h8] = [
      deployment('b200', 2),
      deployment('b200', 4),
      deployment('h100', 8, 'bf16', 90),
    ];
    const lossy = {
      ...deployment('b200', 8),
      id: 'b200-8-bf16-lossy',
      results: { engine: 'vllm-omni', optimizations: ['teacache'], precision: 'bf16' },
    } as VideoPoint;
    const drawn = [
      h8,
      deployment('b200', 8, 'fp8'),
      lossy,
      b4,
      deployment('b200', 8),
      deployment('b200', 4, 'fp8'),
      b2,
    ];
    const options = stageOptions(b4, drawn, []);
    // By hardware, then GPU count; at one count BF16 before FP8 and a lossless config before a lossy one.
    expect(options.map((option) => option.value)).toEqual([
      'reference',
      'official:b200-2-bf16',
      'official:b200-4-fp8',
      'official:b200-8-bf16',
      'official:b200-8-bf16-lossy',
      'official:b200-8-fp8',
      'official:h100-8-bf16',
    ]);
    expect(options[1]).toEqual({ value: 'official:b200-2-bf16', kind: 'deployment', point: b2 });
    // An unofficial subject's official counterpart is offered even when the chart does not draw it.
    const named = { ...b4, runId: 'named' };
    expect(stageOptions(named, [named, h8], [], b4).map((option) => option.point)).toEqual([
      null,
      b4,
      h8,
    ]);
    expect(defaultPairing(named, b4)).toBe('official:b200-4-bf16');
    // A phone opens on the slowest other hardware at the subject's GPU count, by its point key.
    const h4 = deployment('h100', 4, 'bf16', 70);
    expect(phonePairing(b4, stageOptions(b4, [b2, h8, h4], []), () => true)).toBe(
      'official:h100-4-bf16',
    );
  });

  it('resolves an old link’s hardware key to that hardware’s opening', () => {
    const [b4, h8] = [deployment('b200', 4), deployment('h100', 8)];
    expect(pairingValue('h100', b4, [b4, h8], null)).toBe('official:h100-8-bf16');
    // The subject's own hardware named its official counterpart.
    const named = { ...b4, runId: 'named' };
    expect(pairingValue('b200', named, [named, h8], b4)).toBe('official:b200-4-bf16');
    expect(pairingValue('reference', b4, [b4, h8], null)).toBe('reference');
    expect(pairingValue(null, b4, [b4, h8], null)).toBeNull();
  });

  it('keeps a picked baseline when the subject changes, and never pairs a point with itself', () => {
    expect(nextPairing('run:b2', 'run:b2', 'run:b8')).toBe('run:b2');
    expect(nextPairing('run:b2', 'run:b2', 'run:b2')).toBeNull();
    // A default pairing, a lossless twin and the reference belong to their subject.
    expect(nextPairing(null, 'run:b2', 'run:b8')).toBeNull();
    expect(nextPairing('twin', 'run:b2', 'run:b8')).toBeNull();
    expect(nextPairing('reference', null, 'run:b8')).toBeNull();
  });

  it('reads speed from seconds per clip in the right direction and leaves a missing p50 unmeasured', () => {
    expect(speedVs(10, 28)).toEqual({ direction: 'faster', times: '2.80' });
    expect(speedVs(28, 10)).toEqual({ direction: 'slower', times: '2.80' });
    expect(speedVs(7, 20)).toEqual({ direction: 'faster', times: '2.86' });
    expect(speedVs(10, 10.04)).toEqual({ direction: 'same', times: '1.00' });
    expect(speedVs(null, 28)).toBeNull();
    expect(speedVs(10, 0)).toBeNull();
  });

  it('keeps each take of a prompt addressable and falls back to the first prompt', () => {
    const groups = resultsClipGroups([side('b200', [record('crane'), record('crane', 2)])]);
    expect(groups.map(promptKey)).toEqual(['crane', 'crane~2']);
    expect(stagePrompt(groups, 'crane~2')?.take).toBe(2);
    expect(stagePrompt(groups, 'gone')).toBe(groups[0]);
  });
});

describe('blind A/B', () => {
  const PROMPTS = ['ceramic-wheel', 'paper-fold', 'wind-chimes', 'coffee-pour'];

  it('shuffles each prompt on its own from the run’s seed', () => {
    // Within one run some prompts trade sides and some do not; another run trades others.
    expect(PROMPTS.map((prompt) => blindSwapped(1, prompt))).toEqual([true, true, false, true]);
    expect(PROMPTS.map((prompt) => blindSwapped(2, prompt))).toEqual([true, true, true, false]);
    // The pair is on the left until the sides trade places, so a vote for a side names its role.
    expect([blindRole('left', false), blindRole('right', false)]).toEqual(['b', 'a']);
    expect([blindRole('left', true), blindRole('right', true)]).toEqual(['a', 'b']);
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
    const sides = blindSides(subject, subject, false, 'No matched clip');
    expect(sides.a).toEqual({
      source: '123:c1',
      id: 'blind',
      label: 'B',
      meta: '',
      color: null,
      url: '/b200.mp4',
      previewUrl: '/b200-web.mp4',
      posterUrl: '/b200.jpg',
      empty: 'No matched clip',
    });
    expect(sides.b.label).toBe('A');
    expect(blindSides(subject, subject, true, '').a.label).toBe('A');
  });

  it('counts the answers over the prompts both sides can play, and finds the next one to ask', () => {
    const votes = {
      'ceramic-wheel': 'a',
      'paper-fold': 'b',
      'coffee-pour': 'none',
      // Answered before its clip went missing: no longer a prompt the run asks about.
      'ice-melt': 'a',
    } as const;
    expect(blindTally(votes, PROMPTS)).toEqual({ answered: 3, total: 4, a: 1, b: 1, none: 1 });
    expect(nextUnanswered(votes, PROMPTS, 'paper-fold')).toBe('wind-chimes');
    // After the last prompt, and from a shown prompt the run cannot ask about, it starts from the first.
    const two = { 'paper-fold': 'a', 'coffee-pour': 'none' } as const;
    expect(nextUnanswered(two, PROMPTS, 'coffee-pour')).toBe('ceramic-wheel');
    expect(nextUnanswered(two, PROMPTS, 'rain-window')).toBe('ceramic-wheel');
    expect(nextUnanswered({ ...votes, 'wind-chimes': 'b' }, PROMPTS, 'paper-fold')).toBeNull();
  });
});
