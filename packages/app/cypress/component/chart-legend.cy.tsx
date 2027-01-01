import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { Profiler, useRef, useState } from 'react';

import LegendPointsDialog from '@/components/inference/ui/LegendPointsDialog';
import { OffloadHaloLegendKey } from '@/components/inference/ui/OffloadHaloLegendKey';
import type { InferenceData } from '@/components/inference/types';
import { buildLegendPointsRows } from '@/components/inference/utils/legend-points-table';
import ChartLegend, { type CommonLegendItemProps } from '@/components/ui/chart-legend';
import { D3ChartWrapper } from '@/components/ui/d3-chart-wrapper';

const MOCK_ITEMS: CommonLegendItemProps[] = [
  {
    name: 'h100-sxm',
    hw: 'h100-sxm',
    label: 'NVIDIA H100 SXM',
    color: '#76b900',
    isActive: true,
    onClick: () => {},
  },
  {
    name: 'h200-sxm',
    hw: 'h200-sxm',
    label: 'NVIDIA H200 SXM',
    color: '#1a9641',
    isActive: true,
    onClick: () => {},
  },
  {
    name: 'mi300x',
    hw: 'mi300x',
    label: 'AMD MI300X',
    color: '#ed1c24',
    isActive: true,
    onClick: () => {},
  },
  {
    name: 'b200-sxm',
    hw: 'b200-sxm',
    label: 'NVIDIA B200 SXM',
    color: '#2b83ba',
    isActive: true,
    onClick: () => {},
  },
];

describe('ChartLegend in an enclosing controls panel', () => {
  it('shows controls without a second toggle or changing the saved expansion state', () => {
    const onExpandedChange = cy.stub().as('expandedChange');
    const onHighContrast = cy.stub().as('highContrastChange');
    const onReset = cy.stub().as('resetFilter');
    const onHardware = cy.stub().as('hardwareChange');
    cy.mount(
      <ChartLegend
        legendItems={MOCK_ITEMS.map((item) => ({ ...item, onClick: onHardware }))}
        variant="sidebar"
        isLegendExpanded={false}
        collapsible={false}
        onExpandedChange={onExpandedChange}
        switches={[
          {
            id: 'embedded-high-contrast',
            label: 'High Contrast',
            checked: false,
            onCheckedChange: onHighContrast,
          },
        ]}
        reset={{ id: 'embedded-reset', onClick: onReset, disabled: false }}
      />,
    );
    cy.get('[data-testid="legend-open-button"], [data-testid="legend-close-button"]').should(
      'not.exist',
    );
    cy.contains('label', 'NVIDIA H100 SXM').should('be.visible').click();
    cy.get('@hardwareChange').should('have.been.calledWith', 'h100-sxm');
    cy.get('#embedded-high-contrast').should('be.visible').click();
    cy.get('@highContrastChange').should('have.been.calledWith', true);
    cy.get('[data-testid="embedded-reset"]').should('be.visible').click();
    cy.get('@resetFilter').should('have.been.calledOnce');
    cy.get('@expandedChange').should('not.have.been.called');
  });
});

describe('ChartLegend blocked items', () => {
  const reason =
    "vLLM and SGLang use engine-specific benchmark implementations, so their numbers aren't directly comparable in this view. Remove the SGLang configs first to switch.";

  it('explains why an inactive item cannot be enabled and still reports the click', () => {
    const onHardware = cy.stub().as('hardwareChange');
    cy.mount(
      <ChartLegend
        legendItems={[
          { ...MOCK_ITEMS[0], onClick: onHardware },
          {
            ...MOCK_ITEMS[1],
            isActive: false,
            blockedReason: reason,
            onClick: onHardware,
          },
        ]}
        variant="sidebar"
        isLegendExpanded
        onExpandedChange={() => {}}
      />,
    );
    cy.get('#checkbox-h200-sxm')
      .should('have.attr', 'aria-disabled', 'true')
      .invoke('attr', 'aria-describedby')
      .then((descriptionId) => {
        cy.get(`#${descriptionId}`).should('have.text', reason);
      });
    cy.contains('label', 'NVIDIA H200 SXM')
      .should('have.attr', 'title', reason)
      .and('have.class', 'cursor-not-allowed')
      .click();
    cy.get('@hardwareChange').should('have.been.calledWith', 'h200-sxm');
    cy.get('#checkbox-h100-sxm').should('not.have.attr', 'aria-disabled');
    cy.contains('label', 'NVIDIA H100 SXM').should('have.class', 'cursor-pointer');
  });

  it('ignores the blocked reason once the item is active', () => {
    cy.mount(
      <ChartLegend
        legendItems={[{ ...MOCK_ITEMS[1], isActive: true, blockedReason: reason }]}
        variant="sidebar"
        isLegendExpanded
        onExpandedChange={() => {}}
      />,
    );
    cy.get('#checkbox-h200-sxm').should('not.have.attr', 'aria-disabled');
    cy.get('#checkbox-h200-sxm').should('not.have.attr', 'aria-describedby');
    cy.contains('label', 'NVIDIA H200 SXM').should('not.have.attr', 'title', reason);
  });
});

