import type {
  VideoHistoryObservation,
  VideoHistoryPage,
} from '../../src/components/video-benchmark/history';
import { videoPoints } from '../../src/components/video-benchmark/points';
import { parseResultsState, resultProjection } from '../../src/components/video-benchmark/results';
import { resultsPointKey } from '../../src/components/video-benchmark/results-chart';
import type { ResultsEvidence } from '../../src/components/video-benchmark/results-evidence';
import { unlockAgenticGate } from '../support/e2e';
import { servingArtifact } from '../support/video-artifacts';
import { readOnlyVideoRequests, resultHistory } from '../support/video-results';

const hardwarePoints = (hardware: string) =>
  cy.get(`[data-testid="video-results-chart"] .dot-group[data-hardware="${hardware}"]`);

const B200_RUN = '34341996789';

/** The valid-power evidence the retained fixture lacks. */
const powerEvidence = (observation: VideoHistoryObservation): ResultsEvidence => ({
  workloadHash: 'a'.repeat(64),
  manifestHash: observation.id.split(':')[0],
  verified: true,
  engine: 'sglang',
  mode: 't2v',
  attempted: 20,
  notStarted: 0,
  latencies: [70, 75, 80],
  powerValid: true,
  powerSamples: 2,
  peakPowerW: 900,
  gpuMemoryMiB: null,
  warmupSeconds: null,
  failures: null,
});

/** Publishes the B200 run with a two-sample power trace, which its detail draws the PowerX link under. */
function publishB200PowerTrace(page: VideoHistoryPage) {
  const entry = page.entries.find((item) => item.runId === B200_RUN)!;
  const saved = servingArtifact(Number(B200_RUN), entry.artifact.id, 'NVIDIA B200');
  const [source] = saved.sources;
  const manifestSha = entry.sources[0].observations[0].id.split(':')[0];
  source.checksums = source.checksums.map(([path, sha]) => [
    path,
    path === 'manifest.json' ? manifestSha : sha,
  ]);
  source.documents = source.documents.map(([path, document]) => [
    path,
    /^gpu\/c\d+\/power\.json$/u.test(path)
      ? {
          ...(document as Record<string, unknown>),
          gpu_uuids: ['GPU-b200-0'],
          window: { start_unix: 100, end_unix: 101 },
          sample_series: [100, 101].map((second) => ({
            unix_seconds: second,
            aggregate_watts: 900,
            per_gpu_watts: { 'GPU-b200-0': 900 },
            valid: true,
          })),
        }
      : document,
  ]) as typeof source.documents;
  cy.intercept(
    'GET',
    `/api/video-runs?run=${B200_RUN}&artifact=${entry.artifact.id}&format=published`,
    saved,
  );
}

