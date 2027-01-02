// @test-environment jsdom
import { expect, it, vi } from 'bun:test';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';

import type { KnownIssueAnnotation } from '@/components/inference/utils/knownIssueAnnotations';
import { MOBILE_VIEWPORT_QUERY } from '@/hooks/useMediaQuery';
import { KNOWN_CONFIG_ISSUES } from '@/lib/benchmarks/known-issues';
import {
  SN50_PREVIEW_STRINGS,
  VERA_RUBIN_PREVIEW_STRINGS,
} from '@/lib/benchmarks/official-preview';
import { $, click, get, render } from '@/test/dom';
import { stubMatchMedia } from '@/test/match-media-stub';

import { PhoneChartNotices } from './PowerXChartNotices';

const annotation = {
  preview: {
    id: 'minimax-m4-official-preview',
    summary: 'InferenceX Official Preview',
    detail: 'Results may change as validation and publication continue.',
  },
  label: 'GB300 NVL72 (SGLang)',
  color: '#3f8f3f',
  points: [{ x: 1, y: 1 }],
} satisfies KnownIssueAnnotation;
const NOTICE = '[data-testid="minimax-m4-official-preview-notice"]';

it('lists the full notice above a phone chart and dismisses it', () => {
  stubMatchMedia({ [MOBILE_VIEWPORT_QUERY]: true });
  const onDismiss = vi.fn();
  render(
    <PhoneChartNotices
      annotations={[annotation]}
      onLinkClick={vi.fn()}
      onDismiss={onDismiss}
      dismissLabel="Dismiss notice"
    />,
  );
  const text = get(NOTICE).textContent;
  expect(text).toContain('GB300 NVL72 (SGLang)');
  expect(text).toContain('Results may change as validation and publication continue.');
  // The exported image keeps the notice, without its button.
  expect(get(NOTICE).closest('.no-export')).toBeNull();
  expect(get('[data-testid="chart-notice-dismiss"]').closest('.no-export')).not.toBeNull();
  click(get('[data-testid="chart-notice-dismiss"]'));
  expect(onDismiss).toHaveBeenCalledWith(annotation);
});

it('states identical phone preview caveats once while allowing independent dismissal', () => {
  stubMatchMedia({ [MOBILE_VIEWPORT_QUERY]: true });
  const onDismiss = vi.fn();
  const second = {
    ...annotation,
    label: 'TPU7x (SGLang)',
    preview: { ...annotation.preview, id: 'second' },
  };
  render(
    <PhoneChartNotices
      annotations={[annotation, second]}
      onLinkClick={vi.fn()}
      onDismiss={onDismiss}
      dismissLabel="Dismiss notice"
    />,
  );
  const summary = get('summary');
  expect(summary.textContent).toContain(annotation.label);
  expect(summary.textContent).toContain(second.label);
  expect(summary.textContent?.match(/Results may change/g)).toHaveLength(1);
  click(summary);
  click(get('details button:last-child'));
  expect(onDismiss).toHaveBeenCalledTimes(1);
  expect(onDismiss).toHaveBeenCalledWith(second);
});

it('shows hardware up front in the desktop workspace and keeps the full scope in exports', () => {
  stubMatchMedia({ [MOBILE_VIEWPORT_QUERY]: false });
  const onDismiss = vi.fn();
  const second: KnownIssueAnnotation = {
    ...annotation,
    label: 'TPU7x (SGLang)',
    preview: { ...annotation.preview, id: 'tpuv7-official-preview' },
  };
  render(
    <PhoneChartNotices
      inlineOnDesktop
      annotations={[annotation, second]}
      onLinkClick={vi.fn()}
      onDismiss={onDismiss}
      dismissLabel="Dismiss notice"
    />,
  );
  expect(get('summary').textContent).toContain('Preview');
  expect(get('summary').textContent).not.toContain(annotation.preview.detail);
  expect(get(NOTICE).textContent).toContain(annotation.label);
  expect(get(`${NOTICE} .sr-only`).textContent).toContain('(SGLang)');
  expect(get('details').hasAttribute('open')).toBe(false);
  const exported = get('.export-only');
  expect(exported.closest('.no-export, details')).toBeNull();
  expect(exported.textContent).toContain(annotation.label);
  expect(exported.textContent).toContain(second.label);
  expect(exported.textContent).toContain(annotation.preview.summary);
  expect(exported.textContent).toContain(annotation.preview.detail);
  click(get('summary'));
  expect(get('details').hasAttribute('open')).toBe(true);
  expect(get('details p').textContent).toContain(annotation.preview.detail);
  click(get('details button:last-child'));
  expect(onDismiss).toHaveBeenCalledTimes(1);
  expect(onDismiss).toHaveBeenCalledWith(second);
});

