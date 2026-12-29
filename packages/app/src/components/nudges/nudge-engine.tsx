'use client';

import { ArrowRight, X } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';
import { localePath, type Locale } from '@/lib/i18n/i18n';
import {
  isDismissed,
  isPermanentlySuppressed,
  isWithinSchedule,
  markDismissed,
  markShown,
} from '@/lib/nudges/persistence';
import { dismissesOnAction } from '@/lib/nudges/policy';
import { ModalPlaybackContext } from '@/lib/nudges/modal-playback';
import { ACTIVE_NUDGES } from '@/lib/nudges/registry';
import type { NudgeAction, NudgeDefinition, NudgeScope, NudgeTrigger } from '@/lib/nudges/types';
import {
  assignedLandingBannerVariant,
  LANDING_BANNER_DISMISSED_ATTRIBUTE,
} from '@/lib/nudges/landing-banner';
import {
  isNudgeSlotMounted,
  NUDGE_SLOT_MOUNTED_EVENT,
  setInlineNudge,
} from '@/lib/nudges/inline-slot';
import { BottomToast } from '@/components/ui/bottom-toast';
import { trackBottomRightToast } from '@/lib/ui/bottom-right-toast-stack';
import { CoachMark } from '@/components/ui/coach-mark';
import { Button } from '@/components/ui/button';
import { NewBadge } from '@/components/ui/new-badge';

function trackNudgeEvent(def: NudgeDefinition, event: 'shown' | 'dismissed' | 'action'): void {
  const name = def.analytics?.[event] ?? `${def.id}_${event}`;
  track(name, def.analytics?.properties);
}

function isEligible(
  def: NudgeDefinition,
  { requireAnchor = true, requireConditions = true } = {},
): boolean {
  if (requireAnchor && def.type === 'coach-mark' && !def.content.anchor?.resolve()) return false;
  if (requireAnchor && def.type === 'inline' && !isNudgeSlotMounted(def.content.slot ?? ''))
    return false;
  if (!isWithinSchedule(def.schedule)) return false;
  if (def.variant && def.variant !== assignedLandingBannerVariant()) return false;
  if (def.permanentSuppressKey && isPermanentlySuppressed(def.permanentSuppressKey)) return false;
  if (isDismissed(def.storageKey, def.dismissal)) return false;
  if (requireConditions && def.conditions?.some((condition) => !condition.check())) return false;
  return true;
}

interface NudgeEngineProps {
  scope: NudgeScope;
  /** Module-level constant: a new array each render would re-arm every trigger. */
  onlyIds?: readonly string[];
  modalBodies?: Record<string, ReactNode>;
}

