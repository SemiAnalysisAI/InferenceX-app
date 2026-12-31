import VideoFileChecks from '@/components/video-benchmark/VideoFileChecks';
import { fileCheckReport } from '@/components/video-benchmark/file-checks';

import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { useState } from 'react';
import { artifactClips } from '@/components/video-benchmark/artifact-clips';
import { parseStage, stagePointKey, writeStage } from '@/components/video-benchmark/clip-stage';
import type { VideoHistoryPage } from '@/components/video-benchmark/history';
import type { VideoPoint } from '@/components/video-benchmark/metrics';
import { qualifies, videoPoints } from '@/components/video-benchmark/points';
import type { ResultCell } from '@/components/video-benchmark/results';
import type { ResultsEvidence } from '@/components/video-benchmark/results-evidence';
import VideoResultsClips from '@/components/video-benchmark/VideoResultsClips';
import history from '../fixtures/api/video-history.json';
import { servingArtifact } from '../support/video-artifacts';
import { pickCompare } from '../support/video-results';
import { mountWithProviders } from '../support/test-utils';
import { referenceQualityFixture } from '@/components/video-benchmark/reference-quality.fixture';
import { verifiedQuality } from '@/components/video-benchmark/reference-quality';
import { overlayRunColor } from '@/lib/charts/overlay-run-style';

// Retained H100/H200/B200 C1/C2/C4 observations; clips come from synthetic stored artifacts.
const points = videoPoints([history as unknown as VideoHistoryPage]);
// The retained native H200 run under the sample floor never becomes a side.
const cells = points.filter(qualifies);
const c1 = (key: string) => cells.find((p) => p.hardwareKey === key)!;
const COLORS: Record<string, string> = {
  h100: 'rgb(10, 20, 30)',
  h200: 'rgb(40, 50, 60)',
  b200: 'rgb(70, 80, 90)',
};
const colorFor = (key: string) => COLORS[key] ?? 'rgb(0, 0, 0)';

const mediaUrl = (point: VideoPoint) =>
  `/api/video-runs?run=${point.runId}&artifact=${point.artifactId}&format=clips`;
const sideVideo = (side: 'a' | 'b') =>
  cy.get(`[data-testid="video-results-clip"][data-side="${side}"] video`);
const speaker = (side: 'a' | 'b') =>
  cy.get(`[data-side="${side}"] [data-testid="video-results-speaker"]`);
const scrub = (time: number) => {
  cy.window().then((win) => {
    cy.get<HTMLInputElement>('[data-testid="video-results-scrub"]').then(([input]) => {
      for (const target of [time / 2, time]) {
        input.valueAsNumber = target;
        input.dispatchEvent(new win.Event('input', { bubbles: true }));
      }
      input.dispatchEvent(new win.Event('change', { bubbles: true }));
    });
  });
  cy.get('[data-testid="video-results-scrub"]').should('have.value', String(time));
};
/** Both sides, so a reloaded side cannot fall behind the group unnoticed. */
const expectClipsAt = (time: number) =>
  cy.get<HTMLVideoElement>('[data-testid="video-results-stage"] video').should(($clips) => {
    expect($clips).to.have.length(2);
    for (const video of $clips) {
      expect(video.readyState, 'decoded a frame').to.be.at.least(2);
      expect(video.paused).to.equal(true);
      expect(video.seeking).to.equal(false);
      expect(video.currentTime).to.be.closeTo(time, 0.002);
    }
  });
const expectAudio = (side: 'a' | 'b' | null) =>
  cy.get<HTMLVideoElement>('[data-testid="video-results-stage"] video').should(($videos) => {
    for (const video of $videos) {
      const role = video.closest<HTMLElement>('[data-side]')?.dataset.side;
      expect(video.muted, role).to.equal(role !== side);
    }
  });
