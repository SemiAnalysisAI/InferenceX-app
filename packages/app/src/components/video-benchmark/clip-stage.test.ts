import { describe, expect, it } from 'bun:test';
import {
  compareConfigs,
  configEngine,
  pairedGroup,
  parseStage,
  promptKey,
  speedVs,
  stagePrompt,
  stageSearch,
  stageSubject,
} from './clip-stage';
import type { CaseRecord } from './compare';
import type { DiagnosticPair } from './diagnostic-quality';
import type { VideoPoint } from './metrics';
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
const b200Cell = (precision: string, runId: string, p50: number, engine = 'vllm-omni') =>
  ({
    id: `${runId}:${precision}`,
    hardwareKey: 'b200',
    runId,
    publishedAt: '2026-11-28T00:00:00Z',
    concurrency: 1,
    p50,
    results: { engine, optimizations: [], precision },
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

  it("offers each other precision's own opening on a GPU, naming its engine when it differs", () => {
    const fp8 = b200Cell('fp8', 'fp8-run', 29);
    const bf16 = b200Cell('bf16', 'bf16-run', 32);
    // Whichever precision opens B200, the other is still offered.
    expect(compareConfigs([fp8], [], undefined, [fp8, bf16])).toEqual([fp8, bf16]);
    expect(compareConfigs([bf16], [], undefined, [bf16, fp8])).toEqual([bf16, fp8]);
    expect(configEngine(fp8, [bf16])).toBeNull();
    // Precisions rank apart, so FP8 can open on another engine; the row then names it.
    const sglangFp8 = b200Cell('fp8', 'sglang-run', 27, 'sglang');
    expect(compareConfigs([bf16], [], undefined, [bf16, sglangFp8])).toEqual([bf16, sglangFp8]);
    expect(configEngine(sglangFp8, [bf16])).toBe('sglang');
    // A named run's own row still stands for its GPU; the official line it overlays is not added.
    const named = { ...fp8, runId: 'named' };
    expect(compareConfigs([named], [named, bf16], 'named', [named, bf16])).toEqual([named]);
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

  it('finds the other GPU’s clip of a matched-noise rerun, whose attachment differs per GPU', () => {
    const rerun = (hardwareKey: string, attachmentSha256: string): ResultsClipSide => ({
      ...side(hardwareKey, [record('crane')]),
      diagnostics: [
        {
          attachmentSha256,
          candidate: {
            url: `/${hardwareKey}-rerun.mp4`,
            case_id: 'crane',
            prompt: 'crane prompt',
            seed: 11,
          },
        } as unknown as DiagnosticPair,
      ],
    });
    const [subject] = resultsClipGroups([rerun('b200', 'a'.repeat(64))]);
    const other = resultsClipGroups([rerun('h200', 'b'.repeat(64))]);
    expect(pairedGroup(other, subject)?.clips.get('h200')?.url).toBe('/h200-rerun.mp4');
    const [ci] = resultsClipGroups([side('b200', [record('crane')])]);
    expect(pairedGroup(other, ci)?.scope).toBeUndefined();
  });
});