function ChartLegendWrapper({
  items = MOCK_ITEMS,
  inChart = false,
  workspace = false,
  grouped = false,
  extraAdvancedSwitches = 0,
  onQuickFilters = () => {},
}: {
  items?: CommonLegendItemProps[];
  inChart?: boolean;
  workspace?: boolean;
  grouped?: boolean;
  extraAdvancedSwitches?: number;
  onQuickFilters?: () => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const [legendItems, setLegendItems] = useState(items);
  const [optimal, setOptimal] = useState(true);
  const [gradientLabels, setGradientLabels] = useState(false);
  const [logScale, setLogScale] = useState(false);
  const [extraChecked, setExtraChecked] = useState<Record<string, boolean>>({});
  const svgRef = useRef<SVGSVGElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);

  const handleItemClick = (name: string) => {
    setLegendItems((prev) =>
      prev.map((item) =>
        (item.hw || item.name) === name ? { ...item, isActive: !item.isActive } : item,
      ),
    );
  };

  const itemsWithHandler = legendItems.map((item) => ({
    ...item,
    onClick: handleItemClick,
  }));

  const legend = (
    <ChartLegend
      legendItems={itemsWithHandler}
      isLegendExpanded={expanded}
      onExpandedChange={setExpanded}
      variant={workspace ? 'workspace' : 'sidebar'}
      onItemRemove={workspace ? handleItemClick : undefined}
      grouped={grouped}
      switches={
        inChart
          ? [
              {
                id: 'optimal',
                label: 'Optimal Only',
                checked: optimal,
                onCheckedChange: setOptimal,
                infoTooltip: 'Only show the optimal data points.',
              },
              {
                id: 'gradient-labels',
                label: 'Gradient Labels',
                checked: gradientLabels,
                onCheckedChange: setGradientLabels,
              },
              {
                id: 'log-scale',
                label: 'Log Scale',
                checked: logScale,
                onCheckedChange: setLogScale,
                advanced: true,
              },
              ...Array.from({ length: extraAdvancedSwitches }, (_, index) => ({
                id: `advanced-${index}`,
                label: `Advanced option ${index + 1}`,
                checked: extraChecked[`advanced-${index}`] ?? false,
                onCheckedChange: (checked: boolean) =>
                  setExtraChecked((prev) => ({ ...prev, [`advanced-${index}`]: checked })),
                advanced: true,
              })),
            ]
          : undefined
      }
      reset={{
        id: 'reset-filter',
        disabled: itemsWithHandler.every((i) => i.isActive),
        onClick: () => setLegendItems(items),
      }}
      actions={
        inChart ? [{ id: 'quick-filters', label: 'Quick Filters', onClick: onQuickFilters }] : []
      }
    />
  );

  return inChart ? (
    <D3ChartWrapper
      chartId="legend-layout-chart"
      svgRef={svgRef}
      tooltipRef={tooltipRef}
      setContainerRef={() => {}}
      dimensions={{ width: 600, height: 575 }}
      pinnedPoint={null}
      isPinned={() => false}
      dismissTooltip={() => {}}
      hideTooltipElements={() => {}}
      legendElement={legend}
    />
  ) : (
    legend
  );
}

describe('Inference series and display controls', () => {
  it('keeps the plot and a short preview in page flow with every selected row available for export', () => {
    cy.viewport(320, 720);
    const overlayPoints = cy.stub().as('overlayPoints');
    const quickFilters = cy.stub().as('quickFilters');
    const overlay = {
      ...MOCK_ITEMS[0],
      name: 'unofficial-run-101',
      hw: 'overlay-run-101',
      label: '✕ long-unofficial-branch-with-a-hardware-and-framework-name',
      color: '#a53765',
      pointCount: 32,
      onShowPoints: overlayPoints,
    };
    cy.mount(
      <ChartLegendWrapper
        inChart
        workspace
        items={[overlay, ...MOCK_ITEMS]}
        onQuickFilters={quickFilters}
      />,
    );
    cy.get('[data-testid="chart-legend"] li:visible').should('have.length', 3);
    cy.get('[data-testid="legend-display-toggle"]').should('have.attr', 'aria-expanded', 'false');
    cy.get('[data-testid="legend-points-overlay-run-101"]').should(([points]) => {
      const row = points.closest('li')!;
      const hide = row.querySelector('[data-legend-remove]')!.getBoundingClientRect();
      const name = row.querySelector('label')!.getBoundingClientRect();
      const count = points.getBoundingClientRect();
      for (const target of [hide, name, count]) {
        expect(target.width).to.be.at.least(44);
        expect(target.height).to.be.at.least(44);
      }
      expect(name.left).to.be.at.least(hide.right);
      expect(count.left).to.be.at.least(name.right);
    });
    cy.get('#optimal').should('not.be.visible');
    cy.get('[data-testid="quick-filters"]').click();
    cy.get('@quickFilters').should('have.been.calledOnce');
    cy.get('[data-testid="legend-measurements-help"]').click();
    cy.contains('Select a count to inspect the measurements').should('be.visible');
    cy.get('body').type('{esc}');
    cy.contains('Select a count to inspect the measurements').should('not.exist');
    cy.get('[data-testid="legend-points-overlay-run-101"]').should('have.text', '32').click();
    cy.get('@overlayPoints').should('have.been.calledWith', 'overlay-run-101');
    cy.get('[data-testid="chart-legend"]').then(([panel]) => {
      const copy = panel.cloneNode(true) as HTMLElement;
      const host = panel.ownerDocument.createElement('div');
      host.id = 'preview-export';
      host.append(copy);
      panel.ownerDocument.body.append(host);
      try {
        expect([...copy.querySelectorAll('li')].every((row) => row.offsetHeight > 0)).to.eq(true);
      } finally {
        host.remove();
      }
    });
    cy.get('[data-testid="legend-series-toggle"]').click();
    cy.get('[data-testid="chart-legend"] li:visible').should('have.length', 5);
    cy.contains('label', 'NVIDIA B200 SXM').click();
    cy.get('#checkbox-b200-sxm').should('not.be.checked');
    cy.get('[data-testid="legend-hidden-heading"]')
      .should('be.visible')
      .and('have.text', '1 hidden series');
    cy.get('[data-series-state="hidden"] label > span:last-child').should(
      'have.css',
      'opacity',
      '1',
    );
    cy.get('[data-series-state="hidden"] [title="Show NVIDIA B200 SXM"]').should('be.visible');
    cy.get('[data-testid="reset-filter"]').click();
    cy.get('[data-testid="legend-hidden-heading"]').should('not.exist');
    cy.get('#checkbox-b200-sxm').should('be.checked');
    cy.get('[data-testid="legend-display-toggle"]').click();
    cy.get('[data-testid="legend-advanced-toggle"]').click();
    cy.get('label[for="log-scale"]').click();
    cy.get('#log-scale').should('have.attr', 'aria-checked', 'true');
    cy.get('[data-testid="legend-display-toggle"]').click().click();
    cy.get('#log-scale').should('have.attr', 'aria-checked', 'true');
    cy.get('[data-testid="chart-legend"]').should(([panel]) => {
      expect(panel.scrollWidth).to.be.at.most(panel.clientWidth);
      for (const el of panel.querySelectorAll<HTMLElement>(
        '.custom-scrollbar, [data-testid="legend-display-controls"]',
      )) {
        expect(el.scrollHeight).to.be.at.most(el.clientHeight + 1);
      }
    });
  });

  it('aligns point counts with their heading when only the desktop list scrolls', () => {
    cy.viewport(1440, 960);
    const items = Array.from({ length: 24 }, (_, index) => ({
      ...MOCK_ITEMS[index % MOCK_ITEMS.length],
      name: `configuration-${index}`,
      hw: `hw-${index}`,
      pointCount: index + 1,
      onShowPoints: () => {},
    }));
    cy.mount(<ChartLegendWrapper inChart workspace items={items} />);
    cy.contains('[data-testid="chart-legend"] span', /^Points$/u).then(([heading]) => {
      const bounds = () => heading.getBoundingClientRect();
      const top = bounds().top;
      cy.get('[data-testid="legend-points-hw-23"]')
        .scrollIntoView()
        .should(([count]) => {
          const row = count.getBoundingClientRect();
          expect(bounds().top).to.be.closeTo(top, 1);
          expect(bounds().left + bounds().width / 2).to.be.closeTo(row.left + row.width / 2, 1);
        });
    });
  });

  it('keeps date groups complete on desktop and restores all date headers on phone expansion', () => {
    cy.viewport(393, 852);
    const items = MOCK_ITEMS.map((item, index) => ({
      ...item,
      title: item.label,
      name: `${item.hw} 2026-12-0${index + 1}`,
      label: `2026-12-0${index + 1}`,
    }));
    cy.mount(<ChartLegendWrapper inChart workspace grouped items={items} />);
    cy.get('.gpu-legend-title:visible').should('have.length', 3);
    cy.get('[data-testid="legend-series-toggle"]').click();
    cy.get('.gpu-legend-title:visible').should('have.length', 4);
    cy.get('[data-testid="legend-series-toggle"]').click();
    cy.viewport(1440, 960);
    cy.get('.gpu-legend-title:visible').should('have.length', 4);
    cy.get('[data-testid="legend-series-toggle"]').should('not.exist');
    cy.get('#optimal').should('be.visible');
    cy.get('[data-testid="legend-close-button"]').click();
    cy.get('[data-testid="legend-open-button"]').click();
    cy.get('.gpu-legend-title:visible').should('have.length', 4);
  });
});

