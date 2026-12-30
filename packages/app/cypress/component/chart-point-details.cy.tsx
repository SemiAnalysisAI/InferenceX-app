import { useState } from 'react';

import { BottomToast } from '@/components/ui/bottom-toast';
import { ChartPointDetails } from '@/components/ui/chart-point-details';
import VideoPointClip from '@/components/video-benchmark/VideoPointClip';

const expectChromeInView = () =>
  cy.get('[data-testid="point-details-panel"]').should(($panel) => {
    const panel = $panel[0].getBoundingClientRect();
    for (const selector of [
      '[data-testid="point-details-close"]',
      'p.text-destructive',
      '[data-action="run"]',
      '[data-action="view-logs"]',
    ]) {
      const box = $panel[0].querySelector(selector)!.getBoundingClientRect();
      expect(box.top, `${selector} top`).to.be.at.least(panel.top);
      expect(box.bottom, `${selector} bottom`).to.be.at.most(panel.bottom);
    }
    expect(panel.height, 'panel fits its frame').to.be.at.most(320);
  });

function SameSeries() {
  const [value, setValue] = useState('100');
  return (
    <div style={{ paddingTop: 785, paddingBottom: 900 }}>
      <button onClick={() => setValue('200')}>Pin another point</button>
      <div className="flex h-64 flex-col">
        <ChartPointDetails title="B200" metrics={[{ label: 'Tokens', value }]} onClose={() => {}}>
          <div style={{ height: 600 }}>Configuration</div>
        </ChartPointDetails>
      </div>
    </div>
  );
}

function PinBelowPlot({ offset }: { offset: number }) {
  const [pinned, setPinned] = useState(false);
  return (
    <div style={{ paddingTop: offset - 20, paddingBottom: 900 }}>
      <button style={{ display: 'block', height: 20 }} onClick={() => setPinned(true)}>
        Pin a point
      </button>
      {pinned && (
        <ChartPointDetails
          title="GB300 NVL72"
          metrics={[{ value: '47.47M', label: 'Total Tokens per $1 TCO' }]}
          links={[{ action: 'reproduce', label: 'Reproduce' }]}
          onClose={() => {}}
        >
          <div style={{ height: 200 }}>Configuration</div>
        </ChartPointDetails>
      )}
      <BottomToast
        icon={null}
        title="Every Result Is Reproducible"
        description="Each data point is produced by a public GitHub Actions run."
        testId="docked-toast"
      />
    </div>
  );
}

