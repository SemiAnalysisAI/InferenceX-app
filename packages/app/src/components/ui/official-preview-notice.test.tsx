// @test-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';

import { OfficialPreviewNotices } from '@/components/ui/official-preview-notice';
import {
  OFFICIAL_PREVIEW_SERIES,
  selectPreviewSeries,
  shownPreviews,
} from '@/lib/benchmarks/official-preview';
import { isPreviewResult } from '@/lib/benchmarks/preview-results';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function renderNotice(
  hwKey: string,
  testId: string,
  { locale = 'en', variant }: { locale?: 'en' | 'zh'; variant?: 'inline' } = {},
) {
  act(() =>
    root.render(
      <OfficialPreviewNotices
        series={[{ hwKey }]}
        model="Kimi-K3"
        scenario="agentic-traces"
        precisions={['fp4']}
        locale={locale}
        variant={variant}
      />,
    ),
  );
  return container.querySelector(`[data-testid="${testId}"]`);
}

const shownIds = (hwKeys: string[], model = 'Kimi-K3') =>
  shownPreviews(
    hwKeys.map((hwKey) => ({ hwKey })),
    model,
    'agentic-traces',
    ['fp4'],
  ).map(({ id }) => id);

describe('official preview notices', () => {
  it.each([
    [['h100_vllm', 'jalapeno_teacup'], ['jalapeno-official-preview']],
    [['jalapeno_fp4'], ['jalapeno-official-preview']],
    [['h100_vllm', 'vr200_rubin-july'], ['vera-rubin-official-preview']],
    [['vr200_coreweave-vera-rubin'], ['vera-rubin-official-preview']],
    [['b200_vllm', 'tpuv7_vllm'], ['tpuv7-official-preview']],
    [['tpuv7_fp8'], ['tpuv7-official-preview']],
    [['b300_vllm', 'trn3_vllm'], ['trainium3-official-preview']],
    [['trn3'], ['trainium3-official-preview']],
    [['ascend950pr_sglang'], ['ascend950pr-official-preview']],
    [['b200_vllm', 'sn50_vllm'], ['sn50-official-non-standard-preview']],
    [
      ['sn50', 'trn3_vllm', 'jalapeno_teacup'],
      [
        'jalapeno-official-preview',
        'trainium3-official-preview',
        'sn50-official-non-standard-preview',
      ],
    ],
    [['h100_vllm', 'gb300_dynamo-vllm'], []],
  ])('lists the previews among %j', (hwKeys, ids) => {
    expect(shownIds(hwKeys)).toEqual(ids);
  });

  it('lists GPT-Ada once when both of its chips are shown', () => {
    expect(shownIds(['gb300_dynamo-gpt-ada', 'gb300_dynamo-vllm'])).toEqual([
      'gpt-ada-gb300-official-preview',
    ]);
    expect(shownIds(['gb300_dynamo-gpt-ada', 'mi355x_gpt-ada'])).toHaveLength(1);
  });

  it('identifies TPU7x data as an official preview in both locales', () => {
    const notice = renderNotice('tpuv7_vllm', 'tpuv7-official-preview-notice');
    expect(notice?.getAttribute('role')).toBe('note');
    expect(notice?.getAttribute('aria-label')).toBe('InferenceX Official Preview');
    expect(notice?.textContent).toContain('TPU7x results are an official preview');

    const zhNotice = renderNotice('tpuv7_vllm', 'tpuv7-official-preview-notice', { locale: 'zh' });
    expect(zhNotice?.textContent).toContain('TPU7x 结果为官方预览');
  });

  it('marks every MiniMax M4 result as a preview, whatever the hardware or engine', () => {
    const config = OFFICIAL_PREVIEW_SERIES.find(({ id }) => id === 'minimax-m4-official-preview')!;
    const sglang = { hwKey: 'gb300_sglang', model: 'MiniMax-M4' };
    const vllm = { hwKey: 'gb300_dynamo-vllm', model: 'MiniMax-M4' };
    expect(isPreviewResult(sglang)).toBe(true);
    expect(isPreviewResult({ hwKey: 'b200_vllm', model: 'minimaxm4' })).toBe(true);
    expect(isPreviewResult({ hwKey: 'gb300_sglang', model: 'DeepSeek-R1-0528' })).toBe(false);
    expect(selectPreviewSeries([sglang, vllm], config)?.points).toEqual([sglang]);
    expect(config.strings.en.title).toBe('InferenceX Official Preview');
    expect(shownIds(['gb300_sglang'], 'MiniMax-M4')).toEqual(['minimax-m4-official-preview']);
  });

  it('marks SN50 data, alone or as the decode chip of a mixed row, as a non-standard preview', () => {
    // A mixed row is listed under its decode chip, so B200 prefill + SN50 decode is covered.
    const mixed = { hwKey: 'sn50_vllm', prefill_hw: 'b200', decode_hw: 'sn50' };
    expect(isPreviewResult(mixed)).toBe(true);
    expect(isPreviewResult({ hwKey: 'b200_vllm' })).toBe(false);
    expect(
      selectPreviewSeries([{ hwKey: 'b200_vllm' }, mixed], { baseGpuKeys: ['sn50'] })?.points,
    ).toEqual([mixed]);
    const series = OFFICIAL_PREVIEW_SERIES.find(({ baseGpuKeys }) =>
      (baseGpuKeys as readonly string[]).includes('sn50'),
    )!;
    expect(series.strings.en.title).toBe('InferenceX Official Non-Standard Preview');
    expect(series.strings.en.chartDetail).toContain('numerical accuracy issues');
    expect(series.strings.zh.title).toBe('InferenceX 官方非标准预览');

    const notice = renderNotice('sn50_vllm', 'sn50-official-non-standard-preview-notice');
    expect(notice?.getAttribute('role')).toBe('note');
    expect(notice?.getAttribute('aria-label')).toBe('InferenceX Official Non-Standard Preview');
    expect(notice?.textContent).toContain('official non-standard preview');
    expect(notice?.textContent).toContain('may have numerical accuracy issues');

    const zhNotice = renderNotice('sn50_vllm', 'sn50-official-non-standard-preview-notice', {
      locale: 'zh',
    });
    expect(zhNotice?.getAttribute('aria-label')).toBe('InferenceX 官方非标准预览');
    expect(zhNotice?.textContent).toContain('数值准确性可能存在问题');
  });

  it('keeps the wording of the existing previews', () => {
    for (const { id, strings } of OFFICIAL_PREVIEW_SERIES) {
      if (id.startsWith('sn50')) continue;
      expect(strings.en.title).toBe('InferenceX Official Preview');
      expect(strings.zh.title).toBe('InferenceX 官方预览');
    }
  });

  it('identifies Trainium3 data as an official preview in both locales', () => {
    const notice = renderNotice('trn3_vllm', 'trainium3-official-preview-notice');
    expect(notice?.getAttribute('role')).toBe('note');
    expect(notice?.getAttribute('aria-label')).toBe('InferenceX Official Preview');
    expect(notice?.textContent).toContain('Trainium3 results are an official preview');

    const zhNotice = renderNotice('trn3_vllm', 'trainium3-official-preview-notice', {
      locale: 'zh',
    });
    expect(zhNotice?.textContent).toContain('Trainium3 结果为官方预览');
  });

  it('identifies Jalapeño and Vera Rubin data as official previews in English', () => {
    const jalapenoNotice = renderNotice('jalapeno_teacup', 'jalapeno-official-preview-notice');
    expect(jalapenoNotice?.getAttribute('role')).toBe('note');
    expect(jalapenoNotice?.getAttribute('aria-label')).toBe('InferenceX Official Preview');
    expect(jalapenoNotice?.textContent).toContain(
      'OpenAI Jalapeño results are an official preview',
    );

    const rubinNotice = renderNotice('vr200_dynamo-vllm', 'vera-rubin-official-preview-notice');
    expect(rubinNotice?.getAttribute('role')).toBe('note');
    expect(rubinNotice?.textContent).toContain('Vera Rubin NVL72 results are an official preview');
  });

  it('renders natural Simplified Chinese copy', () => {
    const notice = renderNotice('vr200_dynamo-vllm', 'vera-rubin-official-preview-notice', {
      locale: 'zh',
    });

    expect(notice?.getAttribute('aria-label')).toBe('InferenceX 官方预览');
    expect(notice?.textContent).toContain('Vera Rubin NVL72 结果为官方预览');
    expect(notice?.textContent).toContain('随着验证和发布工作的推进');
  });

  it.each(['en', 'zh'] as const)(
    'groups only notices sharing the validation caveat in %s calculator captions',
    (locale) => {
      act(() =>
        root.render(
          <OfficialPreviewNotices
            series={['vr200_dynamo-vllm', 'tpuv7_vllm', 'sn50_vllm'].map((hwKey) => ({ hwKey }))}
            model="Kimi-K3"
            scenario="agentic-traces"
            precisions={['fp4']}
            locale={locale}
            variant="inline"
          />,
        ),
      );
      const notes = container.querySelectorAll('[role="note"]');
      expect(notes).toHaveLength(2);
      expect(notes[0].textContent).toContain(
        locale === 'zh' ? 'Vera Rubin NVL72、TPU7x' : 'Vera Rubin NVL72, TPU7x',
      );
      expect(
        notes[0].querySelector('[data-testid="tpuv7-official-preview-notice"]')?.textContent,
      ).toBe('TPU7x');
      expect(notes[1].textContent).toContain(locale === 'zh' ? '数值准确性' : 'numerical accuracy');
    },
  );

  it('keeps the note semantics and full copy in the inline variant', () => {
    const notice = renderNotice('vr200_dynamo-vllm', 'vera-rubin-official-preview-notice', {
      variant: 'inline',
    });
    expect(notice?.tagName).toBe('P');
    expect(notice?.getAttribute('role')).toBe('note');
    expect(notice?.textContent).toContain('InferenceX Official Preview');
    expect(notice?.textContent).toContain('Vera Rubin NVL72 results are an official preview');
  });
});

