import { afterEach, describe, expect, it, vi } from 'bun:test';
import { stubGlobal, unstubAllGlobals } from '@/test/helpers';
import { RECAP_MODAL_END, RECAP_MODAL_REPEAT_MS } from './recap-modal';
import { NUDGE_SLOTS } from './inline-slot';
import { isDismissed, isWithinSchedule, markDismissed, markShown } from './persistence';

import {
  ACTIVE_NUDGES,
  NUDGE_REGISTRY,
  TELEMETRY_TUTORIAL_STORAGE_KEY,
  LAUNCH_MODAL_STORAGE_KEY,
} from './registry';
afterEach(() => {
  unstubAllGlobals();
  vi.restoreAllMocks();
});

const openLandingNudges = () =>
  ACTIVE_NUDGES.filter((n) => n.scope === 'landing' && isWithinSchedule(n.schedule)).map(
    (n) => n.id,
  );

describe('NUDGE_REGISTRY integrity', () => {
  it('has no duplicate IDs', () => {
    const ids = NUDGE_REGISTRY.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('has no duplicate storage keys outside A/B arms of one nudge', () => {
    const keys = NUDGE_REGISTRY.filter((n) => n.variant !== 'operatorx').map((n) => n.storageKey);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('every entry has a valid type', () => {
    for (const nudge of NUDGE_REGISTRY) {
      expect(['toast', 'modal', 'banner', 'coach-mark', 'inline']).toContain(nudge.type);
    }
  });

  it('every entry has a valid scope', () => {
    for (const nudge of NUDGE_REGISTRY) {
      expect(['dashboard', 'landing', 'evaluation', 'agentic-detail']).toContain(nudge.scope);
    }
  });

  it('every entry has a non-empty title and description', () => {
    for (const nudge of NUDGE_REGISTRY) {
      expect(nudge.content.title.length).toBeGreaterThan(0);
      expect(nudge.content.description.length).toBeGreaterThan(0);
    }
  });

  it('every entry has a numeric priority', () => {
    for (const nudge of NUDGE_REGISTRY) {
      expect(typeof nudge.priority).toBe('number');
    }
  });

  it('every entry has at least one trigger', () => {
    for (const nudge of NUDGE_REGISTRY) {
      const triggers = Array.isArray(nudge.trigger) ? nudge.trigger : [nudge.trigger];
      expect(triggers.length).toBeGreaterThan(0);
    }
  });

  it('every entry has a valid dismissal type', () => {
    for (const nudge of NUDGE_REGISTRY) {
      expect(['session', 'permanent', 'timed']).toContain(nudge.dismissal.type);
    }
  });

  it('timed dismissals have a positive durationMs', () => {
    for (const nudge of NUDGE_REGISTRY) {
      if (nudge.dismissal.type === 'timed') {
        expect(nudge.dismissal.durationMs).toBeGreaterThan(0);
      }
    }
  });

  it('contains the expected set of migrated nudges', () => {
    const ids = NUDGE_REGISTRY.map((n) => n.id).toSorted();
    expect(ids).toEqual([
      'agentx-telemetry-tutorial',
      'eval-samples',
      'export',
      'filter-hint',
      'gradient-label',
      'landing-news-modal',
      'recap-2026-modal',
      'reproducibility',
      'star-nudge',
      'trainium3-glm-5-2-banner',
      'trainium3-glm-5-2-banner-b',
    ]);
  });

  it('renders the telemetry tutorial as an uncentered card on the agentic detail scope', () => {
    const tutorial = NUDGE_REGISTRY.find((n) => n.id === 'agentx-telemetry-tutorial');
    expect(tutorial?.scope).toBe('agentic-detail');
    expect(tutorial?.content.centered).toBeUndefined();
    expect(tutorial?.storageKey).toBe(TELEMETRY_TUTORIAL_STORAGE_KEY);
    expect(TELEMETRY_TUTORIAL_STORAGE_KEY).toBe('inferencex-agentx-telemetry-tutorial-dismissed');
    // A timer let the card paint before any input, making it the page's late LCP element.
    expect(tutorial?.trigger).toMatchObject({ type: 'dom-event', event: 'scroll' });
  });

  it('skips the reproducibility toast on a model page that publishes no run links', () => {
    const reproducibility = NUDGE_REGISTRY.find((nudge) => nudge.id === 'reproducibility')!;
    const shows = (pathname: string) => {
      stubGlobal('window', { location: { pathname }, matchMedia: () => ({ matches: false }) });
      return (reproducibility.conditions ?? []).every(({ check }) => check());
    };
    expect(shows('/infx/inference/minimax-m4')).toBe(false);
    expect(shows('/zh/infx/inference/minimax-m4')).toBe(false);
    expect(shows('/infx/inference/glm-5-3')).toBe(true);
    expect(shows('/infx/inference')).toBe(true);
  });

  it('keeps internal action destinations in the active Chinese route tree', () => {
    const location = { pathname: '/zh/infx/inference', href: '' };
    stubGlobal('window', { location });

    const reproducibility = NUDGE_REGISTRY.find((nudge) => nudge.id === 'reproducibility');
    if (reproducibility?.type !== 'toast') throw new Error('Missing reproducibility toast');
    reproducibility.content.action?.onClick();
    expect(location.href).toBe('/zh/about#reproducibility');

    for (const id of ['trainium3-glm-5-2-banner', 'trainium3-glm-5-2-banner-b']) {
      location.href = '';
      const banner = NUDGE_REGISTRY.find((nudge) => nudge.id === id);
      if (banner?.type !== 'banner') throw new Error(`Missing launch banner ${id}`);
      banner.content.onLinkClick?.();
      expect(location.href).toBe('/zh/infx/inference/glm-5-3');
    }
  });

  it('pauses both Trainium3 arms without suppressing the landing news feed', () => {
    expect(ACTIVE_NUDGES.filter((n) => n.scope === 'landing').map((n) => n.id)).toEqual([
      'recap-2026-modal',
      'landing-news-modal',
    ]);
  });

  it('keeps both Trainium3 banner definitions available for reactivation', () => {
    const arms = NUDGE_REGISTRY.filter((nudge) => nudge.variant);
    expect(arms.map((arm) => [arm.variant, arm.content.href])).toEqual([
      ['ubenchx', '/infx/inference/glm-5-3'],
      ['operatorx', '/infx/inference/glm-5-3'],
    ]);
    for (const arm of arms) {
      expect(arm.content.title).toBe('Amazon Trainium3 Results');
      expect(arm.content.titleZh).toBe('Amazon Trainium3 结果');
      expect(arm.content.description).toBe('GLM 5.2 AgentX Preview Results');
      expect(arm.content.descriptionZh).toBe('GLM 5.2 AgentX 预览结果');
    }
    for (const arm of arms) {
      expect(arm).toMatchObject({
        type: 'banner',
        scope: 'landing',
        renderOnInitialLoad: true,
        priority: arms[0].priority,
        storageKey: arms[0].storageKey,
        analytics: {
          shown: 'landing_banner_shown',
          dismissed: 'landing_banner_dismissed',
          action: 'landing_banner_clicked',
          properties: { experiment: 'landing_banner_destination', variant: arm.variant },
        },
      });
    }
  });

  it('centers the news feed on the landing page', () => {
    const modal = NUDGE_REGISTRY.find((nudge) => nudge.id === 'landing-news-modal');
    expect(modal?.trigger).toEqual({ type: 'idle' });
    expect(modal?.content).toMatchObject({ title: 'Latest News', titleZh: '最新动态' });
    expect(modal?.scope).toBe('landing');
    expect(modal?.content.centered).toBe(true);
    expect(modal?.storageKey).toBe(LAUNCH_MODAL_STORAGE_KEY);
    expect(LAUNCH_MODAL_STORAGE_KEY).toBe('inferencex-landing-news-modal-dismissed');
    expect(modal?.dismissal).toEqual({ type: 'timed', durationMs: 24 * 60 * 60 * 1000 });
    expect(modal?.analytics).toEqual({
      shown: 'landing_news_modal_shown',
      dismissed: 'landing_news_modal_dismissed',
      action: 'landing_news_modal_clicked',
    });
  });

  it('shows the recap instead of the news until the end instant, then only the news', () => {
    let now = Date.parse(RECAP_MODAL_END) - 1;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    expect(openLandingNudges()).toEqual(['recap-2026-modal']);
    now += 1;
    expect(openLandingNudges()).toEqual(['landing-news-modal']);
    const recap = NUDGE_REGISTRY.find((nudge) => nudge.id === 'recap-2026-modal')!;
    expect(recap.storageKey).not.toBe(LAUNCH_MODAL_STORAGE_KEY);
  });

  it('shows the recap again six hours after it was closed, and to everyone who closed it before', () => {
    const storage = new Map<string, string>();
    stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    });
    let now = Date.parse(RECAP_MODAL_END) - 24 * 60 * 60 * 1000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const recap = NUDGE_REGISTRY.find((nudge) => nudge.id === 'recap-2026-modal')!;
    const dismissed = () => isDismissed(recap.storageKey, recap.dismissal);
    expect(RECAP_MODAL_REPEAT_MS).toBe(21_600_000);

    // The flag saved when closing the recap was permanent.
    storage.set(recap.storageKey, '1');
    expect(dismissed()).toBe(false);

    markDismissed(recap.storageKey, recap.dismissal);
    expect(dismissed()).toBe(true);
    now += RECAP_MODAL_REPEAT_MS - 1;
    expect(dismissed()).toBe(true);
    now += 1;
    expect(dismissed()).toBe(false);
    expect(storage.has(LAUNCH_MODAL_STORAGE_KEY)).toBe(false);
  });

  it('ignores the old launch dismissal and waits exactly 24 hours after each new dismissal', () => {
    const oldKey = 'inferencex-trainium3-agentx-modal-dismissed';
    const storage = new Map<string, string>([[oldKey, '1']]);
    stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    });
    let now = Date.parse('2026-10-18T12:00:00Z');
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const modal = NUDGE_REGISTRY.find((nudge) => nudge.id === 'landing-news-modal')!;
    expect(isDismissed(modal.storageKey, modal.dismissal)).toBe(false);
    markShown(modal.storageKey, modal.dismissal);
    expect(storage.has(modal.storageKey)).toBe(false);
    markDismissed(modal.storageKey, modal.dismissal);
    expect(storage.get(modal.storageKey)).toBe(String(now));
    now += 24 * 60 * 60 * 1000 - 1;
    expect(isDismissed(modal.storageKey, modal.dismissal)).toBe(true);
    now += 1;
    expect(isDismissed(modal.storageKey, modal.dismissal)).toBe(false);
    markShown(modal.storageKey, modal.dismissal);
    expect(isDismissed(modal.storageKey, modal.dismissal)).toBe(false);
    markDismissed(modal.storageKey, modal.dismissal);
    expect(isDismissed(modal.storageKey, modal.dismissal)).toBe(true);
    expect(storage.get(modal.storageKey)).toBe(String(now));
    expect(storage.get(oldKey)).toBe('1');
  });

  it('gives every coach mark an anchor to point at', () => {
    for (const nudge of NUDGE_REGISTRY.filter((n) => n.type === 'coach-mark')) {
      expect(typeof nudge.content.anchor?.resolve).toBe('function');
    }
  });

  it('renders chart guidance inline in its chart card instead of as a floating toast', () => {
    const slots = Object.fromEntries(
      NUDGE_REGISTRY.filter((n) => n.type === 'inline').map((n) => [n.id, n.content.slot]),
    );
    expect(slots).toEqual({
      'gradient-label': NUDGE_SLOTS.inferenceLegend,
      'filter-hint': NUDGE_SLOTS.inferenceLegend,
      'eval-samples': NUDGE_SLOTS.evaluationTable,
    });
  });

  it('does not register the retired agentic point callout', () => {
    expect(
      NUDGE_REGISTRY.some(
        (nudge) =>
          nudge.id === 'agentic-point-detail' ||
          nudge.content.testId === 'agentic-point-coach-mark' ||
          nudge.storageKey === 'inferencex-agentic-point-coach-mark-dismissed',
      ),
    ).toBe(false);
  });

  it('ships a Chinese translation for every user-visible nudge string', () => {
    for (const nudge of NUDGE_REGISTRY) {
      expect(nudge.content.titleZh, `${nudge.id} title`).toBeTruthy();
      expect(nudge.content.descriptionZh, `${nudge.id} description`).toBeTruthy();
    }
  });

  it('preserves testId for every entry', () => {
    for (const nudge of NUDGE_REGISTRY) {
      expect(nudge.content.testId).toBeTruthy();
    }
  });

  it('only server-renders deterministic immediate banners', () => {
    const initialNudges = NUDGE_REGISTRY.filter((nudge) => nudge.renderOnInitialLoad);

    // Several server-rendered banners are allowed only as A/B arms, one per arm.
    if (initialNudges.length > 1) {
      const arms = initialNudges.map((nudge) => nudge.variant);
      expect(arms.every(Boolean)).toBe(true);
      expect(new Set(arms).size).toBe(arms.length);
    }
    expect(initialNudges.length).toBeGreaterThan(0);
    for (const nudge of initialNudges) {
      const triggers = Array.isArray(nudge.trigger) ? nudge.trigger : [nudge.trigger];
      expect(nudge.type).toBe('banner');
      expect(triggers.some((trigger) => trigger.type === 'immediate')).toBe(true);
      expect(nudge.conditions).toBeUndefined();
      expect(nudge.permanentSuppressKey).toBeUndefined();
      expect(nudge.schedule).toBeUndefined();
    }
  });
});