describe('ChartPointDetails', () => {
  it('reveals a new point with the same title after scrolling the previous point', () => {
    cy.viewport(375, 812);
    cy.mount(<SameSeries />);
    cy.get('[data-slot="point-details-body"]').scrollTo('bottom');
    cy.scrollTo('top');
    cy.contains('button', 'Pin another point').click({ scrollBehavior: false });
    cy.get('[data-slot="point-details-body"]').should(($body) => {
      expect($body[0].scrollTop).to.equal(0);
      const metric = $body.find('.pinned-metric-value')[0];
      expect(metric.textContent).to.equal('200');
      expect(metric.getBoundingClientRect().bottom).to.be.at.most(812);
    });
  });

  it('leaves readable inference metrics in place even when later details are clipped', () => {
    cy.viewport(375, 812);
    cy.scrollTo('top', { ensureScrollable: false });
    cy.mount(
      <div style={{ paddingTop: 625, paddingBottom: 900 }}>
        <ChartPointDetails title="GB300 NVL72" metrics={[]} onClose={() => {}}>
          <div className="inferencex-pinned-tooltip">
            <div className="pinned-metrics">
              <div>1.94B tokens</div>
            </div>
            <div style={{ height: 240 }}>Configuration</div>
          </div>
        </ChartPointDetails>
      </div>,
    );
    cy.get('[data-testid="point-details-panel"]').should(($panel) => {
      expect($panel[0].getBoundingClientRect().bottom).to.be.greaterThan(812);
      expect($panel.find('.pinned-metrics')[0].getBoundingClientRect().bottom).to.be.lessThan(812);
    });
    cy.window().its('scrollY').should('equal', 0);
  });

  for (const offset of [350, 793]) {
    it(`only moves a phone page if the first metric is clipped at y=${offset}`, () => {
      cy.viewport(375, 812);
      cy.mount(
        <div style={{ paddingTop: offset, paddingBottom: 900 }}>
          <ChartPointDetails
            title="GB300 NVL72"
            metrics={[{ value: '47.47M', label: 'Total Tokens per $1 TCO' }]}
            onClose={() => {}}
          />
        </div>,
      );
      cy.get('[data-testid="point-details-close"]').should(($button) => {
        const box = $button[0].getBoundingClientRect();
        expect(box.height).to.equal(44);
        expect(box.top).to.be.at.least(0);
      });
      cy.get('.pinned-metrics > div').should(($metric) => {
        expect($metric[0].getBoundingClientRect().bottom).to.be.at.most(812);
      });
      if (offset === 350) cy.window().its('scrollY').should('equal', 0);
    });
  }

  for (const offset of [550, 630]) {
    it(`shows the action buttons above a toast docked to a phone at y=${offset}`, () => {
      cy.viewport(402, 695);
      cy.scrollTo('top', { ensureScrollable: false });
      cy.mount(<PinBelowPlot offset={offset} />);
      cy.get('[data-testid="docked-toast"]').should('have.css', 'opacity', '1');
      cy.contains('button', 'Pin a point').click({ scrollBehavior: false });
      cy.get('[data-action="reproduce"]').should(($button) => {
        const toast = $button[0].ownerDocument.querySelector('[data-testid="docked-toast"]')!;
        expect($button[0].getBoundingClientRect().bottom).to.be.at.most(
          toast.getBoundingClientRect().top,
        );
      });
    });
  }

  it('keeps the header and action buttons visible while the details scroll', () => {
    cy.viewport(1280, 720);
    const rows = Array.from({ length: 30 }, (_, index) => ({
      label: `Detail row ${index + 1}`,
      value: `Value ${index + 1} with enough text`,
      wide: true,
    }));
    cy.mount(
      <div style={{ display: 'flex', flexDirection: 'column', width: 288, height: 320 }}>
        <ChartPointDetails
          title="GB300 NVL72"
          subtitle="Dynamo vLLM · FP4"
          warning="Unofficial run"
          metrics={[{ value: '47.47M', label: 'Total Tokens per $1 TCO' }]}
          rows={rows}
          links={[
            { action: 'run', label: 'GitHub Actions Run', href: 'https://example.com' },
            { action: 'view-charts', label: 'View charts', href: '/charts' },
            { action: 'view-logs', label: 'View logs', href: '/logs' },
          ]}
          onClose={() => {}}
        />
      </div>,
    );

    cy.get('[data-slot="point-details-body"]').should(($body) => {
      expect($body[0].scrollHeight).to.be.greaterThan($body[0].clientHeight);
    });
    expectChromeInView();
    cy.get('[data-slot="point-details-body"]').scrollTo('bottom');
    expectChromeInView();
  });

  it('shows a pinned clip and its caption in full on a phone, above details that scroll', () => {
    cy.viewport(393, 852);
    // The /vgx panel on a phone: the legend slot's 24rem frame, two metrics, setup rows and the
    // five actions wrapping onto three rows.
    cy.mount(
      <div style={{ display: 'flex', flexDirection: 'column', width: 361, maxHeight: 384 }}>
        <ChartPointDetails
          title="B200"
          subtitle="SGLang"
          date="2026-12-01"
          metrics={[
            { value: '0.0653', label: '$ per clip (owned-GPU TCO)' },
            { value: '136 s', label: 'Median time to generate one clip' },
          ]}
          rows={Array.from({ length: 8 }, (_, index) => ({
            label: `Setup ${index + 1}`,
            value: `Value ${index + 1}`,
            wide: true,
          }))}
          links={[
            {
              action: 'run',
              label: 'GitHub Actions Run',
              href: 'https://example.com',
              external: true,
            },
            {
              action: 'artifact',
              label: 'Download artifact',
              href: 'https://example.com',
              external: true,
            },
            { action: 'reproduce', label: 'Reproduce' },
            { action: 'compare-above', label: 'Compare above' },
            { action: 'view-telemetry', label: 'View telemetry' },
          ]}
          onClose={() => {}}
          media={
            <VideoPointClip
              clip={{ poster: null, src: null }}
              prompt={{ id: 'pottery wheel', seed: 11 }}
              context={{ gpu: 'b200', overlay: false }}
            />
          }
        />
      </div>,
    );

    cy.get('[data-slot="point-details-body"]').should(($body) => {
      const body = $body[0];
      expect(body.scrollHeight, 'details scroll').to.be.greaterThan(body.clientHeight);
      const frame = body.getBoundingClientRect();
      const clip = body.querySelector('[data-testid="video-point-clip"]')!;
      const caption = clip.querySelector('p')!.getBoundingClientRect();
      expect(clip.getBoundingClientRect().top, 'clip top').to.be.at.least(frame.top);
      expect(caption.bottom, 'caption bottom').to.be.at.most(frame.bottom);
    });
  });
});