describe('VideoGenX results routes', () => {
  beforeEach(() => {
    readOnlyVideoRequests();
    resultHistory().then((page) => {
      cy.intercept('GET', '/api/video-runs?format=history&page=1*', {
        body: page,
        headers: { 'X-VideoGenX-Replay': '1' },
      }).as('history');
    });
  });

  it('moves old /video links to /vgx and keeps their selection under the site names', () => {
    cy.visit('/zh/video?r_hidden=b200');
    cy.location().should((location) => {
      expect(location.pathname).to.eq('/zh/vgx');
      const params = new URLSearchParams(location.search);
      expect(params.has('r_hidden')).to.equal(false);
      expect(params.get('i_active')?.split(',')).not.to.include('b200');
    });
    cy.get('#checkbox-b200').should('not.be.checked');
  });

  it('keeps the shared fixture projection across reload, language changes and detail history', () => {
    const search =
      'r_hidden=b200&v_tier=r&i_metric=y_videosPerGpuHour&i_gpus=999&r_x=p90&r_basis=allocated';
    resultHistory().then((page) => {
      const projection = resultProjection(videoPoints([page]), parseResultsState(search));
      const h200 = projection.cells.find((cell) => cell.point.hardwareKey === 'h200');
      expect(h200, 'H200 remains admitted').not.to.equal(undefined);
      expect(projection.cells.map((cell) => cell.point.hardwareKey).sort()).to.deep.equal([
        'h100',
        'h200',
      ]);
      cy.visit(`/vgx?${search}`);
      cy.wait('@history');
      hardwarePoints('h200').then(($points) => {
        const point = ($points[0] as unknown as { __data__: { x: number; y: number } }).__data__;
        expect(point.y, 'UI matches the shared projection for the intercepted fixture').to.equal(
          (h200!.clipsPerSecond! * 3600) / h200!.point.participating!,
        );
        expect(point.x).to.equal(h200!.point.p50);
      });
    });
    cy.get('#checkbox-b200').should('not.be.checked');
    cy.reload();
    cy.get('#checkbox-b200').should('not.be.checked');
    cy.location('search').then((sharedSearch) => cy.visit(`/zh/vgx${sharedSearch}`));
    cy.get('#checkbox-b200').should('not.be.checked');
    cy.get('#video-results-chart-title').should('contain', '每 GPU 小时生成视频数');
    hardwarePoints('h200').should('exist');
    cy.get('label[for="checkbox-b200"]').click();
    hardwarePoints('b200').should('exist');
    cy.location('search').should('not.contain', 'i_active=');
    hardwarePoints('h200').find('.visible-shape').click({ force: true });
    cy.get('[data-testid="point-details-panel"] [data-action="view-telemetry"]').click();
    cy.get('[data-testid="video-results-detail"] h1').should('contain', 'H200');
    cy.location('search').should('contain', 'v_point=');
    cy.go('back');
    cy.get('[data-testid="video-results-detail"]').should('not.exist');
    cy.location('search').should('not.contain', 'v_point=');
    hardwarePoints('h200').should('be.visible');
    cy.go('forward');
    cy.get('[data-testid="video-results-detail"] h1').should('contain', 'H200');
    cy.reload();
    cy.get('[data-testid="video-results-detail"] h1').should('contain', 'H200');
    cy.get('[data-testid="results-detail-back"]')
      .should(([button]) => {
        const hydrated = Object.keys(button).some((key) => key.startsWith('__reactProps'));
        expect(hydrated, 'detail Back is hydrated').to.equal(true);
      })
      .click();
    cy.location('search').should('not.contain', 'v_point=');
    hardwarePoints('h200')
      .scrollIntoView({ offset: { top: -200, left: 0 } })
      .should('be.visible');
    cy.go('forward');
    cy.get('[data-testid="video-results-detail"] h1').should('contain', 'H200');
  });

  it('preserves the selected published overlay through filtering and dismisses it explicitly', () => {
    cy.visit('/vgx?unofficialrun=34342452354&other=1&i_metric=y_videosPerGpuHour');
    cy.get('[data-testid="results-overlay"]').should('contain', '34342452354');
    cy.get('[data-testid="results-overlay-dismiss"]').should('be.visible');
    hardwarePoints('h200').should('exist');
    cy.get('[data-testid="video-results-chart"] .dot-group[data-hardware="h200"]').should('exist');
    // A row click isolates a GPU, as on the inference legend; its remove button hides only it.
    cy.get('label[for="checkbox-h200"] ~ button[data-legend-remove]').click({ force: true });
    hardwarePoints('h200').should('not.exist');
    cy.get('[data-testid="video-results-chart"] .dot-group[data-hardware="h200"]').should(
      'not.exist',
    );
    cy.location('search').should((search) => {
      const params = new URLSearchParams(search);
      expect(params.get('unofficialruns')).to.equal('34342452354');
      expect(params.has('unofficialrun')).to.equal(false);
    });
    cy.get('label[for="checkbox-h200"]').click();
    hardwarePoints('h200').should('exist');
    cy.get('[data-testid="results-overlay-dismiss"]').click();
    cy.location('search').should((search) => {
      const params = new URLSearchParams(search);
      expect(params.get('i_metric')).to.equal('y_videosPerGpuHour');
      expect(params.get('other')).to.equal('1');
      expect(params.has('unofficialrun')).to.equal(false);
      expect(params.has('unofficialruns')).to.equal(false);
    });
    hardwarePoints('h200').should('have.attr', 'data-overlay', 'false');
  });

  it('opens PowerX on the deployment and view its detail link names', () => {
    resultHistory((observation) => {
      observation.results = powerEvidence(observation);
    }).then((page) => {
      cy.intercept('GET', '/api/video-runs?format=history&page=1*', {
        body: page,
        headers: { 'X-VideoGenX-Replay': '1' },
      });
      publishB200PowerTrace(page);
      const b200 = resultProjection(videoPoints([page]), parseResultsState('')).cells.find(
        (cell) => cell.point.hardwareKey === 'b200',
      )!;
      cy.visit(`/vgx?r_point=${encodeURIComponent(resultsPointKey(b200))}`, {
        onBeforeLoad: unlockAgenticGate,
      });
    });
    cy.get('[data-testid="results-power-trace-powerx"]').click();
    cy.get('[data-testid="powerx-tab-time"]').should('have.attr', 'data-state', 'active');
    cy.get('[data-testid="powerx-video-deployment-select"]').should('contain', 'B200');
  });
});
