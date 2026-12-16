import { useState } from 'react';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';

import {
  ModelSelector,
  ScenarioSelector,
  PrecisionSelector,
} from '@/components/ui/chart-selectors';
import {
  TooltipContent,
  TooltipProvider,
  TooltipRoot,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { LabelWithTooltip } from '@/components/ui/label-with-tooltip';
import { OptionInfo } from '@/components/ui/option-info';
import { Model, Scenario } from '@/lib/catalog/data-mappings';

describe('PowerX phone model selector', () => {
  it('fits the Kimi model and drafter on separate lines', () => {
    cy.viewport(320, 844);
    cy.mount(
      <div className="w-48">
        <ModelSelector
          heading
          value={Model.Kimi_K3_1_Pro}
          drafter="sglang"
          availableModels={[Model.Kimi_K3_1_Pro]}
          onChange={cy.stub()}
          onDrafterChange={cy.stub()}
        />
      </div>,
    );
    cy.get('[role="combobox"] [data-slot="select-values"]').should(($label) => {
      expect($label.prop('innerText')).to.equal('Kimi K3.1 Pro 2.8T\nRadixArk DFlash');
      expect($label[0].scrollWidth).to.equal($label[0].clientWidth);
    });
  });
});

describe('Consistent informational help', () => {
  for (const [locale, width] of [
    ['en', 390],
    ['zh', 1280],
  ] as const) {
    it(`uses the same surface for label, option and action hints (${locale}, ${width}px)`, () => {
      cy.viewport(width, 844);
      const label = locale === 'zh' ? '配置' : 'Configuration';
      const explanation =
        locale === 'zh' ? '查看当前模型的配置说明。' : 'Inspect the current model configuration.';
      cy.mount(
        <PathnameContext.Provider
          value={locale === 'zh' ? '/zh/infx/inference' : '/infx/inference'}
        >
          <div className="space-y-6 p-4" style={{ minHeight: 1200 }}>
            <LabelWithTooltip htmlFor="test-label" label={label} tooltip={explanation} />
            <input id="test-label" data-testid="unrelated-input" defaultValue="unchanged" />
            <OptionInfo label={label} value="test-option">
              {explanation}
            </OptionInfo>
            <TooltipProvider delayDuration={0}>
              <TooltipRoot>
                <TooltipTrigger asChild>
                  <button data-testid="hint-action" onClick={cy.stub().as('action')}>
                    {label}
                  </button>
                </TooltipTrigger>
                <TooltipContent data-testid="action-hint">{explanation}</TooltipContent>
              </TooltipRoot>
            </TooltipProvider>
          </div>
        </PathnameContext.Provider>,
      );
      let sharedStyle: Record<string, string>;
      const checkSurface = ($content: JQuery<HTMLElement>) => {
        const element = $content[0];
        const css = element.ownerDocument.defaultView!.getComputedStyle(element);
        const style = Object.fromEntries(
          [
            'padding',
            'fontSize',
            'lineHeight',
            'fontWeight',
            'borderRadius',
            'backgroundColor',
            'borderColor',
          ].map((key) => [key, css[key as keyof CSSStyleDeclaration]]),
        ) as Record<string, string>;
        if (sharedStyle) expect(style).to.deep.equal(sharedStyle);
        else sharedStyle = style;
        const bounds = element.getBoundingClientRect();
        expect(bounds.left).to.be.at.least(0);
        expect(bounds.right).to.be.at.most(element.ownerDocument.documentElement.clientWidth);
      };
      for (const [trigger, content] of [
        ['option-help-test-label', 'option-help-content-test-label'],
        ['option-help-test-option', 'option-help-content-test-option'],
      ]) {
        cy.get(`[data-testid="${trigger}"] [data-slot="info-help-icon"]`).should(($icon) => {
          const icon = $icon[0];
          const bounds = icon.getBoundingClientRect();
          const css = icon.ownerDocument.defaultView!.getComputedStyle(icon);
          expect(bounds.width, 'same circular hover surface for every help placement').to.equal(24);
          expect(bounds.height).to.equal(bounds.width);
          expect(parseFloat(css.borderRadius)).to.be.at.least(bounds.width / 2);
          const target = icon.parentElement!.getBoundingClientRect();
          expect(bounds.left).to.be.at.least(target.left);
          expect(bounds.right).to.be.at.most(target.right);
          expect(bounds.top).to.be.at.least(target.top);
          expect(bounds.bottom).to.be.at.most(target.bottom);
          if (trigger === 'option-help-test-option') {
            expect(target.width, 'keep the larger option touch target').to.equal(
              width < 768 ? 44 : 32,
            );
          }
        });
        cy.get('[data-testid="unrelated-input"]').focus();
        cy.get(`[data-testid="${trigger}"]`).trigger('pointerover', { pointerType: 'mouse' });
        cy.get(`[data-testid="${content}"]`)
          .should('be.visible')
          .and('contain.text', explanation)
          .should(checkSurface);
        cy.get('[data-testid="unrelated-input"]')
          .should('have.focus')
          .and('have.value', 'unchanged');
        cy.get(`[data-testid="${content}"]`).then(($hoverContent) => {
          cy.get(`[data-testid="${trigger}"]`).click();
          cy.get(`[data-testid="${content}"]`)
            .should(($clickedContent) => {
              expect($clickedContent[0], 'hover and click keep the same surface').to.equal(
                $hoverContent[0],
              );
            })
            .should(checkSurface);
        });
        cy.get('body').type('{esc}');
        cy.get(`[data-testid="${content}"]`).should('not.exist');
        cy.get(`[data-testid="${trigger}"]`).should('have.focus');
        cy.press(Cypress.Keyboard.Keys.SPACE);
        cy.get(`[data-testid="${content}"]`).should('be.visible').should(checkSurface);
        cy.get('body').click(0, 0);
        cy.get(`[data-testid="${content}"]`).should('not.exist');
      }
      cy.get('[data-testid="hint-action"]').trigger('pointermove', { pointerType: 'mouse' });
      cy.get('[data-testid="action-hint"]').should('be.visible').should(checkSurface);
      cy.get('[data-testid="hint-action"]').click();
      cy.get('@action').should('have.been.calledOnce');
    });
  }
});

function ScenarioSelectorHarness({ initial = Scenario.AgenticTraces }: { initial?: Scenario }) {
  const [value, setValue] = useState<string>(initial);
  return (
    <TooltipProvider delayDuration={0}>
      <ScenarioSelector
        value={value}
        onChange={setValue}
        availableScenarios={[Scenario.EightK_OneK, Scenario.AgenticTraces]}
        data-testid="scenario-selector"
      />
    </TooltipProvider>
  );
}

function PrecisionSelectorHarness() {
  const [value, setValue] = useState(['FP8']);
  return (
    <TooltipProvider>
      <PrecisionSelector
        value={value}
        onChange={setValue}
        availablePrecisions={['FP8', 'FP4', 'BF16']}
        data-testid="precision-multiselect"
      />
    </TooltipProvider>
  );
}

function SelectableContextHarness() {
  const [multipleOptions, setMultipleOptions] = useState(false);
  const [scenario, setScenario] = useState(Scenario.EightK_OneK);
  const [precisions, setPrecisions] = useState(['fp4']);
  return (
    <TooltipProvider>
      <button
        data-testid="toggle-options"
        onClick={() => {
          setMultipleOptions(!multipleOptions);
          setScenario(Scenario.EightK_OneK);
          setPrecisions(['fp4']);
        }}
      >
        Change available configurations
      </button>
      <div className="grid grid-cols-2 gap-3 p-4">
        <ScenarioSelector
          value={scenario}
          onChange={setScenario}
          availableScenarios={
            multipleOptions
              ? [Scenario.EightK_OneK, Scenario.AgenticTraces]
              : [Scenario.EightK_OneK]
          }
          data-testid="scenario-selector"
        />
        <PrecisionSelector
          value={precisions}
          onChange={setPrecisions}
          availablePrecisions={multipleOptions ? ['fp4', 'fp8', 'bf16'] : ['fp4']}
          data-testid="precision-multiselect"
        />
      </div>
    </TooltipProvider>
  );
}

function assertClosedScenarioHasNoHelp(height: number) {
  cy.get('[data-testid="scenario-selector"]').should(($control) => {
    const control = $control[0];
    expect(
      control.parentElement!.querySelector('[data-slot="info-help"]'),
      'the label carries the only help icon on the closed control',
    ).to.equal(null);
    expect(control.getBoundingClientRect().height, 'control keeps its shared height').to.equal(
      height,
    );
  });
}

function assertDisabledBenchmarkControls() {
  cy.get('[role="combobox"]')
    .should('have.length', 1)
    .each(($control) => {
      cy.wrap($control)
        .should('be.disabled')
        .and('have.css', 'cursor', 'not-allowed')
        .and('have.attr', 'aria-expanded', 'false')
        .then(() => {
          $control[0].click();
          $control[0].focus();
          expect($control[0].ownerDocument.activeElement).not.to.equal($control[0]);
        });
    });
  cy.get('[data-slot="select-content"]').should('not.exist');
}

describe('Chart Selectors', () => {
  for (const width of [390, 1280]) {
    it(`keeps fixed and selectable values the same height when disabled and enabled at ${width}px`, () => {
      cy.viewport(width, 900);
      cy.mount(<SelectableContextHarness />);
      const height = width < 768 ? '44px' : '36px';
      const assertHeights = () => {
        cy.get('[data-testid="scenario-selector"]').should('have.css', 'height', height);
        cy.get('[data-testid="precision-multiselect"]').should('have.css', 'height', height);
      };
      assertDisabledBenchmarkControls();
      cy.get('[data-testid="scenario-selector"]').should('not.exist');
      cy.get('[data-testid="precision-multiselect"]').should('have.css', 'height', height);
      cy.get('[data-testid="toggle-options"]').click();
      cy.get('[role="combobox"]')
        .should('have.length', 2)
        .each(($control) => {
          cy.wrap($control).should('be.enabled');
        });
      assertHeights();
      cy.get('[data-testid="scenario-selector"]').click('right');
      cy.contains('[data-select-option]', 'Agentic').click();
      cy.get('[data-testid="scenario-selector"]').should('contain.text', 'Agentic');
      cy.get('[data-slot="select-content"]').should('not.exist');
      for (const precision of ['FP8', 'BF16']) {
        cy.get('[data-testid="precision-multiselect"]').click('right');
        cy.contains('[role="option"]', precision).click();
        cy.get('[data-slot="select-content"]').should('not.exist');
        assertHeights();
      }
      cy.get('[data-testid="precision-multiselect"] [title]').should(
        'have.attr',
        'title',
        'FP4, FP8, BF16',
      );
      cy.get('[data-testid="precision-multiselect"] [data-slot="select-chip"]')
        .should('have.length', 3)
        .should(($chips) => {
          const tops = [...$chips].map((chip) => chip.getBoundingClientRect().top);
          expect(new Set(tops).size, 'precision chips stay on a single row').to.equal(1);
        });
      if (width === 390) {
        cy.get('[data-testid="precision-multiselect"] [data-slot="select-values"]').should(
          ($values) => {
            const values = $values[0];
            expect(
              values.scrollWidth,
              'all chips remain reachable by horizontal scrolling',
            ).to.be.greaterThan(values.clientWidth);
            expect(values.ownerDocument.defaultView!.getComputedStyle(values).overflowX).to.equal(
              'auto',
            );
          },
        );
      }
      cy.get('[data-testid="precision-multiselect"]').click('right');
      cy.get('[role="option"][aria-selected="true"]').should('have.length', 3);
      cy.get('[data-testid="toggle-options"]').click();
      cy.get('button#scenario-select').should('not.exist');
      cy.get('button#precision-select').should('have.text', 'FP4');
      assertDisabledBenchmarkControls();
      cy.get('[data-testid="precision-multiselect"]').should('have.css', 'height', height);
    });
  }

  it('keeps single-value benchmark context readable on Chinese phones', () => {
    cy.viewport(390, 720);
    cy.mount(
      <PathnameContext.Provider value="/zh/infx/inference">
        <TooltipProvider delayDuration={0}>
          <div className="grid gap-3 p-4">
            <ScenarioSelector
              value={Scenario.EightK_OneK}
              onChange={() => {}}
              availableScenarios={[Scenario.EightK_OneK]}
            />
            <PrecisionSelector value={['fp4']} onChange={() => {}} availablePrecisions={['fp4']} />
          </div>
        </TooltipProvider>
      </PathnameContext.Provider>,
    );
    cy.get('label[for="scenario-select"]').should('not.exist');
    cy.get('button#scenario-select').should('not.exist');
    cy.get('label[for="precision-select"]').should('have.text', '精度');
    cy.get('button#precision-select').should('be.visible').and('have.text', 'FP4');
    cy.get('[role="combobox"]').each(($value) => {
      const bounds = $value[0].getBoundingClientRect();
      expect(bounds.height).to.be.at.least(44);
      expect(bounds.right).to.be.at.most(390);
    });
  });

  describe('ScenarioSelector', () => {
    it('explains the agentic workload in its menu option, linking to /infx/agentx', () => {
      cy.mount(<ScenarioSelectorHarness />);
      assertClosedScenarioHasNoHelp(36);
      cy.get('[data-testid="scenario-selector"]').click('right');
      cy.get('[data-testid="option-help-agentic-traces"]').trigger('pointerover', {
        pointerType: 'mouse',
      });

      cy.contains('Realistic Long-Context, Multi-Turn Agentic Workload with Sub-Agents').should(
        'be.visible',
      );
      cy.get('[data-testid="scenario-agentic-info-link"]')
        .should('be.visible')
        .and('have.attr', 'href', '/infx/agentx')
        .then(($link) => {
          const followLink = cy.spy().as('followAgenticLink');
          $link[0].addEventListener('click', (event) => {
            followLink(event.defaultPrevented);
            event.preventDefault();
          });
        })
        .click();
      cy.get('@followAgenticLink').should('have.been.calledOnceWith', false);
    });

    it('keeps the Agentic explainer in the menu on Chinese phones', () => {
      cy.viewport(390, 720);
      cy.mount(
        <PathnameContext.Provider value="/zh/infx/inference">
          <TooltipProvider delayDuration={0}>
            <div className="w-40 p-3">
              <ScenarioSelector
                value={Scenario.AgenticTraces}
                onChange={() => {}}
                availableScenarios={[Scenario.AgenticTraces, Scenario.EightK_OneK]}
                data-testid="scenario-selector"
              />
            </div>
          </TooltipProvider>
        </PathnameContext.Provider>,
      );
      assertClosedScenarioHasNoHelp(44);
      cy.get('[data-testid="scenario-selector"]').click('right');
      cy.get('[data-testid="option-help-agentic-traces"]').trigger('pointerover', {
        pointerType: 'mouse',
      });
      cy.contains('真实的长上下文、多轮、带子智能体（sub-agent）的智能体工作负载。').should(
        'be.visible',
      );
      cy.get('[data-testid="scenario-agentic-info-link"]')
        .should('be.visible')
        .and('have.attr', 'href', '/zh/infx/agentx');
    });

    for (const locale of ['en', 'zh']) {
      it(`keeps retired choices selectable in one fixed-length group with inline status (${locale})`, () => {
        cy.viewport(390, 720);
        cy.mount(
          <PathnameContext.Provider
            value={locale === 'zh' ? '/zh/infx/inference' : '/infx/inference'}
          >
            <TooltipProvider delayDuration={0}>
              <div className="w-44 p-3">
                <ScenarioSelector
                  value={Scenario.AgenticTraces}
                  onChange={cy.stub().as('changeScenario')}
                  availableScenarios={[
                    Scenario.AgenticTraces,
                    Scenario.EightK_OneK,
                    Scenario.OneK_OneK,
                  ]}
                  model={Model.Qwen3_5}
                  data-testid="scenario-selector"
                />
              </div>
            </TooltipProvider>
          </PathnameContext.Provider>,
        );
        cy.get('[data-testid="scenario-selector"]').click('right');
        const active = locale === 'zh' ? '固定序列长度' : 'Fixed Sequence Length';
        const deprecated = locale === 'zh' ? '1K / 1K（已弃用）' : '1K / 1K (deprecated)';
        const deprecatedEightK = locale === 'zh' ? '8K / 1K（已弃用）' : '8K / 1K (deprecated)';
        cy.get('[data-slot="select-label"]').should('have.length', 1);
        cy.contains('[data-select-option]', deprecated).should(($option) => {
          const option = $option[0];
          const label = option.querySelector('span')!;
          const css = label.ownerDocument.defaultView!.getComputedStyle(label);
          expect(
            label.getBoundingClientRect().height,
            'status fits on one line on phones',
          ).to.be.at.most(parseFloat(css.lineHeight) + 1);
          const popup = option.closest('[data-slot="select-content"]')!.getBoundingClientRect();
          expect(popup.left).to.be.at.least(0);
          expect(popup.right).to.be.at.most(option.ownerDocument.documentElement.clientWidth);
        });
        cy.contains('[data-slot="select-label"]', new RegExp(`^${active}$`, 'u'))
          .closest('[role="rowgroup"]')
          .find('[data-select-option]')
          .should('have.length', 2)
          .then(($options) => {
            expect([...$options].map((option) => option.textContent)).to.deep.equal([
              deprecatedEightK,
              deprecated,
            ]);
          });
        cy.get('[data-testid="selector-category-deprecated-info"]').should('not.exist');
        cy.get(`[data-testid="option-help-${Scenario.OneK_OneK}"]`).trigger('pointerover', {
          pointerType: 'mouse',
        });
        cy.get(`[data-testid="option-help-content-${Scenario.OneK_OneK}"]`).should(
          'contain.text',
          locale === 'zh'
            ? 'CI 容量已重新分配给智能体编程和多轮对话场景。'
            : 'CI capacity was reallocated to agentic coding and multi-turn chat scenarios.',
        );
        cy.get(`[data-testid="option-help-${Scenario.OneK_OneK}"]`).trigger('pointerout', {
          pointerType: 'mouse',
        });
        cy.get(`[data-testid="option-help-content-${Scenario.OneK_OneK}"]`).should('not.exist');
        cy.contains('[data-select-option]', '1K / 1K').click();
        cy.get('@changeScenario').should('have.been.calledOnceWith', Scenario.OneK_OneK);
        cy.get('[data-slot="select-content"]').should('not.exist');
      });
    }

    it('keeps scenario explainers out of the closed control for every scenario', () => {
      cy.mount(<ScenarioSelectorHarness initial={Scenario.EightK_OneK} />);
      cy.get('[data-testid="scenario-selector"]').should('contain.text', '8K / 1K');
      assertClosedScenarioHasNoHelp(36);

      cy.get('[data-testid="scenario-selector"]').click();
      cy.contains('[data-select-option]', 'Agentic').click();
      cy.get('[data-testid="scenario-selector"]').should('contain.text', 'Agentic');
      assertClosedScenarioHasNoHelp(36);
    });
  });

  describe('PrecisionSelector', () => {
    for (const locale of ['en', 'zh']) {
      it(`separates the compact selection count from the minimum and keeps it accurate (${locale})`, () => {
        cy.viewport(locale === 'zh' ? 390 : 1280, 720);
        cy.mount(
          <PathnameContext.Provider
            value={locale === 'zh' ? '/zh/infx/inference' : '/infx/inference'}
          >
            <div className="w-44">
              <PrecisionSelectorHarness />
            </div>
          </PathnameContext.Provider>,
        );
        const assertSummary = (count: number) => {
          cy.get('[data-slot="select-summary"]').should(($summary) => {
            const [selected, minimum] = [...$summary[0].children] as HTMLElement[];
            const win = selected.ownerDocument.defaultView!;
            expect(selected.textContent).to.equal(
              locale === 'zh' ? `${count} 项已选择` : `${count} selected`,
            );
            expect(minimum.textContent).to.equal(locale === 'zh' ? '最少：1' : 'Minimum: 1');
            expect(win.getComputedStyle(selected).fontSize).to.equal('12px');
            expect(win.getComputedStyle(minimum).fontSize).to.equal('12px');
            const countBounds = selected.getBoundingClientRect();
            const minimumBounds = minimum.getBoundingClientRect();
            expect(minimumBounds.top).to.equal(countBounds.top);
            expect(minimumBounds.left - countBounds.right).to.be.at.least(12);
            expect(minimumBounds.right).to.be.at.most($summary[0].getBoundingClientRect().right);
          });
        };
        cy.get('[data-testid="precision-multiselect"]').click('right');
        assertSummary(1);
        cy.contains('[role="option"]', 'FP8').should('be.disabled');
        cy.contains('[role="option"]', 'FP4').click();
        cy.get('[data-slot="select-content"]').should('not.exist');
        cy.get('[data-testid="precision-multiselect"]').click('right');
        assertSummary(2);
        cy.contains('[role="option"]', 'FP8').click();
        cy.get('[data-slot="select-content"]').should('not.exist');
        cy.get('[data-testid="precision-multiselect"]').click('right');
        assertSummary(1);
        cy.contains('[role="option"]', 'FP4').should('be.disabled');
      });
    }

    it('keeps the fixed precision visible without a one-option menu', () => {
      cy.mount(
        <TooltipProvider>
          <div data-testid="selector-host">
            <PrecisionSelector
              value={['FP8']}
              onChange={() => {}}
              availablePrecisions={['FP8']}
              data-testid="precision-multiselect"
            />
          </div>
        </TooltipProvider>,
      );
      cy.get('[data-testid="selector-host"]').should('exist');
      cy.get('button[data-testid="precision-multiselect"]')
        .should('be.visible')
        .and('have.text', 'FP8');
      cy.get('label[for="precision-select"]').should('have.text', 'Precision');
      cy.get('[role="combobox"]')
        .should('be.disabled')
        .and('have.css', 'cursor', 'not-allowed')
        .and('have.css', 'opacity', '1');
      cy.get('[data-slot="select-chip"]').should('not.exist');
      cy.get('[data-slot="select-values"] .text-foreground').should('have.text', 'FP8');
    });
  });
});