export function NudgeEngine({ scope, onlyIds, modalBodies }: NudgeEngineProps) {
  const scopeNudges = useMemo(
    () => ACTIVE_NUDGES.filter((n) => n.scope === scope && (!onlyIds || onlyIds.includes(n.id))),
    [scope, onlyIds],
  );

  const initialBanners = useMemo(
    () =>
      scopeNudges
        .filter((nudge) => {
          if (nudge.type !== 'banner' || !nudge.renderOnInitialLoad) return false;
          if (!isWithinSchedule(nudge.schedule)) return false;
          const triggers = Array.isArray(nudge.trigger) ? nudge.trigger : [nudge.trigger];
          return triggers.some((trigger) => trigger.type === 'immediate');
        })
        .toSorted((a, b) => b.priority - a.priority),
    [scopeNudges],
  );
  const [activeBannerId, setActiveBannerId] = useState<string | null>(
    () => initialBanners[0]?.id ?? null,
  );
  // The server cannot know the visitor's A/B arm, so every arm is rendered until the
  // client reads the arm the pre-paint script assigned. CSS hides the other arms meanwhile.
  const [bannerVariantResolved, setBannerVariantResolved] = useState(
    () => !initialBanners.some((nudge) => nudge.variant),
  );
  const [activeOverlayId, setActiveOverlayId] = useState<string | null>(null);
  const [activeCoachMarkId, setActiveCoachMarkId] = useState<string | null>(null);
  const [activeInlineId, setActiveInlineId] = useState<string | null>(null);
  const bannerShownRef = useRef(false);
  const overlayShownRef = useRef(false);
  const coachMarkShownRef = useRef(false);
  const inlineShownRef = useRef(false);
  const pendingInlineRef = useRef<Set<string>>(new Set());

  const triggerCountsRef = useRef<Record<string, number>>({});
  const eventDetailRef = useRef<Record<string, unknown> | null>(null);
  const sessionDismissedRef = useRef<Set<string>>(new Set());
  // Delayed triggers outlive trigger re-arming so another nudge changing does not drop them.
  const delayTimersRef = useRef<Set<number>>(new Set());
  useEffect(() => {
    const delayTimers = delayTimersRef.current;
    return () => {
      for (const t of delayTimers) window.clearTimeout(t);
    };
  }, []);

  const activeBanner = activeBannerId ? scopeNudges.find((n) => n.id === activeBannerId) : null;
  const activeOverlay = activeOverlayId ? scopeNudges.find((n) => n.id === activeOverlayId) : null;
  const activeCoachMark = activeCoachMarkId
    ? scopeNudges.find((n) => n.id === activeCoachMarkId)
    : null;
  const activeInline = activeInlineId ? scopeNudges.find((n) => n.id === activeInlineId) : null;

  const showNudge = useCallback((def: NudgeDefinition) => {
    if (sessionDismissedRef.current.has(def.id)) return;
    // A PNG download can trigger a delayed star prompt while its Neon action is still open.
    // Skip this trigger before consuming the prompt's session allowance.
    if (def.type === 'toast' && document.querySelector('[data-block-nudge-toasts]')) return;
    if (
      def.type === 'inline' &&
      !isNudgeSlotMounted(def.content.slot ?? '') &&
      isEligible(def, { requireAnchor: false })
    ) {
      pendingInlineRef.current.add(def.id);
    }
    if (!isEligible(def)) return;

    if (def.type === 'banner') {
      if (bannerShownRef.current) return;
      bannerShownRef.current = true;
      setActiveBannerId(def.id);
    } else if (def.type === 'coach-mark') {
      if (coachMarkShownRef.current) return;
      coachMarkShownRef.current = true;
      setActiveCoachMarkId(def.id);
    } else if (def.type === 'inline') {
      if (inlineShownRef.current) return;
      inlineShownRef.current = true;
      pendingInlineRef.current.delete(def.id);
      setActiveInlineId(def.id);
    } else {
      if (overlayShownRef.current) return;
      overlayShownRef.current = true;
      setActiveOverlayId(def.id);
    }
    markShown(def.storageKey, def.dismissal);
    trackNudgeEvent(def, 'shown');
  }, []);

  // Banner handlers take the clicked banner rather than reading `activeBanner`: until the A/B arm
  // resolves after hydration, every arm is rendered and `activeBanner` may be the hidden one.
  const dismissBanner = useCallback((banner: NudgeDefinition) => {
    trackNudgeEvent(banner, 'dismissed');
    markDismissed(banner.storageKey, banner.dismissal);
    if (banner.renderOnInitialLoad) {
      document.documentElement.setAttribute(LANDING_BANNER_DISMISSED_ATTRIBUTE, '');
    }
    sessionDismissedRef.current.add(banner.id);
    setActiveBannerId(null);
    bannerShownRef.current = false;
  }, []);

  const dismissOverlay = useCallback(() => {
    if (!activeOverlay) return;
    trackNudgeEvent(activeOverlay, 'dismissed');
    markDismissed(activeOverlay.storageKey, activeOverlay.dismissal);
    sessionDismissedRef.current.add(activeOverlay.id);
    setActiveOverlayId(null);
    overlayShownRef.current = false;
  }, [activeOverlay]);

  // Another toast pushed this one out. It is not stored as dismissed, but this page view has shown it.
  const releaseOverlay = useCallback(() => {
    if (!activeOverlay) return;
    sessionDismissedRef.current.add(activeOverlay.id);
    setActiveOverlayId(null);
    overlayShownRef.current = false;
  }, [activeOverlay]);

  const dismissCoachMark = useCallback(() => {
    if (!activeCoachMark) return;
    trackNudgeEvent(activeCoachMark, 'dismissed');
    markDismissed(activeCoachMark.storageKey, activeCoachMark.dismissal);
    sessionDismissedRef.current.add(activeCoachMark.id);
    setActiveCoachMarkId(null);
    coachMarkShownRef.current = false;
  }, [activeCoachMark]);

  const dismissInline = useCallback(() => {
    if (!activeInline) return;
    trackNudgeEvent(activeInline, 'dismissed');
    markDismissed(activeInline.storageKey, activeInline.dismissal);
    sessionDismissedRef.current.add(activeInline.id);
    setActiveInlineId(null);
    inlineShownRef.current = false;
  }, [activeInline]);

  const handleInlineAction = useCallback(() => {
    if (!activeInline) return;
    trackNudgeEvent(activeInline, 'action');
    activeInline.content.action?.onClick(eventDetailRef.current ?? undefined);
    if (!dismissesOnAction(activeInline)) return;
    markDismissed(activeInline.storageKey, activeInline.dismissal);
    sessionDismissedRef.current.add(activeInline.id);
    setActiveInlineId(null);
    inlineShownRef.current = false;
  }, [activeInline]);

  useEffect(() => {
    const slot = activeInline?.content.slot;
    if (!activeInline || !slot) return;
    setInlineNudge(slot, {
      def: activeInline,
      onDismiss: dismissInline,
      onAction: handleInlineAction,
    });
    return () => setInlineNudge(slot, null);
  }, [activeInline, dismissInline, handleInlineAction]);

  useEffect(() => {
    const showPending = () => {
      for (const id of pendingInlineRef.current) {
        const def = scopeNudges.find((n) => n.id === id);
        if (def) showNudge(def);
      }
    };
    window.addEventListener(NUDGE_SLOT_MOUNTED_EVENT, showPending);
    return () => window.removeEventListener(NUDGE_SLOT_MOUNTED_EVENT, showPending);
  }, [scopeNudges, showNudge]);

  const handleCoachMarkAction = useCallback(() => {
    if (!activeCoachMark) return;
    trackNudgeEvent(activeCoachMark, 'action');
    activeCoachMark.content.action?.onClick(eventDetailRef.current ?? undefined);
    if (!dismissesOnAction(activeCoachMark)) return;
    markDismissed(activeCoachMark.storageKey, activeCoachMark.dismissal);
    sessionDismissedRef.current.add(activeCoachMark.id);
    setActiveCoachMarkId(null);
    coachMarkShownRef.current = false;
  }, [activeCoachMark]);

  const handleBannerAction = useCallback((banner: NudgeDefinition) => {
    trackNudgeEvent(banner, 'action');
    banner.content.onLinkClick?.();
    if (!dismissesOnAction(banner)) return;
    markDismissed(banner.storageKey, banner.dismissal);
    if (banner.renderOnInitialLoad) {
      document.documentElement.setAttribute(LANDING_BANNER_DISMISSED_ATTRIBUTE, '');
    }
    sessionDismissedRef.current.add(banner.id);
    setActiveBannerId(null);
    bannerShownRef.current = false;
  }, []);

  const handleOverlayAction = useCallback(
    (action?: NudgeAction) => {
      if (!activeOverlay) return;
      trackNudgeEvent(activeOverlay, 'action');
      const detail = eventDetailRef.current ?? undefined;

      if (activeOverlay.type === 'toast') {
        activeOverlay.content.action?.onClick(detail);
      } else if (activeOverlay.type === 'modal') {
        (action ?? activeOverlay.content.primaryAction)?.onClick(detail);
      }

      if (!dismissesOnAction(activeOverlay)) return;
      markDismissed(activeOverlay.storageKey, activeOverlay.dismissal);
      sessionDismissedRef.current.add(activeOverlay.id);
      setActiveOverlayId(null);
      overlayShownRef.current = false;
    },
    [activeOverlay],
  );

  useEffect(() => {
    if (bannerVariantResolved) return;
    const variant = assignedLandingBannerVariant();
    const assigned = initialBanners.find((nudge) => nudge.variant === variant);
    if (assigned && activeBanner?.variant) {
      // A banner dismissed before this effect ran has already cleared the active id.
      setActiveBannerId((id) => (id === null ? null : assigned.id));
      if (isEligible(assigned)) trackNudgeEvent(assigned, 'shown');
    }
    setBannerVariantResolved(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!bannerVariantResolved) return;
    if (activeBanner && !isEligible(activeBanner)) {
      setActiveBannerId(null);
      bannerShownRef.current = false;
      return;
    }

    const cleanups: (() => void)[] = [];
    const sorted = [...scopeNudges].toSorted((a, b) => b.priority - a.priority);

    for (const def of sorted) {
      if (def.id === activeBannerId || def.id === activeOverlayId) continue;
      if (def.id === activeCoachMarkId || def.id === activeInlineId) continue;
      if (!isEligible(def, { requireAnchor: false, requireConditions: false })) continue;
      if (sessionDismissedRef.current.has(def.id)) continue;

      const triggers = Array.isArray(def.trigger) ? def.trigger : [def.trigger];
      const triggerEvents = new Set(
        triggers.flatMap((trigger) => (trigger.type === 'event' ? [trigger.event] : [])),
      );

      for (const trigger of triggers) {
        const cleanup = setupTrigger(
          trigger,
          def,
          showNudge,
          triggerCountsRef,
          eventDetailRef,
          delayTimersRef.current,
        );
        if (cleanup) cleanups.push(cleanup);
      }

      for (const condition of def.conditions ?? []) {
        const event = condition.listenEvent;
        if (!event || triggerEvents.has(event)) continue;
        const handler = () => showNudge(def);
        window.addEventListener(event, handler);
        cleanups.push(() => window.removeEventListener(event, handler));
      }
    }

    return () => {
      for (const fn of cleanups) fn();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activeBannerId,
    activeOverlayId,
    activeCoachMarkId,
    activeInlineId,
    scopeNudges,
    bannerVariantResolved,
  ]);

  useEffect(() => {
    const handlers: [string, () => void][] = [];

    for (const def of scopeNudges) {
      if (!def.permanentSuppressEvent) continue;

      const handler = () => {
        if (def.type === 'banner' && activeBannerId === def.id) {
          setActiveBannerId(null);
          bannerShownRef.current = false;
        } else if (def.type === 'coach-mark' && activeCoachMarkId === def.id) {
          setActiveCoachMarkId(null);
          coachMarkShownRef.current = false;
        } else if (def.type === 'inline' && activeInlineId === def.id) {
          setActiveInlineId(null);
          inlineShownRef.current = false;
        } else if (activeOverlayId === def.id) {
          setActiveOverlayId(null);
          overlayShownRef.current = false;
        }
        sessionDismissedRef.current.add(def.id);
        pendingInlineRef.current.delete(def.id);
        if (def.permanentSuppressKey) {
          try {
            localStorage.setItem(def.permanentSuppressKey, '1');
          } catch {}
        }
        markDismissed(def.storageKey, def.dismissal);
      };
      window.addEventListener(def.permanentSuppressEvent, handler);
      handlers.push([def.permanentSuppressEvent, handler]);
    }

    return () => {
      for (const [event, handler] of handlers) {
        window.removeEventListener(event, handler);
      }
    };
  }, [activeBannerId, activeOverlayId, activeCoachMarkId, activeInlineId, scopeNudges]);

  const deferToastForCoachMark = Boolean(activeCoachMark?.content.anchor);

  return (
    <>
      {(!bannerVariantResolved && activeBanner?.variant
        ? initialBanners.filter((nudge) => nudge.variant)
        : activeBanner
          ? [activeBanner]
          : []
      ).map((banner) => (
        <BannerRenderer
          key={banner.id}
          def={banner}
          onDismiss={dismissBanner}
          onAction={handleBannerAction}
        />
      ))}
      {activeOverlay?.type === 'toast' && !deferToastForCoachMark && (
        <ToastRenderer
          def={activeOverlay}
          onDismiss={(byReader) => (byReader ? dismissOverlay() : releaseOverlay())}
          onAction={() => handleOverlayAction()}
        />
      )}
      {activeOverlay?.type === 'modal' && (
        <ModalRenderer
          def={activeOverlay}
          body={modalBodies?.[activeOverlay.id]}
          onDismiss={dismissOverlay}
          onAction={handleOverlayAction}
        />
      )}
      {activeCoachMark?.content.anchor && (
        <CoachMarkRenderer
          def={activeCoachMark}
          onDismiss={dismissCoachMark}
          onAction={handleCoachMarkAction}
        />
      )}
    </>
  );
}

function setupTrigger(
  trigger: NudgeTrigger,
  def: NudgeDefinition,
  showNudge: (def: NudgeDefinition) => void,
  countsRef: React.RefObject<Record<string, number>>,
  eventDetailRef: React.RefObject<Record<string, unknown> | null>,
  delayTimers: Set<number>,
): (() => void) | null {
  const triggerKey = `${def.id}:${trigger.type}:${'event' in trigger ? trigger.event : ''}`;

  if (trigger.type === 'immediate') {
    showNudge(def);
    return null;
  }

  if (trigger.type === 'idle') {
    let idleId: number | undefined;
    let timer: number | undefined;
    const show = () => showNudge(def);
    const schedule = () => {
      if (typeof window.requestIdleCallback === 'function') {
        idleId = window.requestIdleCallback(show, { timeout: 2000 });
      } else timer = window.setTimeout(show, 0);
    };
    if (document.readyState === 'complete') schedule();
    else window.addEventListener('load', schedule, { once: true });
    return () => {
      window.removeEventListener('load', schedule);
      if (idleId !== undefined) window.cancelIdleCallback(idleId);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }

  if (trigger.type === 'timer') {
    const timer = window.setTimeout(() => showNudge(def), trigger.delayMs);
    return () => window.clearTimeout(timer);
  }

  if (trigger.type === 'event') {
    const threshold = trigger.threshold ?? 1;
    const handler = (e: Event) => {
      if (!countsRef.current) return;
      countsRef.current[triggerKey] = (countsRef.current[triggerKey] ?? 0) + 1;
      if (e instanceof CustomEvent && e.detail) {
        eventDetailRef.current = e.detail;
      }
      if (countsRef.current[triggerKey] >= threshold) {
        if (trigger.delayMs) {
          const t = window.setTimeout(() => {
            delayTimers.delete(t);
            showNudge(def);
          }, trigger.delayMs);
          delayTimers.add(t);
        } else {
          showNudge(def);
        }
      }
    };
    window.addEventListener(trigger.event, handler);
    return () => {
      window.removeEventListener(trigger.event, handler);
    };
  }

  if (trigger.type === 'dom-event') {
    const threshold = trigger.threshold ?? 1;
    const handler = (e: Event) => {
      if (trigger.selector) {
        const target = e.target as HTMLElement | null;
        if (!target?.closest(trigger.selector)) return;
      }
      if (!countsRef.current) return;
      countsRef.current[triggerKey] = (countsRef.current[triggerKey] ?? 0) + 1;
      if (countsRef.current[triggerKey] >= threshold) {
        if (trigger.delayMs) {
          const t = window.setTimeout(() => {
            delayTimers.delete(t);
            showNudge(def);
          }, trigger.delayMs);
          delayTimers.add(t);
        } else {
          showNudge(def);
        }
      }
    };
    document.addEventListener(trigger.event, handler);
    // A reader can scroll before this trigger is armed; that scroll still counts.
    if (trigger.event === 'scroll' && !trigger.selector && window.scrollY > 0)
      handler(new Event('scroll'));
    return () => {
      document.removeEventListener(trigger.event, handler);
    };
  }

  return null;
}

function localized(locale: Locale, en: string, zh?: string): string {
  return locale === 'zh' && zh ? zh : en;
}

const RENDERER_STRINGS = {
  en: {
    explore: 'Explore',
    maybeLater: 'Maybe Later',
    close: 'Close',
    watchToClose: (seconds: number) => `Watch ${seconds}s to close`,
    watchShort: (seconds: number) => `Watch ${seconds}s`,
    dismissBanner: 'Dismiss launch banner',
  },
  zh: {
    explore: '探索',
    maybeLater: '稍后再看',
    close: '关闭',
    watchToClose: (seconds: number) => `再看 ${seconds} 秒可关闭`,
    watchShort: (seconds: number) => `再看 ${seconds} 秒`,
    dismissBanner: '关闭发布横幅',
  },
} as const;

function ToastRenderer({
  def,
  onDismiss,
  onAction,
}: {
  def: NudgeDefinition;
  onDismiss: (byReader: boolean) => void;
  onAction: () => void;
}) {
  const locale = useLocale();
  const { content } = def;
  const Icon = content.icon;
  return (
    <BottomToast
      testId={content.testId}
      icon={<Icon />}
      title={localized(locale, content.title, content.titleZh)}
      description={localized(locale, content.description, content.descriptionZh)}
      action={
        content.action
          ? {
              label: localized(locale, content.action.label, content.action.labelZh),
              icon: content.action.icon,
              onClick: onAction,
            }
          : undefined
      }
      onDismiss={onDismiss}
    />
  );
}

function isBackdrop(event: React.MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false;
  const rect = event.currentTarget.getBoundingClientRect();
  return (
    event.clientX < rect.left ||
    event.clientX >= rect.right ||
    event.clientY < rect.top ||
    event.clientY >= rect.bottom
  );
}

function ModalRenderer({
  def,
  body,
  onDismiss,
  onAction,
}: {
  def: NudgeDefinition;
  body?: ReactNode;
  onDismiss: () => void;
  onAction: (action?: NudgeAction) => void;
}) {
  const locale = useLocale();
  const rs = RENDERER_STRINGS[locale];
  const { content } = def;
  const Icon = content.icon;
  const idPrefix = def.id;
  const titleId = `${idPrefix}-title`;
  const descriptionId = `${idPrefix}-description`;
  const centered = content.centered;
  // Two equal-weight choices with no dismiss button: neither is the primary action.
  const equalChoice = Boolean(
    centered && content.hideDismissButton && content.primaryAction && content.secondaryAction,
  );
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pressedBackdrop = useRef(false);
  const openerRef = useRef<HTMLElement | SVGElement | null>(null);
  const toastRef = useRef<HTMLDivElement>(null);

  const watchSeconds = content.watchSecondsToClose ?? 0;
  const [secondsLeft, setSecondsLeft] = useState(watchSeconds);
  const held = secondsLeft > 0;
  const onPlayback = useCallback(
    (played: number) =>
      setSecondsLeft((left) => Math.min(left, Math.max(0, Math.ceil(watchSeconds - played)))),
    [watchSeconds],
  );

  const dismiss = () => {
    if (held) return;
    const dialog = dialogRef.current;
    if (dialog) {
      const opener = openerRef.current;
      const home = document.querySelector<HTMLElement>('[data-testid="header-brand"]');
      dialog.close();
      // A native cancel can finish clearing focus after close() returns. Let the
      // browser restore the opener first, then handle idle launches with no opener.
      requestAnimationFrame(() => {
        if (document.activeElement !== document.body || dialog.open) return;
        if (opener?.isConnected) opener.focus({ preventScroll: true });
        if (document.activeElement === document.body) home?.focus({ preventScroll: true });
      });
    }
    onDismiss();
  };

  useEffect(() => {
    if (!centered) return;
    const dialogEl = dialogRef.current;
    if (!dialogEl) return;
    const previous = document.activeElement;
    openerRef.current =
      (previous instanceof HTMLElement || previous instanceof SVGElement) &&
      previous !== document.body
        ? previous
        : null;
    dialogEl.showModal();
    const focusable = () =>
      [
        ...dialogEl.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), video[controls], [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((el) => el.offsetParent !== null);
    dialogEl.querySelector<HTMLElement>('[data-modal-primary]')?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const items = focusable();
      if (items.length === 0) {
        event.preventDefault();
        dialogEl.focus();
        return;
      }
      const first = items[0];
      const last = items.at(-1)!;
      const active = document.activeElement;
      // The browser moves focus between a player's own controls; the dialog stays modal.
      if (active instanceof HTMLVideoElement) return;
      const outside = active === dialogEl || !dialogEl.contains(active);
      if (event.shiftKey && (active === first || outside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || outside)) {
        event.preventDefault();
        first.focus();
      }
    };
    dialogEl.addEventListener('keydown', onKeyDown);
    return () => {
      dialogEl.removeEventListener('keydown', onKeyDown);
      dialogEl.close();
    };
  }, [centered]);

  // For browsers without `closedby`: they let a page refuse only one close request in a row, so a
  // second Escape would close the dialog. Stop the key before it becomes a request.
  useEffect(() => {
    if (!held) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') event.preventDefault();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [held]);

  // Let other bottom-right toasts (the engine conflict notice) stack above this one.
  useEffect(() => {
    const el = toastRef.current;
    if (centered || !el) return;
    return trackBottomRightToast(el);
  }, [centered]);

  const contents = (
    <>
      <button
        type="button"
        onClick={dismiss}
        disabled={held}
        className={`absolute flex h-9 min-w-9 items-center justify-center rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ${held ? 'cursor-not-allowed px-2 text-sm text-muted-foreground tabular-nums' : 'opacity-70 transition-opacity hover:opacity-100'} ${centered ? 'right-2 top-2' : 'right-3 top-5'}`}
        aria-label={held ? rs.watchToClose(secondsLeft) : rs.close}
      >
        {held ? (
          <>
            <span className="sm:hidden">{rs.watchShort(secondsLeft)}</span>
            <span className="max-sm:hidden">{rs.watchToClose(secondsLeft)}</span>
          </>
        ) : (
          <X className={centered ? 'size-5' : 'size-4'} />
        )}
      </button>
      {body ? (
        <>
          <h2
            id={titleId}
            className={`flex shrink-0 items-center gap-2 py-4 pr-14 pl-4 text-lg font-semibold sm:pl-6 ${watchSeconds > 0 ? 'max-sm:text-base' : ''}`}
          >
            {/* On a phone the countdown needs the icon's room. */}
            <Icon className={`size-5 text-brand ${watchSeconds > 0 ? 'max-sm:hidden' : ''}`} />
            {localized(locale, content.title, content.titleZh)}
          </h2>
          <p id={descriptionId} className="sr-only">
            {localized(locale, content.description, content.descriptionZh)}
          </p>
          <div
            className="flex min-h-0 flex-col"
            onClick={(event) => {
              if (event.target instanceof Element && event.target.closest('a[href]')) onAction();
            }}
          >
            <ModalPlaybackContext value={onPlayback}>{body}</ModalPlaybackContext>
          </div>
        </>
      ) : content.renderContent ? (
        content.renderContent({ dismiss, titleId, descriptionId })
      ) : (
        <div className={`flex flex-col ${centered ? 'gap-7' : 'gap-4'}`}>
          <div className={centered ? 'text-center' : 'space-y-1.5 pr-6'}>
            {centered && (
              <div className="mb-5 flex min-h-5 items-center justify-center gap-2">
                <Icon className="size-6 shrink-0 text-muted-foreground" />
                {content.badge && (
                  <NewBadge data-new-badge="launch-modal" glimmer>
                    {localized(locale, content.badge, content.badgeZh)}
                  </NewBadge>
                )}
              </div>
            )}
            <h2
              id={titleId}
              className={
                centered
                  ? 'text-balance text-dialog-title font-semibold'
                  : 'flex items-center gap-2 text-lg font-semibold'
              }
            >
              {!centered && <Icon className="size-5 shrink-0 text-muted-foreground" />}
              {localized(locale, content.title, content.titleZh)}
              {!centered && content.badge && (
                <NewBadge data-new-badge="launch-modal" className="ml-1" glimmer>
                  {localized(locale, content.badge, content.badgeZh)}
                </NewBadge>
              )}
            </h2>
            <p
              id={descriptionId}
              className={`text-sm text-muted-foreground ${centered ? 'mt-3' : ''}`}
            >
              {localized(locale, content.description, content.descriptionZh)}
            </p>
          </div>
          <div
            className={
              equalChoice
                ? 'grid grid-cols-2 gap-3'
                : `flex flex-row flex-wrap gap-2 ${centered ? 'justify-center' : 'justify-end'}`
            }
          >
            {!content.hideDismissButton && (
              <Button
                variant="outline"
                onClick={dismiss}
                data-testid={content.testId ? `${content.testId}-dismiss` : undefined}
              >
                {localized(
                  locale,
                  content.dismissLabel ?? rs.maybeLater,
                  content.dismissLabelZh ?? rs.maybeLater,
                )}
              </Button>
            )}
            {content.primaryAction && (
              <Button
                variant={equalChoice ? 'outline' : 'default'}
                onClick={() => onAction(content.primaryAction)}
                data-modal-primary=""
                data-testid={content.testId ? `${content.testId}-action` : undefined}
                className={centered ? 'min-h-11 [&_img]:size-5' : undefined}
              >
                {content.primaryAction.icon}
                {localized(locale, content.primaryAction.label, content.primaryAction.labelZh)}
              </Button>
            )}
            {content.secondaryAction && (
              <Button
                variant={equalChoice ? 'outline' : 'default'}
                onClick={() => onAction(content.secondaryAction)}
                data-testid={content.testId ? `${content.testId}-secondary-action` : undefined}
                className={centered ? 'min-h-11 [&_img]:size-5' : undefined}
              >
                {content.secondaryAction.icon}
                {localized(locale, content.secondaryAction.label, content.secondaryAction.labelZh)}
              </Button>
            )}
            {content.additionalActions?.map((action, index) => (
              <Button
                key={action.label}
                variant={equalChoice ? 'outline' : 'default'}
                onClick={() => onAction(action)}
                data-testid={
                  content.testId ? `${content.testId}-additional-action-${index}` : undefined
                }
                className={centered ? 'min-h-11 [&_img]:size-5' : undefined}
              >
                {action.icon}
                {localized(locale, action.label, action.labelZh)}
              </Button>
            ))}
          </div>
        </div>
      )}
    </>
  );

  const labels = {
    'data-testid': content.testId,
    'aria-labelledby': titleId,
    'aria-describedby': descriptionId,
  };
  if (centered) {
    return (
      <dialog
        {...labels}
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        // Leaves a phone's Back gesture to the page while the dialog cannot be closed.
        closedby={held ? 'none' : undefined}
        className={
          body
            ? `${content.maxWidthClass ?? 'max-w-2xl'} fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl border border-border/30 bg-card text-foreground shadow-lg outline-none open:flex backdrop:bg-black/50`
            : 'fixed inset-0 m-auto w-[calc(100vw-2rem)] max-w-md rounded-xl border border-border/30 bg-card p-6 text-foreground shadow-lg backdrop:bg-black/50 sm:p-8'
        }
        onCancel={(event) => {
          event.preventDefault();
          dismiss();
        }}
        onPointerDownCapture={(event) => {
          pressedBackdrop.current = isBackdrop(event);
        }}
        onPointerCancel={() => {
          pressedBackdrop.current = false;
        }}
        onClick={(event) => {
          const startedOutside = pressedBackdrop.current;
          pressedBackdrop.current = false;
          if (startedOutside && isBackdrop(event)) dismiss();
        }}
      >
        {contents}
      </dialog>
    );
  }

  return (
    <div
      {...labels}
      ref={toastRef}
      role="dialog"
      aria-modal="false"
      className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] max-w-md rounded-xl border border-border/30 bg-card p-6 shadow-lg"
    >
      {contents}
    </div>
  );
}

function CoachMarkRenderer({
  def,
  onDismiss,
  onAction,
}: {
  def: NudgeDefinition;
  onDismiss: () => void;
  onAction: () => void;
}) {
  const locale = useLocale();
  const { content } = def;
  const Icon = content.icon;
  const anchor = content.anchor!;

  return (
    <CoachMark
      anchor={anchor}
      icon={<Icon />}
      title={localized(locale, content.title, content.titleZh)}
      description={localized(locale, content.description, content.descriptionZh)}
      onDismiss={onDismiss}
      onAction={onAction}
      testId={content.testId}
    />
  );
}

export function BannerRenderer({
  def,
  onDismiss,
  onAction,
}: {
  def: NudgeDefinition;
  onDismiss: (def: NudgeDefinition) => void;
  onAction: (def: NudgeDefinition) => void;
}) {
  const locale = useLocale();
  const rs = RENDERER_STRINGS[locale];
  const { content } = def;
  const Icon = content.icon;
  const href = content.href?.startsWith('/')
    ? localePath(content.href, locale)
    : (content.href ?? '#');

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onAction(def);
  };

  const handleDismiss = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onDismiss(def);
  };

  const title = localized(locale, content.title, content.titleZh);
  const titleBreak = title.lastIndexOf(' ');
  return (
    <section
      className="container mx-auto px-4 lg:px-8 mb-6 lg:mb-4"
      data-initial-banner={def.renderOnInitialLoad ? '' : undefined}
      data-banner-variant={def.variant}
    >
      <a
        href={href}
        onClick={handleClick}
        className="group flex items-center gap-3 rounded-xl border border-border/30 bg-card px-4 py-3 transition-colors hover:bg-muted/40"
        data-testid={content.testId}
      >
        <Icon className="size-4 shrink-0 text-muted-foreground max-sm:mt-0.5 max-sm:self-start" />
        <div className="flex flex-1 flex-col sm:flex-row sm:items-center sm:gap-3 min-w-0">
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium leading-snug break-words">
              {content.badge ? (
                <>
                  <span className="align-middle">{title.slice(0, titleBreak + 1)}</span>
                  <span className="whitespace-nowrap">
                    <span className="align-middle">{title.slice(titleBreak + 1)}</span>
                    <NewBadge data-new-badge="launch-banner" className="ml-2 align-middle" glimmer>
                      {localized(locale, content.badge, content.badgeZh)}
                    </NewBadge>
                  </span>
                </>
              ) : (
                <span className="align-middle">{title}</span>
              )}
            </p>
            <p className="text-xs text-muted-foreground leading-snug break-words">
              {localized(locale, content.description, content.descriptionZh)}
            </p>
          </div>
          <span className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-brand shrink-0 sm:mt-0">
            {localized(locale, content.linkLabel ?? rs.explore, content.linkLabelZh)}
            <ArrowRight className="size-3.5" />
          </span>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          className="ml-1 rounded-md p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={rs.dismissBanner}
          data-testid={content.testId ? `${content.testId}-dismiss` : undefined}
        >
          <X className="size-4" />
        </button>
      </a>
    </section>
  );
}
