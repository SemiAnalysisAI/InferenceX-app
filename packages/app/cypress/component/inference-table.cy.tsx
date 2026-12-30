import { chartDefinitions } from '@/components/inference/metric-registry';
import type { ChartDefinition } from '@/components/inference/types';
import InferenceTable from '@/components/inference/ui/InferenceTable';
import { createMockInferenceData } from '../support/mock-data';

const e2e = (chartDefinitions as ChartDefinition[]).find(({ chartType }) => chartType === 'e2e')!;

it('shows all key metrics and whole chip names next to each other at 1280 px', () => {
  cy.viewport(1280, 720);
  cy.mount(
    <div style={{ width: 1166 }}>
      <InferenceTable
        data={[
          createMockInferenceData({
            hwKey: 'gb300_dynamo-sglang',
            x: 181.2,
            tput_per_gpu: 2_993_171.1,
            tokensPerDollarH: { y: 2_984_879_726.4, roof: false },
            disagg: true,
            num_prefill_gpu: 64,
            num_decode_gpu: 32,
          }),
        ]}
        chartDefinition={e2e}
        selectedYAxisMetric="y_tokensPerDollarH"
      />
    </div>,
  );

  cy.contains('td', 'GB300 NVL72 (Dynamo SGLang)').invoke('height').should('be.lessThan', 40);
  cy.get('[data-testid="inference-results-table"] .overflow-x-auto').should(($scroller) => {
    expect($scroller[0].scrollWidth).to.equal($scroller[0].clientWidth);
  });
});
