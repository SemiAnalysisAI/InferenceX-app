// @test-environment jsdom
import { expect, it, mock } from 'bun:test';

import { click, dispatch, eventually, get, hover, press, render } from '@/test/dom';
import { RequestMetricOverTime, SequenceMetricCard } from './request-metric-cards';
import { RequestTimelineView } from './request-timeline';

let pathname = '/infx/inference/agentic/1';
mock.module('next/navigation', () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push() {} }),
}));

async function checkHelp(key: string, copy: string, tap = false) {
  const button = get(`[data-testid="option-help-${key}"]`);
  if (tap) {
    dispatch(button, new PointerEvent('pointerover', { pointerType: 'touch', bubbles: true }));
    expect(button.getAttribute('aria-expanded')).toBe('false');
    click(button);
  } else hover(button);
  await eventually(() =>
    expect(get(`[data-testid="option-help-content-${key}"]`).textContent).toContain(copy),
  );
  press('Escape');
  await eventually(() => expect(button.getAttribute('aria-expanded')).toBe('false'));
}

it('updates client latency help when the metric changes and explains inverse TPOT', async () => {
  pathname = '/infx/inference/agentic/1';
  render(
    <>
      <RequestMetricOverTime
        title="TTFT"
        metric="ttft"
        latencySelector
        requestCharts={null}
        isLoading={false}
      />
      <RequestMetricOverTime
        title="Interactivity"
        metric="interactivity"
        requestCharts={null}
        isLoading={false}
      />
    </>,
  );
  await checkHelp('ttft-over-time-chart', 'first token');
  click(get('[data-testid="latency-metric-e2e"]'));
  await checkHelp('ttft-over-time-chart', 'to its completion', true);
  await checkHelp('interactivity-over-time-chart', 'reciprocal');
});

it('switches Chinese sequence help between distributions and in-flight averages', async () => {
  pathname = '/zh/infx/inference/agentic/1';
  render(
    <>
      <SequenceMetricCard metric="isl" requestCharts={null} isLoading={false} />
      <SequenceMetricCard metric="osl" requestCharts={null} isLoading={false} />
    </>,
  );
  for (const [metric, distribution, inflight] of [
    ['isl', '输入 token 数落在', '过去 30 秒'],
    ['osl', '输出 token 数落在', '最终输出 token 数'],
  ] as const) {
    await checkHelp(`${metric}-metric-chart`, distribution);
    click(get(`[data-testid="${metric}-metric-inflight"]`));
    await checkHelp(`${metric}-metric-chart`, inflight, true);
  }
});

it('explains client grouping, cancellations and unavailable idle time without changing the timeline', async () => {
  pathname = '/infx/inference/agentic/1';
  render(
    <RequestTimelineView
      pointId={1}
      data={{
        version: 1,
        startNs: 0,
        endNs: 1e9,
        durationS: 1,
        requests: [
          {
            cid: 'c',
            ti: 0,
            wid: 'a',
            ad: 0,
            phase: 'profiling',
            credit: 0,
            start: 1,
            end: 1,
            ack: null,
            ttftMs: null,
            tpotMs: null,
            isl: null,
            osl: null,
            cancelled: true,
          },
        ],
      }}
    />,
  );
  await checkHelp('timeline-row-mode', 'client worker');
  await checkHelp('timeline-client-requests', 'cancelled requests', true);
  await checkHelp('timeline-idle', 'first request start');
  expect(get('[data-testid="timeline-total-idle-time"]').textContent).toBe('idle —');
  expect(document.body.textContent).toContain('1 client request');
});