describe('selectPreviewSeries', () => {
  const published = {
    hwKey: 'vr200_dynamo-sglang',
    model: 'Qwen3.8-Flash-Next',
    benchmark_type: 'agentic_traces',
    precision: 'fp4',
    run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/50182987012/attempts/2',
  };
  it('keeps other Rubin previews even when the published series comes first', () => {
    expect(isPreviewResult(published)).toBe(false);
    expect(selectPreviewSeries([published], { baseGpuKeys: ['vr200'] })).toBeNull();
    for (const change of [
      { hwKey: 'vr200_tokenspeed' },
      { precision: 'fp8' },
      { model: 'Kimi-K3.1-Pro' },
      { benchmark_type: 'fixed' },
      { run_url: null },
      { run_url: undefined },
      { run_url: 'https://github.com/vendor/preview/actions/runs/1' },
    ]) {
      const preview = { ...published, ...change };
      expect(isPreviewResult(preview)).toBe(true);
      expect(selectPreviewSeries([published, preview], { baseGpuKeys: ['vr200'] })?.points).toEqual(
        [preview],
      );
    }
  });

  it('uses plotted precision rather than all selected precisions for summary banners', () => {
    const show = (series: Parameters<typeof shownPreviews>[0], precisions = ['fp4', 'fp8']) =>
      shownPreviews(series, published.model, 'agentic-traces', precisions).length > 0;
    const keyOnly = { hwKey: published.hwKey };
    expect(show([keyOnly], ['fp4'])).toBe(false);
    expect(show([keyOnly])).toBe(true);
    expect(show([published])).toBe(false);
    const historical = { ...published, sourceRow: { run_url: null } };
    expect(show([historical])).toBe(true);
    const overlay = { ...keyOnly, precision: 'fp4', runIndex: 0 };
    expect(show([published, overlay])).toBe(false);
    expect(show([historical, overlay])).toBe(true);
    expect(show([{ ...published, sourceRow: published }])).toBe(false);
    expect(show([published, { ...published, precision: 'fp8' }])).toBe(true);
    expect(show([published, { ...published, hwKey: 'vr200_tokenspeed' }])).toBe(true);
  });

  const points = [
    { hwKey: 'gb300_sglang', x: 1, y: 1 },
    { hwKey: 'vr200_dynamo-sglang', x: 2, y: 2 },
    { hwKey: 'vr200_tokenspeed', x: 3, y: 3 },
    { hwKey: 'vr200_dynamo-sglang', x: 4, y: 4 },
  ];

  it('keeps only the labelled series so the arrow cannot point at another framework', () => {
    const series = selectPreviewSeries(points, { baseGpuKeys: ['vr200'] });
    expect(series?.hwKey).toBe('vr200_dynamo-sglang');
    expect(series?.points.map((point) => point.x)).toEqual([2, 4]);
  });

  it('follows the plotted series when the first framework is hidden', () => {
    const visible = points.filter((point) => point.hwKey !== 'vr200_dynamo-sglang');
    const series = selectPreviewSeries(visible, { baseGpuKeys: ['vr200'] });
    expect(series?.hwKey).toBe('vr200_tokenspeed');
    expect(series?.points.map((point) => point.x)).toEqual([3]);
  });

  it('returns null when no preview hardware is plotted', () => {
    expect(selectPreviewSeries(points, { baseGpuKeys: ['tpuv7'] })).toBeNull();
  });
});
