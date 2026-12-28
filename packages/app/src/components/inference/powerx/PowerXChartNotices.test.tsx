// @test-environment jsdom
import { expect, it, vi } from 'bun:test';

import type { KnownIssueAnnotation } from '@/components/inference/utils/knownIssueAnnotations';
import { MOBILE_VIEWPORT_QUERY } from '@/hooks/useMediaQuery';
import { $, click, get, render } from '@/test/dom';
import { stubMatchMedia } from '@/test/match-media-stub';

import { PhoneChartNotices } from './PowerXChartNotices';

const annotation: KnownIssueAnnotation = {
  preview: {
    id: 'minimax-m4-official-preview',
    summary: 'InferenceX Official Preview',
    detail: 'Results may change as validation and publication continue.',
  },
  label: 'GB300 NVL72 (SGLang)',
  color: '#3f8f3f',
  points: [{ x: 1, y: 1 }],
};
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

it('leaves wider charts to the in-plot boxes', () => {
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
