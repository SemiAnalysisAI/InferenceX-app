// @test-environment jsdom
import { expect, it, mock } from 'bun:test';

import type { OverviewPageData } from '@/lib/overview/overview-data';
import { eventually, get, intercept, render, type } from '@/test/dom';

mock.module('next/navigation', () => ({ useRouter: () => ({ push() {}, replace() {} }) }));
const { OverviewNavigationProvider, useOverviewData } = await import('./overview-navigation');
const { OverviewTierSlider } = await import('./overview-tier-slider');

const data = {
  models: [],
  tier: 50,
  engineScope: 'community',
  comparisonMode: 'hardware',
  referenceHardware: 'b200',
  modelScope: 'default',
  rowScope: 'all',
  hardwareRowScope: 'all',
  unchangedRowCount: 0,
  emptyRowCount: 0,
  historicalWindow: null,
} as OverviewPageData;

function Slider() {
  const props = useOverviewData();
  return <OverviewTierSlider {...props} locale="en" label="Tier" unit="tok/s/user" />;
}

it('returns to the tier of the numbers on the page when a request fails', async () => {
  const requests = intercept('GET', /tier=/u, { status: 500 });
  render(
    <OverviewNavigationProvider initialData={data} initialHref="/overview">
      <Slider />
    </OverviewNavigationProvider>,
  );
  const slider = get<HTMLInputElement>('input');
  type(slider, `{selectall}${Number(slider.value) + 1}`);
  expect(slider.dataset.tier).not.toBe('50');
  await eventually(() => expect(slider.dataset.tier).toBe('50'));
  expect(requests.calls).toHaveLength(1);
});