describe('ChartLegend (sidebar variant)', () => {
  beforeEach(() => {
    cy.mount(<ChartLegendWrapper />);
  });

  it('derives long unofficial labels without a nested update', () => {
    const branch = 'qwen3.5-fp4-gb200-dynamo-sglang-agentic-mtp-pareto-refresh';
    const onRender = cy.spy().as('legendRender');

    cy.mount(
      <Profiler id="long-unofficial-run-legend" onRender={onRender}>
        <ChartLegend
          legendItems={[
            {
              ...MOCK_ITEMS[0],
              name: 'unofficial-run-32177976542',
              label: `✕ ${branch}`,
            },
          ]}
          isLegendExpanded={true}
          onExpandedChange={() => {}}
          variant="sidebar"
        />
      </Profiler>,
    );

    cy.get('[data-testid="chart-legend"]').should('contain.text', branch);
    cy.get('@legendRender').should((renderSpy) => {
      const profilerSpy = renderSpy as unknown as {
        getCalls: () => { args: unknown[] }[];
      };
      const calls = profilerSpy.getCalls();
      expect(
        calls.map(({ args }) => args[1]),
        'React render phases',
      ).not.to.include('nested-update');
    });
  });

  it('keeps the last phone row visible when only the bottom padding overflows', () => {
    cy.viewport(365, 854);
    cy.mount(<ChartLegendWrapper inChart items={MOCK_ITEMS.slice(0, 3)} />);
    cy.get('.sidebar-legend').then(([panel]) => {
      panel.style.maxHeight = `${panel.offsetHeight - 4}px`;
    });
    cy.get('#optimal').click();
    cy.get('.sidebar-legend ul').should(([list]) => {
      expect(list.lastElementChild!.getBoundingClientRect().bottom).to.be.at.most(
        list.getBoundingClientRect().bottom,
      );
      expect(list.style.maskImage).to.eq('');
    });
  });

  it('separates the label and points targets through the last row on a phone', () => {
    cy.viewport(375, 812);
    const onShowPoints = cy.stub().as('points');
    const items = Array.from({ length: 15 }, (_, i) => ({
      ...MOCK_ITEMS[0],
      hw: `gpu-${i}`,
      name: `gpu-${i}`,
      label: `Run ${i}`,
      onShowPoints,
    }));
    cy.mount(<ChartLegendWrapper inChart items={items} />);
    cy.get('[data-testid="legend-toolbar"] button').should(($buttons) => {
      expect($buttons).to.have.length(3);
      for (const button of $buttons)
        expect(button.getBoundingClientRect().height).to.be.at.least(44);
    });
    cy.get('[data-testid="legend-overflow-strip"] svg').should('be.visible');
    cy.get('.sidebar-legend li').should(($rows) => {
      let previousBottom = 0;
      for (const row of $rows) {
        const label = row.querySelector('label')!.getBoundingClientRect();
        const points = row.querySelector('button')!.getBoundingClientRect();
        expect(label.height).to.equal(32);
        expect(label.right).to.be.at.most(points.left);
        expect(points.height).to.equal(32);
        expect(points.width).to.be.at.least(44);
        expect(points.top).to.be.at.least(previousBottom);
        if (previousBottom) expect(points.top - previousBottom).to.be.at.most(2);
        previousBottom = points.bottom;
      }
    });
    cy.get('[data-testid="legend-points-gpu-0"]').click();
    cy.get('@points').should('have.been.calledOnceWith', 'gpu-0');
    cy.get('#checkbox-gpu-0').should('be.checked');
    cy.get('label[for="checkbox-gpu-0"]').click();
    cy.get('#checkbox-gpu-0').should('not.be.checked');
    cy.get('@points').should('have.been.calledOnce');
    cy.get('.sidebar-legend ul').scrollTo('bottom');
    cy.get('[data-testid="legend-overflow-strip"] svg').should('not.exist');
    cy.get('[data-testid="legend-points-gpu-0"]').should('be.visible').click();
    cy.get('@points').should('have.been.calledTwice');
  });

  it('wraps a name that is too long for a phone, so the engine stays readable', () => {
    cy.viewport(260, 700);
    const items = [
      { ...MOCK_ITEMS[0], label: 'Vera Rubin NVL72 (Dynamo vLLM)', onShowPoints: cy.stub() },
      { ...MOCK_ITEMS[1], label: 'H200 (vLLM)', onShowPoints: cy.stub() },
    ];
    cy.mount(<ChartLegendWrapper inChart items={items} />);
    cy.get('.sidebar-legend label > span:last-child').should(($names) => {
      const [long, short] = $names.toArray();
      expect(long.scrollWidth, 'whole name visible').to.be.at.most(long.clientWidth);
      expect(long.getBoundingClientRect().height, 'two lines').to.equal(40);
      expect(short.getBoundingClientRect().height, 'one line').to.equal(20);
    });
  });

  it('fits the longest single-line name with a compact, aligned points-button column', () => {
    const showPoints = cy.stub().as('showPoints');
    const items = [
      { ...MOCK_ITEMS[0], label: 'GB300 NVL72 (Dynamo vLLM)', onShowPoints: showPoints },
      { ...MOCK_ITEMS[1], label: 'H200 (vLLM)', onShowPoints: showPoints },
      {
        ...MOCK_ITEMS[2],
        name: 'unofficial-run-99',
        hw: 'overlay-run-99',
        label: '✕ comparison-run',
        isRemovable: false,
        onShowPoints: showPoints,
      },
    ];
    cy.viewport(1280, 900);
    cy.mount(<ChartLegendWrapper inChart items={items} />);
    cy.get('[data-testid="chart-legend"]').should(($legend) => {
      const panel = $legend[0].getBoundingClientRect();
      const labels = [...$legend[0].querySelectorAll<HTMLLabelElement>('label[for^="checkbox-"]')];
      const icons = labels.map((label) => label.nextElementSibling!.getBoundingClientRect());
      const widestLabel = labels[0].getBoundingClientRect();
      expect(panel.width, 'only panel padding around the name and button').to.be.lessThan(
        widestLabel.width + icons[0].width + 24,
      );
      for (const [index, label] of labels.entries()) {
        const text = label.lastElementChild as HTMLElement;
        expect(text.scrollWidth, `${label.textContent} is not truncated`).to.be.at.most(
          text.clientWidth,
        );
        expect(text.getBoundingClientRect().height, 'single-line name').to.equal(20);
        expect(icons[index].x, 'aligned points buttons').to.be.closeTo(icons[0].x, 1);
        expect(icons[index].width, 'unchanged click target').to.be.at.least(21);
      }
      const range = labels[0].ownerDocument.createRange();
      range.selectNodeContents(labels[0].lastElementChild!);
      const glyph = labels[0].nextElementSibling!.querySelector('svg')!.getBoundingClientRect();
      expect(glyph.left - range.getBoundingClientRect().right, 'name-to-icon gap').to.be.closeTo(
        8,
        1,
      );
      const optimal = $legend.find('[data-testid="optimal"]')[0].getBoundingClientRect();
      const gradient = $legend.find('[data-testid="gradient-labels"]')[0].getBoundingClientRect();
      expect(gradient.top, 'display controls have separate rows').to.be.greaterThan(optimal.bottom);
    });
    cy.get('[data-testid="legend-points-h100-sxm"]').click();
    cy.get('@showPoints').should('have.been.calledWith', 'h100-sxm');
    cy.get('#checkbox-h100-sxm').should('be.checked');
    cy.get('[data-testid="legend-points-overlay-run-99"]').click();
    cy.get('@showPoints').should('have.been.calledWith', 'overlay-run-99');
    cy.get('[data-testid="gradient-labels"]').click().should('have.attr', 'aria-checked', 'true');
  });

  for (const width of [390, 1280]) {
    it(`keeps long unofficial names and their points action inside the panel at ${width}px`, () => {
      const label = '✕ qwen3.5-fp4-gb200-dynamo-sglang-agentic-mtp-pareto-refresh';
      cy.viewport(width, 900);
      cy.mount(
        <ChartLegendWrapper
          inChart
          items={[
            ...MOCK_ITEMS,
            {
              ...MOCK_ITEMS[0],
              name: 'unofficial-run-99',
              hw: 'overlay-run-99',
              label,
              isRemovable: false,
              onShowPoints: cy.stub().as('overlayPoints'),
            },
          ]}
        />,
      );
      cy.get('[data-testid="legend-points-overlay-run-99"]')
        .should(($button) => {
          const panel = $button.closest('.sidebar-legend')[0].getBoundingClientRect();
          expect($button[0].getBoundingClientRect().right).to.be.at.most(panel.right);
          expect(panel.right).to.be.at.most(width);
        })
        .click();
      cy.get('@overlayPoints').should('have.been.calledWith', 'overlay-run-99');
      cy.get('label[for="checkbox-overlay-run-99"]')
        .should('have.attr', 'title', label)
        .and('contain.text', label);
    });

    it(`keeps the same toggle and hit area in place across collapse and reopen at ${width}px`, () => {
      cy.viewport(width, 900);
      cy.mount(<ChartLegendWrapper inChart />);
      cy.get('[data-testid="legend-close-button"]')
        .should('have.attr', 'aria-expanded', 'true')
        .then(($button) => {
          const button = $button[0];
          const bounds = button.getBoundingClientRect();
          const plotWidth = Cypress.$('[data-testid="d3-chart-svg"]')[0].getBoundingClientRect()
            .width;
          cy.wrap($button).click({ scrollBehavior: false });
          cy.get('[data-testid="legend-open-button"]')
            .should('have.focus')
            .and('have.attr', 'aria-expanded', 'false')
            .and('have.attr', 'aria-label', 'Show legend')
            .should(($toggle) => {
              expect($toggle[0], 'same focused DOM button').to.equal(button);
              const collapsed = $toggle[0].getBoundingClientRect();
              for (const edge of ['x', 'y', 'width', 'height'] as const) {
                expect(collapsed[edge], `collapsed ${edge}`).to.be.closeTo(bounds[edge], 1);
              }
              if (width >= 1024) {
                expect(
                  Cypress.$('[data-testid="d3-chart-svg"]')[0].getBoundingClientRect().width,
                ).to.be.greaterThan(plotWidth);
              }
            })
            .find('svg')
            .should('have.class', 'lucide-panel-right-open');
          cy.get('[data-testid="legend-open-button"]').click({ scrollBehavior: false });
          cy.get('[data-testid="legend-close-button"]')
            .should('have.focus')
            .and('have.attr', 'aria-label', 'Hide legend')
            .should(($toggle) => {
              expect($toggle[0]).to.equal(button);
              const reopened = $toggle[0].getBoundingClientRect();
              expect(reopened.x).to.be.closeTo(bounds.x, 1);
              expect(reopened.y).to.be.closeTo(bounds.y, 1);
            })
            .find('svg')
            .should('have.class', 'lucide-panel-right-close');
        });
    });

    for (const grouped of [false, true]) {
      it(`scrolls a long ${grouped ? 'grouped' : 'flat'} list without hiding controls at ${width}px`, () => {
        const items = Array.from({ length: 40 }, (_, index) => ({
          ...MOCK_ITEMS[index % MOCK_ITEMS.length],
          name: `hardware-${Math.floor(index / 5)} run-${index}`,
          hw: `series-${index}`,
          label: `Run ${index + 1} — hardware comparison`,
          title: `Hardware ${Math.floor(index / 5) + 1}`,
        }));
        cy.viewport(width, 900);
        cy.mount(<ChartLegendWrapper inChart grouped={grouped} items={items} />);
        cy.get('[data-testid="chart-legend"]')
          .scrollIntoView()
          .should(($legend) => {
            const panel = $legend[0].getBoundingClientRect();
            const scroller = $legend.find('.custom-scrollbar')[0];
            const controls = $legend
              .find('[data-testid="legend-display-controls"]')[0]
              .getBoundingClientRect();
            expect(panel.height).to.be.at.most(width < 1024 ? 384 : 575);
            expect(scroller.scrollHeight).to.be.greaterThan(scroller.clientHeight);
            expect(controls.bottom).to.be.at.most(panel.bottom);
            if (width < 1024) {
              const viewport = scroller.getBoundingClientRect();
              const lastWhole = Math.max(
                ...[...scroller.querySelectorAll('li')]
                  .map((row) => row.getBoundingClientRect().bottom)
                  .filter((bottom) => bottom <= viewport.bottom),
              );
              const strip = $legend
                .find('[data-testid="legend-overflow-strip"]')[0]
                .getBoundingClientRect();
              expect(viewport.bottom - lastWhole).to.be.closeTo(0, 0.5);
              expect(strip.top).to.be.closeTo(viewport.bottom, 0.5);
              expect(strip.height).to.be.closeTo(14, 0.5);
              expect(controls.top).to.be.at.least(strip.bottom);
            }
          });
        cy.get('.sidebar-legend label').contains('Run 40 —').scrollIntoView().click();
        cy.get('#checkbox-series-39').should('not.be.checked');
        cy.get('[data-testid="optimal"]')
          .should('be.visible')
          .click()
          .should('have.attr', 'aria-checked', 'false');
        cy.get('[data-testid="legend-toolbar"] [data-testid="reset-filter"]').click();
        cy.get('#checkbox-series-39').should('be.checked');
      });
    }

    it(`keeps expanded advanced controls inside the panel at ${width}px`, () => {
      cy.viewport(width, 900);
      cy.mount(<ChartLegendWrapper inChart extraAdvancedSwitches={20} />);
      cy.get('[data-testid="legend-advanced-toggle"]').click();
      cy.get('[data-testid="chart-legend"]')
        .scrollIntoView()
        .should(($legend) => {
          const panel = $legend[0].getBoundingClientRect();
          const list = $legend.find('.custom-scrollbar')[0].getBoundingClientRect();
          const controls = $legend.find('[data-testid="legend-display-controls"]')[0];
          const firstRow = $legend.find('li')[0].getBoundingClientRect();
          expect(panel.height).to.be.at.most(width < 1024 ? 384 : 575);
          expect(controls.getBoundingClientRect().bottom).to.be.at.most(panel.bottom);
          expect(controls.scrollHeight).to.be.greaterThan(controls.clientHeight);
          expect(firstRow.bottom, 'a legend row stays visible').to.be.at.most(list.bottom + 0.5);
        });
      cy.get('[data-testid="advanced-19"]')
        .scrollIntoView()
        .click()
        .should('have.attr', 'aria-checked', 'true');
    });
  }

  it('keeps the column stretched but sizes a short list panel to its content at 1280px', () => {
    cy.viewport(1280, 900);
    cy.mount(<ChartLegendWrapper inChart onQuickFilters={cy.stub().as('quickFilters')} />);
    cy.get('[data-testid="chart-legend"]')
      .scrollIntoView()
      .should(($legend) => {
        const panel = $legend[0].getBoundingClientRect();
        const list = $legend.find('ul')[0].getBoundingClientRect();
        const controls = $legend
          .find('[data-testid="legend-display-controls"]')[0]
          .getBoundingClientRect();
        const column = $legend[0]
          .closest('[data-slot="chart-legend-wrapper"]')!
          .getBoundingClientRect();
        const stretched = $legend[0].parentElement!.getBoundingClientRect();
        expect(stretched.bottom).to.be.closeTo(column.bottom, 1);
        expect(getComputedStyle($legend[0].parentElement!).backgroundColor).to.equal(
          'rgba(0, 0, 0, 0)',
        );
        expect(panel.bottom).to.be.lessThan(column.bottom - 16);
        expect(controls.top - list.bottom).to.be.lessThan(16);
        expect(panel.right).to.be.at.most(1280);
      });
    cy.get('[data-testid="legend-toolbar"]').within(() => {
      cy.get('[data-testid="quick-filters"]').click();
      cy.get('[data-testid="legend-close-button"]').should('be.visible');
    });
    cy.get('@quickFilters').should('have.been.calledOnce');
    cy.get('.sidebar-legend label').contains('NVIDIA H100 SXM').click();
    cy.get('[data-testid="legend-toolbar"] [data-testid="reset-filter"]').click();
    cy.get('.sidebar-legend input[type="checkbox"]').should('be.checked');
    cy.get('[data-testid="legend-advanced-toggle"]').click();
    cy.get('[data-testid="log-scale"]').click().should('have.attr', 'aria-checked', 'true');
    cy.get('[data-testid="legend-close-button"]').click();
    cy.get('[data-testid="legend-open-button"]').click();
    cy.get('[data-testid="log-scale"]').should('have.attr', 'aria-checked', 'true');
  });

  it('clicking a legend item enables Reset filter', () => {
    cy.contains('button', 'Reset filter').should('be.disabled');
    cy.get('.sidebar-legend label').first().click();
    cy.contains('button', 'Reset filter').should('be.enabled');
  });

  it('reset filter restores all items and stays in the header disabled', () => {
    cy.get('.sidebar-legend label').first().click();
    cy.contains('button', 'Reset filter').click();
    cy.get('.sidebar-legend input[type="checkbox"]').should('be.checked');
    cy.get('[data-testid="legend-toolbar"]')
      .contains('button', 'Reset filter')
      .should('be.visible')
      .and('be.disabled');
  });

  for (const width of [390, 1280]) {
    it(`keeps the header row above the first item with the toggle right-aligned at ${width}px`, () => {
      cy.viewport(width, 900);
      cy.mount(<ChartLegendWrapper />);
      cy.get('[data-testid="chart-legend"]').should(($legend) => {
        const panel = $legend[0].getBoundingClientRect();
        const toolbar = $legend.find('[data-testid="legend-toolbar"]')[0].getBoundingClientRect();
        const reset = $legend.find('[data-testid="reset-filter"]')[0].getBoundingClientRect();
        const toggle = $legend
          .find('[data-testid="legend-close-button"]')[0]
          .getBoundingClientRect();
        const firstItem = $legend.find('ul > li')[0].getBoundingClientRect();
        expect(firstItem.top, 'items start below the header').to.be.at.least(toolbar.bottom);
        expect(reset.left, 'reset on the left').to.be.lessThan(toggle.left);
        expect(panel.right - toggle.right, 'toggle right-aligned').to.be.lessThan(8);
      });
    });
  }

  it('close button hides the panel and the reopen button restores it', () => {
    cy.get('.sidebar-legend').should('exist');
    cy.get('[data-testid="legend-close-button"]').click();
    cy.get('.sidebar-legend').should('not.exist');
    cy.get('[data-testid="legend-open-button"]').should('be.visible');
    cy.get('[data-testid="legend-open-button"]').click();
    cy.get('.sidebar-legend').should('exist');
    cy.get('[data-testid="legend-open-button"]').should('not.exist');
  });

  it('renders an exportable key explaining the agentic offload halo', () => {
    cy.mount(
      <ChartLegend
        legendItems={MOCK_ITEMS}
        isLegendExpanded={true}
        onExpandedChange={() => {}}
        variant="sidebar"
        keyIndicators={<OffloadHaloLegendKey />}
      />,
    );

    cy.get('[data-testid="offload-halo-key"]')
      .should('be.visible')
      .and('contain.text', 'KV offload on')
      .and('not.contain.text', 'Dashed halo:')
      .and('not.have.class', 'no-export');
    cy.get('[data-testid="offload-halo-key"] circle[stroke-dasharray="3 2"]').should('exist');
    cy.get('[data-testid="chart-legend"]').then(($legend) => {
      const exportClone = $legend[0].cloneNode(true) as HTMLElement;
      expect(exportClone.querySelector('[data-testid="offload-halo-key"]')).not.to.equal(null);
    });
  });
});

