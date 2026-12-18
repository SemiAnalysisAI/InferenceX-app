// @test-environment jsdom
import React, { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';

import {
  includesJalapenoResult,
  includesTpuv7Result,
  includesTrainium3Result,
  includesVeraRubinPreview,
  isPreviewResult,
  JalapenoOfficialPreviewNotice,
  selectPreviewSeries,
  Tpuv7OfficialPreviewNotice,
  Trainium3OfficialPreviewNotice,
  VeraRubinOfficialPreviewNotice,
} from '@/components/ui/official-preview-notice';

const localeState = { pathname: '/infx/inference' };

mock.module('next/navigation', () => ({
  usePathname: () => localeState.pathname,
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  localeState.pathname = '/infx/inference';
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function renderNotice(element: ReactElement, testId: string) {
  act(() => root.render(element));
  return container.querySelector(`[data-testid="${testId}"]`);
}

const rubin = (...keys: string[]) =>
  includesVeraRubinPreview(
    keys.map((hwKey) => ({ hwKey })),
    'Kimi-K3',
    'agentic-traces',
    ['fp4'],
  );

describe('official preview notices', () => {
  it('recognizes each preview hardware family without cross-matching', () => {
    expect(includesJalapenoResult(['h100_vllm', 'jalapeno_teacup'])).toBe(true);
    expect(includesJalapenoResult(['jalapeno_fp4'])).toBe(true);
    expect(includesJalapenoResult(['h100_vllm', 'vr200_rubin-july'])).toBe(false);

    expect(rubin('h100_vllm', 'vr200_rubin-july')).toBe(true);
    expect(rubin('vr200_coreweave-vera-rubin')).toBe(true);
    expect(rubin('h100_vllm', 'jalapeno_teacup')).toBe(false);

    expect(includesTpuv7Result(['b200_vllm', 'tpuv7_vllm'])).toBe(true);
    expect(includesTpuv7Result(['tpuv7_fp8'])).toBe(true);
    expect(includesTpuv7Result(['h100_vllm', 'jalapeno_teacup'])).toBe(false);

    expect(includesTrainium3Result(['b300_vllm', 'trn3_vllm'])).toBe(true);
    expect(includesTrainium3Result(['trn3'])).toBe(true);
    expect(includesTrainium3Result(['tpuv7_vllm', 'h100_vllm'])).toBe(false);
  });

  it('identifies TPU7x data as an official preview in both locales', () => {
    const notice = renderNotice(<Tpuv7OfficialPreviewNotice />, 'tpuv7-official-preview-notice');
    expect(notice?.getAttribute('role')).toBe('note');
    expect(notice?.getAttribute('aria-label')).toBe('InferenceX Official Preview');
    expect(notice?.textContent).toContain('TPU7x results are an official preview');

    localeState.pathname = '/zh/infx/inference';
    const zhNotice = renderNotice(<Tpuv7OfficialPreviewNotice />, 'tpuv7-official-preview-notice');
    expect(zhNotice?.textContent).toContain('TPU7x 结果为官方预览');
  });

  it('identifies Trainium3 data as an official preview in both locales', () => {
    const notice = renderNotice(
      <Trainium3OfficialPreviewNotice />,
      'trainium3-official-preview-notice',
    );
    expect(notice?.getAttribute('role')).toBe('note');
    expect(notice?.getAttribute('aria-label')).toBe('InferenceX Official Preview');
    expect(notice?.textContent).toContain('Trainium3 results are an official preview');

    localeState.pathname = '/zh/infx/inference';
    const zhNotice = renderNotice(
      <Trainium3OfficialPreviewNotice />,
      'trainium3-official-preview-notice',
    );
    expect(zhNotice?.textContent).toContain('Trainium3 结果为官方预览');
  });

  it('identifies Jalapeño and Vera Rubin data as official previews in English', () => {
    const jalapenoNotice = renderNotice(
      <JalapenoOfficialPreviewNotice />,
      'jalapeno-official-preview-notice',
    );
    expect(jalapenoNotice?.getAttribute('role')).toBe('note');
    expect(jalapenoNotice?.getAttribute('aria-label')).toBe('InferenceX Official Preview');
    expect(jalapenoNotice?.textContent).toContain(
      'OpenAI Jalapeño results are an official preview',
    );

    const rubinNotice = renderNotice(
      <VeraRubinOfficialPreviewNotice />,
      'vera-rubin-official-preview-notice',
    );
    expect(rubinNotice?.getAttribute('role')).toBe('note');
    expect(rubinNotice?.textContent).toContain('Vera Rubin NVL72 results are an official preview');
  });

  it('renders natural Simplified Chinese copy under /zh', () => {
    localeState.pathname = '/zh/infx/inference';
    const notice = renderNotice(
      <VeraRubinOfficialPreviewNotice />,
      'vera-rubin-official-preview-notice',
    );

    expect(notice?.getAttribute('aria-label')).toBe('InferenceX 官方预览');
    expect(notice?.textContent).toContain('Vera Rubin NVL72 结果为官方预览');
    expect(notice?.textContent).toContain('随着验证和发布工作的推进');
  });

  it('keeps the note semantics and full copy in the inline variant', () => {
    const notice = renderNotice(
      <VeraRubinOfficialPreviewNotice variant="inline" />,
      'vera-rubin-official-preview-notice',
    );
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
    expect(selectPreviewSeries([published], ['vr200'])).toBeNull();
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
      expect(selectPreviewSeries([published, preview], ['vr200'])?.points).toEqual([preview]);
    }
  });

  it('uses plotted precision rather than all selected precisions for summary banners', () => {
    const show = (
      series: Parameters<typeof includesVeraRubinPreview>[0],
      precisions = ['fp4', 'fp8'],
    ) => includesVeraRubinPreview(series, published.model, 'agentic-traces', precisions);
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
    const series = selectPreviewSeries(points, ['vr200']);
    expect(series?.hwKey).toBe('vr200_dynamo-sglang');
    expect(series?.points.map((point) => point.x)).toEqual([2, 4]);
  });

  it('follows the plotted series when the first framework is hidden', () => {
    const visible = points.filter((point) => point.hwKey !== 'vr200_dynamo-sglang');
    const series = selectPreviewSeries(visible, ['vr200']);
    expect(series?.hwKey).toBe('vr200_tokenspeed');
    expect(series?.points.map((point) => point.x)).toEqual([3]);
  });

  it('returns null when no preview hardware is plotted', () => {
    expect(selectPreviewSeries(points, ['tpuv7'])).toBeNull();
  });
});
