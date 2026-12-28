// @test-environment jsdom
import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';
import { expect, it, mock } from 'bun:test';

import { InferenceContextsProvider } from '@/components/inference/InferenceContext';
import { Model } from '@/lib/catalog/data-mappings';
import { click, get, render, type } from '@/test/dom';
import { createMockInferenceContextValues } from '@/test/mock-providers';

import CustomGpuValuePanel from './CustomGpuValuePanel';

it('applies the default powers it shows after the model changes', () => {
  const setUserPowers = mock();
  const panel = (selectedModel: Model) => {
    const value = createMockInferenceContextValues({
      selectedModel,
      selectedYAxisMetric: 'y_powerUser',
      setUserPowers,
    });
    return (
      <InferenceContextsProvider data={value} filters={value} display={value} actions={value}>
        <CustomGpuValuePanel loading={false} kind="powers" />
      </InferenceContextsProvider>
    );
  };
  const applied = () => (setUserPowers.mock.lastCall![0] as Record<string, number>).b200;
  const { rerender } = render(panel(Model.DeepSeek_R1));
  const field = get<HTMLInputElement>('#cost-input-b200');

  type(field, '{selectall}9');
  click(get('[data-testid="custom-powers-calculate"]'));
  expect(applied()).toBe(9);

  rerender(panel(Model.DeepSeek_V4_Pro));
  expect(Number(field.value)).toBe(HW_REGISTRY.b200.power!);
  expect(applied()).toBe(HW_REGISTRY.b200.power!);
});