/** Measure the exposed edge and check that the picture stayed aligned underneath. */
const splitOf = ($media: JQuery<HTMLElement>) => {
  const mask = $media[0];
  const { left, width } = mask.parentElement!.getBoundingClientRect();
  const edge = mask.getBoundingClientRect()[mask.dataset.wipeSide === 'left' ? 'right' : 'left'];
  expect(getComputedStyle(mask).overflow).to.equal('hidden');
  expect(mask.firstElementChild!.getBoundingClientRect().left).to.be.closeTo(left, 0.5);
  const handle = mask.closest('[data-view]')!.querySelector('[data-testid="video-results-split"]');
  if (handle) {
    const bounds = handle.getBoundingClientRect();
    expect(bounds.left + bounds.width / 2).to.be.closeTo(edge, 0.5);
  }
  return ((edge - left) / width) * 100;
};
/** Distinct first-frame stand-ins; data URIs load without a request. */
const poster = (fill: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="16" height="9"><rect width="16" height="9" fill="${fill}"/></svg>`)}`;
const WIPE_MEDIA = '[data-side="b"] > [data-wipe-side]';
const TILE_PREVIEW = '[data-testid="video-results-prompt-preview"]';
/** Pills and mask agree on which side the baseline sits. */
const expectBaselineLeft = (left: boolean) => {
  cy.get('[data-testid="video-results-pill"]').should(($pills) => {
    const [a, b] = [...$pills].map((pill) => pill.getBoundingClientRect().left);
    expect(b < a, 'reference pill on the left').to.equal(left);
  });
  cy.get(WIPE_MEDIA).should(($media) => {
    expect($media[0].dataset.wipeSide).to.equal(left ? 'left' : 'right');
    expect(splitOf($media)).to.be.closeTo(50, 0.5);
  });
};
/** Two animation frames, so a throttled split update would have landed. */
const nextFrames = () =>
  cy.window().then(
    (win) =>
      new Cypress.Promise<void>((resolve) => {
        win.requestAnimationFrame(() => win.requestAnimationFrame(() => resolve()));
      }),
  );
/** Moves the pointer to a share of the stage width. */
const pointAt = (share: number, pointer: Partial<PointerEventInit> = {}) =>
  cy.get('[data-testid="video-results-stage"]').then(($stage) => {
    const rect = $stage[0].getBoundingClientRect();
    cy.wrap($stage).trigger('pointermove', {
      clientX: rect.left + rect.width * share,
      clientY: rect.top + rect.height / 2,
      ...pointer,
    });
  });
/** Play, then pause at once: the media is requested and the scrubber learns the duration. */
const load = (start = '[data-testid="video-results-play"]') => {
  cy.get(start).click();
  cy.get('[data-testid="video-results-play"]').click();
  cy.get('[data-testid="video-results-play"]').should('have.attr', 'aria-pressed', 'false');
  cy.get('[data-testid="video-results-scrub"]').should('not.be.disabled');
};
/** Retries until the Difference canvas has a drawn top-left pixel that passes `check`. */
const expectDifference = (check: (rgba: number[]) => void) =>
  cy.get<HTMLCanvasElement>('[data-testid="video-results-difference"]').should(($canvas) => {
    const rgba = [...$canvas[0].getContext('2d')!.getImageData(0, 0, 1, 1).data];
    expect(rgba[3], 'drawn').to.equal(255);
    check(rgba);
  });

const cost = (perVideo: number, perVideoSecond: number) => ({
  perVideo,
  perVideoSecond,
  perHour: 1,
});
const readout = '[data-testid="video-results-readout"]';
const headline = '[data-testid="video-results-headline"]';
const headlineMedian = () => cy.get(`${readout} dl [data-metric] dd:first-of-type`);
const speedRatio = () => cy.get(`${readout} [data-metric="speed"] dd[data-relative]`);
const headlineCost = '[data-testid="video-results-price-summary"]';
const readoutRow = (metric: string) => cy.get(`${readout} tr[data-metric="${metric}"]`);
const readoutValue = (metric: string, side: 'a' | 'b' = 'a') =>
  readoutRow(metric).find(`td[data-side-value="${side}"]`);
/** Deployment measurements and the current prompt have separate tables. */
const readoutTables = (perClip: string[], perPrompt: string[]) =>
  cy.get(`${readout} table`).should(($tables) => {
    const metrics = [...$tables].map((table) =>
      [...table.querySelectorAll<HTMLElement>('tr[data-metric]')].map((row) => row.dataset.metric),
    );
    expect(metrics).to.deep.equal([perClip, perPrompt]);
  });
const expectHelp = (metric: string, text: string) => {
  const group = metric === 'speed' ? headline : `${readout} [data-metric="${metric}"]`;
  cy.get(`${group} button[data-slot="info-help"]`).click();
  cy.get(`[data-testid="option-help-content-readout-${metric}"]`)
    .should('be.visible')
    .and('contain', text);
  cy.get('body').type('{esc}');
};

// These decoder fixtures are test inputs, never benchmark evidence.
function mountResultsClips(
  keys = ['b200', 'h200'],
  pathname = '/vgx',
  unofficialRun?: string,
  previews: string[] = [],
  brokenPreview = false,
  unpublished: string[] = [],
  {
    leads,
    deployments,
    costs = {},
    takes,
    posters = {},
  }: {
    /** Replace the C1 leads of `keys`, which still serve the media. */
    leads?: VideoPoint[];
    deployments?: VideoPoint[];
    costs?: Record<string, ResultCell['cost']>;
    /** Takes of the one prompt each artifact holds; 4 by default. */
    takes?: number;
    /** Poster URLs by measurement slot (`measurement-r001`) or `reference`. */
    posters?: Record<string, string>;
  } = {},
) {
  const referenceMedia = { url: '', previewUrl: '' };
  cy.fixture('video-results/reference.mp4', 'base64').then((encoded: string) => {
    cy.window().then((win) => {
      const bytes = Uint8Array.from(win.atob(encoded), (char) => char.codePointAt(0)!);
      referenceMedia.url = win.URL.createObjectURL(new win.Blob([bytes], { type: 'video/mp4' }));
    });
  });
  if (previews.length > 0)
    // A visibly different stand-in for the web encode, so Difference against it would not be zero.
    cy.fixture('video-results/candidate.mp4', 'base64').then((encoded: string) => {
      cy.window().then((win) => {
        const bytes = brokenPreview
          ? Uint8Array.of(0, 0, 0, 8)
          : Uint8Array.from(win.atob(encoded), (char) => char.codePointAt(0)!);
        referenceMedia.previewUrl = win.URL.createObjectURL(
          new win.Blob([bytes], { type: 'video/mp4' }),
        );
        cy.wrap(referenceMedia.previewUrl).as('preview-url');
      });
    });
  for (const key of keys) {
    cy.fixture(`video-results/${key === 'h200' ? 'reference' : 'candidate'}.mp4`, 'base64').then(
      (encoded: string) => {
        cy.window().then((win) => {
          const bytes = Uint8Array.from(win.atob(encoded), (char) => char.codePointAt(0)!);
          const url = win.URL.createObjectURL(new win.Blob([bytes], { type: 'video/mp4' }));
          const point = c1(key);
          const saved = servingArtifact(
            Number(point.runId),
            point.artifactId,
            `NVIDIA ${key.toUpperCase()}`,
            takes,
          );
          saved.sources[0].checksums = saved.sources[0].checksums.map(([path, sha]) => [
            path,
            path === 'manifest.json' ? point.id.split(':')[0] : sha,
          ]);
          saved.sources[0].assets = saved.sources[0].assets.map(([path, asset]) => [
            path,
            {
              ...asset,
              url,
              ...(previews.includes(key) ? { previewUrl: referenceMedia.previewUrl } : {}),
              posterUrl: posters[/measurement-r\d+/u.exec(path)?.[0] ?? ''],
            },
          ]);
          cy.wrap(url).as(`original-${key}`);
          const qualityFixture = referenceQualityFixture();
          const [quality] = verifiedQuality(
            qualityFixture.attachment,
            qualityFixture.descriptor,
            qualityFixture.stored,
            '9'.repeat(64),
          ).pairs;
          quality.candidate = {
            ...quality.candidate,
            run_id: point.runId,
            artifact_id: point.artifactId,
            source_id: saved.sources[0].id,
            manifest_sha256: point.id.split(':')[0],
          };
          quality.reference.url = referenceMedia.url;
          if (previews.includes('reference'))
            quality.reference.previewUrl = referenceMedia.previewUrl;
          quality.reference.posterUrl = posters.reference;
          saved.quality = [quality];
          if (unpublished.includes(key)) {
            // An unstored named run: no published media, only documents and PSNR read live.
            cy.intercept('GET', mediaUrl(point), { statusCode: 204 });
            saved.sources[0].assets = [];
            quality.reference.url = '';
            cy.intercept('GET', mediaUrl(point).replace('format=clips', 'format=live'), saved).as(
              `results-${key}`,
            );
          } else {
            const clips = artifactClips(saved);
            for (const lead of leads ?? []) clips.sides[lead.id] = clips.sides[point.id];
            cy.intercept('GET', mediaUrl(point), clips).as(`results-${key}`);
          }
        });
      },
    );
  }
  const selectedPoints = leads ?? keys.map(c1);
  function Clips() {
    const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
    const [against, setAgainst] = useState<string | null>(null);
    return (
      <PathnameContext.Provider value={pathname}>
        <button onClick={() => setHidden(hidden.size > 0 ? new Set() : new Set(['b200']))}>
          Toggle B200
        </button>
        <input aria-label="Notes" />
        <VideoResultsClips
          points={selectedPoints.filter((point) => !hidden.has(point.hardwareKey ?? ''))}
          colorFor={colorFor}
          deployments={deployments}
          costs={{
            [stagePointKey(c1('b200'))]: { participating: cost(0.1, 0.02), allocated: null },
            [stagePointKey(c1('h100'))]: {
              participating: cost(0.3, 0.06),
              allocated: cost(0.6, 0.12),
            },
            ...costs,
          }}
          unofficialRun={unofficialRun}
          against={against}
          onAgainstChange={setAgainst}
          onSubjectChange={(clip) => {
            setAgainst(null);
            writeStage({ ...parseStage(window.location.search), clip });
          }}
          onShow={() => {}}
          reveal={0}
        />
      </PathnameContext.Provider>
    );
  }
  // The phone's prompt strip extends into the comparison card's padding.
  mountWithProviders(
    <div className="max-md:px-3">
      <Clips />
    </div>,
  );
  cy.wait(keys.map((key) => `@results-${key}` as const));
}

/** A lossy B200 lead at p50 40 s against its lossless twin, if any; both clips take 120 s. */
function mountLossyPair(twinP50: number | null) {
  const lossy: VideoPoint = {
    ...c1('b200'),
    id: `${c1('b200').id}-fbc`,
    p50: 40,
    results: { optimizations: ['first-block-cache'] } as unknown as ResultsEvidence,
  };
  const twins = twinP50 === null ? [] : [{ ...c1('b200'), p50: twinP50 }];
  mountResultsClips(['b200'], '/vgx', undefined, [], false, [], {
    leads: [lossy],
    deployments: [lossy, ...twins],
    costs: { [stagePointKey(lossy)]: { participating: cost(0.04, 0.01), allocated: null } },
  });
}

describe('Video results clip stage', () => {
  beforeEach(() => {
    // The stage keeps its view and prompt in the URL, which outlives one test's mount.
    cy.window().then((win) => win.history.replaceState(null, '', win.location.pathname));
  });

  it('keeps one audible side, also across a prompt switch', () => {
    mountResultsClips(['b200', 'h100'], '/vgx');
    // Only take 1 has a reference; H100 has every take, so side b keeps a clip across the switch.
    pickCompare('video-results-against', stagePointKey(c1('h100')));
    expectAudio(null);
    speaker('a').click();
    expectAudio('a');
    pointAt(0);
    cy.get('[data-testid="video-results-play"]').click();
    cy.get(WIPE_MEDIA).should(($media) =>
      expect(splitOf($media), 'split ignores the pointer before the first Play').to.equal(50),
    );
    speaker('b').click();
    expectAudio('b');
    sideVideo('b').should(($video) =>
      expect(($video[0] as HTMLVideoElement).paused).to.equal(false),
    );
    cy.screenshot('audio-desktop-en');
    cy.get('[data-prompt="drum-taps~2"]').click();
    cy.get('[data-testid="video-results-play"]').should('have.attr', 'aria-pressed', 'false');
    expectAudio('b');
    speaker('b').should('have.attr', 'aria-pressed', 'true').click();
    expectAudio(null);
  });

  it('restores mute when the audible hardware is hidden or fails, and stacks Side by side on a phone', () => {
    cy.viewport(375, 900);
    mountResultsClips(['b200', 'h100'], '/zh/vgx', c1('b200').runId);
    cy.get('[data-side="a"]').should('contain', 'B200').and('contain', '非官方运行');
    cy.get('[data-side="a"] [data-testid="video-results-pill"] b').should(($name) => {
      expect($name.text()).to.contain('B200');
      expect($name[0].scrollWidth, 'hardware name not truncated').to.be.at.most(
        $name[0].clientWidth,
      );
    });
    cy.get('[aria-label="收听 B200"]').click();
    expectAudio('a');
    cy.contains('button', 'Toggle B200').click();
    cy.get('[data-side="a"]').should('contain', 'H100');
    expectAudio(null);
    cy.get('[aria-label="收听 H100"]').click();
    expectAudio('a');
    cy.get('[data-testid="video-results-view-side"]').click();
    cy.get('[data-testid="video-results-clip"]').should(($sides) => {
      const [a, b] = [...$sides].map((side) => side.getBoundingClientRect());
      expect(a.top, 'subject stacked under the baseline below 640 px').to.be.at.least(b.bottom);
    });
    cy.document().should((doc) => {
      expect(doc.documentElement.scrollWidth).to.be.at.most(doc.documentElement.clientWidth);
    });
    cy.screenshot('audio-mobile-zh');
    load();
    sideVideo('a').then(($video) => {
      const video = $video[0] as HTMLVideoElement;
      video.src = 'data:video/mp4;base64,YmFk';
      video.load();
    });
    cy.get('[data-side="a"]').should('contain', '此视频无法播放');
    expectAudio(null);
    speaker('a').should('not.exist');
  });

  it('reads out a clip against its reference on a phone', () => {
    cy.viewport(390, 900);
    mountResultsClips(['b200', 'h100'], '/vgx');
    cy.window().its('innerWidth').should('eq', 390);
    cy.document().should((doc) => {
      expect(doc.documentElement.scrollWidth).to.be.at.most(doc.documentElement.clientWidth);
    });
    // The reference has no serving measurements of its own.
    cy.get(readout).should('have.attr', 'data-pair', 'reference');
    cy.get(`${readout} [data-side-value="b"]`).should('not.exist');
    headlineMedian().should('have.text', '77.9 s');
    cy.get(`${headlineCost} dd:first-of-type`).should('contain', '$0.100');
    cy.get(`${readout} dd[data-relative]`).should('not.exist');
    cy.get(`${readout} [data-testid="video-results-prompt-strip"]`).should(([strip]) => {
      const pickers = strip.ownerDocument.querySelector('[data-testid="video-results-compare"]')!;
      expect(strip.getBoundingClientRect().top).to.be.at.least(
        pickers.getBoundingClientRect().bottom,
      );
    });
    readoutTables(['energy', 'cost', 'allocated'], ['wall', 'psnr']);
    readoutValue('psnr').should('have.text', '25 dB');
    readoutValue('wall').should('have.text', '120 s');
    readoutValue('energy').should('have.text', '301 kJ');
    readoutValue('cost').should('have.text', '$0.100');
    readoutValue('allocated').should('contain', '8 GPUs').and('not.contain', '$');
    expectHelp('cost', '$0.020 per video-second');
    cy.get(`${readout} [data-testid="video-results-readout-pair"]`).should(
      'contain',
      '4 GPU · TP2 × Ulysses 2',
    );
    cy.get('[data-testid="video-results-sources"] summary').click();
    cy.get('[data-testid="video-results-sources"]').should('contain', c1('b200').runId);
  });

  it('starts with preload disabled, then plays, seeks, wipes and draws real pixel differences', () => {
    mountResultsClips(['b200', 'h200', 'h100']);
    cy.get<HTMLVideoElement>('[data-testid="video-results-stage"] video')
      .should('have.length', 2)
      .each(($video) => expect(($video[0] as HTMLVideoElement).preload).to.equal('none'));
    cy.get('[data-testid="video-results-sources"]').should('not.have.attr', 'open');
    cy.get('[data-testid="video-results-sources"] summary').focus();
    cy.press(Cypress.Keyboard.Keys.SPACE);
    cy.get('[data-testid="video-results-sources"]').should('have.attr', 'open');
    cy.get('[data-testid="video-results-sources"]')
      .should('contain', c1('b200').runId)
      .and('contain', c1('b200').runtime)
      .and('contain', 'Official Diffusers reference')
      .and('not.contain', 'web encode');
    cy.get('[data-testid="video-results-prompt"]')
      .should('contain', 'drum-taps')
      .and('contain', 'A drummer taps a snare drum.')
      .and('contain', 'seed 11')
      .and('contain', 'take 1');
    readoutValue('cost').should('have.text', '$0.100');

    cy.get('[data-testid="video-results-stage"]').click('right');
    load('[data-testid="video-results-start"]');
    cy.get('[data-side="b"] [data-testid="video-results-pill"] b').click();
    cy.get('[data-testid="video-results-split"]').should('have.attr', 'aria-pressed', 'true');
    cy.get('[data-testid="video-results-stage"] video').each(($video) =>
      cy.wrap($video).should(($element) => {
        const video = $element[0] as HTMLVideoElement;
        expect(video.readyState).to.be.greaterThan(0);
        expect(video.videoWidth).to.equal(32);
        expect(video.duration).to.equal(2);
      }),
    );
    scrub(0.8);
    expectClipsAt(0.8);
    // Arrows on the divider move the mask without stepping the paused videos.
    cy.get('[data-testid="video-results-split"]').focus();
    cy.press(Cypress.Keyboard.Keys.LEFT);
    cy.get(WIPE_MEDIA).should(($media) => expect(splitOf($media)).to.be.closeTo(45, 0.5));
    expectClipsAt(0.8);
    cy.press(Cypress.Keyboard.Keys.RIGHT);
    cy.get('[data-testid="video-results-play"]').click();
    cy.get('[data-testid="video-results-stage"] video').each(($video) =>
      cy.wrap($video).should(($element) => {
        const video = $element[0] as HTMLVideoElement;
        expect(video.paused).to.equal(false);
        expect(video.currentTime).to.be.greaterThan(0.8);
      }),
    );
    cy.get('[data-testid="video-results-play"]').click();
    cy.get('[data-testid="video-results-stage"] video').each(($video) =>
      cy
        .wrap($video)
        .should(($element) => expect(($element[0] as HTMLVideoElement).paused).to.equal(true)),
    );

    // A mouse's split starts locked: crossing the clips leaves it, dragging the handle moves it.
    pointAt(0.25);
    nextFrames();
    cy.get(WIPE_MEDIA).should(($media) => expect(splitOf($media)).to.equal(50));
    cy.get('[data-testid="video-results-split"]').trigger('pointerdown', { pointerId: 1 });
    pointAt(0.4, { pointerId: 1 });
    cy.get(WIPE_MEDIA).should(($media) => expect(splitOf($media)).to.be.closeTo(40, 0.5));
    cy.get('[data-testid="video-results-stage"]')
      .trigger('pointerup', { pointerId: 1 })
      .trigger('click');
    cy.get('[data-testid="video-results-split"]').should('have.attr', 'aria-pressed', 'true');
    // The handle holds a mouse from its press, so the press can leave the clips and
    // still drag. One that ends off the handle without a sideways drag is no click on it.
    cy.get('[data-testid="video-results-split"]').then(($handle) =>
      cy.spy($handle[0], 'setPointerCapture').as('held'),
    );
    cy.get('[data-testid="video-results-split"]').trigger('pointerdown', { pointerId: 1 });
    cy.get('@held').should('have.been.calledOnceWith', 1);
    pointAt(0.4, { pointerId: 1, clientY: 0 });
    cy.get('[data-testid="video-results-stage"]')
      .trigger('pointerup', { pointerId: 1 })
      .trigger('click');
    cy.get('[data-testid="video-results-split"]').should('have.attr', 'aria-pressed', 'true');
    // A click unlocks it to follow the pointer, and the next click locks it again.
    cy.get('[data-testid="video-results-stage"]').click('right');
    cy.get('[data-testid="video-results-split"]').should('have.attr', 'aria-pressed', 'false');
    pointAt(0.25);
    cy.get(WIPE_MEDIA).should(($media) => expect(splitOf($media)).to.be.closeTo(25, 0.5));
    cy.get('[data-testid="video-results-stage"]').click('right');
    cy.get('[data-testid="video-results-split"]').should('have.attr', 'aria-pressed', 'true');
    cy.get(WIPE_MEDIA).then(($media) => {
      const locked = splitOf($media);
      pointAt(0.8);
      nextFrames();
      cy.get(WIPE_MEDIA).should(($after) => expect(splitOf($after)).to.equal(locked));
    });

    cy.get('[data-testid="video-results-view-diff"]').click();
    expectDifference((rgba) => {
      expect(rgba[0]).to.be.greaterThan(200);
      expect(rgba[2]).to.be.greaterThan(200);
    });
    // H200's clip equals the reference, so the next subject draws a black difference.
    cy.contains('button', 'Toggle B200').click();
    cy.get('[data-side="a"]').should('contain', 'H200');
    expectDifference((rgba) => expect(rgba).to.deep.equal([0, 0, 0, 255]));
    // Compared with H100 instead, the other side plays H100's clip of the same prompt.
    pickCompare('video-results-against', stagePointKey(c1('h100')));
    cy.get('@original-h100').then((url) => sideVideo('b').should('have.attr', 'src', url));
    expectDifference((rgba) => expect(rgba[0]).to.be.greaterThan(200));
  });

  it('names a take only when another take shares the prompt and seed', () => {
    mountResultsClips(['b200'], '/vgx', undefined, [], false, [], { takes: 1 });
    cy.get('[data-testid="video-results-prompt"]')
      .should('contain', 'seed 11')
      .and('not.contain', 'take');
    mountResultsClips(['b200']);
    cy.get('[data-testid="video-results-prompt"]').should('contain', 'seed 11 · take 1');
    cy.get('[data-prompt="drum-taps"]').should('contain', 'take 1');
    cy.get('[data-prompt="drum-taps~2"]').should('contain', 'take 2');
  });

  it('shows first frames on the strip and the stage before Play, and a text tile without one', () => {
    const reference = poster('red');
    const subject = poster('blue');
    mountResultsClips(['b200', 'h200'], '/vgx', undefined, [], false, [], {
      posters: {
        reference,
        'measurement-r001': subject,
        'measurement-r002': subject,
        'measurement-r003': 'data:image/png;base64,AAAA',
      },
    });
    // The prompt's reference frame first, then the subject's, then text once neither loads.
    cy.get('[data-prompt="drum-taps"] img')
      .should('have.attr', 'src', reference)
      .and('have.attr', 'alt', 'drum-taps')
      .and('have.attr', 'loading', 'lazy');
    cy.get('[data-prompt="drum-taps~2"] img').should('have.attr', 'src', subject);
    cy.get('[data-prompt="drum-taps~3"]')
      .should('contain', 'seed 11')
      .find('img')
      .should('not.exist');
    cy.get('[data-testid="video-results-prompts-more"]').should('have.text', '+1').click();
    cy.get('[data-prompt="drum-taps~4"]')
      .should('contain', 'seed 11 · take 4')
      .find('img')
      .should('not.exist');

    sideVideo('a').should('have.attr', 'poster', subject);
    sideVideo('b').should('have.attr', 'poster', reference);
    cy.get<HTMLVideoElement>('[data-testid="video-results-stage"] video').each(($video) =>
      expect(($video[0] as HTMLVideoElement).preload, 'no media before Play').to.equal('none'),
    );
    // Both frames are there to compare, so the split works before Play and no idle frame covers it.
    cy.get('[data-testid="video-results-start"]').should('not.exist');
    cy.get('[data-testid="video-results-stage"]').click('right');
    pointAt(0.25);
    cy.get(WIPE_MEDIA).should(($media) => expect(splitOf($media)).to.be.closeTo(25, 0.5));
    // Difference hides both frames behind its empty canvas, so Play comes back.
    cy.get('[data-testid="video-results-view-diff"]').click();
    cy.get('[data-testid="video-results-start"]').should('be.visible');
  });

  it('fits the stage in a short window, also with two frames Side by side', () => {
    cy.viewport(1280, 600);
    mountResultsClips(['b200', 'h200'], '/vgx');
    cy.get('[data-testid="video-results-stage"]').should(([stage]) => {
      const { height, left, right } = stage.getBoundingClientRect();
      const lead = stage.closest('[data-testid="video-results-lead"]')!.getBoundingClientRect();
      expect(left - lead.left).to.be.closeTo(lead.right - right, 1);
      expect(height).to.be.closeTo(312, 1);
    });
    cy.get('[data-testid="video-results-view-side"]').click();
    cy.get('[data-testid="video-results-clip"]').should(($clips) => {
      const [a, b] = [...$clips].map((clip) => clip.getBoundingClientRect());
      const panel = $clips[0].ownerDocument.querySelector(readout)!.getBoundingClientRect();
      expect(b.right).to.be.lessThan(a.left);
      expect(a.right).to.be.lessThan(panel.left);
      expect(a.height).to.be.closeTo(b.height, 1);
      expect(a.height).to.be.closeTo((a.width * 9) / 16, 1);
      expect(a.height).to.be.lessThan(312);
    });
    cy.get('[data-testid="video-results-transport"]').should(([bar]) => {
      const bounds = bar.getBoundingClientRect();
      expect(bounds.top).to.be.at.least(0);
      expect(bounds.bottom).to.be.at.most(600);
    });
  });

  it('loops a tile’s preview while the mouse rests on it, and fetches nothing before', () => {
    mountResultsClips(['b200', 'h200'], '/vgx', undefined, ['reference'], false, [], {
      posters: { reference: poster('red') },
    });
    const tile = '[data-prompt="drum-taps"]';
    cy.get(tile).find('img').should('exist');
    cy.get(tile).find(TILE_PREVIEW).should('not.exist');
    // A touch picks the prompt; it never starts a download.
    cy.get(tile).trigger('pointerover', { pointerType: 'touch' });
    cy.get(tile).find(TILE_PREVIEW).should('not.exist');
    cy.get(tile).trigger('pointerover', { pointerType: 'mouse' });
    cy.get<string>('@preview-url').then((url) =>
      cy
        .get(tile)
        .find(TILE_PREVIEW)
        .should('have.attr', 'src', url)
        .and('have.css', 'opacity', '1'),
    );
    cy.get(tile).trigger('pointerout', { pointerType: 'mouse' });
    cy.get(tile).find(TILE_PREVIEW).should('not.exist');
  });

  it('keeps Play on the stage while a first frame fails to load', () => {
    mountResultsClips(['b200', 'h200'], '/vgx', undefined, [], false, [], {
      posters: { reference: poster('red'), 'measurement-r001': 'data:image/png;base64,AAAA' },
    });
    sideVideo('a').should('have.attr', 'poster', 'data:image/png;base64,AAAA');
    cy.get('[data-testid="video-results-start"]').should('be.visible');
  });

  it('fills the stage on a take without a reference and restores the chosen comparison', () => {
    mountResultsClips(['b200'], '/vgx', undefined, [], false, [], {
      posters: { 'measurement-r002': poster('red') },
    });
    const stage = '[data-testid="video-results-stage"]';
    for (const view of ['wipe', 'side', 'toggle', 'diff']) {
      cy.get(`[data-testid="video-results-view-${view}"]`).click();
      for (const swapped of [false, true]) {
        cy.get('[data-testid="video-results-swap"]').then(($swap) => {
          if ($swap.attr('aria-pressed') !== String(swapped)) cy.wrap($swap).click();
        });
        cy.get('[data-prompt="drum-taps~2"]').click();
        cy.get(stage).should('have.attr', 'data-view', 'single');
        cy.get('[data-side="b"]').should('be.visible').and('contain', 'Diffusers');
        cy.get('[data-testid="video-results-media-empty"]').should(
          'contain',
          'No matching reference',
        );
        cy.get(`${stage} [data-wipe-side], ${stage} canvas`).should('not.exist');
        cy.get(`${stage} video`)
          .should('have.length', 1)
          .and('be.visible')
          .should(([video]) => {
            const frame = video.closest(stage)!.getBoundingClientRect();
            expect(video.getBoundingClientRect().width).to.be.closeTo(frame.width, 1);
          });
        cy.get('[data-prompt="drum-taps"]').click();
        cy.get(stage).should('have.attr', 'data-view', view);
        cy.get(`${stage} video`).should('have.length', 2);
        cy.get('[data-testid="video-results-swap"]').should(
          'have.attr',
          'aria-pressed',
          String(swapped),
        );
      }
    }
  });

  it('plays the surviving clip after a decoder error and retries the failed side', () => {
    mountResultsClips();
    load();
    cy.get('[data-testid="video-results-view-diff"]').click();
    sideVideo('b').then(($video) => {
      const video = $video[0] as HTMLVideoElement;
      video.src = 'data:video/mp4;base64,YmFk';
      video.load();
    });
    cy.get('[data-side="b"]').should('contain', 'This clip could not be played.');
    cy.get('[data-testid="video-results-difference"]').should('not.exist');
    sideVideo('a').should('be.visible');
    cy.get('[data-testid="video-results-stage"]').focus();
    cy.press(Cypress.Keyboard.Keys.SPACE);
    sideVideo('a').should(([video]) => expect((video as HTMLVideoElement).paused).to.equal(false));
    cy.get('[data-side="b"]').contains('button', 'Retry').click();
    cy.get('[data-testid="video-results-difference"]').should('be.visible');
    sideVideo('b').should(([video]) =>
      expect((video as HTMLVideoElement).readyState).to.be.at.least(2),
    );
  });

  it('scrubs web renditions before Play and keeps them through Difference and Toggle', () => {
    mountResultsClips(['b200', 'h200'], '/vgx', c1('b200').runId, ['b200', 'h200', 'reference']);
    cy.get('[data-side="a"]').should('contain', 'Unofficial run');
    cy.get('@preview-url').then((url) => {
      sideVideo('a').should('have.attr', 'src', url);
      sideVideo('b').should('have.attr', 'src', url);
    });
    cy.get('[data-testid="video-results-sources"] summary').click();
    cy.get('[data-testid="video-results-sources"]')
      .invoke('text')
      .should('match', /difference.*web encode.*PSNR.*original/iu);
    cy.get('@original-b200').then((url) =>
      cy
        .get('[data-testid="video-results-sources"] tbody tr')
        .eq(0)
        .find('a')
        .should('have.attr', 'href', url),
    );
    cy.get('[data-testid="video-results-scrub"]').should('not.be.disabled').focus();
    cy.press(Cypress.Keyboard.Keys.RIGHT);
    expectClipsAt(0.02);
    scrub(0.8);
    expectClipsAt(0.8);

    cy.get('[data-testid="video-results-view-diff"]').click();
    cy.get('@preview-url').then((url) => {
      sideVideo('a').should('have.attr', 'src', url);
      sideVideo('b').should('have.attr', 'src', url);
    });
    expectClipsAt(0.8);
    // Both renditions are the same stand-in while the originals differ, so a black difference
    // shows Difference read the renditions.
    expectDifference((rgba) => expect(rgba).to.deep.equal([0, 0, 0, 255]));

    cy.get('[data-testid="video-results-view-toggle"]').click();
    cy.get('@preview-url').then((url) => sideVideo('a').should('have.attr', 'src', url));
    expectClipsAt(0.8);
    cy.get('[data-testid="video-results-toggle-a"]').should('have.attr', 'aria-pressed', 'true');
    cy.get('[aria-label="Notes"]').type('t');
    cy.get('[data-testid="video-results-toggle-a"]').should('have.attr', 'aria-pressed', 'true');
    cy.get('[data-testid="video-results-stage"]').focus().type('t');
    cy.get('[data-testid="video-results-toggle-b"]').should('have.attr', 'aria-pressed', 'true');
    cy.location('search').should('contain', 'v_view=toggle');
    cy.get('[data-testid="video-results-view-wipe"]').click();
    cy.location('search').should('not.contain', 'v_view');
  });

  it('steps, slows, zooms, pans, swaps and loops both sides together, also for an overlay', () => {
    mountResultsClips(['b200', 'h200'], '/vgx', c1('b200').runId);
    cy.get('[data-side="a"]').should('contain', 'Unofficial run');
    const videos = '[data-testid="video-results-stage"] video';
    /** Both sides paused on one frame; the workload's 24 fps sets the frame, not the fixture's. */
    const expectFrame = (frame: number) => expectClipsAt((frame + 0.5) / 24);
    const expectTransforms = (expected: string[]) =>
      cy
        .get<HTMLVideoElement>(videos)
        .should(($videos) =>
          expect([...$videos].map((video) => video.style.transform)).to.deep.equal(expected),
        );
    load();
    cy.get('[data-testid="video-results-inspect-toggle"]').click();
    cy.get('[data-testid="video-results-loop"]').should('have.attr', 'aria-pressed', 'true');

    scrub(0.8);
    cy.get('[data-testid="video-results-frame-next"]').click();
    expectFrame(20);
    cy.get('[data-testid="video-results-frame"]').should('have.text', 'frame 21 / 48');
    cy.get('[data-testid="video-results-stage"]').focus().type('{leftArrow}');
    expectFrame(19);

    cy.get('[data-testid="video-results-speed-0.5"]').click();
    cy.get('[data-testid="video-results-play"]').click();
    cy.get(videos).each(($video) =>
      cy.wrap($video).should(($element) => {
        const video = $element[0] as HTMLVideoElement;
        expect(video.paused).to.equal(false);
        // A drift nudge is ±10% around the chosen speed, never a return to 1×.
        expect(video.playbackRate).to.be.closeTo(0.5, 0.051);
      }),
    );
    cy.get('[data-testid="video-results-play"]').click();

    cy.get('[data-testid="video-results-zoom-2"]').click();
    expectTransforms(['scale(2) translate(0%, 0%)', 'scale(2) translate(0%, 0%)']);
    cy.get('[data-testid="video-results-stage"]').then(($stage) => {
      const { width, height, left, top } = $stage[0].getBoundingClientRect();
      // Below the centre, so the drag starts on the clips rather than the split handle.
      const at = (x: number) =>
        [x, height * 0.75, { clientX: left + x, clientY: top + height * 0.75 }] as const;
      cy.wrap($stage)
        .trigger('pointerdown', ...at(width * 0.3))
        .trigger('pointermove', ...at(width * 0.4));
      // Dragging a tenth of the width at 2× pans by 5% of the scaled side.
      expectTransforms(['scale(2) translate(5%, 0%)', 'scale(2) translate(5%, 0%)']);
      // Esc while the pointer is still down resets the zoom; the held drag must not restore it.
      cy.wrap($stage)
        .focus()
        .type('{esc}')
        .trigger('pointermove', ...at(width * 0.5));
      nextFrames();
      cy.get<HTMLVideoElement>(videos).then(($videos) =>
        expect([...$videos].map((video) => video.style.transform)).to.deep.equal(['', '']),
      );
      cy.wrap($stage)
        .trigger('pointerup', ...at(width * 0.5))
        .trigger('click', ...at(width * 0.5));
    });
    cy.get('[data-testid="video-results-split"]').should('have.attr', 'aria-pressed', 'true');

    // The baseline plays on the left and the subject on the right, as in board E; Swap flips them.
    expectBaselineLeft(true);
    cy.get('[data-testid="video-results-swap"]').click();
    expectBaselineLeft(false);
    cy.get('[data-testid="video-results-stage"]').should(
      'have.attr',
      'aria-label',
      'B200 against Diffusers reference',
    );

    cy.get('[data-testid="video-results-scrub"]').focus();
    cy.press(Cypress.Keyboard.Keys.END);
    expectClipsAt(2);
    cy.get('[data-testid="video-results-frame"]').should('have.text', 'frame 48 / 48');
    scrub(1.9);
    cy.get('[data-testid="video-results-play"]').click();
    cy.get(videos).each(($video) =>
      cy.wrap($video).should(($element) => {
        const video = $element[0] as HTMLVideoElement;
        expect(video.paused).to.equal(false);
        expect(video.currentTime).to.be.lessThan(1);
      }),
    );
  });

  it('shows PSNR without media for an unpublished named run', () => {
    // H200 has media, but the run the user loaded stays the subject.
    mountResultsClips(['b200', 'h200'], '/vgx', c1('b200').runId, [], false, ['b200']);
    cy.get('[data-side="a"]')
      .should('contain', 'Media is not shown for an unpublished run.')
      .and('contain', 'Unofficial run')
      .find('video')
      .should('not.exist');
    readoutValue('psnr').should('have.text', '25 dB');
    // Without a reference to show, the stage opens against H200; the reference is still offered.
    pickCompare('video-results-against', 'reference');
    cy.get('[data-side="b"]').should('contain', 'No matching reference for this clip.');
    cy.get('[data-testid="video-results-stage"]').should('have.attr', 'data-view', 'empty');
    cy.get('[data-testid="video-results-play"]').should('be.disabled');
    readoutValue('psnr').should('have.text', '25 dB');
  });

  it('keeps the selectors and both measurement tables in picture order when swapping GPUs', () => {
    mountResultsClips(['b200', 'h100'], '/vgx', c1('b200').runId);
    pickCompare('video-results-against', stagePointKey(c1('h100')));
    cy.get(readout).should('have.attr', 'data-pair', 'deployment');
    readoutTables(['median', 'energy', 'cost', 'allocated'], ['wall', 'psnr']);
    cy.contains(`${readout} [data-readout-side="b200"] span`, 'Unofficial run')
      .should('have.attr', 'style')
      .and('contain', overlayRunColor(0));
    cy.get(`${readout} [data-readout-side="h100"]`).should('not.contain', 'Unofficial run');
    readoutValue('wall', 'b').should('have.text', '120 s');
    readoutValue('psnr', 'b').should('have.text', '25 dB');
    readoutValue('allocated', 'b').should('contain', '$0.600').and('contain', '8 GPUs');
    readoutRow('psnr').find('td [aria-hidden="true"]').should('not.exist');
    expectHelp('speed', 'p50 77.9 s vs 167 s');
    expectHelp('cost', '67%');
    for (const swapped of [false, true]) {
      if (swapped) cy.get('[data-testid="video-results-swap"]').click();
      const order = swapped ? ['B200', 'H100'] : ['H100', 'B200'];
      cy.get('[data-testid="video-results-compare"] [role=combobox]').should(([left, right]) => {
        expect(left.textContent).to.contain(order[0]);
        expect(left.getBoundingClientRect().right).to.be.at.most(
          right.getBoundingClientRect().left,
        );
      });
      cy.get(`${readout} table`).should(($tables) => {
        for (const table of $tables) {
          const cols = table.querySelectorAll('th[scope="col"]');
          expect([...cols].map((col) => col.textContent)).to.deep.equal(order);
          for (const row of table.querySelectorAll<HTMLTableRowElement>('tr[data-metric]'))
            expect(row.cells[1].dataset.sideValue).to.equal(swapped ? 'a' : 'b');
        }
      });
      speedRatio().should('contain', '2.15× faster');
      cy.get(headlineCost).should('contain', '$0.100').and('contain', '67% lower');
      readoutValue('cost', 'b').should('have.text', '$0.300');
    }
  });

  it('shows a dash for missing ratios and missing lossless measurements', () => {
    mountLossyPair(0);
    speedRatio().should('have.text', '—');
    cy.get('[data-testid="video-results-speed-help"]').should('not.exist');
    mountLossyPair(null);
    cy.get('[data-side="b"]').should('contain', 'no lossless config');
    speedRatio().should('have.text', '—');
    headlineMedian().should('have.text', '40 s');
    readoutRow('paired').find('td').should('have.text', '—');
    for (const metric of ['median', 'energy', 'cost', 'allocated', 'wall', 'psnr'])
      readoutValue(metric, 'b').should('have.text', '—');
  });

  it('separates planned lossless scores from measured reference scores', () => {
    mountLossyPair(112);
    cy.get(readout).should('have.attr', 'data-pair', 'twin');
    readoutTables(['median', 'energy', 'cost', 'allocated'], ['wall', 'psnr', 'paired']);
    cy.get(headline).should('contain', 'lossless');
    headlineMedian().should('have.text', '40 s');
    speedRatio().should('contain', '2.80× faster');
    expectHelp('speed', 'p50 40 s vs 112 s');
    readoutRow('paired').find('td').should('have.attr', 'colspan', '2').and('contain', 'Planned');
    readoutRow('paired').invoke('text').should('not.match', /\d/u);
    expectHelp('paired', 'PSNR · SSIM · LPIPS');
    readoutValue('cost').should('have.text', '$0.040');
    readoutValue('cost', 'b').should('have.text', '$0.100');
    readoutValue('psnr', 'b').should('have.text', '25 dB');
    expectHelp('cost', '60%');
  });

  it('falls back to the sealed original when a web rendition cannot be played', () => {
    mountResultsClips(['b200', 'h200'], '/vgx', undefined, ['b200'], true);
    load();
    cy.get('@original-b200').then((url) => sideVideo('a').should('have.attr', 'src', url));
    sideVideo('a').should(($video) =>
      expect(($video[0] as HTMLVideoElement).readyState).to.be.at.least(1),
    );
    cy.get('[data-side="a"]').should('not.contain', 'This clip could not be played');
    // Both sides now play an original, so the note must not claim a web encode.
    cy.get('[data-testid="video-results-sources"] summary').click();
    cy.get('[data-testid="video-results-sources"]').should('not.contain', 'web encode');
  });
});

describe('Video file checks', () => {
  // A playable clip: any failed check would have made its media invalid and kept it off the player.
  const report = fileCheckReport([
    { name: 'media.decode', status: 'passed', expected: true, observed: true },
    { name: 'video.width', status: 'passed', expected: 1344, observed: 1344 },
    {
      name: 'video.motion_presence',
      status: 'passed',
      expected: { greater_than: 0.0009765625 },
      observed: 0.00456,
    },
    { name: 'audio.required', status: 'passed', expected: true, observed: true },
    { name: 'audio.sample_rate_hz', status: 'passed', expected: 32000, observed: 32000 },
    { name: 'video.present', status: 'passed' },
    { name: 'video.picture_presence', status: 'passed' },
  ]);

  for (const locale of ['en', 'zh'] as const) {
    it(`keeps the table and more checks readable on ${locale === 'zh' ? 'phone' : 'desktop'} (${locale})`, () => {
      cy.viewport(locale === 'zh' ? 332 : 1280, 844);
      cy.mount(
        <div className="mx-auto max-w-2xl p-4">
          <VideoFileChecks report={report} locale={locale} label="H200" />
        </div>,
      );
      const title = locale === 'zh' ? '文件验收' : 'File checks';
      const more = locale === 'zh' ? '更多检查 (2)' : 'More checks (2)';
      cy.get('[data-testid="video-results-file-checks"]').should('not.have.attr', 'open');
      cy.get('[data-testid="video-results-file-checks"] summary')
        .first()
        .should('contain.text', `${title} · H200`)
        .and('contain.text', locale === 'zh' ? '原始文件' : 'Original file')
        .click();
      cy.get('[data-testid="video-results-file-checks"] thead')
        .should('contain.text', locale === 'zh' ? '要求' : 'Expected')
        .should('contain.text', locale === 'zh' ? '实测' : 'Observed');
      cy.get('[data-testid="video-results-file-checks"] tbody')
        .should('contain.text', '1344')
        .should('contain.text', '32000');
      cy.get('[data-testid="video-results-file-checks-more"]').should('not.have.attr', 'open');
      cy.get('[data-testid="video-results-file-checks-more"] summary').should('contain.text', more);
      cy.get('[data-testid="video-results-file-checks-more"] summary').click();
      cy.get('[data-testid="video-results-file-checks-more"]').should(
        'contain.text',
        locale === 'zh' ? '存在非空白帧' : 'Nonblank frame',
      );
      cy.document().then((document) => {
        expect(document.documentElement.scrollWidth).to.be.at.most(
          document.documentElement.clientWidth,
        );
      });
    });
  }
});