function mockPoint(overrides: Partial<InferenceData> = {}): InferenceData {
  return {
    date: '2025-06-15',
    x: 100,
    y: 500,
    tp: 8,
    conc: 16,
    hwKey: 'b300-sxm',
    precision: 'fp4',
    tput_per_gpu: 1500.5,
    median_intvty: 45.2,
    p90_intvty: 38.1,
    median_ttft: 0.42,
    p90_ttft: 0.87,
    tpPerGpu: { y: 1500.5, roof: false },
    tpPerMw: { y: 50, roof: false },
    costh: { y: 1, roof: false },
    costr: { y: 1, roof: false },
    costhi: { y: 1, roof: false },
    costri: { y: 1, roof: false },
    ...overrides,
  } as InferenceData;
}

const OFFICIAL_POINTS: InferenceData[] = [
  mockPoint({ conc: 32, benchmark_type: 'agentic_traces', id: 206863, offload_mode: 'on' }),
  mockPoint({ conc: 4, benchmark_type: 'agentic_traces', id: 206860, offload_mode: 'off' }),
];

const OVERLAY_POINTS: InferenceData[] = [
  mockPoint({ conc: 8, run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/1' }),
];

function LegendWithPointsTable() {
  const [openSeries, setOpenSeries] = useState<'official' | 'overlay' | null>(null);

  const items: CommonLegendItemProps[] = [
    {
      name: 'b300-sxm',
      hw: 'b300-sxm',
      label: 'B300 (vLLM)',
      color: '#2b83ba',
      isActive: true,
      onClick: () => {},
      onShowPoints: () => setOpenSeries('official'),
    },
    {
      name: '✕ unofficial-run-99',
      hw: 'overlay-run-99',
      label: '✕ my-branch',
      color: '#dc2626',
      isActive: true,
      onClick: () => {},
      onShowPoints: () => setOpenSeries('overlay'),
    },
  ];

  const isOverlay = openSeries === 'overlay';
  return (
    <>
      <ChartLegend
        legendItems={items}
        isLegendExpanded={true}
        onExpandedChange={() => {}}
        variant="sidebar"
      />
      {openSeries && (
        <LegendPointsDialog
          open
          onOpenChange={(open) => {
            if (!open) setOpenSeries(null);
          }}
          title={isOverlay ? '✕ my-branch' : 'B300 (vLLM)'}
          subtitle="DeepSeek V4 Pro · Agentic"
          accentColor={isOverlay ? '#dc2626' : '#2b83ba'}
          rows={buildLegendPointsRows(isOverlay ? OVERLAY_POINTS : OFFICIAL_POINTS, isOverlay)}
          isOverlay={isOverlay}
        />
      )}
    </>
  );
}

describe('ChartLegend points-table icon + dialog', () => {
  beforeEach(() => {
    cy.mount(<LegendWithPointsTable />);
  });

  it('opens the dialog with the series points sorted by concurrency, with row links', () => {
    cy.get('[data-testid="legend-points-b300-sxm"]').click();
    cy.get('[data-testid="legend-points-dialog"]').should('be.visible');
    cy.get('[data-testid="legend-points-dialog"]').should('contain.text', 'B300 (vLLM)');
    cy.get('[data-testid="legend-points-dialog"]').should(
      'contain.text',
      'DeepSeek V4 Pro · Agentic',
    );
    cy.get('[data-testid="legend-points-row"]').should('have.length', 2);
    cy.get('[data-testid="legend-points-row"] [role="cell"] a')
      .first()
      .should(($link) => {
        expect($link).not.to.have.attr('role');
        expect($link.attr('aria-label')).to.include('Trace details: Conc 4');
      });
    cy.get('[data-testid="legend-points-row"] a')
      .first()
      .should('have.attr', 'href', '/infx/inference/agentic/206860');
    cy.get('[data-testid="legend-points-row"]').first().should('contain.text', '4');
    cy.get('[data-testid="legend-points-dialog"]').should('contain.text', 'Offload');
  });

  it('overlay series opens a link-free table with the metrics-only caption', () => {
    cy.get('[data-testid="legend-points-overlay-run-99"]').click();
    cy.get('[data-testid="legend-points-dialog"]').should('contain.text', '✕ my-branch');
    cy.get('[data-testid="legend-points-row"] a').should('not.exist');
    cy.get('div[data-testid="legend-points-row"]').should('have.length', 1);
    cy.get('[data-testid="legend-points-dialog"]').should('contain.text', 'metrics only');
    cy.get('[data-testid="legend-points-dialog"]').should('contain.text', '1500.5');
  });

  it('keeps native sort buttons inside headers and marks only the sorted column', () => {
    cy.get('[data-testid="legend-points-b300-sxm"]').click();
    const header = '[data-testid="legend-points-dialog"] [role="columnheader"]';
    cy.get(`${header} button`).should('have.length', 6).first().should('not.have.attr', 'role');
    cy.get(`${header} button`).first().click();
    cy.get(`${header}[aria-sort]`)
      .should('have.length', 1)
      .and('have.attr', 'aria-sort', 'ascending');
    cy.get(`${header} button`).first().click();
    cy.get(`${header}[aria-sort]`).should('have.attr', 'aria-sort', 'descending');
    cy.get('[data-testid="legend-points-row"]').first().should('contain.text', '32');
  });

  it('keeps phone targets reachable and focused rows clear of the sticky header', () => {
    cy.viewport(375, 568);
    const points = Array.from({ length: 20 }, (_, i) =>
      mockPoint({ conc: i + 1, benchmark_type: 'agentic_traces', id: 206860 + i }),
    );
    cy.mount(
      <LegendPointsDialog
        open
        onOpenChange={() => {}}
        title="B300 (vLLM)"
        subtitle="DeepSeek V4 Pro · Agentic · Long-context multi-turn inference benchmark"
        accentColor="#2b83ba"
        rows={buildLegendPointsRows(points, false)}
        isOverlay={false}
      />,
    );
    const table = '[data-testid="legend-points-dialog"] [role="table"]';
    cy.get('[data-testid="legend-points-dialog"]').should(([dialog]) => {
      const title = dialog.querySelector('h2')!.getBoundingClientRect();
      const subtitle = dialog.querySelector('p')!.getBoundingClientRect();
      const close = dialog.querySelector(':scope > button')!.getBoundingClientRect();
      expect(close.width).to.be.at.least(44);
      expect(close.height).to.be.at.least(44);
      expect(title.right).to.be.at.most(close.left);
      expect(subtitle.height).to.be.greaterThan(20);
      expect(subtitle.right).to.be.at.most(close.left);
    });
    cy.get(`${table} button, ${table} a`).should(($targets) => {
      for (const target of $targets) {
        expect(target.offsetHeight).to.be.at.least(44);
        expect(target.offsetWidth).to.be.at.least(44);
      }
    });
    cy.get(table).should(([el]) => {
      expect(el.scrollWidth).to.be.greaterThan(el.clientWidth);
      expect(el.scrollHeight).to.be.greaterThan(el.clientHeight);
      const row = el.querySelector('[data-testid="legend-points-row"]')!;
      for (const key of ['conc', 'p90Intvty', 'tputPerGpu']) {
        const bounds = row.querySelector(`[data-column="${key}"]`)!.getBoundingClientRect();
        expect(bounds.right, key).to.be.at.most(el.getBoundingClientRect().right);
      }
    });
    cy.get(table).scrollTo('bottomRight');
    cy.get(`${table} a`).last().should('be.visible');
    cy.get(`${table} a`).first().focus();
    cy.get(table).should(([el]) => {
      const header = el.querySelector('[role="row"]')!.getBoundingClientRect();
      const row = el.querySelector('[data-testid="legend-points-row"]')!.getBoundingClientRect();
      expect(header.top).to.be.closeTo(el.getBoundingClientRect().top, 1);
      expect(row.top).to.be.at.least(header.bottom);
      expect(row.bottom).to.be.at.most(el.getBoundingClientRect().bottom);
    });
  });

  it('shows only p90 latency columns, with interactivity spelled out', () => {
    cy.get('[data-testid="legend-points-b300-sxm"]').click();
    cy.get('[data-testid="legend-points-dialog"] [role="columnheader"]').then(($headers) => {
      const labels = [...$headers].map((el) => el.textContent?.trim()).filter(Boolean);
      expect(labels).to.deep.equal([
        'Conc',
        'Parallelism',
        'Offload',
        'Tput/Chip',
        'p90 Interactivity',
        'p90 TTFT',
        'Point details',
      ]);
    });
    // p90 values render; the p50 (median) values from the same points do not.
    cy.get('[data-testid="legend-points-row"]').first().should('contain.text', '38.1');
    cy.get('[data-testid="legend-points-row"]').first().should('contain.text', '0.87');
    cy.get('[data-testid="legend-points-row"]').first().should('not.contain.text', '45.2');
    cy.get('[data-testid="legend-points-row"]').first().should('not.contain.text', '0.42');
  });

  it('overlay series shows the same p90-only columns', () => {
    cy.get('[data-testid="legend-points-overlay-run-99"]').click();
    cy.get('[data-testid="legend-points-dialog"]')
      .should('contain.text', 'p90 Interactivity')
      .and('contain.text', 'p90 TTFT')
      .and('not.contain.text', 'p50');
    cy.get('div[data-testid="legend-points-row"]')
      .should('contain.text', '38.1')
      .and('not.contain.text', '45.2');
  });

  it('translates the interactivity column header on /zh', () => {
    cy.mount(
      <PathnameContext.Provider value="/zh/infx/inference">
        <LegendPointsDialog
          open
          onOpenChange={() => {}}
          title="B300 (vLLM)"
          subtitle="DeepSeek V4 Pro · Agentic"
          accentColor="#2b83ba"
          rows={buildLegendPointsRows(OFFICIAL_POINTS, false, 'zh')}
          isOverlay={false}
        />
      </PathnameContext.Provider>,
    );
    cy.get('[data-testid="legend-points-dialog"]')
      .should('contain.text', 'p90 交互性')
      .and('contain.text', 'p90 TTFT')
      .and('not.contain.text', 'p50')
      .and('not.contain.text', 'Interactivity');
    cy.get('[data-testid="legend-points-row"] a')
      .first()
      .should('have.attr', 'aria-label')
      .and('include', '并发数 4');
  });

  it('dialog closes and can be reopened', () => {
    cy.get('[data-testid="legend-points-b300-sxm"]').click();
    cy.get('[data-testid="legend-points-dialog"]').should('be.visible');
    cy.get('body').type('{esc}');
    cy.get('[data-testid="legend-points-dialog"]').should('not.exist');
    cy.get('[data-testid="legend-points-overlay-run-99"]').click();
    cy.get('[data-testid="legend-points-dialog"]').should('be.visible');
  });
});

const measureLegendSpacing = (selector: string) =>
  cy.get(`${selector} [data-testid="chart-legend"]`).then(($legend) => {
    const rows = [...$legend[0].querySelectorAll('ul > li')].map(
      (li) => li.getBoundingClientRect().top,
    );
    const header = $legend[0].firstElementChild as HTMLElement;
    const switches = [
      ...$legend[0].querySelectorAll('[data-testid="legend-display-controls"] [role="switch"]'),
    ].map((el) => el.getBoundingClientRect().top);
    return {
      pitches: rows.slice(1).map((top, i) => Math.round(top - rows[i])),
      switchPitches: switches.slice(1).map((top, i) => Math.round(top - switches[i])),
      header: Math.round(header.getBoundingClientRect().height),
    };
  });

describe('ChartLegend spacing on PowerX surfaces', () => {
  for (const width of [361, 1280]) {
    it(`matches the AgentX legend row spacing at ${width}px`, () => {
      cy.viewport(width, 900);
      const legend = (
        <ChartLegend
          variant="sidebar"
          legendItems={MOCK_ITEMS}
          isLegendExpanded
          onExpandedChange={() => {}}
          switches={[
            {
              id: 'spacing-switch',
              label: 'One line per GPU',
              checked: false,
              onCheckedChange: () => {},
              infoTooltip: 'Draw every GPU',
            },
            {
              id: 'spacing-switch-raw',
              label: 'Raw 1-s samples',
              checked: false,
              onCheckedChange: () => {},
              infoTooltip: 'Plot every sample',
            },
          ]}
        />
      );
      cy.mount(
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div data-testid="agentx-legend" style={{ width: 300 }}>
            {legend}
          </div>
          <div data-testid="powerx-legend" data-powerx-surface="" style={{ width: 300 }}>
            {legend}
          </div>
        </div>,
      );
      measureLegendSpacing('[data-testid="agentx-legend"]').then((agentx) => {
        expect(agentx.pitches, 'AgentX rows').to.have.length(MOCK_ITEMS.length - 1);
        expect(Math.max(...agentx.pitches), 'AgentX row pitch').to.be.lessThan(30);
        measureLegendSpacing('[data-testid="powerx-legend"]').then((powerx) => {
          expect(powerx.pitches, 'PowerX row pitch').to.deep.equal(agentx.pitches);
          expect(powerx.header, 'PowerX legend header height').to.equal(agentx.header);
          expect(agentx.switchPitches, 'AgentX switch rows').to.have.length(1);
          expect(powerx.switchPitches, 'PowerX switch row pitch').to.deep.equal(
            agentx.switchPitches,
          );
        });
      });
    });
  }
});
