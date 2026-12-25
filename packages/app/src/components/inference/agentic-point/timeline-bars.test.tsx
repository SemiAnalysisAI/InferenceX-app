import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'bun:test';

import type { RequestRecord } from '@semianalysisai/inferencex-db/etl/compute-request-timeline';

import { TimelineBars, type TimelineBarsProps } from './timeline-bars';
import { buildRequestTimelineRows, computeStableRowIndex, type RowMode } from './timeline-rows';
import { timelineOf } from './timeline-test-helpers';

const seconds = (count: number) => count * 1_000_000_000;

const request = (
  start: number,
  end: number,
  ti: number,
  overrides: Partial<RequestRecord> = {},
): RequestRecord => ({
  cid: 'conversation-1',
  ti,
  wid: 'worker-1',
  ad: 0,
  phase: 'profiling',
  credit: seconds(start),
  start: seconds(start),
  ack: null,
  end: seconds(end),
  ttftMs: 100,
  tpotMs: 10,
  isl: 1024,
  osl: 128,
  cancelled: false,
  ...overrides,
});

const renderBars = (
  records: RequestRecord[],
  mode: RowMode,
  view: Partial<TimelineBarsProps> & Pick<TimelineBarsProps, 'vEnd'>,
) => {
  const data = timelineOf(records);
  const phase = data.phases.profiling;
  const index = computeStableRowIndex(data.phases, mode);
  return renderToStaticMarkup(
    <svg>
      <TimelineBars
        data={data}
        phase={phase}
        rows={buildRequestTimelineRows(phase.lanes, mode, new Set(), index)}
        firstRowIndex={0}
        scrollTop={0}
        viewportHeight={300}
        expandedSubagents={new Set()}
        dataStart={0}
        vStart={0}
        datasetSlug="fixture-dataset"
        locale="en"
        onBarHover={vi.fn()}
        onBarLeave={vi.fn()}
        onBarClick={vi.fn()}
        {...view}
      />
    </svg>,
  );
};

const linkedTurns = (markup: string) =>
  [...markup.matchAll(/conversations\/(?<cid>[^"]+)\?turn=(?<turn>\d+)"/gu)].map(
    ([, cid, turn]) => [cid, Number(turn)],
  );

describe('TimelineBars dataset anchors', () => {
  it('preserves the English href and prefixes the native Chinese href', () => {
    const records = [request(0, 1, 3)];
    expect(renderBars(records, 'conversation', { vEnd: seconds(2) })).toContain(
      'href="/infx/agentx/fixture-dataset/conversations/conversation-1?turn=3"',
    );
    expect(renderBars(records, 'conversation', { vEnd: seconds(2), locale: 'zh' })).toContain(
      'href="/zh/infx/agentx/fixture-dataset/conversations/conversation-1?turn=3"',
    );
  });

  it('draws the conversations of a worker row by start, so later bars lie on top', () => {
    const records = [
      request(0, 5, 0),
      request(1, 6, 0, { cid: 'conversation-2' }),
      request(2, 7, 1),
    ];
    expect(linkedTurns(renderBars(records, 'worker', { vEnd: seconds(10) }))).toEqual([
      ['conversation-1', 0],
      ['conversation-2', 0],
      ['conversation-1', 1],
    ]);
  });
});

describe('TimelineBars rows with too many requests for single bars', () => {
  const records = [
    ...Array.from({ length: 300 }, (_, index) => request(index, index + 1, index)),
    request(600, 1000, 300, { credit: seconds(250) }),
  ];

  it('draws the time with running requests, and with only waiting ones, as one path each', () => {
    const markup = renderBars(records, 'worker', { vEnd: seconds(1000) });
    expect(linkedTurns(markup)).toEqual([]);
    expect(markup).toContain('<path d="M0 0H272.5M544.75 0H908"');
    expect(markup).toContain('<path d="M272.5 0H544.75"');
  });

  it('returns to one linked bar per request once zoomed in', () => {
    const markup = renderBars(records, 'worker', { vStart: seconds(250), vEnd: seconds(300) });
    expect(markup).not.toContain('<path');
    expect(linkedTurns(markup).map(([, turn]) => turn)).toEqual(
      Array.from({ length: 52 }, (_, index) => index + 249),
    );
  });
});