it('presents one localized workspace preview on a phone', () => {
  stubMatchMedia({ [MOBILE_VIEWPORT_QUERY]: true });
  const zh = VERA_RUBIN_PREVIEW_STRINGS.zh;
  const rubin: KnownIssueAnnotation = {
    ...annotation,
    preview: { id: 'vera-rubin-official-preview', summary: zh.title, detail: zh.chartDetail },
    label: 'Vera Rubin NVL72 (Dynamo TRTLLM)',
  };
  render(
    <PathnameContext.Provider value="/zh/infx/inference/deepseek-v4">
      <PhoneChartNotices
        inlineOnDesktop
        annotations={[rubin]}
        onLinkClick={vi.fn()}
        onDismiss={vi.fn()}
        dismissLabel="关闭提示"
      />
    </PathnameContext.Provider>,
  );
  expect(get('summary').textContent).toContain('预览');
  expect(get('summary').textContent).toContain('Vera Rubin NVL72');
  click(get('summary'));
  expect(get('details p').textContent).toContain(zh.chartDetail);
  expect(get('details button').getAttribute('aria-label')).toContain(rubin.label);
});

it('leaves precision warnings and known issue links visible beside routine previews', () => {
  stubMatchMedia({ [MOBILE_VIEWPORT_QUERY]: true });
  const warning = SN50_PREVIEW_STRINGS.en;
  const issue = KNOWN_CONFIG_ISSUES[0];
  const onLinkClick = vi.fn();
  const problem: KnownIssueAnnotation = {
    issue,
    label: 'GB300 NVL72 (Dynamo TRTLLM)',
    color: '#3f8f3f',
    points: [{ x: 1, y: 1 }],
  };
  render(
    <PhoneChartNotices
      inlineOnDesktop
      annotations={[
        annotation,
        {
          ...annotation,
          preview: {
            id: 'sn50-official-non-standard-preview',
            summary: warning.title,
            detail: warning.chartDetail,
          },
          label: 'SN50',
        },
        problem,
      ]}
      onLinkClick={onLinkClick}
      onDismiss={vi.fn()}
      dismissLabel="Dismiss notice"
    />,
  );
  expect(get('summary').textContent).toContain('GB300');
  const accuracy = get('[data-testid="sn50-official-non-standard-preview-notice"]');
  expect(accuracy.closest('details, .no-export')).toBeNull();
  expect(accuracy.textContent).toContain(warning.chartDetail);
  const link = get('[data-testid="known-issue-annotation"] a');
  expect(link.closest('details, .no-export')).toBeNull();
  expect(link.getAttribute('href')).toBe(issue.url);
  expect(link.textContent).toContain(issue.summary);
  expect(link.textContent).toContain(issue.issueRef);
  link.addEventListener('click', (event) => event.preventDefault());
  click(link);
  expect(onLinkClick).toHaveBeenCalledWith(problem);
});

it('leaves wider charts outside the workspace to the in-plot boxes', () => {
  stubMatchMedia({ [MOBILE_VIEWPORT_QUERY]: false });
  render(
    <PhoneChartNotices
      annotations={[annotation]}
      onLinkClick={vi.fn()}
      onDismiss={vi.fn()}
      dismissLabel="Dismiss notice"
    />,
  );
  expect($(NOTICE)).toBeNull();
});
