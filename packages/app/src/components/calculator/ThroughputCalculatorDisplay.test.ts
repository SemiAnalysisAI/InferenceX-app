// @test-environment jsdom
import { describe, expect, it } from 'bun:test';
import { createElement } from 'react';

import { refreshUrlParams } from '@/lib/routing/url-state';
import { $$, click, contains, get, isVisible, render, setViewport, type } from '@/test/dom';
import {
  CalculatorControlLayout,
  getChartTitleZh,
  formatCalculatorComparison,
  resolveCalculatorBarSelection,
  resolveCalculatorTarget,
  resolveCalculatorTargetInputValue,
  resolveCalculatorVisibility,
} from '@/components/calculator/ThroughputCalculatorDisplay';

const trigger = () => get('[data-testid="calculator-secondary-controls"] > button');
const mount = (locale: 'en' | 'zh') =>
  render(
    createElement(CalculatorControlLayout, {
      locale,
      summary: 'AgentX · FP4',
      changed: 0,
      model: createElement('button', { id: 'model' }),
      workload: createElement('button', { id: 'precision' }),
      pricing: createElement('button', { id: 'pricing' }),
      metric: createElement('button', { id: 'metric' }),
      targetLabel: 'Interactivity',
      targetField: createElement('input', { id: 'target', type: 'range' }),
      limit: createElement('input', { id: 'limit', type: 'checkbox' }),
      budget: createElement('input', { id: 'budget', type: 'number' }),
    }),
  );

describe('calculator controls', () => {
  it('keeps the target and metric available while preserving budget edits across collapse and resize', () => {
    setViewport(393, 852);
    mount('en');
    expect(trigger().textContent).toContain('AgentX · FP4');
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    for (const id of ['model', 'metric', 'target']) expect(isVisible(get(`#${id}`))).toBe(true);
    for (const id of ['pricing', 'precision', 'limit', 'budget']) {
      expect(isVisible(get(`#${id}`))).toBe(false);
    }
    click(trigger());
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    const budget = get<HTMLInputElement>('#budget');
    for (const id of trigger().getAttribute('aria-controls')!.split(' ')) {
      expect(isVisible(document.querySelector(`[id="${id}"]`))).toBe(true);
    }
    type(budget, '25');
    click(contains('button', 'View results'));
    expect(document.activeElement).toBe(trigger());
    expect(isVisible(budget)).toBe(false);
    setViewport(1280, 900);
    expect(isVisible(trigger())).toBe(false);
    for (const id of ['model', 'metric', 'target', 'pricing', 'precision', 'limit', 'budget']) {
      expect($$(`#${id}`)).toHaveLength(1);
      expect(isVisible(get(`#${id}`))).toBe(true);
    }
    expect(get('#budget')).toBe(budget);
    expect(budget.value).toBe('25');
  });

  it('opens a linked cost ceiling on a Chinese phone view', () => {
    const original = window.location.href;
    try {
      window.history.replaceState(null, '', '/zh/infx/calculator?c_costcap=0.5');
      refreshUrlParams();
      setViewport(320, 640);
      mount('zh');
      expect(trigger().textContent).toContain('成本上限');
      expect(trigger().getAttribute('aria-expanded')).toBe('true');
      expect(isVisible(get('#budget'))).toBe(true);
      click(contains('button', '查看结果'));
      expect(isVisible(get('#target'))).toBe(true);
      expect(isVisible(get('#budget'))).toBe(false);
    } finally {
      window.history.replaceState(null, '', '/infx/calculator?c_costcap=');
      refreshUrlParams();
      window.history.replaceState(null, '', original);
    }
  });
});

describe('calculator Chinese chart titles', () => {
  it('describes power efficiency as token throughput per all-in provisioned megawatt', () => {
    expect(
      getChartTitleZh('power', 'interactivity_to_throughput', 25, 'input', undefined, 'p90'),
    ).toEqual({
      title: '每全电源配置兆瓦输入 token 吞吐量',
      qualifier: '（25 tok/s/user P90 交互性）',
    });
  });
});

describe('calculator effective state selectors', () => {
  it('starts a new data scope with every available GPU visible', () => {
    expect(resolveCalculatorVisibility(null, 'scope-b', ['h100', 'b200'])).toEqual(
      new Set(['h100', 'b200']),
    );
    expect(
      resolveCalculatorVisibility(
        { scopeKey: 'scope-a', visible: new Set(['h100']), known: new Set(['h100']) },
        'scope-b',
        ['b200'],
      ),
    ).toEqual(new Set(['b200']));
  });

  it('adds late overlay GPUs while retaining visibility intent for known GPUs', () => {
    const intent = {
      scopeKey: 'scope',
      visible: new Set(['h100']),
      known: new Set(['h100', 'b200']),
    };
    expect(resolveCalculatorVisibility(intent, 'scope', ['h100', 'b200', 'overlay'])).toEqual(
      new Set(['h100', 'overlay']),
    );
  });

  it('drops departed GPUs and never leaves an available chart empty', () => {
    const intent = {
      scopeKey: 'scope',
      visible: new Set(['departed']),
      known: new Set(['departed', 'h100']),
    };
    expect(resolveCalculatorVisibility(intent, 'scope', ['h100'])).toEqual(new Set(['h100']));
  });

  it('keeps requested target intent while deriving a clamped effective target', () => {
    expect(resolveCalculatorTarget(35, false, { min: 50, max: 100 })).toBe(35);
    expect(resolveCalculatorTarget(35, true, { min: 50, max: 100 })).toBe(50);
    expect(resolveCalculatorTarget(120, true, { min: 50, max: 100 })).toBe(100);
  });

  it('shows the effective clamp when idle while preserving the active editing buffer', () => {
    expect(resolveCalculatorTargetInputValue('100', 80, false)).toBe('80');
    expect(resolveCalculatorTargetInputValue('100', 80, true)).toBe('100');
  });

  it('clears stale bar selections when results change and prunes missing IDs', () => {
    const intent = { resultsKey: 'old', selected: new Set(['a', 'b']) };
    expect(resolveCalculatorBarSelection(intent, 'new', new Set(['a', 'b']))).toEqual(new Set());
    expect(resolveCalculatorBarSelection(intent, 'old', new Set(['b']))).toEqual(new Set(['b']));
  });
});

describe('calculator comparison sentence', () => {
  const b200 = { label: 'B200', value: 150 };
  const h100 = { label: 'H100', value: 100 };

  it.each(['throughput', 'power'] as const)('names the chip with more %s first', (metric) => {
    const name = metric === 'power' ? 'tok/s/MW' : 'throughput';
    for (const [a, b] of [
      [b200, h100],
      [h100, b200],
    ])
      expect(formatCalculatorComparison(a, b, metric, 'en')).toBe(
        `B200 has 1.5x the ${name} of H100`,
      );
  });

  it('names the cheaper chip as the more cost-efficient one', () => {
    for (const [a, b] of [
      [b200, h100],
      [h100, b200],
    ]) {
      expect(formatCalculatorComparison(a, b, 'cost', 'en')).toBe(
        'H100 has 1.5x the cost efficiency of B200',
      );
      expect(formatCalculatorComparison(a, b, 'cost', 'zh')).toBe(
        'H100 的成本效率是 B200 的 1.5 倍',
      );
    }
  });
});
